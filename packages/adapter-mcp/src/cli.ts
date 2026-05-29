import type { AnyRequest, AnyResponse } from '@prose-rpc/protocol';
import type { Dispatcher } from './types.js';
import { startStdioServer } from './stdio.js';
import { startHttpServer } from './http.js';

interface ParsedArgs {
  command: 'stdio' | 'http' | 'help';
  port?: number;
  host?: string;
  path?: string;
  bridge?: { kind: 'ws'; host: string; port: number };
}

function placeholderDispatcher(reason: string): Dispatcher {
  return (req: AnyRequest): AnyResponse => ({
    id: req.id,
    ok: false,
    error: { code: 'EXECUTION_FAILED', message: reason },
  });
}

function parseArgs(argv: string[]): ParsedArgs {
  const result: ParsedArgs = { command: 'stdio' };
  if (argv.length === 0) return result;

  const [first, ...rest] = argv;
  if (first === 'help' || first === '-h' || first === '--help') {
    return { command: 'help' };
  }
  if (first === 'stdio') {
    result.command = 'stdio';
  } else if (first === 'http') {
    result.command = 'http';
  } else {
    throw new Error(`unknown command: ${String(first)}`);
  }

  for (let i = 0; i < rest.length; i += 1) {
    const arg = rest[i]!;
    switch (arg) {
      case '--port': {
        const value = rest[++i];
        if (!value) throw new Error('--port requires a value');
        const num = Number(value);
        if (!Number.isFinite(num)) throw new Error(`invalid port: ${value}`);
        result.port = num;
        break;
      }
      case '--host': {
        const value = rest[++i];
        if (!value) throw new Error('--host requires a value');
        result.host = value;
        break;
      }
      case '--path': {
        const value = rest[++i];
        if (!value) throw new Error('--path requires a value');
        result.path = value;
        break;
      }
      case '--bridge': {
        const value = rest[++i];
        if (!value) throw new Error('--bridge requires a value (e.g. ws or ws:host:port)');
        if (!value.startsWith('ws')) throw new Error(`unsupported bridge: ${value}`);
        // Accept "ws", "ws:host:port", "ws:port".
        const parts = value.split(':');
        let host = '127.0.0.1';
        let port = 4041;
        if (parts.length === 2 && parts[1]) {
          const p = Number(parts[1]);
          if (Number.isFinite(p)) {
            port = p;
          } else {
            host = parts[1];
          }
        } else if (parts.length === 3 && parts[1] && parts[2]) {
          host = parts[1];
          const p = Number(parts[2]);
          if (Number.isFinite(p)) port = p;
        }
        result.bridge = { kind: 'ws', host, port };
        break;
      }
      default:
        throw new Error(`unknown flag: ${arg}`);
    }
  }
  return result;
}

function printHelp(): void {
  console.log(
    [
      'prose-mcp — MCP server adapter for prose-rpc',
      '',
      'Usage:',
      '  prose-mcp stdio',
      '  prose-mcp http [--port N] [--host H] [--path P] [--bridge ws[:host:port]]',
      '',
      'Notes:',
      '  The default dispatcher returns EXECUTION_FAILED for every call —',
      '  pass `--bridge ws` to expose the request stream over a WebSocket bridge',
      '  (demo-only). For programmatic use, import `createProseMcpServer` /',
      '  `startStdioServer` / `startHttpServer` and supply your own dispatcher.',
    ].join('\n'),
  );
}

export async function runCli(argv: string[]): Promise<void> {
  const args = parseArgs(argv);

  if (args.command === 'help') {
    printHelp();
    return;
  }

  if (args.command === 'stdio') {
    await startStdioServer({
      dispatcher: placeholderDispatcher(
        'no real dispatcher configured; use the API form for in-process integration, or `prose-mcp http --bridge ws` for browser PM',
      ),
    });
    // Keep process alive — stdio transport reads stdin and the SIGINT handler
    // installed by `startStdioServer` will exit cleanly.
    return;
  }

  // http
  let dispatcher: Dispatcher = placeholderDispatcher(
    'no real dispatcher configured; pass --bridge ws to enable the WS reverse bridge',
  );
  let bridgeClose: (() => Promise<void>) | undefined;

  if (args.bridge) {
    const { createWsBridgeDispatcher } = await import('./bridge/ws-bridge-dispatcher.js');
    const handle = await createWsBridgeDispatcher({
      host: args.bridge.host,
      port: args.bridge.port,
    });
    dispatcher = handle.dispatcher;
    bridgeClose = handle.close;

    console.log(`[prose-mcp] WS bridge listening on ${handle.url}`);
  }

  const httpOpts: Parameters<typeof startHttpServer>[0] = { dispatcher };
  if (args.port !== undefined) httpOpts.port = args.port;
  if (args.host !== undefined) httpOpts.host = args.host;
  if (args.path !== undefined) httpOpts.path = args.path;
  const httpHandle = await startHttpServer(httpOpts);

  console.log(`[prose-mcp] MCP HTTP listening on ${httpHandle.url}`);

  const shutdown = async (): Promise<void> => {
    try {
      await httpHandle.close();
    } catch {
      /* ignore */
    }
    if (bridgeClose) {
      try {
        await bridgeClose();
      } catch {
        /* ignore */
      }
    }
  };
  process.once('SIGINT', () => {
    void shutdown().finally(() => process.exit(0));
  });
  process.once('SIGTERM', () => {
    void shutdown().finally(() => process.exit(0));
  });
}
