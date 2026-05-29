import { test, expect } from '@playwright/test';
import { gotoDemo, send } from './helpers.js';

test.describe('edge cases', () => {
  test.beforeEach(async ({ page }) => {
    await gotoDemo(page);
  });

  test('out-of-range numeric pos -> INVALID_POSITION', async ({ page }) => {
    const resp = await send(page, {
      id: 1,
      action: 'set_cursor',
      payload: { position: 999999 },
    });
    expect(resp.ok).toBe(false);
    expect(resp.error?.code).toBe('INVALID_POSITION');
  });

  test('html that doesn’t conform yields successful empty insert or SCHEMA_VIOLATION', async ({
    page,
  }) => {
    // We use an empty/garbage html — DOMParser tolerates most; if an empty slice would not
    // change the doc, we expect SCHEMA_VIOLATION as designed.
    const resp = await send(page, {
      id: 1,
      action: 'insert_content',
      payload: {
        position: { at: 'cursor' },
        content: { format: 'html', value: '' },
      },
    });
    expect(resp.ok).toBe(false);
    expect(['SCHEMA_VIOLATION', 'EXECUTION_FAILED']).toContain(resp.error?.code);
  });

  test('get_cursor on empty doc does not throw', async ({ page }) => {
    // Select all + delete to empty the doc as much as possible
    await send(page, {
      id: 1,
      action: 'set_selection',
      payload: { from: { at: 'doc', offset: 0 }, to: { at: 'doc', offset: -1 } },
    });
    await send(page, { id: 2, action: 'delete_content', payload: { type: 'selection' } });
    const resp = await send(page, { id: 3, action: 'get_cursor', payload: {} });
    expect(resp.ok).toBe(true);
  });
});
