import type { EditorView } from 'prosemirror-view';
import { ACTION_NAMES, PROTOCOL_VERSION } from '@prose-rpc/protocol';
import type { ActionName, AnyResponse } from '@prose-rpc/protocol';
import { receiveModelAction } from '@prose-rpc/core';

export interface GlobalController {
  send(request: unknown): AnyResponse;
  listActions(): readonly ActionName[];
  version: string;
}

export interface ConnectOptions {
  /** Global key to mount on. Default: '__CONTROL_PROSE_EDITOR__'. */
  name?: string;
}

const DEFAULT_NAME = '__CONTROL_PROSE_EDITOR__';

/**
 * Mount a global controller on `window[name]` for debugging / driving.
 * Returns an unmount function.
 */
export function connectEditorToController(
  view: EditorView,
  options: ConnectOptions = {},
): () => void {
  const name = options.name ?? DEFAULT_NAME;

  if (typeof window === 'undefined') {
    console.warn('[prose-rpc] window is undefined; connectEditorToController is a no-op');
    return () => {};
  }

  const controller: GlobalController = {
    send: (request: unknown) => receiveModelAction(view, request),
    listActions: () => ACTION_NAMES,
    version: PROTOCOL_VERSION,
  };

  (window as unknown as Record<string, unknown>)[name] = controller;

  return () => {
    if (typeof window !== 'undefined') {
      delete (window as unknown as Record<string, unknown>)[name];
    }
  };
}
