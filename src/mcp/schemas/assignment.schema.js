/**
 * JSON schema registry for Assignment MCP tools.
 */

export const getAssignmentsSchema = {
  type: "object",
  properties: {
    studentId: {
      type: "string",
      description: "Optional student ID. Defaults to the active user.",
    },
    status: {
      type: "string",
      enum: ["all", "pending", "submitted", "graded", "overdue"],
      default: "all",
      description: "Filter assignments by submission state.",
    },
    subject: {
      type: "string",
      description: "Optional subject filter.",
    },
    limit: {
      type: "number",
      minimum: 1,
      maximum: 100,
      default: 50,
      description: "Maximum assignments to return.",
    },
  },
  required: [],
  additionalProperties: false,
};

export const submitAssignmentSchema = {
  type: "object",
  properties: {
    assignmentId: {
      type: "string",
      description: "Assignment identifier.",
    },
    content: {
      type: "string",
      minLength: 1,
      maxLength: 50000,
      description: "Submission body, URL, or encoded file string.",
    },
    contentType: {
      type: "string",
      enum: ["text", "url", "file"],
      default: "text",
    },
    fileName: {
      type: "string",
      description: "Optional file name if a file was uploaded.",
    },
    notes: {
      type: "string",
      maxLength: 1000,
      default: "",
      description: "Optional notes for the teacher.",
    },
  },
  required: ["assignmentId", "content"],
  additionalProperties: false,
};

export const createAssignmentSchema = {
  type: "object",
  properties: {
    title: {
      type: "string",
      minLength: 3,
      maxLength: 200,
      description: "Assignment title.",
    },
    subject: {
      type: "string",
      minLength: 2,
      maxLength: 120,
      description: "Course/subject name.",
    },
    description: {
      type: "string",
      minLength: 5,
      maxLength: 5000,
      description: "Assignment instructions.",
    },
    dueDate: {
      type: "string",
      format: "date-time",
      description: "ISO date-time string.",
    },
    maxMarks: {
      type: "number",
      minimum: 1,
      maximum: 10000,
      default: 100,
    },
    assigneeType: {
      type: "string",
      enum: ["all", "class", "group", "individual"],
      default: "all",
    },
    assigneeIds: {
      type: "array",
      default: [],
      items: { type: "string" },
      description: "IDs for class/group/individual assignment targets.",
    },
    attachments: {
      type: "array",
      default: [],
      items: {
        type: "object",
        properties: {
          name: { type: "string" },
          url: { type: "string" },
          type: { type: "string" },
        },
        required: ["name", "url"],
        additionalProperties: false,
      },
      description: "Optional reference attachments.",
    },
    status: {
      type: "string",
      enum: ["active", "draft", "archived"],
      default: "active",
    },
  },
  required: ["title", "subject", "description", "dueDate"],
  additionalProperties: false,
};

export const evaluateAssignmentSchema = {
  type: "object",
  properties: {
    submissionId: {
      type: "string",
      description: "Submission row ID to evaluate.",
    },
    marks: {
      type: "number",
      minimum: 0,
      maximum: 10000,
      description: "Marks awarded.",
    },
    feedback: {
      type: "string",
      minLength: 1,
      maxLength: 5000,
      description: "Teacher feedback.",
    },
    status: {
      type: "string",
      enum: ["graded", "needs_revision", "incomplete"],
      default: "graded",
    },
  },
  required: ["submissionId", "marks", "feedback"],
  additionalProperties: false,
};

export const assignmentAnalyticsSchema = {
  type: "object",
  properties: {
    subject: { type: "string", description: "Optional subject filter." },
    assignmentId: { type: "string", description: "Optional assignment filter." },
    studentId: { type: "string", description: "Optional student filter." },
  },
  required: [],
  additionalProperties: false,
};

export const SCHEMA_REGISTRY = {
  getAssignments: getAssignmentsSchema,
  submitAssignment: submitAssignmentSchema,
  createAssignment: createAssignmentSchema,
  evaluateAssignment: evaluateAssignmentSchema,
  assignmentAnalytics: assignmentAnalyticsSchema,
};

export function getSchema(toolName) {
  return SCHEMA_REGISTRY[toolName] || null;
}

export function listToolNames() {
  return Object.keys(SCHEMA_REGISTRY);
}
