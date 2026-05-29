/**
 * JSON-Schema (draft-07 subset) generator for prose-rpc actions.
 *
 * Produces tool descriptors directly consumable by:
 *   - OpenAI Chat Completions / Responses Function Calling
 *   - Anthropic Tool Use
 *   - Any consumer that accepts a JSON-Schema `parameters` / `input_schema`
 *
 * The output is a pure value derived from `ACTION_FIELDS`.
 */

import { ACTION_FIELDS, type ActionFieldsEntry, type FieldSpec } from './fields.js';
import { ACTION_NAMES, type ActionName } from './actions.js';

export interface ActionDescriptor {
  /** Final tool name; influenced by `prefix` option. */
  name: string;
  /** Original action name without prefix. */
  action: ActionName;
  /** Human-readable description. */
  description: string;
  /** JSON-Schema (draft-07 subset) for the `payload` object. */
  parameters: JsonSchemaObject;
  /** Coarse grouping. */
  category: ActionFieldsEntry['category'];
  /** Whether the action mutates the document. */
  mutating: boolean;
}

export interface JsonSchemaObject {
  type: 'object';
  description?: string;
  properties: Record<string, JsonSchema>;
  required?: string[];
  additionalProperties?: boolean;
}

export type JsonSchema =
  | { type: 'string'; description?: string; enum?: string[] }
  | { type: 'integer'; description?: string }
  | { type: 'number'; description?: string }
  | { type: 'boolean'; description?: string }
  | JsonSchemaObject
  | { type: 'array'; description?: string; items: JsonSchema }
  | { description?: string; oneOf: JsonSchema[] };

/* ------------------------------------------------------------------ */
/* Conversion                                                          */
/* ------------------------------------------------------------------ */

function fieldToJsonSchema(spec: FieldSpec): JsonSchema {
  const desc = spec.description;
  switch (spec.type) {
    case 'string':
      return desc !== undefined ? { type: 'string', description: desc } : { type: 'string' };
    case 'number':
      return desc !== undefined ? { type: 'number', description: desc } : { type: 'number' };
    case 'integer':
      return desc !== undefined ? { type: 'integer', description: desc } : { type: 'integer' };
    case 'boolean':
      return desc !== undefined ? { type: 'boolean', description: desc } : { type: 'boolean' };
    case 'enum': {
      const out: { type: 'string'; description?: string; enum?: string[] } = { type: 'string' };
      if (desc !== undefined) out.description = desc;
      if (spec.enum !== undefined) out.enum = [...spec.enum];
      return out;
    }
    case 'object': {
      const props: Record<string, JsonSchema> = {};
      const properties = spec.properties ?? {};
      for (const [key, value] of Object.entries(properties)) {
        props[key] = fieldToJsonSchema(value);
      }
      const out: JsonSchemaObject = {
        type: 'object',
        properties: props,
      };
      if (desc !== undefined) out.description = desc;
      if (spec.required && spec.required.length > 0) out.required = [...spec.required];
      out.additionalProperties = spec.additionalProperties ?? false;
      return out;
    }
    case 'array': {
      if (!spec.items) {
        // Defensive — should never happen for our table.
        const out: { type: 'array'; description?: string; items: JsonSchema } = {
          type: 'array',
          items: { type: 'string' },
        };
        if (desc !== undefined) out.description = desc;
        return out;
      }
      const out: { type: 'array'; description?: string; items: JsonSchema } = {
        type: 'array',
        items: fieldToJsonSchema(spec.items),
      };
      if (desc !== undefined) out.description = desc;
      return out;
    }
    case 'union': {
      const variants = (spec.oneOf ?? []).map((v) => fieldToJsonSchema(v));
      const out: { description?: string; oneOf: JsonSchema[] } = { oneOf: variants };
      if (desc !== undefined) out.description = desc;
      return out;
    }
  }
}

function payloadToObjectSchema(spec: FieldSpec): JsonSchemaObject {
  const schema = fieldToJsonSchema(spec);
  if ('type' in schema && schema.type === 'object') return schema;
  // The top-level payload is always an object in our table.
  throw new Error(`expected top-level payload to be an object schema, got ${spec.type}`);
}

/* ------------------------------------------------------------------ */
/* Public API                                                          */
/* ------------------------------------------------------------------ */

export interface ActionDescriptorOptions {
  /** Prefix prepended to the descriptor name (e.g. 'editor_'). */
  prefix?: string;
}

export function actionJsonSchema(
  name: ActionName,
  options: ActionDescriptorOptions = {},
): ActionDescriptor {
  const entry = ACTION_FIELDS[name];
  if (!entry) {
    throw new Error(`unknown action '${String(name)}'`);
  }
  const prefix = options.prefix ?? '';
  return {
    name: `${prefix}${name}`,
    action: name,
    description: entry.description,
    parameters: payloadToObjectSchema(entry.payload),
    category: entry.category,
    mutating: entry.mutating,
  };
}

export interface AllActionsOptions extends ActionDescriptorOptions {
  /** Optional filter run after generation. */
  filter?: (descriptor: ActionDescriptor) => boolean;
}

export function allActionJsonSchemas(options: AllActionsOptions = {}): ActionDescriptor[] {
  const { filter, ...rest } = options;
  const all = ACTION_NAMES.map((n) => actionJsonSchema(n, rest));
  return filter ? all.filter(filter) : all;
}
