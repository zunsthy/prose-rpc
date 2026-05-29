import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createProseMcpServer } from './server.js';
import type { CreateProseMcpServerOptions } from './types.js';

export interface StdioServerHandle {
  close(): Promise<void>;
}

/**
 * Start an MCP server attached to the current process's stdin / stdout.
 * Convenience wrapper around {@link createProseMcpServer} for Node consumers.
 */
export async function startStdioServer(
  opts: CreateProseMcpServerOptions,
): Promise<StdioServerHandle> {
  const server = createProseMcpServer(opts);
  const transport = new StdioServerTransport();
  await server.connect(transport);

  let closed = false;
  const close = async (): Promise<void> => {
    if (closed) return;
    closed = true;
    try {
      await server.close();
    } catch {
      /* swallow */
    }
  };

  const onSignal = (): void => {
    void close().finally(() => process.exit(0));
  };
  process.once('SIGINT', onSignal);
  process.once('SIGTERM', onSignal);

  return { close };
}
