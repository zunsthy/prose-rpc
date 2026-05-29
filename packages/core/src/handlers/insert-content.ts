import type { EditorView } from 'prosemirror-view';
import type { InsertContentPayload, InsertContentData } from '@prose-rpc/protocol';
import { ProseRpcError } from '@prose-rpc/protocol';
import { resolvePosition } from '../position.js';
import { parseContentToSlice } from '../content.js';

export function insertContentHandler(
  view: EditorView,
  payload: InsertContentPayload,
): InsertContentData {
  const pos = resolvePosition(view, payload.position);
  const slice = parseContentToSlice(view.state.schema, payload.content);

  let tr = view.state.tr.replace(pos, pos, slice);
  if (!tr.docChanged) {
    // Slice may have been incompatible at this position
    throw new ProseRpcError('SCHEMA_VIOLATION', 'content is not allowed at this position');
  }
  tr = tr.scrollIntoView();
  const insertedTo = tr.mapping.map(pos);
  view.dispatch(tr);
  return { from: pos, to: insertedTo };
}
