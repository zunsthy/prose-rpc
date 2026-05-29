import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';

interface ToolResult {
  tool_call_id: string;
  content: string;
  response: { ok: boolean; error?: { code: string; message: string }; data?: unknown };
}

async function gotoToolsTab(page: Page) {
  await page.goto('/');
  await page.waitForFunction(
    () => typeof (window as unknown as Record<string, unknown>).__demo_tools__ !== 'undefined',
  );
}

test.describe('Tools tab', () => {
  test.beforeEach(async ({ page }) => {
    await gotoToolsTab(page);
  });

  test('insert_content tool call modifies doc and returns ok', async ({ page }) => {
    const result = (await page.evaluate(() => {
      const t = (
        window as unknown as Record<string, { dispatchToolCall: (call: unknown) => unknown }>
      ).__demo_tools__;
      return t.dispatchToolCall({
        id: 'tool-it1',
        name: 'insert_content',
        arguments: JSON.stringify({
          position: { at: 'doc', offset: -1 },
          content: { format: 'text', value: 'TOOLS-MARKER' },
        }),
      });
    })) as ToolResult;

    expect(result.response.ok).toBe(true);
    expect(result.tool_call_id).toBe('tool-it1');

    const text = await page.evaluate(() => {
      const ctrl = (
        window as unknown as Record<
          string,
          { send: (r: unknown) => { data: { content: { value: string } } } }
        >
      )['__CONTROL_PROSE_EDITOR__'];
      return ctrl.send({
        id: 'verify',
        action: 'get_content',
        payload: { scope: 'doc', format: 'text' },
      }).data.content.value;
    });
    expect(text).toContain('TOOLS-MARKER');
  });

  test('unknown tool name → UNKNOWN_ACTION', async ({ page }) => {
    const result = (await page.evaluate(() => {
      const t = (
        window as unknown as Record<string, { dispatchToolCall: (call: unknown) => unknown }>
      ).__demo_tools__;
      return t.dispatchToolCall({ id: 't2', name: 'no_such', arguments: '{}' });
    })) as ToolResult;
    expect(result.response.ok).toBe(false);
    expect(result.response.error?.code).toBe('UNKNOWN_ACTION');
  });

  test('non-JSON arguments → INVALID_PAYLOAD', async ({ page }) => {
    const result = (await page.evaluate(() => {
      const t = (
        window as unknown as Record<string, { dispatchToolCall: (call: unknown) => unknown }>
      ).__demo_tools__;
      return t.dispatchToolCall({ id: 't3', name: 'insert_content', arguments: '{not json' });
    })) as ToolResult;
    expect(result.response.ok).toBe(false);
    expect(result.response.error?.code).toBe('INVALID_PAYLOAD');
  });

  test('toolDescriptors openai format yields 11 function entries', async ({ page }) => {
    const list = (await page.evaluate(() => {
      const t = (window as unknown as Record<string, { toolDescriptors: (f: string) => unknown[] }>)
        .__demo_tools__;
      return t.toolDescriptors('openai');
    })) as Array<{ type: string; function: { name: string } }>;
    expect(list).toHaveLength(11);
    expect(list.every((d) => d.type === 'function')).toBe(true);
    expect(list.map((d) => d.function.name)).toContain('insert_content');
  });
});
