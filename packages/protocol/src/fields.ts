/**
 * Field metadata table for every action.
 *
 * This module is the **single source of truth** consumed by:
 *   - `jsonschema.ts` to produce LLM-friendly tool descriptors;
 *   - cross-check tests to ensure `validate.ts` and `jsonschema.ts` never drift.
 *
 * Note: `validate.ts` keeps its hand-written validators (more precise error
 * messages and conditional required fields like `delete_content.markName`).
 * The two tables MUST agree on field names + required sets, enforced by tests.
 */

import type { ActionName } from './actions.js';

export type FieldType =
  | 'string'
  | 'number'
  | 'integer'
  | 'boolean'
  | 'object'
  | 'array'
  | 'enum'
  | 'union';

export interface FieldSpec {
  type: FieldType;
  /** Allowed values when `type === 'enum'`. */
  enum?: readonly string[];
  /** Short, LLM-friendly description (English). */
  description?: string;
  /** Properties when `type === 'object'`. */
  properties?: Record<string, FieldSpec>;
  /** Required keys among `properties`. */
  required?: readonly string[];
  /** Variants when `type === 'union'`. */
  oneOf?: readonly FieldSpec[];
  /** Item spec when `type === 'array'`. */
  items?: FieldSpec;
  /** Allow additional properties on objects (default false). */
  additionalProperties?: boolean;
}

export interface ActionFieldsEntry {
  description: string;
  category: 'content' | 'cursor' | 'query' | 'meta';
  mutating: boolean;
  /** Top-level payload object schema. */
  payload: FieldSpec;
}

/* ------------------------------------------------------------------ */
/* Reusable sub-schemas                                                */
/* ------------------------------------------------------------------ */

const POSITION: FieldSpec = {
  type: 'union',
  description:
    'Document position. Either a non-negative integer offset, or an anchor object like { at: "cursor" | "selection" | "doc" | "node", offset?: integer }. Negative offset on { at: "doc" } counts from the end (e.g. offset=-1 means doc end).',
  oneOf: [
    { type: 'integer', description: 'Absolute non-negative integer position.' },
    {
      type: 'object',
      properties: {
        at: {
          type: 'enum',
          enum: ['cursor', 'selection', 'doc', 'node'],
          description: 'Anchor kind.',
        },
        offset: { type: 'integer', description: 'Optional integer offset relative to the anchor.' },
      },
      required: ['at'],
    },
  ],
};

const CONTENT: FieldSpec = {
  type: 'union',
  description:
    'Content payload. One of: { format: "text", value: string }, { format: "html", value: string }, or { format: "pm-json", value: ProseMirror node JSON }.',
  oneOf: [
    {
      type: 'object',
      properties: {
        format: { type: 'enum', enum: ['text'] },
        value: { type: 'string' },
      },
      required: ['format', 'value'],
    },
    {
      type: 'object',
      properties: {
        format: { type: 'enum', enum: ['html'] },
        value: { type: 'string' },
      },
      required: ['format', 'value'],
    },
    {
      type: 'object',
      properties: {
        format: { type: 'enum', enum: ['pm-json'] },
        value: { type: 'object', additionalProperties: true },
      },
      required: ['format', 'value'],
    },
  ],
};

const MARK_SPEC: FieldSpec = {
  type: 'object',
  description: 'A mark mutation: add / remove / toggle a mark on the resolved range.',
  properties: {
    name: { type: 'string', description: 'Mark name as defined by the editor schema.' },
    op: {
      type: 'enum',
      enum: ['add', 'remove', 'toggle'],
      description: 'Operation to apply.',
    },
    attrs: {
      type: 'object',
      additionalProperties: true,
      description: 'Optional mark attributes.',
    },
  },
  required: ['name', 'op'],
};

const DIRECTION: FieldSpec = {
  type: 'enum',
  enum: ['before', 'after', 'both'],
  description: 'Direction relative to the cursor / range.',
};

/* ------------------------------------------------------------------ */
/* Per-action fields                                                   */
/* ------------------------------------------------------------------ */

export const ACTION_FIELDS: Record<ActionName, ActionFieldsEntry> = {
  insert_content: {
    description:
      'Insert text, HTML, or ProseMirror-JSON content at a position. Produces a single transaction.',
    category: 'content',
    mutating: true,
    payload: {
      type: 'object',
      properties: {
        position: POSITION,
        content: CONTENT,
      },
      required: ['position', 'content'],
    },
  },

  update_content: {
    description:
      'Update marks and/or attributes on the resolved range. Either marks or attrs (or both) should be provided.',
    category: 'content',
    mutating: true,
    payload: {
      type: 'object',
      properties: {
        position: POSITION,
        marks: {
          type: 'array',
          description: 'Array of mark mutations to apply.',
          items: MARK_SPEC,
        },
        attrs: {
          type: 'object',
          description: 'Plain attribute object to merge onto resolved nodes.',
          additionalProperties: true,
        },
      },
      required: ['position'],
    },
  },

  delete_content: {
    description:
      'Delete content. `type` selects the strategy: text | mark | node | selection. When type="mark" the markName field is required. When type="text" the direction field is required.',
    category: 'content',
    mutating: true,
    payload: {
      type: 'object',
      properties: {
        type: {
          type: 'enum',
          enum: ['text', 'mark', 'node', 'selection'],
          description: 'Delete strategy.',
        },
        direction: DIRECTION,
        count: {
          type: 'integer',
          description: 'Number of units to delete (non-negative). Used with type="text".',
        },
        markName: {
          type: 'string',
          description: 'Mark name to remove. Required when type="mark".',
        },
      },
      required: ['type'],
    },
  },

  get_cursor: {
    description: 'Get the current cursor position.',
    category: 'cursor',
    mutating: false,
    payload: { type: 'object', properties: {}, required: [] },
  },

  set_cursor: {
    description: 'Move the cursor to the given position.',
    category: 'cursor',
    mutating: true,
    payload: {
      type: 'object',
      properties: { position: POSITION },
      required: ['position'],
    },
  },

  get_selection: {
    description: 'Get the current selection range.',
    category: 'cursor',
    mutating: false,
    payload: { type: 'object', properties: {}, required: [] },
  },

  set_selection: {
    description: 'Set selection from one position to another.',
    category: 'cursor',
    mutating: true,
    payload: {
      type: 'object',
      properties: { from: POSITION, to: POSITION },
      required: ['from', 'to'],
    },
  },

  select_range: {
    description: 'Select a semantic range relative to the cursor: line / node / doc.',
    category: 'cursor',
    mutating: true,
    payload: {
      type: 'object',
      properties: {
        scope: {
          type: 'enum',
          enum: ['line', 'node', 'doc'],
          description: 'Range scope to select.',
        },
        direction: DIRECTION,
      },
      required: ['scope'],
    },
  },

  get_content: {
    description: 'Read content of the document or current selection in the requested format.',
    category: 'query',
    mutating: false,
    payload: {
      type: 'object',
      properties: {
        scope: {
          type: 'enum',
          enum: ['doc', 'selection'],
          description: 'What part of the document to read.',
        },
        format: {
          type: 'enum',
          enum: ['text', 'html', 'pm-json'],
          description: 'Serialization format.',
        },
      },
      required: ['scope', 'format'],
    },
  },

  get_schema: {
    description: 'Introspect the editor schema (nodes, marks, attributes).',
    category: 'meta',
    mutating: false,
    payload: { type: 'object', properties: {}, required: [] },
  },

  get_commands: {
    description: 'List available editor commands registered on the editor.',
    category: 'meta',
    mutating: false,
    payload: { type: 'object', properties: {}, required: [] },
  },
};
