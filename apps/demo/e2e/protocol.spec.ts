import { test, expect } from '@playwright/test';
import { gotoDemo, send } from './helpers.js';

test.describe('protocol smoke', () => {
  test.beforeEach(async ({ page }) => {
    await gotoDemo(page);
  });

  test('unknown action -> UNKNOWN_ACTION', async ({ page }) => {
    const resp = await send(page, { id: 1, action: 'no_such_action', payload: {} });
    expect(resp.ok).toBe(false);
    expect(resp.error?.code).toBe('UNKNOWN_ACTION');
  });

  test('missing payload field -> INVALID_PAYLOAD', async ({ page }) => {
    const resp = await send(page, { id: 2, action: 'insert_content', payload: {} });
    expect(resp.ok).toBe(false);
    expect(resp.error?.code).toBe('INVALID_PAYLOAD');
  });

  test('listActions returns 11 actions', async ({ page }) => {
    const list = await page.evaluate(() => {
      const ctrl = (window as unknown as Record<string, { listActions: () => string[] }>)[
        '__CONTROL_PROSE_EDITOR__'
      ];
      return ctrl.listActions();
    });
    expect(list).toHaveLength(11);
  });
});
