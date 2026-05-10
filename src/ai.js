import { CreateMLCEngine } from "@mlc-ai/web-llm";
import {
  formatMemoryForPrompt,
  getMemory,
  getHistory,
  appendHistory,
  extractFacts,
} from "./memory";
import { searchDocs, formatChunksForPrompt } from "./rag";

const MODEL_ID = "Llama-3.2-1B-Instruct-q4f32_1-MLC";

let _engine = null;
let _engineLoading = false;
let _enginePromise = null;
let _abortController = null;

export async function checkModelCache() {
  // ... unchanged ...
  try {
    if (!("caches" in window)) return "empty";
    const cacheNames = await caches.keys();
    const modelCaches = cacheNames.filter(
      (n) =>
        n.includes("webllm") ||
        n.includes(MODEL_ID) ||
        n.includes("mlc") ||
        n.includes("Llama")
    );
    if (!modelCaches.length) return "empty";
    let totalShards = 0;
    for (const name of modelCaches) {
      const cache = await caches.open(name);
      const keys = await cache.keys();
      totalShards += keys.filter(
        (r) => r.url.includes(".bin") || r.url.includes("params_shard")
      ).length;
    }
    if (totalShards === 0) return "empty";
    if (totalShards >= 10) return "cached";
    return "partial";
  } catch {
    return "empty";
  }
}

export async function loadAI(setStatus) {
  // ... unchanged ...
  if (_engine) {
    setStatus("Ready");
    return;
  }
  if (_engineLoading && _enginePromise) {
    try {
      await _enginePromise;
      setStatus("Ready");
    } catch {
      setStatus("Error loading model");
    }
    return;
  }
  _engineLoading = true;
  const cacheStatus = await checkModelCache();
  const isFromCache = cacheStatus === "cached";
  setStatus(
    isFromCache
      ? "Loading from cache…"
      : cacheStatus === "partial"
      ? "Resuming download…"
      : "Downloading model…"
  );
  _enginePromise = (async () => {
    try {
      _engine = await CreateMLCEngine(MODEL_ID, {
        initProgressCallback: (progress) => {
          const pct = Math.round((progress.progress ?? 0) * 100);
          const text = progress.text ?? "";
          if (isFromCache) {
            setStatus(pct < 100 ? `Loading from cache… ${pct}%` : "Ready");
          } else {
            setStatus(
              text.toLowerCase().includes("loading")
                ? `Loading… ${pct}%`
                : pct < 100
                ? `Downloading… ${pct}%`
                : "Ready"
            );
          }
        },
      });
      setStatus("Ready");
      console.log(`[ai.js] Engine ready. Model: ${MODEL_ID}, cache: ${cacheStatus}`);
    } catch (err) {
      _engine = null;
      _enginePromise = null;
      _engineLoading = false;
      console.error("[ai.js] Engine init failed:", err);
      setStatus("❌ Failed to load model");
      throw err;
    }
  })();
  try {
    await _enginePromise;
  } finally {
    _engineLoading = false;
  }
}

export function getEngine() {
  return _engine;
}

function limitHistory(history, maxMessages = 12) {
  if (!Array.isArray(history)) return [];
  return history.slice(-maxMessages);
}

function buildMemoryFallbackBlock() {
  const memory = getMemory() || {};
  const entries = Object.entries(memory);
  if (!entries.length) return "";
  const lines = [];
  if (memory.name) lines.push(`User name: ${memory.name}`);
  if (memory.role) lines.push(`User role: ${memory.role}`);
  if (memory.job) lines.push(`User job: ${memory.job}`);
  if (memory.city) lines.push(`User city: ${memory.city}`);
  for (const [key, value] of entries) {
    if (["name", "role", "job", "city"].includes(key)) continue;
    lines.push(`${key}: ${value}`);
  }
  return lines.join("\n");
}

// ... all previous imports and helper functions unchanged until buildSystemPrompt

async function buildSystemPrompt(userMessage) {
  const parts = [];
  // ... memory and RAG parts unchanged ...

  parts.push(`
## Assignment tools
If the user asks to **create**, **list**, **submit**, **view my submissions/grades**, or **evaluate** (teacher only), respond with ONLY a JSON object in this format:
- createAssignment: { "tool": "createAssignment", "args": { "title": "...", "subject": "...", "description": "...", "dueDate": "2025-12-31T23:59:59.999Z", "maxMarks": 100 } }
- listAssignments: { "tool": "listAssignments", "args": {} }
- submitAssignment: { "tool": "submitAssignment", "args": { "assignmentId": "...", "content": "...", "notes": "..." } }
- mySubmissions: { "tool": "mySubmissions", "args": {} }
- evaluateAssignment (teacher only): { "tool": "evaluateAssignment", "args": { "submissionId": "...", "marks": 85, "feedback": "...", "status": "graded" } }
Do NOT add any extra text. Use the exact tool names.
If the user is not asking about assignments, answer normally.`);

  return parts.join("\n");
}

