import type { EditorView } from 'prosemirror-view';
import type { DeleteContentPayload, DeleteContentData } from '@prose-rpc/protocol';
import { ProseRpcError } from '@prose-rpc/protocol';

export function deleteContentHandler(
  view: EditorView,
  payload: DeleteContentPayload,
): DeleteContentData {
  const { state } = view;
  const { schema } = state;
  let tr = state.tr;
  let from: number;
  let to: number;

  switch (payload.type) {
    case 'text': {
      const head = state.selection.head;
      const count = payload.count ?? 1;
      if (payload.direction === 'before') {
        from = Math.max(0, head - count);
        to = head;
      } else if (payload.direction === 'after') {
        from = head;
        to = Math.min(state.doc.content.size, head + count);
      } else {
        // 'both' is unusual for text delete; treat as delete N around cursor
        from = Math.max(0, head - count);
        to = Math.min(state.doc.content.size, head + count);
      }
      tr = tr.delete(from, to);
      break;
    }
    case 'mark': {
      if (!payload.markName) {
        throw new ProseRpcError('INVALID_PAYLOAD', `markName is required for type='mark'`);
      }
      const markType = schema.marks[payload.markName];
      if (!markType) {
        throw new ProseRpcError('NOT_SUPPORTED', `mark '${payload.markName}' not in schema`);
      }
      const sel = state.selection;
      from = sel.from;
      to = sel.to;
      if (from === to) {
        // collapsed cursor: clear stored mark
        tr = tr.removeStoredMark(markType);
      } else {
        tr = tr.removeMark(from, to, markType);
      }
      break;
    }
    case 'node': {
      const $from = state.selection.$from;
      try {
        from = $from.before();
        to = $from.after();
      } catch {
        throw new ProseRpcError('INVALID_POSITION', 'no node to delete at cursor');
      }
      tr = tr.delete(from, to);
      break;
    }
    case 'selection': {
      const sel = state.selection;
      if (sel.empty) {
        throw new ProseRpcError('INVALID_POSITION', 'selection is empty');
      }
      from = sel.from;
      to = sel.to;
      tr = tr.deleteSelection();
      break;
    }
    default: {
      const _exhaustive: never = payload.type;
      throw new ProseRpcError('INVALID_PAYLOAD', `unknown delete type: ${String(_exhaustive)}`);
    }
  }

  view.dispatch(tr);
  return { from, to };
}
