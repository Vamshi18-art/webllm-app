/**
 * Barrel export for the Assignment MCP system.
 * Import from here when possible.
 */

export {
  initMCP,
  resetMCP,
  isMCPInitialized,
  runTool,
  runToolsBatch,
  runToolsSequence,
  executeToolFromLLM,
  llmResponseContainsToolCall,
  formatResultForLLM,
  getToolSystemPrompt,
  getToolsSummary,
  refreshMCPContext,
  getMCPContext,
} from "./client/mcpClient.js";

export {
  execute,
  executeBatch,
  executeSequence,
  parseToolCall,
  containsToolCall,
  formatToolResultForLLM,
} from "./client/toolExecutor.js";

export {
  registry,
  registerTool,
  registerTools,
  unregisterTool,
  executeTool,
  getToolInfo,
  listTools,
  listToolsByCategory,
  getToolsForRole,
  hasTool,
  isAuthorized,
  generateToolPrompt,
} from "./server/registry.js";

export {
  getContext,
  buildContext,
  createAnonymousContext,
  setContextOverride,
  clearContextCache,
  enrichContext,
  hasRole,
  hasMinimumRole,
} from "./server/contextManager.js";

export {
  validateToolParams,
  ValidationError,
  assertType,
  validate,
} from "./server/validator.js";

export {
  SCHEMA_REGISTRY,
  getSchema,
  listToolNames,
  getAssignmentsSchema,
  submitAssignmentSchema,
  createAssignmentSchema,
  evaluateAssignmentSchema,
  assignmentAnalyticsSchema,
} from "./schemas/assignment.schema.js";
