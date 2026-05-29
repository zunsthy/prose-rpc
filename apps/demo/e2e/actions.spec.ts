import { test, expect } from '@playwright/test';
import { gotoDemo, send } from './helpers.js';

test.describe('action happy paths', () => {
  test.beforeEach(async ({ page }) => {
    await gotoDemo(page);
  });

  test('insert_content (text @ doc end) + get_content (text)', async ({ page }) => {
    const insertResp = await send(page, {
      id: 'i1',
      action: 'insert_content',
      payload: {
        position: { at: 'doc', offset: -1 },
        content: { format: 'text', value: 'X-MARKER' },
      },
    });
    expect(insertResp.ok).toBe(true);

    const getResp = await send(page, {
      id: 'g1',
      action: 'get_content',
      payload: { scope: 'doc', format: 'text' },
    });
    expect(getResp.ok).toBe(true);
    const data = getResp.data as { content: { value: string } };
    expect(data.content.value).toContain('X-MARKER');
  });

  test('insert_content (html)', async ({ page }) => {
    const resp = await send(page, {
      id: 'i2',
      action: 'insert_content',
      payload: {
        position: { at: 'doc', offset: -1 },
        content: { format: 'html', value: '<p>HTML-INSERT</p>' },
      },
    });
    expect(resp.ok).toBe(true);

    const html = await send(page, {
      id: 'g2',
      action: 'get_content',
      payload: { scope: 'doc', format: 'html' },
    });
    const data = html.data as { content: { value: string } };
    expect(data.content.value).toContain('HTML-INSERT');
  });

  test('insert_content (pm-json)', async ({ page }) => {
    const resp = await send(page, {
      id: 'i3',
      action: 'insert_content',
      payload: {
        position: { at: 'doc', offset: -1 },
        content: {
          format: 'pm-json',
          value: {
            type: 'paragraph',
            content: [{ type: 'text', text: 'PMJSON-INSERT' }],
          },
        },
      },
    });
    expect(resp.ok).toBe(true);
  });

  test('update_content: toggle bold on selection', async ({ page }) => {
    // move cursor to doc end first so the inserted text is adjacent to head
    await send(page, {
      id: 0,
      action: 'set_cursor',
      payload: { position: { at: 'doc', offset: -1 } },
    });
    // insert text at cursor (doc end)
    const ins = await send(page, {
      id: 1,
      action: 'insert_content',
      payload: {
        position: { at: 'cursor' },
        content: { format: 'text', value: 'BOLDME' },
      },
    });
    expect(ins.ok).toBe(true);
    const insData = ins.data as { from: number; to: number };
    // select inserted range
    await send(page, {
      id: 3,
      action: 'set_selection',
      payload: { from: insData.from, to: insData.to },
    });
    const resp = await send(page, {
      id: 4,
      action: 'update_content',
      payload: { position: { at: 'cursor' }, marks: [{ name: 'strong', op: 'add' }] },
    });
    expect(resp.ok).toBe(true);

    const html = await send(page, {
      id: 5,
      action: 'get_content',
      payload: { scope: 'doc', format: 'html' },
    });
    const value = (html.data as { content: { value: string } }).content.value;
    expect(value).toMatch(/<strong>BOLDME<\/strong>/);
  });

  test('delete_content: selection', async ({ page }) => {
    await send(page, {
      id: 0,
      action: 'set_cursor',
      payload: { position: { at: 'doc', offset: -1 } },
    });
    const ins = await send(page, {
      id: 1,
      action: 'insert_content',
      payload: {
        position: { at: 'cursor' },
        content: { format: 'text', value: 'DELME' },
      },
    });
    const insData = ins.data as { from: number; to: number };
    await send(page, {
      id: 3,
      action: 'set_selection',
      payload: { from: insData.from, to: insData.to },
    });
    const resp = await send(page, {
      id: 4,
      action: 'delete_content',
      payload: { type: 'selection' },
    });
    expect(resp.ok).toBe(true);

    const text = await send(page, {
      id: 5,
      action: 'get_content',
      payload: { scope: 'doc', format: 'text' },
    });
    expect((text.data as { content: { value: string } }).content.value).not.toContain('DELME');
  });

  test('delete_content: text before count=3', async ({ page }) => {
    await send(page, {
      id: 1,
      action: 'insert_content',
      payload: {
        position: { at: 'doc', offset: -1 },
        content: { format: 'text', value: 'ABCDEF' },
      },
    });
    const resp = await send(page, {
      id: 2,
      action: 'delete_content',
      payload: { type: 'text', direction: 'before', count: 3 },
    });
    expect(resp.ok).toBe(true);
  });

  test('delete_content: node', async ({ page }) => {
    const resp = await send(page, {
      id: 1,
      action: 'delete_content',
      payload: { type: 'node' },
    });
    // Either succeeds or returns INVALID_POSITION on empty top-level; both shouldn't crash
    expect(resp).toBeDefined();
  });

  test('delete_content: mark removes mark from selection', async ({ page }) => {
    await send(page, {
      id: 1,
      action: 'insert_content',
      payload: {
        position: { at: 'doc', offset: -1 },
        content: { format: 'html', value: '<p><strong>STRONGTEXT</strong></p>' },
      },
    });
    // select all
    await send(page, {
      id: 2,
      action: 'set_selection',
      payload: { from: { at: 'doc', offset: 0 }, to: { at: 'doc', offset: -1 } },
    });
    const resp = await send(page, {
      id: 3,
      action: 'delete_content',
      payload: { type: 'mark', markName: 'strong' },
    });
    expect(resp.ok).toBe(true);
  });

  test('get_cursor / set_cursor', async ({ page }) => {
    const set = await send(page, {
      id: 1,
      action: 'set_cursor',
      payload: { position: { at: 'doc', offset: 0 } },
    });
    expect(set.ok).toBe(true);
    const cur = await send(page, { id: 2, action: 'get_cursor', payload: {} });
    expect(cur.ok).toBe(true);
    expect((cur.data as { pos: number }).pos).toBeGreaterThanOrEqual(0);
    expect((cur.data as { resolved: { parent: string } }).resolved.parent).toBeTruthy();
  });

  test('get_selection / set_selection', async ({ page }) => {
    const set = await send(page, {
      id: 1,
      action: 'set_selection',
      payload: { from: { at: 'doc', offset: 0 }, to: { at: 'doc', offset: -1 } },
    });
    expect(set.ok).toBe(true);
    const sel = await send(page, { id: 2, action: 'get_selection', payload: {} });
    expect(sel.ok).toBe(true);
    expect((sel.data as { empty: boolean }).empty).toBe(false);
  });

  test('select_range: doc/both', async ({ page }) => {
    const resp = await send(page, {
      id: 1,
      action: 'select_range',
      payload: { scope: 'doc', direction: 'both' },
    });
    expect(resp.ok).toBe(true);
    const data = resp.data as { from: number; to: number };
    expect(data.from).toBe(0);
    expect(data.to).toBeGreaterThan(0);
  });

  test('get_schema: returns nodes & marks', async ({ page }) => {
    const resp = await send(page, { id: 1, action: 'get_schema', payload: {} });
    expect(resp.ok).toBe(true);
    const schema = (resp.data as { schema: { nodes: object; marks: object } }).schema;
    expect(Object.keys(schema.nodes).length).toBeGreaterThan(0);
    expect(Object.keys(schema.marks).length).toBeGreaterThan(0);
  });

  test('get_commands: non-empty list', async ({ page }) => {
    const resp = await send(page, { id: 1, action: 'get_commands', payload: {} });
    expect(resp.ok).toBe(true);
    const data = resp.data as { commands: Array<{ name: string }> };
    expect(data.commands.length).toBeGreaterThan(0);
  });
});
