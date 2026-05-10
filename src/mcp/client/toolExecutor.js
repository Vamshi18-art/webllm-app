/**
 * Tool execution pipeline bridging WebLLM and the registry.
 */

import { executeTool, getToolInfo } from "../server/registry.js";
import { getContext, enrichContext } from "../server/contextManager.js";

function stripJsonFences(text) {
  const raw = String(text || "").trim();
  const fenced = raw.match(/```json\s*([\s\S]*?)```/i);
  if (fenced?.[1]) return fenced[1].trim();
  return raw;
}

function extractBalancedJson(raw) {
  const start = raw.indexOf("{");
  if (start === -1) return null;

  let depth = 0;
  let inString = false;
  let escape = false;

  for (let i = start; i < raw.length; i++) {
    const ch = raw[i];

    if (escape) {
      escape = false;
      continue;
    }

    if (ch === "\\") {
      escape = true;
      continue;
    }

    if (ch === '"') {
      inString = !inString;
      continue;
    }

    if (!inString) {
      if (ch === "{") depth += 1;
      if (ch === "}") {
        depth -= 1;
        if (depth === 0) {
          return raw.slice(start, i + 1);
        }
      }
    }
  }

  return null;
}

export function parseToolCall(text) {
  const raw = stripJsonFences(text);

  const candidates = [raw];
  const balanced = extractBalancedJson(raw);
  if (balanced && balanced !== raw) candidates.push(balanced);

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      const tool = parsed.tool || parsed.name || parsed.action;
      const params = parsed.params || parsed.arguments || parsed.args || {};
      if (tool) {
        return { tool, params, raw: parsed };
      }
    } catch {
      // continue
    }
  }

  return null;
}

export function containsToolCall(text) {
  return Boolean(parseToolCall(text));
}

export async function execute(toolName, params = {}, options = {}) {
  const { forceRefreshContext = false, contextEnrichment = {} } = options;
  const context = enrichContext(
    await getContext(forceRefreshContext),
    contextEnrichment
  );
  return executeTool(toolName, params, context);
}

export async function executeBatch(requests = [], options = {}) {
  const results = await Promise.allSettled(
    requests.map((req) => execute(req.tool, req.params || {}, options))
  );

  return results.map((r, index) => {
    if (r.status === "fulfilled") return r.value;
    return {
      success: false,
      tool: requests[index]?.tool,
      error: r.reason?.message || String(r.reason),
    };
  });
}

export async function executeSequence(requests = [], options = {}) {
  const results = [];
  for (const req of requests) {
    const result = await execute(req.tool, req.params || {}, options);
    results.push(result);
  }
  return results;
}

export function formatToolResultForLLM(result) {
  if (!result) return "No result.";
  if (result.success === false) {
    return `Tool error: ${result.error || "Unknown error"}`;
  }

  const data = result.data ?? result;
  if (typeof data === "string") return data;
  try {
    return JSON.stringify(data, null, 2);
  } catch {
    return String(data);
  }
}

export async function executeWithProgress(toolName, params = {}, options = {}, onProgress) {
  onProgress?.({ stage: "starting", tool: toolName });
  const result = await execute(toolName, params, options);
  onProgress?.({ stage: "completed", tool: toolName, result });
  return result;
}
