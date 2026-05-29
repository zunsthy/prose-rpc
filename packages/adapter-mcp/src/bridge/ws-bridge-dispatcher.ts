import http from 'node:http';
import type { AnyRequest, AnyResponse } from '@prose-rpc/protocol';
import type { Dispatcher } from '../types.js';
import { BRIDGE_HEADER, BRIDGE_PROTOCOL, decodeFrame, encodeFrame } from './protocol.js';

export interface CreateWsBridgeDispatcherOptions {
  /** Listen host; defaults to `'127.0.0.1'`. */
  host?: string;
  /** Listen port; defaults to `4041`. */
  port?: number;
  /** Per-request timeout in ms; defaults to `30_000`. */
  timeoutMs?: number;
}

export interface WsBridgeDispatcherHandle {
  dispatcher: Dispatcher;
  url: string;
  close(): Promise<void>;
}

interface PendingEntry {
  resolve: (resp: AnyResponse) => void;
  reject: (err: Error) => void;
  timer: NodeJS.Timeout;
}

interface MinimalWsClient {
  send(data: string): void;
  close(): void;
  on(event: 'message', cb: (data: unknown) => void): void;
  on(event: 'close', cb: () => void): void;
}

interface MinimalWsServer {
  close(cb?: (err?: Error) => void): void;
  on(event: 'connection', cb: (ws: MinimalWsClient, req: http.IncomingMessage) => void): void;
}

interface WebSocketServerCtor {
  new (options: {
    server: http.Server;
    path?: string;
    handleProtocols?: (protocols: Set<string>, req: http.IncomingMessage) => string | false;
  }): MinimalWsServer;
}

async function loadWsModule(): Promise<{ WebSocketServer: WebSocketServerCtor }> {
  // Lazy import so the in-process / stdio path doesn't require `ws`.
  const mod = (await import('ws')) as { WebSocketServer?: WebSocketServerCtor; default?: unknown };
  if (!mod.WebSocketServer) {
    throw new Error("optional peer dependency 'ws' is required for the WS bridge — `npm i ws`");
  }
  return { WebSocketServer: mod.WebSocketServer };
}

/**
 * Spin up a one-shot WebSocket bridge that turns each {@link AnyRequest} into a
 * frame sent to the (single) connected browser, then awaits a matching
 * `response` frame. Used by `prose-mcp http --bridge ws` for end-to-end demos.
 *
 * **Demo only**: no auth, no reconnect, no multiplexing. Use a real RPC
 * channel in production.
 */
export async function createWsBridgeDispatcher(
  options: CreateWsBridgeDispatcherOptions = {},
): Promise<WsBridgeDispatcherHandle> {
  const host = options.host ?? '127.0.0.1';
  const port = options.port ?? 4041;
  const timeoutMs = options.timeoutMs ?? 30_000;

  const { WebSocketServer } = await loadWsModule();

  const httpServer = http.createServer();
  const wss = new WebSocketServer({
    server: httpServer,
    handleProtocols: (protocols) => {
      // Browser clients pass BRIDGE_PROTOCOL via the Sec-WebSocket-Protocol
      // header (since custom headers aren't available there). Echo it back
      // when offered so the upgrade handshake succeeds.
      if (protocols.has(BRIDGE_PROTOCOL)) return BRIDGE_PROTOCOL;
      // Otherwise leave protocol unset; we'll re-validate via the
      // x-prose-bridge header on the connection event.
      return false;
    },
  });

  let activeClient: MinimalWsClient | null = null;
  const pending = new Map<string | number, PendingEntry>();

  function detachClient(reason: string): void {
    if (!activeClient) return;
    try {
      activeClient.close();
    } catch {
      /* ignore */
    }
    activeClient = null;
    for (const [, entry] of pending) {
      clearTimeout(entry.timer);
      entry.reject(new Error(reason));
    }
    pending.clear();
  }

  wss.on('connection', (ws, req) => {
    const headerOk = req.headers[BRIDGE_HEADER] === BRIDGE_PROTOCOL;
    const subprotoHeader = req.headers['sec-websocket-protocol'];
    const offered = typeof subprotoHeader === 'string' ? subprotoHeader.split(/,\s*/) : [];
    const subprotoOk = offered.includes(BRIDGE_PROTOCOL);
    if (!headerOk && !subprotoOk) {
      try {
        ws.close();
      } catch {
        /* ignore */
      }
      return;
    }
    if (activeClient) {
      // Only one active client allowed; reject newcomer.
      try {
        ws.close();
      } catch {
        /* ignore */
      }
      return;
    }
    activeClient = ws;

    ws.on('message', (data: unknown) => {
      const text =
        typeof data === 'string' ? data : data instanceof Buffer ? data.toString('utf8') : null;
      if (text === null) return;
      const frame = decodeFrame(text);
      if (!frame || frame.kind !== 'response') return;
      const entry = pending.get(frame.response.id);
      if (!entry) return;
      pending.delete(frame.response.id);
      clearTimeout(entry.timer);
      entry.resolve(frame.response);
    });

    ws.on('close', () => {
      if (activeClient === ws) {
        activeClient = null;
      }
      for (const [, entry] of pending) {
        clearTimeout(entry.timer);
        entry.reject(new Error('bridge_disconnected'));
      }
      pending.clear();
    });
  });

  await new Promise<void>((resolve, reject) => {
    const onError = (err: Error): void => reject(err);
    httpServer.once('error', onError);
    httpServer.listen(port, host, () => {
      httpServer.off('error', onError);
      resolve();
    });
  });

  const address = httpServer.address();
  if (!address || typeof address === 'string') {
    throw new Error('failed to obtain WS bridge address');
  }
  const url = `ws://${host}:${address.port}`;

  const dispatcher: Dispatcher = (request: AnyRequest) => {
    if (!activeClient) {
      const resp: AnyResponse = {
        id: request.id,
        ok: false,
        error: { code: 'EXECUTION_FAILED', message: 'bridge_disconnected' },
      };
      return resp;
    }
    return new Promise<AnyResponse>((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(request.id);
        resolve({
          id: request.id,
          ok: false,
          error: { code: 'EXECUTION_FAILED', message: 'bridge_timeout' },
        });
      }, timeoutMs);
      pending.set(request.id, { resolve, reject, timer });
      try {
        activeClient!.send(encodeFrame({ kind: 'request', request }));
      } catch (e) {
        pending.delete(request.id);
        clearTimeout(timer);
        const message = e instanceof Error ? e.message : String(e);
        resolve({
          id: request.id,
          ok: false,
          error: { code: 'EXECUTION_FAILED', message: `bridge_send_failed: ${message}` },
        });
      }
    });
  };

  let closed = false;
  const close = async (): Promise<void> => {
    if (closed) return;
    closed = true;
    detachClient('bridge_closed');
    await new Promise<void>((resolve) => {
      wss.close(() => resolve());
    });
    await new Promise<void>((resolve) => {
      httpServer.close(() => resolve());
    });
  };

  return { dispatcher, url, close };
}
