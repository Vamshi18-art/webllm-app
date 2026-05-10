// ─── memory.js ────────────────────────────────────────────────────────────────
const MEMORY_KEY = "webllm_user_memory";
const HISTORY_KEY = "webllm_chat_history";
const MAX_HISTORY = 20;

// ─── Helpers ──────────────────────────────────────────────────────────────────
function isRealValue(value) {
  const val = String(value ?? "").trim();
  return (
    val &&
    val !== "Unknown" &&
    val !== "null" &&
    val !== "undefined" &&
    val !== "0" &&
    val !== "N/A" &&
    val !== "none" &&
    val.length > 1
  );
}

function normalizeKey(key) {
  const k = String(key || "").trim().toLowerCase();

  if (["user_name", "full_name", "my_name", "username"].includes(k)) return "name";
  if (["job_title", "occupation", "profession", "work"].includes(k)) return "job";
  if (["home_city", "current_city", "location"].includes(k)) return "city";
  if (["favourite", "favorite", "likes"].includes(k)) return "preference";
  return k.replace(/\s+/g, "_");
}

function normalizeMemoryObject(obj) {
  const out = {};
  for (const [rawKey, rawValue] of Object.entries(obj || {})) {
    const key = normalizeKey(rawKey);
    const val = String(rawValue ?? "").trim();
    if (isRealValue(val)) out[key] = val;
  }
  return out;
}

// ─── User Memory ──────────────────────────────────────────────────────────────
export function getMemory() {
  try {
    const mem = JSON.parse(localStorage.getItem(MEMORY_KEY) || "{}");
    return typeof mem === "object" && mem ? mem : {};
  } catch {
    return {};
  }
}

/**
 * Supports:
 * 1) setMemory({ name: "Krish", role: "student" })
 * 2) setMemory("name", "Krish")
 */
export function setMemory(updates, value) {
  try {
    const current = getMemory();

    let payload = {};
    if (typeof updates === "string") {
      payload = { [updates]: value };
    } else if (updates && typeof updates === "object") {
      payload = updates;
    } else {
      return current;
    }

    const cleaned = normalizeMemoryObject(payload);
    if (!Object.keys(cleaned).length) return current;

    const merged = { ...current, ...cleaned };
    localStorage.setItem(MEMORY_KEY, JSON.stringify(merged));
    return merged;
  } catch {
    return {};
  }
}

export function clearMemory() {
  localStorage.removeItem(MEMORY_KEY);
}

export function formatMemoryForPrompt() {
  const mem = getMemory();
  const keys = Object.keys(mem);

  if (!keys.length) return "";

  const lines = [];
  if (mem.name) lines.push(`User name: ${mem.name}`);
  if (mem.role) lines.push(`User role: ${mem.role}`);
  if (mem.job) lines.push(`User job: ${mem.job}`);
  if (mem.city) lines.push(`User city: ${mem.city}`);

  for (const [k, v] of Object.entries(mem)) {
    if (["name", "role", "job", "city"].includes(k)) continue;
    lines.push(`${k}: ${v}`);
  }

  return lines.join("\n");
}

// ─── Chat History ─────────────────────────────────────────────────────────────
export function getHistory() {
  try {
    const history = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");
    return Array.isArray(history) ? history : [];
  } catch {
    return [];
  }
}

export function saveHistory(history) {
  try {
    localStorage.setItem(
      HISTORY_KEY,
      JSON.stringify(Array.isArray(history) ? history.slice(-MAX_HISTORY) : [])
    );
  } catch {}
}

export function appendHistory(userMsg, assistantMsg) {
  const updated = [
    ...getHistory(),
    { role: "user", content: String(userMsg ?? "") },
    { role: "assistant", content: String(assistantMsg ?? "") },
  ].slice(-MAX_HISTORY);

  saveHistory(updated);
  return updated;
}

export function clearHistory() {
  localStorage.removeItem(HISTORY_KEY);
}

// ─── Fact Extraction ──────────────────────────────────────────────────────────
export async function extractFacts(engine, userMessage, assistantMessage = "") {
  if (!engine) return null;

  const text = `${userMessage || ""} ${assistantMessage || ""}`.toLowerCase();

  // Quick pre-check: only run if the conversation likely contains personal facts.
  const personalSignals = [
    "my name",
    "i am",
    "i'm",
    "i work",
    "i live",
    "my job",
    "my city",
    "my age",
    "i use",
    "my goal",
    "i like",
    "i prefer",
    "call me",
    "remember",
    "my role",
  ];

  const hasPersonalInfo = personalSignals.some((s) => text.includes(s));
  if (!hasPersonalInfo) return null;

  try {
    const result = await engine.chat.completions.create({
      messages: [
        {
          role: "system",
          content: `
Extract ONLY facts the user explicitly stated about themselves.

Return a flat JSON object.
Only include fields with real values the user directly said.
Never guess or fill in blanks.
If nothing is found, return {}.

Return ONLY raw JSON — no markdown, no explanation, no code fences.

Examples:
{"name":"Krish","job":"developer","city":"Mumbai","role":"student"}
          `.trim(),
        },
        {
          role: "user",
          content: `Conversation:
User: ${userMessage || ""}
Assistant: ${assistantMessage || ""}

Extract memory facts from the user statement only.`,
        },
      ],
      temperature: 0,
      max_tokens: 80,
      stream: false,
    });

    const raw = (result.choices[0]?.message?.content || "{}")
      .trim()
      .replace(/```json|```/g, "")
      .trim();

    if (!raw.startsWith("{")) return null;

    const facts = JSON.parse(raw);
    if (facts && typeof facts === "object" && Object.keys(facts).length > 0) {
      return setMemory(facts);
    }
  } catch {
    // silent
  }

  return null;
}