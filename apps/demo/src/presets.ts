export interface Preset {
  label: string;
  request: object;
}

export const PRESETS: Preset[] = [
  {
    label: 'insert_content (text @ cursor)',
    request: {
      id: 1,
      action: 'insert_content',
      payload: {
        position: { at: 'cursor' },
        content: { format: 'text', value: 'Hello from AI ' },
      },
    },
  },
  {
    label: 'insert_content (html @ doc end)',
    request: {
      id: 2,
      action: 'insert_content',
      payload: {
        position: { at: 'doc', offset: -1 },
        content: { format: 'html', value: '<p>Inserted <strong>bold</strong> paragraph.</p>' },
      },
    },
  },
  {
    label: 'update_content (toggle bold on selection)',
    request: {
      id: 3,
      action: 'update_content',
      payload: {
        position: { at: 'cursor' },
        marks: [{ name: 'strong', op: 'toggle' }],
      },
    },
  },
  {
    label: 'delete_content (selection)',
    request: { id: 4, action: 'delete_content', payload: { type: 'selection' } },
  },
  {
    label: 'delete_content (text before, count=1)',
    request: {
      id: 5,
      action: 'delete_content',
      payload: { type: 'text', direction: 'before', count: 1 },
    },
  },
  {
    label: 'get_cursor',
    request: { id: 6, action: 'get_cursor', payload: {} },
  },
  {
    label: 'set_cursor (doc end)',
    request: {
      id: 7,
      action: 'set_cursor',
      payload: { position: { at: 'doc', offset: -1 } },
    },
  },
  {
    label: 'get_selection',
    request: { id: 8, action: 'get_selection', payload: {} },
  },
  {
    label: 'set_selection (whole doc)',
    request: {
      id: 9,
      action: 'set_selection',
      payload: { from: { at: 'doc', offset: 0 }, to: { at: 'doc', offset: -1 } },
    },
  },
  {
    label: 'select_range (line both)',
    request: {
      id: 10,
      action: 'select_range',
      payload: { scope: 'line', direction: 'both' },
    },
  },
  {
    label: 'get_content (doc as text)',
    request: { id: 11, action: 'get_content', payload: { scope: 'doc', format: 'text' } },
  },
  {
    label: 'get_content (doc as html)',
    request: { id: 12, action: 'get_content', payload: { scope: 'doc', format: 'html' } },
  },
  {
    label: 'get_schema',
    request: { id: 13, action: 'get_schema', payload: {} },
  },
  {
    label: 'get_commands',
    request: { id: 14, action: 'get_commands', payload: {} },
  },
];
