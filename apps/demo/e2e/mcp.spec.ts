import { test, expect, type Page } from '@playwright/test';

interface ToolEntry {
  name: string;
  description?: string;
  annotations?: { readOnlyHint?: boolean };
}

interface CallToolResult {
  isError?: boolean;
  content?: Array<{ type: string; text?: string }>;
  structuredContent?: Record<string, unknown> & { code?: string; from?: number; to?: number };
}

declare global {
  interface Window {
    __demo_mcp__: {
      getTools(): ToolEntry[];
      getMode(): 'memory' | 'remote';
      getStatus(): string;
      getLastResult(): CallToolResult | null;
      startInMemory(): Promise<void>;
      setReadOnlyFilter(on: boolean): Promise<void>;
      callTool(name: string, args: Record<string, unknown>): Promise<CallToolResult>;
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
  await page.waitForFunction(() =>
    window.__demo_mcp__.getStatus().toLowerCase().includes('connected'),
  );
}

test.describe('MCP tab — In-Memory mode', () => {
  test.beforeEach(async ({ page }) => {
    await gotoMcpTab(page);
  });

  test('list: tools/list returns 11 tools, all editor_-prefixed', async ({ page }) => {
    const tools = await page.evaluate(() => window.__demo_mcp__.getTools());
    expect(tools).toHaveLength(11);
    expect(tools.every((t) => t.name.startsWith('editor_'))).toBe(true);
    // get_* tools must carry the read-only annotation
    const readOnly = tools.filter((t) => t.annotations?.readOnlyHint === true);
    expect(readOnly.length).toBe(5);
  });

  test('happy: editor_insert_content modifies doc and returns isError:false', async ({ page }) => {
    const result = await page.evaluate(async () =>
      window.__demo_mcp__.callTool('editor_insert_content', {
        position: { at: 'doc', offset: -1 },
        content: { format: 'text', value: 'MCP-MARKER' },
      }),
    );
    expect(result.isError).toBe(false);
    expect(typeof result.structuredContent?.from).toBe('number');
    expect(typeof result.structuredContent?.to).toBe('number');
    expect(result.structuredContent!.from).toBeLessThan(result.structuredContent!.to as number);

    // Verify editor DOM was actually modified.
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
    expect(text).toContain('MCP-MARKER');
  });

  test('invalid_payload: missing position → isError + INVALID_PAYLOAD', async ({ page }) => {
    const result = await page.evaluate(async () =>
      window.__demo_mcp__.callTool('editor_insert_content', {
        // no position
        content: { format: 'text', value: 'never inserted' },
      }),
    );
    expect(result.isError).toBe(true);
    expect(result.structuredContent?.code).toBe('INVALID_PAYLOAD');
  });

  test('filter: read-only filter restricts to 5 get_* tools', async ({ page }) => {
    await page.evaluate(async () => {
      await window.__demo_mcp__.setReadOnlyFilter(true);
    });
    await page.waitForFunction(() => window.__demo_mcp__.getTools().length === 5);
    const tools = await page.evaluate(() => window.__demo_mcp__.getTools());
    expect(tools).toHaveLength(5);
    expect(tools.every((t) => t.name.startsWith('editor_get_'))).toBe(true);
  });

  test('concurrency: three rapid insert_content calls preserve order', async ({ page }) => {
    const results = await page.evaluate(async () => {
      const m = window.__demo_mcp__;
      const calls = [
        m.callTool('editor_insert_content', {
          position: { at: 'doc', offset: -1 },
          content: { format: 'text', value: '<A>' },
        }),
        m.callTool('editor_insert_content', {
          position: { at: 'doc', offset: -1 },
          content: { format: 'text', value: '<B>' },
        }),
        m.callTool('editor_insert_content', {
          position: { at: 'doc', offset: -1 },
          content: { format: 'text', value: '<C>' },
        }),
      ];
      return Promise.all(calls);
    });
    expect(results.every((r) => r.isError === false)).toBe(true);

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
    // Order must match call order (A before B before C).
    const aIdx = text.indexOf('<A>');
    const bIdx = text.indexOf('<B>');
    const cIdx = text.indexOf('<C>');
    expect(aIdx).toBeGreaterThanOrEqual(0);
    expect(bIdx).toBeGreaterThan(aIdx);
    expect(cIdx).toBeGreaterThan(bIdx);
  });
});
