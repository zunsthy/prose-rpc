import { TextSelection } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import type {
  GetCursorData,
  SetCursorPayload,
  SetCursorData,
  GetSelectionData,
  SetSelectionPayload,
  SetSelectionData,
  SelectRangePayload,
  SelectRangeData,
} from '@prose-rpc/protocol';
import { ProseRpcError } from '@prose-rpc/protocol';
import { resolvePosition } from '../position.js';

export function getCursorHandler(view: EditorView): GetCursorData {
  const { state } = view;
  const head = state.selection.head;
  const $head = state.doc.resolve(head);
  return {
    pos: head,
    resolved: { parent: $head.parent.type.name, offset: $head.parentOffset },
  };
}

export function setCursorHandler(view: EditorView, payload: SetCursorPayload): SetCursorData {
  const pos = resolvePosition(view, payload.position);
  const { state } = view;
  let sel: TextSelection;
  try {
    sel = TextSelection.create(state.doc, pos);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    throw new ProseRpcError('INVALID_POSITION', `cannot place cursor at ${pos}: ${msg}`);
  }
  view.dispatch(state.tr.setSelection(sel).scrollIntoView());
  return { pos };
}

export function getSelectionHandler(view: EditorView): GetSelectionData {
  const sel = view.state.selection;
  return { from: sel.from, to: sel.to, empty: sel.empty };
}

export function setSelectionHandler(
  view: EditorView,
  payload: SetSelectionPayload,
): SetSelectionData {
  const from = resolvePosition(view, payload.from);
  const to = resolvePosition(view, payload.to);
  const { state } = view;
  let sel: TextSelection;
  try {
    sel = TextSelection.create(state.doc, from, to);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    throw new ProseRpcError('INVALID_POSITION', `invalid selection [${from}, ${to}]: ${msg}`);
  }
  view.dispatch(state.tr.setSelection(sel));
  return { from, to };
}

export function selectRangeHandler(view: EditorView, payload: SelectRangePayload): SelectRangeData {
  const { state } = view;
  const $from = state.selection.$from;
  const dir = payload.direction ?? 'both';
  let from: number;
  let to: number;

  switch (payload.scope) {
    case 'doc': {
      if (dir === 'before') {
        from = 0;
        to = state.selection.head;
      } else if (dir === 'after') {
        from = state.selection.head;
        to = state.doc.content.size;
      } else {
        from = 0;
        to = state.doc.content.size;
      }
      break;
    }
    case 'line': {
      const start = $from.start($from.depth);
      const end = $from.end($from.depth);
      if (dir === 'before') {
        from = start;
        to = state.selection.head;
      } else if (dir === 'after') {
        from = state.selection.head;
        to = end;
      } else {
        from = start;
        to = end;
      }
      break;
    }
    case 'node': {
      try {
        const before = $from.before();
        const after = $from.after();
        if (dir === 'before') {
          from = before;
          to = state.selection.head;
        } else if (dir === 'after') {
          from = state.selection.head;
          to = after;
        } else {
          from = before;
          to = after;
        }
      } catch {
        throw new ProseRpcError('INVALID_POSITION', 'no enclosing node');
      }
      break;
    }
    default: {
      const _exhaustive: never = payload.scope;
      throw new ProseRpcError('INVALID_PAYLOAD', `unknown scope: ${String(_exhaustive)}`);
    }
  }

  let sel;
  try {
    sel = TextSelection.create(state.doc, from, to);
  } catch {
    // Fall back to clamped TextSelection.near
    const near = TextSelection.near(state.doc.resolve(Math.min(from, to)));
    sel = near;
    from = near.from;
    to = near.to;
  }
  view.dispatch(state.tr.setSelection(sel));
  return { from, to };
}
