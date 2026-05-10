// ─── lib/supabaseSync.js ──────────────────────────────────────────────────────
// FIXES:
// 1. RAG chunks always included in every push
// 2. pushDebounced() — instant push 2s after any event (message/ingest)
// 3. Edge browser: uses visibilitychange instead of only beforeunload
// 4. Background interval is now 60s (safety net only) not 5 minutes
// ─────────────────────────────────────────────────────────────────────────────
 
import { createClient }   from "@supabase/supabase-js";
import { getHistory, saveHistory, getMemory, setMemory } from "../memory";
import { getSavedDocs, getSavedChunks, restoreRagState, setSavedDocs } from "../rag";
 
const SUPABASE_URL      = import.meta.env.VITE_SUPABASE_URL      || "";
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || "";
 
let _client        = null;
let _autoInterval  = null;
let _currentUser   = null;
let _debounceTimer = null;   // for pushDebounced
 
// ─── Client ───────────────────────────────────────────────────────────────────
 
export function getSupabaseClient() {
  if (!_client && SUPABASE_URL && SUPABASE_ANON_KEY) {
    _client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  }
  return _client;
}
 
export function isSupabaseConfigured() {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
}
 
// ─── Auth ─────────────────────────────────────────────────────────────────────
 
export async function signInWithEmail(email, password) {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error("Supabase is not configured. Check your .env file.");
 
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw new Error(error.message);
 
  _currentUser = data.user;
  await pullFromSupabase();
  startAutoSync();
  return data.user;
}
 
export async function signUpWithEmail(email, password, role = "student") {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error("Supabase is not configured. Check your .env file.");
 
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { role } },
  });
  if (error) throw new Error(error.message);
  return data.user;
}
 
export async function signOut() {
  const supabase = getSupabaseClient();
  if (!supabase) return;
  if (_currentUser) await pushToSupabase(); // final push
  stopAutoSync();
  await supabase.auth.signOut();
  _currentUser = null;
}
 
export async function getCurrentUser() {
  const supabase = getSupabaseClient();
  if (!supabase) return null;
  try {
    const { data } = await supabase.auth.getUser();
    _currentUser = data?.user || null;
    return _currentUser;
  } catch { return null; }
}
 
export function getLocalUser()  { return _currentUser; }
export function getUserRole()   { return _currentUser?.user_metadata?.role || "student"; }
 
// ─── PUSH local → Supabase ───────────────────────────────────────────────────
 
export async function pushToSupabase() {
  const supabase = getSupabaseClient();
  if (!supabase || !_currentUser) return { ok: false, reason: "not_authenticated" };
 
  try {
    const userId  = _currentUser.id;
    const history = getHistory();
    const memory  = getMemory();
    const docs    = getSavedDocs();
 
    // ✅ FIX 1: Always include RAG chunks
    let chunks = [];
    try   { chunks = await getSavedChunks(); }
    catch (e) { console.warn("[sync] getSavedChunks failed:", e.message); }
 
    const payload = {
      user_id:        userId,
      chat_history:   history,
      memory_facts:   memory,
      rag_doc_meta:   docs,
      rag_doc_chunks: chunks,
      synced_at:      new Date().toISOString(),
    };
 
    const { error } = await supabase
      .from("lms_user_data")
      .upsert(payload, { onConflict: "user_id" });
 
    if (error) throw new Error(error.message);
 
    console.log(`[sync] ✅ Pushed — msgs:${history.length} chunks:${chunks.length} docs:${docs.length}`);
    return { ok: true };
 
  } catch (err) {
    console.warn("[sync] Push failed:", err.message);
    return { ok: false, reason: err.message };
  }
}
 
// ─── PULL Supabase → local ───────────────────────────────────────────────────
 
