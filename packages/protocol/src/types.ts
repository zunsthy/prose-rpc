/** Position addressing primitives. */
export type PositionAt = 'cursor' | 'selection' | 'doc' | 'node';

export type Position =
  | number
  | {
      at: PositionAt;
      offset?: number;
    };

/** Content payload primitives. */
export type ContentFormat = 'text' | 'html' | 'pm-json';

export type Content =
  | { format: 'text'; value: string }
  | { format: 'html'; value: string }
  | { format: 'pm-json'; value: object };

/** Mark spec used by `update_content`. */
export type MarkOp = 'add' | 'remove' | 'toggle';

export interface MarkSpec {
  name: string;
  attrs?: Record<string, unknown>;
  op: MarkOp;
}

export type Direction = 'before' | 'after' | 'both';

export type DeleteType = 'text' | 'mark' | 'node' | 'selection';

export type SelectScope = 'line' | 'node' | 'doc';

export type GetContentScope = 'doc' | 'selection';
