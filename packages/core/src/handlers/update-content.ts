import type { EditorView } from 'prosemirror-view';
import type { UpdateContentPayload, UpdateContentData } from '@prose-rpc/protocol';
import { ProseRpcError } from '@prose-rpc/protocol';
import { resolvePosition } from '../position.js';

export function updateContentHandler(
  view: EditorView,
  payload: UpdateContentPayload,
): UpdateContentData {
  const { state } = view;
  const { schema } = state;
  const head = resolvePosition(view, payload.position);

  let tr = state.tr;
  let from = head;
  let to = head;

  // Determine target range: prefer current selection if non-empty AND head is within it.
  const sel = state.selection;
  if (!sel.empty && sel.from <= head && head <= sel.to) {
    from = sel.from;
    to = sel.to;
  }

  // Apply marks
  if (payload.marks && payload.marks.length) {
    for (const m of payload.marks) {
      const markType = schema.marks[m.name];
      if (!markType) {
        throw new ProseRpcError('NOT_SUPPORTED', `mark '${m.name}' not found in schema`);
      }
      const attrs = m.attrs ?? null;
      if (from === to) {
        // Toggle stored marks on cursor; for simplicity treat all ops via storedMarks
        // For collapsed selection, marks apply to subsequent typing only.
        // We simulate by storing on tr.
        const mark = markType.create(attrs ?? undefined);
        if (m.op === 'add') tr = tr.addStoredMark(mark);
        else if (m.op === 'remove') tr = tr.removeStoredMark(markType);
        else {
          const cur = state.storedMarks ?? state.selection.$from.marks();
          const has = cur.some((x) => x.type === markType);
          tr = has ? tr.removeStoredMark(markType) : tr.addStoredMark(mark);
        }
      } else {
        if (m.op === 'add') {
          tr = tr.addMark(from, to, markType.create(attrs ?? undefined));
        } else if (m.op === 'remove') {
          tr = tr.removeMark(from, to, markType);
        } else {
          // toggle on range: if every text in range has it -> remove, else add
          let allHave = true;
          state.doc.nodesBetween(from, to, (node) => {
            if (!node.isInline) return;
            if (!markType.isInSet(node.marks)) allHave = false;
          });
          if (allHave) tr = tr.removeMark(from, to, markType);
          else tr = tr.addMark(from, to, markType.create(attrs ?? undefined));
        }
      }
    }
  }

  // Apply node attrs at the resolved position's parent node
  if (payload.attrs) {
    const $head = state.doc.resolve(head);
    const nodePos = $head.before($head.depth);
    const node = state.doc.nodeAt(nodePos);
    if (!node) {
      throw new ProseRpcError('INVALID_POSITION', `no node at ${nodePos}`);
    }
    for (const [k, v] of Object.entries(payload.attrs)) {
      tr = tr.setNodeAttribute(nodePos, k, v);
    }
  }

  view.dispatch(tr);
  return { from, to };
}
