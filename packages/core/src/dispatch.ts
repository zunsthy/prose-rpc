import type { EditorView } from 'prosemirror-view';
import type { AnyResponse, ActionDataMap, ActionPayloadMap, ActionName } from '@prose-rpc/protocol';
import { ProseRpcError, validateRequest, ok, err } from '@prose-rpc/protocol';

import { insertContentHandler } from './handlers/insert-content.js';
import { updateContentHandler } from './handlers/update-content.js';
import { deleteContentHandler } from './handlers/delete-content.js';
import {
  getCursorHandler,
  setCursorHandler,
  getSelectionHandler,
  setSelectionHandler,
  selectRangeHandler,
} from './handlers/cursor.js';
import { getContentHandler } from './handlers/get-content.js';
import { getSchemaHandler, getCommandsHandler } from './handlers/meta.js';

export type ActionHandler<A extends ActionName> = (
  view: EditorView,
  payload: ActionPayloadMap[A],
) => ActionDataMap[A];

type Handlers = { [A in ActionName]: ActionHandler<A> };

const HANDLERS: Handlers = {
  insert_content: insertContentHandler,
  update_content: updateContentHandler,
  delete_content: deleteContentHandler,
  get_cursor: getCursorHandler,
  set_cursor: setCursorHandler,
  get_selection: getSelectionHandler,
  set_selection: setSelectionHandler,
  select_range: selectRangeHandler,
  get_content: getContentHandler,
  get_schema: getSchemaHandler,
  get_commands: getCommandsHandler,
};

/**
 * Core dispatcher: validate → look up handler → execute → wrap response.
 * Always returns a Response (never throws).
 */
export function receiveModelAction(view: EditorView, request: unknown): AnyResponse {
  const fallbackId =
    typeof request === 'object' && request !== null && 'id' in request
      ? ((request as { id: unknown }).id as string | number)
      : 'unknown';

  const result = validateRequest(request);
  if (!result.ok) {
    const id =
      typeof request === 'object' && request !== null && 'id' in request
        ? ((request as { id: string | number }).id ?? fallbackId)
        : fallbackId;
    return err(id, result.error.code, result.error.message, result.error.data);
  }

  const req = result.value;
  const handler = HANDLERS[req.action] as ActionHandler<typeof req.action>;
  try {
    const data = handler(view, req.payload as never);
    return ok(req.id, data) as AnyResponse;
  } catch (e) {
    if (e instanceof ProseRpcError) {
      return err(req.id, e.code, e.message, e.data);
    }
    const message = e instanceof Error ? e.message : String(e);
    return err(req.id, 'EXECUTION_FAILED', message);
  }
}
