import type { EditorView } from 'prosemirror-view';
import type { AnyResponse } from '@prose-rpc/protocol';
import { err } from '@prose-rpc/protocol';
import { receiveModelAction } from '@prose-rpc/core';
import { parseToolCall, type ToolCall, type ParseToolCallOptions } from './parse.js';

export interface ToolResult {
  /** Echoes the call id (or a generated one) so the LLM can correlate. */
  tool_call_id: string;
  /** JSON-stringified `AnyResponse`; ready to feed back to the LLM. */
  content: string;
  /** Parsed protocol response, for advanced callers. */
  response: AnyResponse;
}

/**
 * Convert an LLM tool call into a prose-rpc Request, execute it against the
 * given EditorView, and return a tool-result envelope. Never throws.
 */
export function dispatchToolCall(
  view: EditorView,
  call: ToolCall,
  options: ParseToolCallOptions = {},
): ToolResult {
  let response: AnyResponse;
  let id: string | number;

  try {
    const parsed = parseToolCall(call, options);
    if (!parsed.ok) {
      response = {
        id: parsed.id,
        ok: false,
        error: parsed.error,
      };
      id = parsed.id;
    } else {
      response = receiveModelAction(view, parsed.request);
      id = parsed.request.id;
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    const fallback = call.id ?? 'unknown';
    response = err(fallback, 'EXECUTION_FAILED', `dispatchToolCall failed: ${msg}`);
    id = fallback;
  }

  return {
    tool_call_id: String(id),
    content: JSON.stringify(response),
    response,
  };
}
