/**
 * Main MCP client API used by the LMS app.
 */

import { clearContextCache, getContext } from "../server/contextManager.js";
import { generateToolPrompt, listTools } from "../server/registry.js";
import {
  execute,
  executeBatch,
  executeSequence,
  parseToolCall,
  containsToolCall,
  formatToolResultForLLM,
} from "./toolExecutor.js";

let _initialized = false;

export async function initMCP() {
  clearContextCache();
  _initialized = true;
  return { success: true, tools: listTools().map((tool) => tool.name) };
}

export function resetMCP() {
  _initialized = false;
  clearContextCache();
}

export function isMCPInitialized() {
  return _initialized;
}

export async function runTool(toolName, params = {}, options = {}) {
  return execute(toolName, params, options);
}

export async function runToolsBatch(requests = [], options = {}) {
  return executeBatch(requests, options);
}

export async function runToolsSequence(requests = [], options = {}) {
  return executeSequence(requests, options);
}

export function llmResponseContainsToolCall(text) {
  return containsToolCall(text);
}

export function formatResultForLLM(result) {
  return formatToolResultForLLM(result);
}

export function getToolsSummary(role = "student") {
  return generateToolPrompt(role);
}

export function getToolSystemPrompt(role = "student") {
  const toolPrompt = generateToolPrompt(role);

  return `
You are an LMS assistant with access to MCP assignment tools.

AVAILABLE TOOLS FOR ROLE "${role.toUpperCase()}":
${toolPrompt}

RULES:
- If you need to use a tool, respond with ONLY valid JSON.
- Use this exact format:
{
  "tool": "toolName",
  "params": { }
}

- Do not add markdown fences.
- Do not add explanations.
- Do not answer in natural language when a tool is required.
- If no tool is required, answer normally.

Available tool names:
${listTools().map((tool) => `- ${tool.name}`).join("\n")}
`.trim();
}

export async function executeToolFromLLM(llmText, options = {}) {
  const parsed = parseToolCall(llmText);
  if (!parsed) return null;

  const result = await runTool(parsed.tool, parsed.params || {}, options);

  return {
    parsed,
    result,
    formatted: formatResultForLLM(result),
  };
}

export async function refreshMCPContext(forceRefresh = true) {
  clearContextCache();
  return getContext(forceRefresh);
}

export async function getMCPContext(forceRefresh = false) {
  return getContext(forceRefresh);
}
