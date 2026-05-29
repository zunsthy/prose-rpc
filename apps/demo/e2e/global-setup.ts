import { spawn, type ChildProcess } from 'node:child_process';
import { resolve } from 'node:path';

declare global {
  var __MCP_REMOTE_PROC__: ChildProcess | undefined;
}

export default async function globalSetup(): Promise<void> {
  if (process.env.E2E_MCP_REMOTE !== '1') return;

  const cliPath = resolve(import.meta.dirname, '../../../packages/adapter-mcp/bin/prose-mcp.mjs');
  const child = spawn(
    process.execPath,
    [cliPath, 'http', '--port', '4040', '--bridge', 'ws:127.0.0.1:4041'],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  );

  await new Promise<void>((resolveOk, rejectErr) => {
    const timer = setTimeout(() => {
      rejectErr(new Error('prose-mcp http did not become ready within 10s'));
    }, 10_000);

    let httpReady = false;
    let bridgeReady = false;

    function maybeDone(): void {
      if (httpReady && bridgeReady) {
        clearTimeout(timer);
        resolveOk();
      }
    }

    child.stdout?.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf8');

      process.stdout.write(`[mcp-remote] ${text}`);
      if (text.includes('MCP HTTP listening')) httpReady = true;
      if (text.includes('WS bridge listening')) bridgeReady = true;
      maybeDone();
    });
    child.stderr?.on('data', (chunk: Buffer) => {
      process.stderr.write(`[mcp-remote ERR] ${chunk.toString('utf8')}`);
    });
    child.once('exit', (code) => {
      clearTimeout(timer);
      rejectErr(new Error(`prose-mcp exited early with code ${String(code)}`));
    });
  });

  globalThis.__MCP_REMOTE_PROC__ = child;
}
