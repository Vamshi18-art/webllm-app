/**
 * Lightweight JSON schema validator for MCP tool inputs.
 */

import { getSchema } from "../schemas/assignment.schema.js";

export class ValidationError extends Error {
  constructor(message, details = []) {
    super(message);
    this.name = "ValidationError";
    this.details = details;
  }
}

function jsonTypeOf(value) {
  if (Array.isArray(value)) return "array";
  if (value === null) return "null";
  return typeof value === "object" ? "object" : typeof value;
}

function clone(value) {
  if (value === undefined) return value;
  try {
    return structuredClone(value);
  } catch {
    return JSON.parse(JSON.stringify(value));
  }
}

function validateNode(value, schema, path = "root") {
  const errors = [];

  if (value === undefined || value === null) {
    if (schema.default !== undefined) {
      return { valid: true, errors: [], value: clone(schema.default) };
    }
    return { valid: true, errors: [], value };
  }

  if (schema.type) {
    const actual = jsonTypeOf(value);
    if (actual !== schema.type) {
      return {
        valid: false,
        errors: [`[${path}] Expected type "${schema.type}" but got "${actual}"`],
        value,
      };
    }
  }

  if (schema.enum && !schema.enum.includes(value)) {
    return {
      valid: false,
      errors: [`[${path}] Value "${value}" is not one of: ${schema.enum.join(", ")}`],
      value,
    };
  }

  if (schema.type === "string") {
    if (schema.minLength !== undefined && value.length < schema.minLength) {
      errors.push(`[${path}] String length ${value.length} < minLength ${schema.minLength}`);
    }
    if (schema.maxLength !== undefined && value.length > schema.maxLength) {
      errors.push(`[${path}] String length ${value.length} > maxLength ${schema.maxLength}`);
    }
    if (schema.format === "date-time" && Number.isNaN(Date.parse(value))) {
      errors.push(`[${path}] Invalid date-time format`);
    }
  }

  if (schema.type === "number") {
    if (schema.minimum !== undefined && value < schema.minimum) {
      errors.push(`[${path}] ${value} < minimum ${schema.minimum}`);
    }
    if (schema.maximum !== undefined && value > schema.maximum) {
      errors.push(`[${path}] ${value} > maximum ${schema.maximum}`);
    }
  }

  if (schema.type === "array") {
    if (schema.minItems !== undefined && value.length < schema.minItems) {
      errors.push(`[${path}] Array length ${value.length} < minItems ${schema.minItems}`);
    }
    if (schema.maxItems !== undefined && value.length > schema.maxItems) {
      errors.push(`[${path}] Array length ${value.length} > maxItems ${schema.maxItems}`);
    }
    if (schema.items) {
      const next = [];
      for (let i = 0; i < value.length; i++) {
        const child = validateNode(value[i], schema.items, `${path}[${i}]`);
        if (!child.valid) errors.push(...child.errors);
        next.push(child.value);
      }
      value = next;
    }
  }

  if (schema.type === "object") {
    const out = {};
    const props = schema.properties || {};

    if (schema.required) {
      for (const key of schema.required) {
        if (value[key] === undefined || value[key] === null) {
          errors.push(`[${path}.${key}] Missing required property`);
        }
      }
    }

    for (const [key, propSchema] of Object.entries(props)) {
      const child = validateNode(value[key], propSchema, `${path}.${key}`);
      if (!child.valid) errors.push(...child.errors);
      if (child.value !== undefined) out[key] = child.value;
      else if (value[key] !== undefined) out[key] = value[key];
    }

    if (schema.additionalProperties === false) {
      for (const key of Object.keys(value)) {
        if (!props[key]) {
          errors.push(`[${path}.${key}] Additional property not allowed`);
        }
      }
    } else {
      for (const key of Object.keys(value)) {
        if (!props[key]) out[key] = value[key];
      }
    }

    value = out;
  }

  return { valid: errors.length === 0, errors, value };
}

export function validate(value, schema, path = "root") {
  return validateNode(value, schema, path);
}

export function validateToolParams(toolName, params = {}) {
  const schema = getSchema(toolName);
  if (!schema) {
    throw new ValidationError(`No schema found for tool "${toolName}"`);
  }

  const result = validate(params, schema);
  if (!result.valid) {
    throw new ValidationError(
      `Invalid parameters for tool "${toolName}"`,
      result.errors
    );
  }

  return result.value ?? {};
}

export function assertType(value, expectedType, label = "value") {
  const actual = jsonTypeOf(value);
  if (actual !== expectedType) {
    throw new ValidationError(`Expected ${label} to be "${expectedType}" but got "${actual}"`);
  }
  return true;
}
