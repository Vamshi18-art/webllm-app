/**
 * Helper utilities to integrate MCP into the existing WebLLM app.
 * This file does NOT replace your existing ai.js.
 */

import * as AI from "../lib/ai.js";
import {
  initMCP,
  getToolSystemPrompt,
  executeToolFromLLM,
  formatResultForLLM,
} from "./client/mcpClient.js";

function resolveGetEngine() {
  return AI.getEngine || AI.default?.getEngine || null;
}

export async function initMCPSystem() {
  return initMCP();
}

export function buildMCPSystemPrompt(basePrompt, role = "student") {
  const toolPrompt = getToolSystemPrompt(role);
  return `${basePrompt}\n\n${toolPrompt}`;
}

export async function askAIWithMCP(userMessage, options = {}) {
  const getEngine = resolveGetEngine();
  if (!getEngine) {
    throw new Error("WebLLM engine accessor (getEngine) was not found in ../lib/ai.js");
  }

  const engine = getEngine();
  if (!engine) {
    throw new Error("WebLLM model is not ready yet.");
  }

  const role = options.role || "student";
  const baseSystemPrompt =
    options.systemPrompt || "You are a helpful LMS assistant.";

  const messages = [
    {
      role: "system",
      content: buildMCPSystemPrompt(baseSystemPrompt, role),
    },
    ...(options.history || []),
    { role: "user", content: userMessage },
  ];

  const response = await engine.chat.completions.create({
    messages,
    temperature: options.temperature ?? 0.2,
    max_tokens: options.max_tokens ?? 600,
  });

  const text = response?.choices?.[0]?.message?.content || "";
  const toolExecution = await executeToolFromLLM(text, { role });

  if (toolExecution) {
    return {
      type: "tool",
      tool: toolExecution.parsed.tool,
      toolResult: toolExecution.result,
      toolText: toolExecution.formatted,
      rawText: text,
    };
  }

  return {
    type: "text",
    text,
    rawText: text,
  };
}

export { formatResultForLLM };