async function executeToolCall(toolName, args, user) {
  const { 
    createAssignment, 
    listAssignments, 
    submitAssignment, 
    evaluateAssignment,
    getSubmissions,
  } = await import("./mcp/services/assignmentStore.js");
  
  const context = {
    userId: user?.id || null,
    role: user?.user_metadata?.role || "student",
  };
  
  try {
    let result;
    switch (toolName) {
      case "createAssignment":
        if (context.role !== "teacher") return "⛔ Only teachers can create assignments.";
        result = await createAssignment(args, context);
        return `✅ Assignment created: "${result.title}" (due ${new Date(result.dueDate).toLocaleString()})`;
      case "listAssignments":
        result = await listAssignments({ context });
        if (!result.assignments.length) return "📭 No assignments found for you.";
        return `📋 ${result.assignments.length} assignment(s):\n` +
          result.assignments.map(a => `- ${a.title} (due ${new Date(a.dueDate).toLocaleString()})`).join("\n");
      case "submitAssignment":
        result = await submitAssignment(args, context);
        return `📤 Assignment submitted successfully (ID: ${result.id})`;
      case "mySubmissions":
        const submissions = await getSubmissions({ studentId: context.userId, context });
        if (!submissions.length) return "📭 You have no submissions yet.";
        // Fetch assignment titles for context (optional: join with assignments)
        const assignmentsResult = await listAssignments({ context });
        const assignmentsMap = new Map();
        for (const a of assignmentsResult.assignments) {
          assignmentsMap.set(a.id, a.title);
        }
        return `📋 Your submissions (${submissions.length}):\n` +
          submissions.map(s => {
            const title = assignmentsMap.get(s.assignmentId) || s.assignmentId;
            const marks = s.marks !== null ? `${s.marks}` : "not graded";
            const feedback = s.feedback ? ` – feedback: ${s.feedback.slice(0, 60)}${s.feedback.length > 60 ? '…' : ''}` : "";
            return `- ${title}: ${s.contentType === 'file' ? '📎 file' : '📝 text'} – marks: ${marks}${feedback}`;
          }).join("\n");
      case "evaluateAssignment":
        if (context.role !== "teacher") return "⛔ Only teachers can evaluate assignments.";
        result = await evaluateAssignment(args, context);
        return `📊 Submission evaluated (marks: ${result.marks})`;
      default:
        return `⚠️ Unknown tool "${toolName}".`;
    }
  } catch (err) {
    console.error(`Tool ${toolName} failed:`, err);
    return `❌ Failed to execute ${toolName}: ${err.message}`;
  }
}

export async function askAI(userMessage, onChunk, currentUser = null) {
  if (!_engine) {
    onChunk("⚠️ Model not loaded yet. Please wait.");
    return "";
  }

  _abortController = new AbortController();
  let fullText = "";

  try {
    const systemPrompt = await buildSystemPrompt(userMessage);
    const history = limitHistory(getHistory(), 12);
    const messages = [
      { role: "system", content: systemPrompt },
      ...history,
      { role: "user", content: userMessage },
    ];

    const stream = await _engine.chat.completions.create({
      messages,
      stream: true,
      temperature: 0.3,
      max_tokens: 1024,
    });

    for await (const chunk of stream) {
      if (_abortController.signal.aborted) break;
      const delta = chunk.choices[0]?.delta?.content ?? "";
      if (delta) {
        fullText += delta;
        onChunk(fullText);
      }
    }

    // Check for a tool call JSON
    const toolMatch = fullText.match(/\{\s*"tool"\s*:\s*"(\w+)"\s*,\s*"args"\s*:\s*(\{[^}]*\})\s*\}/);
    if (toolMatch) {
      const toolName = toolMatch[1];
      let args;
      try {
        args = JSON.parse(toolMatch[2]);
      } catch (e) {
        console.warn("Failed to parse tool arguments:", e);
        appendHistory(userMessage, fullText);
        extractFacts(_engine, userMessage, fullText).catch(() => {});
        return fullText;
      }
      const confirmation = await executeToolCall(toolName, args, currentUser);
      onChunk(confirmation);
      fullText = confirmation;
      appendHistory(userMessage, confirmation);
      return confirmation;
    }

    appendHistory(userMessage, fullText);
    extractFacts(_engine, userMessage, fullText).catch(() => {});
    return fullText;

  } catch (err) {
    if (err?.name === "AbortError" || _abortController?.signal.aborted) {
      return fullText;
    }
    console.error("[ai.js] Inference error:", err);
    onChunk(fullText + "\n\n⚠️ Error generating response.");
    return fullText;
  }
}

export function stopAI() {
  _abortController?.abort();
  _abortController = null;
  _engine?.interruptGenerate?.();
}

export async function clearModelCache() {
  const names = await caches.keys();
  const wl = names.filter(
    (n) => n.includes("webllm") || n.includes("mlc") || n.includes(MODEL_ID)
  );
  await Promise.all(wl.map((n) => caches.delete(n)));
  _engine = null;
  _engineLoading = false;
  _enginePromise = null;
  console.log("[ai.js] Model cache cleared.");
}

export async function debugCache() {
  const names = await caches.keys();
  console.group("[ai.js] Cache API contents");
  for (const name of names) {
    const cache = await caches.open(name);
    const keys = await cache.keys();
    console.log(`  "${name}" → ${keys.length} entries`);
    keys.slice(0, 5).forEach((r) => console.log("   ", r.url));
    if (keys.length > 5) console.log(`   ...+${keys.length - 5} more`);
  }
  console.groupEnd();
}