export async function pullFromSupabase() {
  const supabase = getSupabaseClient();
  if (!supabase || !_currentUser) return { ok: false, reason: "not_authenticated" };
 
  try {
    const { data, error } = await supabase
      .from("lms_user_data")
      .select("*")
      .eq("user_id", _currentUser.id)
      .single();
 
    if (error && error.code !== "PGRST116") throw new Error(error.message);
    if (!data) return { ok: true, pulled: false };
 
    // History: remote wins if longer
    if (Array.isArray(data.chat_history) && data.chat_history.length > getHistory().length) {
      saveHistory(data.chat_history);
    }
 
    // Memory: merge — local takes precedence for conflicts
    if (data.memory_facts && typeof data.memory_facts === "object") {
      setMemory({ ...data.memory_facts, ...getMemory() });
    }
 
    // RAG: restore full IndexedDB + doc list
    // ✅ FIX 1: This runs correctly on any browser including Edge
    if (Array.isArray(data.rag_doc_chunks) && data.rag_doc_chunks.length > 0) {
      await restoreRagState({
        docs:   Array.isArray(data.rag_doc_meta) ? data.rag_doc_meta : [],
        chunks: data.rag_doc_chunks,
      });
    } else if (Array.isArray(data.rag_doc_meta) && data.rag_doc_meta.length > 0) {
      setSavedDocs(data.rag_doc_meta);
    }
 
    console.log(`[sync] ✅ Pulled — msgs:${data.chat_history?.length || 0} chunks:${data.rag_doc_chunks?.length || 0}`);
    return { ok: true, pulled: true, data };
 
  } catch (err) {
    console.warn("[sync] Pull failed:", err.message);
    return { ok: false, reason: err.message };
  }
}
 
// ─── INSTANT push helpers ─────────────────────────────────────────────────────
 
/**
 * ✅ FIX 2: Debounced push — call this after EVERY message and EVERY RAG ingest.
 * Waits 1.5s then pushes. If called again within 1.5s, resets the timer.
 * This means the sync happens ~1.5s after the last activity, not after 5 minutes.
 */
export function pushDebounced(delayMs = 1500) {
  if (!_currentUser || !isSupabaseConfigured()) return;
  clearTimeout(_debounceTimer);
  _debounceTimer = setTimeout(() => {
    pushToSupabase();
    _debounceTimer = null;
  }, delayMs);
}
 
/**
 * Push immediately with no delay.
 * Use after RAG ingest completes.
 */
export async function pushNow() {
  return pushToSupabase();
}
 
// ─── AUTO SYNC ────────────────────────────────────────────────────────────────
 
/**
 * ✅ FIX 2: Interval reduced to 60s (safety net only).
 * Real syncing happens via pushDebounced() after each event.
 *
 * ✅ FIX 3: Added visibilitychange event for Edge browser compatibility.
 * Edge sometimes does not reliably fire beforeunload.
 */
export function startAutoSync(intervalMs = 60 * 1000) {
  stopAutoSync();
 
  _autoInterval = setInterval(async () => {
    if (_currentUser) await pushToSupabase();
  }, intervalMs);
 
  // visibilitychange: fires when user switches tabs — works in Chrome AND Edge
  document.addEventListener("visibilitychange", _onVisibilityChange);
  // beforeunload: fires on tab close — Chrome reliable, Edge sometimes misses it
  window.addEventListener("beforeunload", _onBeforeUnload);
 
  console.log(`[sync] Auto-sync started (${intervalMs / 1000}s interval + tab-hide + tab-close).`);
}
 
export function stopAutoSync() {
  if (_autoInterval) { clearInterval(_autoInterval); _autoInterval = null; }
  document.removeEventListener("visibilitychange", _onVisibilityChange);
  window.removeEventListener("beforeunload", _onBeforeUnload);
}
 
// ✅ FIX 3: visibilitychange — fires when tab is hidden in any browser
function _onVisibilityChange() {
  if (document.visibilityState === "hidden" && _currentUser) {
    pushToSupabase(); // fire-and-forget
  }
}
 
function _onBeforeUnload() {
  if (_currentUser) pushToSupabase();
}