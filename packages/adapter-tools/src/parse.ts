import type { AnyRequest, RpcError } from '@prose-rpc/protocol';
import { ProseRpcError, validateRequest } from '@prose-rpc/protocol';

/**
 * Generic shape of an LLM tool/function call (OpenAI / Anthropic compatible).
 *
 *  - OpenAI: `{ id, function: { name, arguments } }` — caller flattens into this shape.
 *  - Anthropic: `{ id, name, input }` — caller maps `input` → `arguments`.
 */
export interface ToolCall {
  id?: string | number;
  name: string;
  /** JSON-stringified payload OR a parsed object. */
  arguments: string | Record<string, unknown>;
}

export interface ParseToolCallOptions {
  /** Action namespace prefix used when generating descriptors. */
  prefix?: string;
}

export type ParseResult =
  | { ok: true; request: AnyRequest }
  | { ok: false; error: RpcError; id: string | number };

let __counter = 0;
function fallbackId(): string {
  // crypto is optional in some runtimes; fall back to monotonic + random.
  const g = globalThis as { crypto?: { randomUUID?: () => string } };
  if (g.crypto?.randomUUID) return g.crypto.randomUUID();
  __counter += 1;
  return `tool-call-${Date.now()}-${__counter}`;
}

/**
 * Parse an LLM tool call into a validated prose-rpc Request.
 * Never throws — all failure modes are returned as `{ ok: false, error }`.
 */
export function parseToolCall(call: ToolCall, options: ParseToolCallOptions = {}): ParseResult {
  const id = call.id ?? fallbackId();

  let parsedArgs: unknown;
  if (typeof call.arguments === 'string') {
    try {
      parsedArgs = call.arguments.length === 0 ? {} : JSON.parse(call.arguments);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      return {
        ok: false,
        id,
        error: { code: 'INVALID_PAYLOAD', message: `tool arguments are not valid JSON: ${msg}` },
      };
    }
  } else {
    parsedArgs = call.arguments;
  }

  const validateOptions: { prefix?: string } = {};
  if (options.prefix !== undefined) validateOptions.prefix = options.prefix;

  const result = validateRequest({ id, action: call.name, payload: parsedArgs }, validateOptions);

  if (result.ok) return { ok: true, request: result.value };

  if (result.error instanceof ProseRpcError) {
    return { ok: false, id, error: result.error.toRpcError() };
  }
  return {
    ok: false,
    id,
    error: { code: 'INVALID_PAYLOAD', message: String(result.error) },
  };
}
