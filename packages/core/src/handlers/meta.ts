import type { EditorView } from 'prosemirror-view';
import type { GetSchemaData, GetCommandsData } from '@prose-rpc/protocol';
import { introspectSchema } from '../introspect.js';
import { getPluginState } from '../plugin.js';

const DEFAULT_COMMANDS: Array<{ name: string; description?: string }> = [
  { name: 'undo', description: 'Undo the last change' },
  { name: 'redo', description: 'Redo the previously undone change' },
  { name: 'selectAll', description: 'Select all content' },
  { name: 'toggleBold', description: 'Toggle bold mark on selection' },
  { name: 'toggleItalic', description: 'Toggle italic mark on selection' },
  { name: 'splitBlock', description: 'Split current block' },
  { name: 'joinBackward', description: 'Join with the previous block' },
  { name: 'deleteSelection', description: 'Delete current selection' },
];

export function getSchemaHandler(view: EditorView): GetSchemaData {
  return { schema: introspectSchema(view.state.schema) };
}

export function getCommandsHandler(view: EditorView): GetCommandsData {
  const pluginState = getPluginState(view.state);
  const commands = pluginState?.options.commands ?? DEFAULT_COMMANDS;
  return { commands };
}
