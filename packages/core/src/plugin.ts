import { Plugin, PluginKey } from 'prosemirror-state';
import type { EditorState } from 'prosemirror-state';
import type { AnyResponse } from '@prose-rpc/protocol';

export interface ControlPluginOptions {
  /** Optional whitelist of command names to expose via `get_commands`. */
  commands?: Array<{ name: string; description?: string }>;
}

export interface ControlPluginState {
  lastResponse: AnyResponse | null;
  options: ControlPluginOptions;
}

export const controlPluginKey = new PluginKey<ControlPluginState>('prose-rpc/control');

export function controlPlugin(options: ControlPluginOptions = {}): Plugin<ControlPluginState> {
  return new Plugin<ControlPluginState>({
    key: controlPluginKey,
    state: {
      init: () => ({ lastResponse: null, options }),
      apply(tr, value) {
        const meta = tr.getMeta(controlPluginKey) as Partial<ControlPluginState> | undefined;
        if (!meta) return value;
        return { ...value, ...meta };
      },
    },
  });
}

export function getPluginState(state: EditorState): ControlPluginState | null {
  return controlPluginKey.getState(state) ?? null;
}
