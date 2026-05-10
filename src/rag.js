// ─── rag.js ──────────────────────────────────────────────────────────────────
const DB_NAME      = "webllm_rag_db";
const DB_VERSION   = 1;
const STORE_NAME   = "chunks";
const DOC_LIST_KEY = "webllm_rag_docs";
 
let _db = null;
 
// ─── Embedder stubs ───────────────────────────────────────────────────────────
export function getEmbedderStatus() {
  return { ready: true, loading: false, error: null, status: "✅ Documents RAG ready" };
}
export function isEmbedderReady() { return true; }
export async function initEmbedder(onProgress) {
  onProgress?.("✅ Documents RAG ready");
  return true;
}
 
// ─── Doc metadata ─────────────────────────────────────────────────────────────
export function getSavedDocs() {
  try { return JSON.parse(localStorage.getItem(DOC_LIST_KEY) || "[]"); }
  catch { return []; }
}
export function setSavedDocs(docs) {
  try { localStorage.setItem(DOC_LIST_KEY, JSON.stringify(Array.isArray(docs) ? docs : [])); }
  catch {}
}
function saveDocMeta(docMeta) {
  const docs = getSavedDocs();
  const idx  = docs.findIndex(d => d.id === docMeta.id);
  if (idx >= 0) docs[idx] = docMeta; else docs.push(docMeta);
  setSavedDocs(docs);
}
function removeDocMeta(docId) { setSavedDocs(getSavedDocs().filter(d => d.id !== docId)); }
 
// ─── IndexedDB ────────────────────────────────────────────────────────────────
function openDB() {
  if (_db) return Promise.resolve(_db);
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
        store.createIndex("docId", "docId", { unique: false });
      }
    };
    req.onsuccess = (e) => { _db = e.target.result; resolve(_db); };
    req.onerror   = () => reject(req.error);
  });
}
async function dbPut(record) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = resolve;
    tx.onerror    = () => reject(tx.error);
  });
}
async function dbGetAll() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx  = db.transaction(STORE_NAME, "readonly");
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror   = () => reject(req.error);
  });
}
async function dbDeleteByDocId(docId) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx    = db.transaction(STORE_NAME, "readwrite");
    const index = tx.objectStore(STORE_NAME).index("docId");
    const req   = index.openCursor(IDBKeyRange.only(docId));
    req.onsuccess = (e) => {
      const cursor = e.target.result;
      if (cursor) { cursor.delete(); cursor.continue(); }
    };
    tx.oncomplete = resolve;
    tx.onerror    = () => reject(tx.error);
  });
}
async function dbClear() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).clear();
    tx.oncomplete = resolve;
    tx.onerror    = () => reject(tx.error);
  });
}
 
// ─── Sync exports (called by supabaseSync.js) ─────────────────────────────────
 
/** Returns all chunks from IndexedDB — used by supabaseSync to push */
export async function getSavedChunks() {
  return dbGetAll();
}
 
/** Restores full RAG state from Supabase pull */
export async function restoreRagState({ docs = [], chunks = [] } = {}) {
  setSavedDocs(docs);
  await dbClear();
  if (Array.isArray(chunks) && chunks.length > 0) {
    for (const record of chunks) {
      if (record?.id && record?.docId && typeof record.text === "string") {
        await dbPut(record);
      }
    }
  }
  console.log(`[rag] Restored ${chunks.length} chunks, ${docs.length} docs`);
  return true;
}
 
export async function exportRagState() {
  return { docs: getSavedDocs(), chunks: await dbGetAll() };
}
 
// ─── Text extraction ──────────────────────────────────────────────────────────
async function extractTextFromFile(file) {
  const ext = file.name.split(".").pop().toLowerCase();
  if (ext === "txt" || ext === "md") return file.text();
  if (ext === "pdf") {
    if (typeof window !== "undefined" && !window.pdfjsLib) {
      await new Promise((resolve, reject) => {
        const s = document.createElement("script");
        s.src = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js";
        s.onload = resolve; s.onerror = reject;
        document.head.appendChild(s);
      });
      window.pdfjsLib.GlobalWorkerOptions.workerSrc =
        "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
    }
    const pdfjsLib = window.pdfjsLib;
    if (!pdfjsLib) throw new Error("PDF.js failed to load");
    const buffer = await file.arrayBuffer();
    const pdf    = await pdfjsLib.getDocument({ data: buffer }).promise;
    let text = "";
    for (let i = 1; i <= pdf.numPages; i++) {
      const page    = await pdf.getPage(i);
      const content = await page.getTextContent();
      text += content.items.map(item => item.str).join(" ") + "\n";
    }
    return text;
  }
  throw new Error(`Unsupported file type: .${ext}. Use PDF, TXT, or MD.`);
}
 
// ─── Chunking ─────────────────────────────────────────────────────────────────
function chunkText(text, size = 200, overlap = 40) {
  const words = text.split(/\s+/).filter(Boolean);
  const chunks = [];
  let i = 0;
  while (i < words.length) {
    const chunk = words.slice(i, i + size).join(" ");
    if (chunk.trim().length > 20) chunks.push(chunk);
    i += size - overlap;
  }
  return chunks;
}
 
// ─── Ingest ───────────────────────────────────────────────────────────────────
export async function ingestDocument(file, onProgress) {
  onProgress?.(`📄 Reading ${file.name}…`);
  const text = await extractTextFromFile(file);
  if (!text || text.trim().length < 10)
    throw new Error("Document appears to be empty or could not be read.");
 
  onProgress?.(`✂️ Chunking text…`);
  const chunks = chunkText(text);
  if (!chunks.length)
    throw new Error("No text chunks could be extracted from the document.");
 
  const docId = `doc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  let done = 0;
  onProgress?.(`💾 Saving ${chunks.length} chunks…`);
  for (const chunk of chunks) {
    await dbPut({ id: `${docId}_${done}`, docId, docName: file.name, text: chunk });
    done++;
    if (done % 5 === 0 || done === chunks.length)
      onProgress?.(`⚙️ Saving… ${Math.round((done / chunks.length) * 100)}%`);
  }
  const meta = { id: docId, name: file.name, chunkCount: chunks.length, addedAt: Date.now() };
  saveDocMeta(meta);
  onProgress?.(`✅ "${file.name}" ingested (${chunks.length} chunks)`);
  return meta;
}
 
// ─── Search ───────────────────────────────────────────────────────────────────
function scoreChunk(query, text) {
  const q = query.toLowerCase(), t = text.toLowerCase();
  const qWords = q.split(/\s+/).filter(Boolean);
  let score = 0;
  for (const w of qWords) { if (w.length >= 3 && t.includes(w)) score++; }
  return score;
}
export async function searchDocs(query, topK = 3, minScore = 1) {
  const all = await dbGetAll();
  if (!all.length) return [];
  return all
    .map(c  => ({ ...c, score: scoreChunk(query, c.text) }))
    .filter(c => c.score >= minScore)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}
export function formatChunksForPrompt(chunks) {
  if (!chunks?.length) return null;
  return chunks.map(c => `[Source: ${c.docName}]\n${c.text}`).join("\n\n---\n\n");
}
 
// ─── Delete / Clear ───────────────────────────────────────────────────────────
export async function deleteDocument(docId) {
  await dbDeleteByDocId(docId);
  removeDocMeta(docId);
}
export async function clearAllDocuments() {
  await dbClear();
  setSavedDocs([]);
}