import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { isInitializeRequest } from '@modelcontextprotocol/sdk/types.js';
import type { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { createProseMcpServer } from './server.js';
import type { CreateProseMcpServerOptions } from './types.js';

export interface StartHttpServerOptions extends CreateProseMcpServerOptions {
  /** Listen port; defaults to `0` (random). */
  port?: number;
  /** Listen host; defaults to `'127.0.0.1'`. */
  host?: string;
  /** URL path that handles MCP traffic; defaults to `'/mcp'`. */
  path?: string;
  /**
   * CORS allow-origin. Set to a specific origin, `'*'` for any, or `null`
   * to disable CORS headers entirely. Defaults to `'*'`.
   *
   * The MCP Streamable HTTP transport relies on the `mcp-session-id`
   * response header to thread sessions, so when CORS is enabled that
   * header is automatically exposed via `Access-Control-Expose-Headers`.
   */
  corsOrigin?: string | null;
}

export interface StartHttpServerHandle {
  /** Live URL the MCP client should connect to (e.g. `http://127.0.0.1:43912/mcp`). */
  url: string;
  /** Stop accepting connections and close the underlying transport. */
  close(): Promise<void>;
}

interface Session {
  transport: StreamableHTTPServerTransport;
  server: Server;
}

/**
 * Start an MCP server using the SDK's Streamable HTTP transport on top of a
 * Node `http.Server`. Each new MCP `initialize` request creates a fresh
 * `(Server, StreamableHTTPServerTransport)` pair keyed by the
 * server-allocated `mcp-session-id`; subsequent requests with that header
 * are routed to the matching session.
 */
export async function startHttpServer(
  opts: StartHttpServerOptions,
): Promise<StartHttpServerHandle> {
  const host = opts.host ?? '127.0.0.1';
  const port = opts.port ?? 0;
  const pathPrefix = opts.path ?? '/mcp';
  const corsOrigin = opts.corsOrigin === undefined ? '*' : opts.corsOrigin;

  const sessions = new Map<string, Session>();

  function applyCors(req: http.IncomingMessage, res: http.ServerResponse): void {
    if (corsOrigin === null) return;
    const origin = corsOrigin === '*' ? (req.headers.origin ?? '*') : corsOrigin;
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'content-type, mcp-session-id, mcp-protocol-version, authorization, accept',
    );
    res.setHeader('Access-Control-Expose-Headers', 'mcp-session-id, mcp-protocol-version');
    res.setHeader('Access-Control-Max-Age', '86400');
  }

  async function readBody(req: http.IncomingMessage): Promise<unknown> {
    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      chunks.push(chunk as Buffer);
    }
    if (chunks.length === 0) return undefined;
    const text = Buffer.concat(chunks).toString('utf8');
    if (!text) return undefined;
    try {
      return JSON.parse(text) as unknown;
    } catch {
      return undefined;
    }
  }

  async function handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const sessionId =
      typeof req.headers['mcp-session-id'] === 'string' ? req.headers['mcp-session-id'] : undefined;

    const session = sessionId ? sessions.get(sessionId) : undefined;

    // No session yet → must be a POST + initialize body.
    if (!session) {
      if (req.method !== 'POST') {
        res.statusCode = 400;
        res.setHeader('content-type', 'application/json');
        res.end(
          JSON.stringify({
            jsonrpc: '2.0',
            error: { code: -32600, message: 'Invalid Request: no session' },
            id: null,
          }),
        );
        return;
      }
      const body = await readBody(req);
      if (!isInitializeRequest(body)) {
        res.statusCode = 400;
        res.setHeader('content-type', 'application/json');
        res.end(
          JSON.stringify({
            jsonrpc: '2.0',
            error: { code: -32600, message: 'Invalid Request: not initialize' },
            id: null,
          }),
        );
        return;
      }
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: () => randomUUID(),
        onsessioninitialized: (id: string) => {
          sessions.set(id, { transport, server });
        },
      });
      transport.onclose = (): void => {
        if (transport.sessionId) sessions.delete(transport.sessionId);
      };
      const server = createProseMcpServer(opts);
      await server.connect(transport);
      await transport.handleRequest(req, res, body);
      return;
    }

    await session.transport.handleRequest(req, res);
  }

  const httpServer = http.createServer((req, res) => {
    applyCors(req, res);
    if (req.method === 'OPTIONS') {
      res.statusCode = 204;
      res.end();
      return;
    }
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
    if (url.pathname !== pathPrefix) {
      res.statusCode = 404;
      res.setHeader('content-type', 'text/plain');
      res.end('Not Found');
      return;
    }
    handle(req, res).catch((err: unknown) => {
      console.error('[prose-mcp http] handleRequest error:', err);
      if (!res.headersSent) {
        res.statusCode = 500;
        res.end('internal error');
      } else {
        try {
          res.end();
        } catch {
          /* ignore */
        }
      }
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
    throw new Error('failed to obtain listening address');
  }
  const realHost = host === '0.0.0.0' ? '127.0.0.1' : host;
  const url = `http://${realHost}:${address.port}${pathPrefix}`;

  let closed = false;
  const close = async (): Promise<void> => {
    if (closed) return;
    closed = true;
    await new Promise<void>((resolve) => {
      httpServer.close(() => resolve());
    });
    for (const session of sessions.values()) {
      try {
        await session.server.close();
      } catch {
        /* swallow */
      }
    }
    sessions.clear();
  };

  return { url, close };
}
