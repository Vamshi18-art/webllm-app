/**
 * Tool registry for the Assignment MCP layer.
 */

import { validateToolParams } from "./validator.js";
import getAssignmentsTool from "../tools/student/getAssignments.js";
import submitAssignmentTool from "../tools/student/submitAssignment.js";
import createAssignmentTool from "../tools/teacher/createAssignment.js";
import evaluateAssignmentTool from "../tools/teacher/evaluateAssignment.js";
import assignmentAnalyticsTool from "../tools/admin/assignmentAnalytics.js";
import { getSchema } from "../schemas/assignment.schema.js";

const DEFAULT_TOOLS = [
  getAssignmentsTool,
  submitAssignmentTool,
  createAssignmentTool,
  evaluateAssignmentTool,
  assignmentAnalyticsTool,
];

class ToolRegistry {
  constructor(initialTools = []) {
    this._tools = new Map();
    this.registerTools([...DEFAULT_TOOLS, ...initialTools]);
  }

  registerTool(tool) {
    if (!tool || !tool.name || typeof tool.execute !== "function") {
      throw new Error("Invalid tool definition. Tool must include name and execute().");
    }

    this._tools.set(tool.name, {
      category: "general",
      roles: ["*"],
      description: "",
      ...tool,
    });

    return this._tools.get(tool.name);
  }

  registerTools(tools = []) {
    for (const tool of tools) {
      this.registerTool(tool);
    }
    return this.listTools();
  }

  unregisterTool(name) {
    return this._tools.delete(name);
  }

  hasTool(name) {
    return this._tools.has(name);
  }

  getTool(name) {
    return this._tools.get(name) || null;
  }

  listTools() {
    return Array.from(this._tools.values());
  }

  listToolsByCategory(category) {
    return this.listTools().filter((tool) => tool.category === category);
  }

  getToolsForRole(role) {
    if (role === "admin") {
      return this.listTools();
    }
    return this.listTools().filter((tool) => {
      if (!tool.roles || tool.roles.includes("*")) return true;
      return tool.roles.includes(role);
    });
  }

  isAuthorized(name, role) {
    const tool = this.getTool(name);
    if (!tool) return false;
    if (role === "admin") return true;
    if (!tool.roles || tool.roles.includes("*")) return true;
    return tool.roles.includes(role);
  }

  getToolInfo(name) {
    const tool = this.getTool(name);
    if (!tool) return null;

    const schema = getSchema(name);
    return {
      name: tool.name,
      description: tool.description || "",
      category: tool.category || "general",
      roles: tool.roles || ["*"],
      schema,
    };
  }

  async executeTool(name, params = {}, context = {}) {
    const tool = this.getTool(name);
    if (!tool) {
      throw new Error(`Unknown tool "${name}"`);
    }

    const role = context?.role || "student";
    if (!this.isAuthorized(name, role)) {
      throw new Error(`Role "${role}" is not allowed to use tool "${name}"`);
    }

    const validated = validateToolParams(name, params);
    const result = await tool.execute(validated, context);

    return {
      success: true,
      tool: name,
      data: result,
      meta: {
        executedAt: new Date().toISOString(),
        role,
        userId: context?.userId || "anonymous",
      },
    };
  }

  generateToolPrompt(role = "student") {
    const tools = this.getToolsForRole(role);
    const lines = tools.map((tool) => {
      const schema = getSchema(tool.name);
      const params = schema?.properties
        ? Object.entries(schema.properties)
            .map(([key, value]) => {
              const required = schema.required?.includes(key) ? "required" : "optional";
              return `- ${key} (${value.type || "any"}, ${required})`;
            })
            .join("\n    ")
        : "  - none";
      return `• ${tool.name}: ${tool.description}\n  Params:\n    ${params}`;
    });

    return lines.join("\n\n");
  }
}

export const registry = new ToolRegistry();

export function registerTool(tool) {
  return registry.registerTool(tool);
}

export function registerTools(tools) {
  return registry.registerTools(tools);
}

export function unregisterTool(name) {
  return registry.unregisterTool(name);
}

export function hasTool(name) {
  return registry.hasTool(name);
}

export function executeTool(name, params = {}, context = {}) {
  return registry.executeTool(name, params, context);
}

export function getToolInfo(name) {
  return registry.getToolInfo(name);
}

export function listTools() {
  return registry.listTools();
}

export function listToolsByCategory(category) {
  return registry.listToolsByCategory(category);
}

export function getToolsForRole(role) {
  return registry.getToolsForRole(role);
}

export function isAuthorized(name, role) {
  return registry.isAuthorized(name, role);
}

export function generateToolPrompt(role = "student") {
  return registry.generateToolPrompt(role);
}
