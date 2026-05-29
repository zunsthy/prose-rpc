import type { Page } from '@playwright/test';

export interface AnyResponse {
  id: string | number;
  ok: boolean;
  data?: unknown;
  error?: { code: string; message: string; data?: unknown };
}

export async function send(page: Page, request: unknown): Promise<AnyResponse> {
  return page.evaluate((req) => {
    const ctrl = (window as unknown as Record<string, { send: (r: unknown) => AnyResponse }>)[
      '__CONTROL_PROSE_EDITOR__'
    ];
    return ctrl.send(req);
  }, request);
}

export async function gotoDemo(page: Page) {
  await page.goto('/');
  await page.waitForFunction(
    () =>
      typeof (window as unknown as Record<string, unknown>)['__CONTROL_PROSE_EDITOR__'] !==
      'undefined',
  );
}
