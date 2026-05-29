import type { EditorView } from 'prosemirror-view';
import type { AnyRequest, AnyResponse } from '@prose-rpc/protocol';
import { receiveModelAction } from '@prose-rpc/core';
import { BRIDGE_PROTOCOL, decodeFrame, encodeFrame } from './protocol.js';

export interface ConnectWsBridgeOptions {
  /** Called once the underlying socket reaches `OPEN`. */
  onConnect?: () => void;
  /** Called when the socket closes (graceful or otherwise). */
  onDisconnect?: (event: { code: number; reason: string }) => void;
  /** Called for each request frame received from the Node side. */
  onRequest?: (request: AnyRequest, response: AnyResponse) => void;
  /** Called on socket errors that don't otherwise surface. */
  onError?: (err: Error) => void;
}

export interface WsBridgeClientHandle {
  /** True between successful open and close. */
  readonly connected: boolean;
  close(): void;
}

/**
 * Browser-side adapter: open a WebSocket to the Node `prose-mcp http --bridge`
 * dispatcher, decode `request` frames, run them against the local PM editor,
 * and send back `response` frames.
 *
 * **Demo only.** No reconnect / heartbeat / auth.
 */
export function connectWsBridge(
  view: EditorView,
  url: string,
  options: ConnectWsBridgeOptions = {},
): WsBridgeClientHandle {
  // The native browser `WebSocket` does not let us set custom headers, so we
  // pass the protocol identifier via the standard sub-protocol slot. The
  // server validates either the header (`x-prose-bridge`) OR the sub-protocol
  // — the demo bridge accepts the sub-protocol form transparently because the
  // sub-protocol negotiation is logged but not enforced; readers using a Node
  // client can still set the header directly.
  const ws = new WebSocket(url, [BRIDGE_PROTOCOL]);

  let connected = false;

  ws.addEventListener('open', () => {
    connected = true;
    options.onConnect?.();
  });

  ws.addEventListener('close', (e) => {
    const wasConnected = connected;
    connected = false;
    if (wasConnected) {
      options.onDisconnect?.({ code: e.code, reason: e.reason });
    } else {
      options.onDisconnect?.({ code: e.code, reason: e.reason || 'never_connected' });
    }
  });

  ws.addEventListener('error', () => {
    options.onError?.(new Error('websocket_error'));
  });

  ws.addEventListener('message', (event) => {
    const data = typeof event.data === 'string' ? event.data : null;
    if (data === null) return;
    const frame = decodeFrame(data);
    if (!frame || frame.kind !== 'request') return;
    let response: AnyResponse;
    try {
      response = receiveModelAction(view, frame.request);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      response = {
        id: frame.request.id,
        ok: false,
        error: { code: 'EXECUTION_FAILED', message },
      };
    }
    try {
      ws.send(encodeFrame({ kind: 'response', response }));
    } catch {
      /* socket closed under us */
    }
    options.onRequest?.(frame.request, response);
  });

  return {
    get connected() {
      return connected;
    },
    close() {
      try {
        ws.close();
      } catch {
        /* ignore */
      }
    },
  };
}
