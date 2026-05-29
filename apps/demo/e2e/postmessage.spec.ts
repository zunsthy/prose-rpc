import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';

interface AnyResponse {
  id: string | number;
  ok: boolean;
  data?: unknown;
  error?: { code: string; message: string };
}

async function gotoWithEmbed(page: Page) {
  await page.goto('/');
  // Wait for the host bridge hooks AND for the embed iframe to mount its expose handler.
  await page.waitForFunction(
    () => typeof (window as unknown as Record<string, unknown>).__demo_pm__ !== 'undefined',
  );
  // Wait for iframe content to be ready (embed marks itself ready).
  await page.waitForFunction(() => {
    const iframe = document.querySelector<HTMLIFrameElement>('#embed-frame');
    const w = iframe?.contentWindow as unknown as { __embed_ready__?: boolean } | null;
    return Boolean(w && w.__embed_ready__);
  });
}

test.describe('PostMessage tab', () => {
  test.beforeEach(async ({ page }) => {
    await gotoWithEmbed(page);
  });

  test('cross-iframe insert_content modifies the embedded doc', async ({ page }) => {
    const resp = (await page.evaluate(async () => {
      const pm = (window as unknown as Record<string, { send: (r: unknown) => Promise<unknown> }>)
        .__demo_pm__;
      return pm.send({
        id: 'pm-i1',
        action: 'insert_content',
        payload: {
          position: { at: 'doc', offset: -1 },
          content: { format: 'text', value: 'PM-MARKER' },
        },
      });
    })) as AnyResponse;
    expect(resp.ok).toBe(true);

    // Verify by issuing a get_content over the same bridge.
    const got = (await page.evaluate(async () => {
      const pm = (window as unknown as Record<string, { send: (r: unknown) => Promise<unknown> }>)
        .__demo_pm__;
      return pm.send({
        id: 'pm-g1',
        action: 'get_content',
        payload: { scope: 'doc', format: 'text' },
      });
    })) as AnyResponse;
    expect(got.ok).toBe(true);
    const text = (got.data as { content: { value: string } }).content.value;
    expect(text).toContain('PM-MARKER');
  });

  test('cross-iframe get_content returns expected text', async ({ page }) => {
    const resp = (await page.evaluate(async () => {
      const pm = (window as unknown as Record<string, { send: (r: unknown) => Promise<unknown> }>)
        .__demo_pm__;
      return pm.send({
        id: 'pm-g2',
        action: 'get_content',
        payload: { scope: 'doc', format: 'text' },
      });
    })) as AnyResponse;
    expect(resp.ok).toBe(true);
    expect(typeof (resp.data as { content: { value: string } }).content.value).toBe('string');
  });

  test('bad origin → response is EXECUTION_FAILED (timeout)', async ({ page }) => {
    test.setTimeout(15000);
    const resp = (await page.evaluate(async () => {
      const pm = (
        window as unknown as Record<string, { sendBadOrigin: (r: unknown) => Promise<unknown> }>
      ).__demo_pm__;
      return pm.sendBadOrigin({
        id: 'pm-bad',
        action: 'get_content',
        payload: { scope: 'doc', format: 'text' },
      });
    })) as AnyResponse;
    expect(resp.ok).toBe(false);
    expect(resp.error?.code).toBe('EXECUTION_FAILED');
  });
});
