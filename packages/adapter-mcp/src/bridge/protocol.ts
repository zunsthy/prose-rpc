import type { AnyRequest, AnyResponse } from '@prose-rpc/protocol';

/** Bridge protocol identifier — bumped on any wire-incompatible change. */
export const BRIDGE_PROTOCOL = 'demo-v0';
export const BRIDGE_HEADER = 'x-prose-bridge';

/** Frames exchanged between the Node MCP server and the browser PM editor. */
export type BridgeFrame =
  | { kind: 'request'; request: AnyRequest }
  | { kind: 'response'; response: AnyResponse };

export function encodeFrame(frame: BridgeFrame): string {
  return JSON.stringify(frame);
}

export function decodeFrame(raw: string): BridgeFrame | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;
  const obj = parsed as { kind?: unknown };
  if (obj.kind === 'request' || obj.kind === 'response') {
    return obj as BridgeFrame;
  }
  return null;
}
