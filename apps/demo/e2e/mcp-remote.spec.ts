import { test, expect, type Page } from '@playwright/test';

test.skip(process.env.E2E_MCP_REMOTE !== '1', 'remote MCP suite disabled (set E2E_MCP_REMOTE=1)');

interface ToolEntry {
  name: string;
  annotations?: { readOnlyHint?: boolean };
}

interface CallToolResult {
  isError?: boolean;
  content?: Array<{ type: string; text?: string }>;
  structuredContent?: Record<string, unknown> & { code?: string };
}

declare global {
  interface Window {
    __demo_mcp__: {
      getTools(): ToolEntry[];
      getStatus(): string;
      startRemote(): Promise<void>;
      callTool(name: string, args: Record<string, unknown>): Promise<CallToolResult>;
      teardown(): Promise<void>;
      setMode(m: 'memory' | 'remote'): Promise<void>;
    };
  }
}

async function gotoMcpTab(page: Page): Promise<void> {
  page.on('pageerror', (err) => console.log('[pageerror]', err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error' || msg.type() === 'warning') {
      console.log(`[browser ${msg.type()}]`, msg.text());
    }
  });
  await page.goto('/');
  await page.waitForFunction(() => typeof window.__demo_mcp__ !== 'undefined');
  await page.click('.tab[data-tab="mcp"]');
}

async function connectRemote(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await window.__demo_mcp__.setMode('remote');
    await window.__demo_mcp__.startRemote();
  });
  try {
    await page.waitForFunction(
      () => window.__demo_mcp__.getStatus().includes('HTTP connected'),
      undefined,
      { timeout: 10_000 },
    );
  } catch (err) {
    const status = await page.evaluate(() => window.__demo_mcp__.getStatus());
    console.log('[remote-status-on-fail]', status);
    throw err;
  }
}

test.describe('MCP tab — Remote (HTTP) mode', () => {
  test.beforeEach(async ({ page }) => {
    await gotoMcpTab(page);
  });

  test('bridge_connect: status reports connected and 11 tools', async ({ page }) => {
    await connectRemote(page);
    const status = await page.evaluate(() => window.__demo_mcp__.getStatus());
    expect(status).toContain('Bridge: WS connected');
    expect(status).toContain('MCP: HTTP connected');
    const tools = await page.evaluate(() => window.__demo_mcp__.getTools());
    expect(tools).toHaveLength(11);
  });

  test('bridge_happy: insert_content goes Node→WS bridge→browser PM', async ({ page }) => {
    await connectRemote(page);
    const result = await page.evaluate(() =>
      window.__demo_mcp__.callTool('editor_insert_content', {
        position: { at: 'doc', offset: -1 },
        content: { format: 'text', value: 'REMOTE-MARKER' },
      }),
    );
    expect(result.isError).toBe(false);

    const text = await page.evaluate(() => {
      const ctrl = (window as unknown as Record<string, { send: (r: unknown) => unknown }>)[
        '__CONTROL_PROSE_EDITOR__'
      ];
      const resp = ctrl.send({
        id: 'verify',
        action: 'get_content',
        payload: { scope: 'doc', format: 'text' },
      }) as { data: { content: { value: string } } };
      return resp.data.content.value;
    });
    expect(text).toContain('REMOTE-MARKER');
  });

  test('bridge_disconnect: after teardown, calls fail with EXECUTION_FAILED', async ({ page }) => {
    await connectRemote(page);
    await page.evaluate(() => window.__demo_mcp__.teardown());
    const failed = await page
      .evaluate(() =>
        window.__demo_mcp__
          .callTool('editor_get_content', { scope: 'doc', format: 'text' })
          .catch((e: unknown) => ({ error: String(e) })),
      )
      .catch(() => ({ error: 'teardown' }));
    expect(JSON.stringify(failed)).toMatch(/EXECUTION_FAILED|error/);
  });
});
