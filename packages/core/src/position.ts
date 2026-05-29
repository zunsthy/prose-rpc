import type { EditorView } from 'prosemirror-view';
import type { Position } from '@prose-rpc/protocol';
import { ProseRpcError } from '@prose-rpc/protocol';

export interface ResolvePositionOptions {
  /** When `at: 'node'`, choose 'start' or 'end' as the boundary (default: 'start'). */
  nodeBoundary?: 'start' | 'end';
}

/**
 * Resolve a Position into a numeric document position.
 * Throws ProseRpcError(INVALID_POSITION) when out of range or unsupported.
 */
export function resolvePosition(
  view: EditorView,
  pos: Position,
  options: ResolvePositionOptions = {},
): number {
  const { state } = view;
  const docSize = state.doc.content.size;

  if (typeof pos === 'number') {
    if (!Number.isInteger(pos) || pos < 0 || pos > docSize) {
      throw new ProseRpcError('INVALID_POSITION', `position ${pos} out of range [0, ${docSize}]`);
    }
    return clampToValidTextPos(view, pos);
  }

  const offset = pos.offset ?? 0;

  switch (pos.at) {
    case 'cursor': {
      const head = state.selection.head;
      const target = head + offset;
      if (target < 0 || target > docSize) {
        throw new ProseRpcError(
          'INVALID_POSITION',
          `cursor+offset(${target}) out of range [0, ${docSize}]`,
        );
      }
      return clampToValidTextPos(view, target);
    }
    case 'doc': {
      const target = offset >= 0 ? offset : docSize + offset;
      if (target < 0 || target > docSize) {
        throw new ProseRpcError(
          'INVALID_POSITION',
          `doc offset ${offset} resolves to ${target}, out of range`,
        );
      }
      return clampToValidTextPos(view, target);
    }
    case 'node': {
      const $from = state.selection.$from;
      const boundary = options.nodeBoundary ?? 'start';
      let target: number;
      try {
        target = boundary === 'end' ? $from.after() : $from.before();
      } catch {
        // Top-level: fall back to doc bounds
        target = boundary === 'end' ? docSize : 0;
      }
      target += offset;
      if (target < 0 || target > docSize) {
        throw new ProseRpcError('INVALID_POSITION', `node boundary+offset(${target}) out of range`);
      }
      return clampToValidTextPos(view, target);
    }
    case 'selection': {
      throw new ProseRpcError(
        'INVALID_POSITION',
        `'selection' at-keyword is not resolvable as single point; use action-specific handling`,
      );
    }
    default: {
      const _exhaustive: never = pos.at;
      throw new ProseRpcError('INVALID_POSITION', `unknown at: '${String(_exhaustive)}'`);
    }
  }
}

/**
 * Best-effort fallback: if the position lands inside an atom node or non-text region,
 * snap to the nearest valid textblock boundary. Records a console warning.
 */
function clampToValidTextPos(view: EditorView, pos: number): number {
  const { doc } = view.state;
  try {
    const $pos = doc.resolve(pos);
    // If we're inside an atom, snap to before/after of that atom
    const parent = $pos.parent;
    if (parent.isAtom) {
      const before = $pos.before();
      console.warn(`[prose-rpc] position ${pos} inside atom; snapping to ${before}`);
      return before;
    }
    return pos;
  } catch {
    return pos;
  }
}
