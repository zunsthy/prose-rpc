import type { Schema, NodeType, MarkType } from 'prosemirror-model';

export interface IntrospectOptions {
  /** Whitelist of additional fields to keep (in addition to defaults). */
  include?: string[];
  /** Blacklist of fields to drop (overrides defaults). */
  exclude?: string[];
  /** Extra static fields to merge into output. */
  extra?: Record<string, unknown>;
}

const DEFAULT_KEEP = new Set([
  'content',
  'group',
  'marks',
  'inline',
  'atom',
  'selectable',
  'defining',
  'isolating',
  'draggable',
  'code',
  'whitespace',
  'spanning',
  'excludes',
  'inclusive',
]);

const ALWAYS_DROP = new Set(['toDOM', 'parseDOM', 'toDebugString', 'getAttrs', 'parseHTML']);

function pickAttrs(spec: Record<string, unknown> | undefined): Record<string, unknown> | undefined {
  if (!spec || typeof spec !== 'object') return undefined;
  const out: Record<string, unknown> = {};
  for (const [name, attr] of Object.entries(spec)) {
    if (attr && typeof attr === 'object') {
      const def = (attr as { default?: unknown }).default;
      out[name] = def === undefined ? {} : { default: def };
    } else {
      out[name] = {};
    }
  }
  return Object.keys(out).length ? out : undefined;
}

function pickSpec(
  spec: Record<string, unknown>,
  keep: Set<string>,
  exclude: Set<string>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(spec)) {
    if (exclude.has(k)) continue;
    if (ALWAYS_DROP.has(k)) continue;
    if (typeof v === 'function') continue;
    if (k === 'attrs') {
      const a = pickAttrs(v as Record<string, unknown>);
      if (a) out.attrs = a;
      continue;
    }
    if (keep.has(k)) {
      out[k] = v;
    }
  }
  return out;
}

/**
 * Convert a ProseMirror Schema into a JSON-serializable description
 * suitable for AI introspection.
 */
export function introspectSchema(schema: Schema, options: IntrospectOptions = {}): object {
  const include = new Set(options.include ?? []);
  const exclude = new Set(options.exclude ?? []);
  const keep = new Set([...DEFAULT_KEEP, ...include]);

  const nodes: Record<string, unknown> = {};
  for (const [name, type] of Object.entries(schema.nodes)) {
    nodes[name] = pickSpec(
      (type as NodeType).spec as unknown as Record<string, unknown>,
      keep,
      exclude,
    );
  }

  const marks: Record<string, unknown> = {};
  for (const [name, type] of Object.entries(schema.marks)) {
    marks[name] = pickSpec(
      (type as MarkType).spec as unknown as Record<string, unknown>,
      keep,
      exclude,
    );
  }

  const result: Record<string, unknown> = { nodes, marks };
  if (options.extra) Object.assign(result, options.extra);
  return result;
}
