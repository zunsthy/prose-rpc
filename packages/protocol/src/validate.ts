import { ProseRpcError } from './errors.js';
import type {
  AnyRequest,
  InsertContentPayload,
  UpdateContentPayload,
  DeleteContentPayload,
  SetCursorPayload,
  SetSelectionPayload,
  SelectRangePayload,
  GetContentPayload,
} from './actions.js';
import { isActionName } from './actions.js';
import type { Position, Content, MarkSpec } from './types.js';

export type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const isString = (v: unknown): v is string => typeof v === 'string';
const isInteger = (v: unknown): v is number => Number.isInteger(v);

function fail(message: string, data?: unknown): never {
  throw new ProseRpcError('INVALID_PAYLOAD', message, data);
}

function validatePosition(value: unknown, path: string): Position {
  if (typeof value === 'number') {
    if (!Number.isInteger(value) || value < 0) fail(`${path} must be non-negative integer`);
    return value;
  }
  if (!isObject(value)) fail(`${path} must be number or object`);
  const at = value.at;
  if (at !== 'cursor' && at !== 'selection' && at !== 'doc' && at !== 'node') {
    fail(`${path}.at must be one of 'cursor'|'selection'|'doc'|'node'`);
  }
  if (value.offset !== undefined && !isInteger(value.offset)) {
    fail(`${path}.offset must be an integer`);
  }
  const out: Position = { at: at as 'cursor' | 'selection' | 'doc' | 'node' };
  if (value.offset !== undefined) (out as { at: string; offset: number }).offset = value.offset;
  return out;
}

function validateContent(value: unknown, path: string): Content {
  if (!isObject(value)) fail(`${path} must be an object`);
  const { format } = value;
  if (format === 'text' || format === 'html') {
    if (!isString(value.value)) fail(`${path}.value must be string when format='${format}'`);
    return { format, value: value.value };
  }
  if (format === 'pm-json') {
    if (!isObject(value.value)) fail(`${path}.value must be object when format='pm-json'`);
    return { format: 'pm-json', value: value.value };
  }
  fail(`${path}.format must be 'text'|'html'|'pm-json'`);
}

function validateMarkSpec(value: unknown, path: string): MarkSpec {
  if (!isObject(value)) fail(`${path} must be an object`);
  if (!isString(value.name)) fail(`${path}.name must be string`);
  if (value.op !== 'add' && value.op !== 'remove' && value.op !== 'toggle') {
    fail(`${path}.op must be 'add'|'remove'|'toggle'`);
  }
  if (value.attrs !== undefined && !isObject(value.attrs)) {
    fail(`${path}.attrs must be object`);
  }
  const out: MarkSpec = { name: value.name, op: value.op };
  if (value.attrs !== undefined) out.attrs = value.attrs as Record<string, unknown>;
  return out;
}

// Per-action payload validators

function vInsert(p: unknown): InsertContentPayload {
  if (!isObject(p)) fail('payload must be object');
  return {
    position: validatePosition(p.position, 'payload.position'),
    content: validateContent(p.content, 'payload.content'),
  };
}

function vUpdate(p: unknown): UpdateContentPayload {
  if (!isObject(p)) fail('payload must be object');
  const out: UpdateContentPayload = {
    position: validatePosition(p.position, 'payload.position'),
  };
  if (p.marks !== undefined) {
    if (!Array.isArray(p.marks)) fail('payload.marks must be array');
    out.marks = p.marks.map((m, i) => validateMarkSpec(m, `payload.marks[${i}]`));
  }
  if (p.attrs !== undefined) {
    if (!isObject(p.attrs)) fail('payload.attrs must be object');
    out.attrs = p.attrs as Record<string, unknown>;
  }
  return out;
}

function vDelete(p: unknown): DeleteContentPayload {
  if (!isObject(p)) fail('payload must be object');
  const t = p.type;
  if (t !== 'text' && t !== 'mark' && t !== 'node' && t !== 'selection') {
    fail(`payload.type must be 'text'|'mark'|'node'|'selection'`);
  }
  const out: DeleteContentPayload = { type: t };
  if (p.direction !== undefined) {
    if (p.direction !== 'before' && p.direction !== 'after' && p.direction !== 'both') {
      fail(`payload.direction must be 'before'|'after'|'both'`);
    }
    out.direction = p.direction;
  }
  if (p.count !== undefined) {
    if (!isInteger(p.count) || p.count < 0) fail(`payload.count must be non-negative integer`);
    out.count = p.count;
  }
  if (t === 'mark') {
    if (!isString(p.markName)) fail(`payload.markName is required when type='mark'`);
    out.markName = p.markName;
  } else if (p.markName !== undefined) {
    if (!isString(p.markName)) fail('payload.markName must be string');
    out.markName = p.markName;
  }
  if (t === 'text') {
    if (out.direction === undefined) fail(`payload.direction is required when type='text'`);
  }
  return out;
}

function vSetCursor(p: unknown): SetCursorPayload {
  if (!isObject(p)) fail('payload must be object');
  return { position: validatePosition(p.position, 'payload.position') };
}

function vSetSelection(p: unknown): SetSelectionPayload {
  if (!isObject(p)) fail('payload must be object');
  return {
    from: validatePosition(p.from, 'payload.from'),
    to: validatePosition(p.to, 'payload.to'),
  };
}

function vSelectRange(p: unknown): SelectRangePayload {
  if (!isObject(p)) fail('payload must be object');
  if (p.scope !== 'line' && p.scope !== 'node' && p.scope !== 'doc') {
    fail(`payload.scope must be 'line'|'node'|'doc'`);
  }
  const out: SelectRangePayload = { scope: p.scope };
  if (p.direction !== undefined) {
    if (p.direction !== 'before' && p.direction !== 'after' && p.direction !== 'both') {
      fail(`payload.direction must be 'before'|'after'|'both'`);
    }
    out.direction = p.direction;
  }
  return out;
}

function vGetContent(p: unknown): GetContentPayload {
  if (!isObject(p)) fail('payload must be object');
  if (p.scope !== 'doc' && p.scope !== 'selection') {
    fail(`payload.scope must be 'doc'|'selection'`);
  }
  if (p.format !== 'text' && p.format !== 'html' && p.format !== 'pm-json') {
    fail(`payload.format must be 'text'|'html'|'pm-json'`);
  }
  return { scope: p.scope, format: p.format };
}

function vEmptyObject(p: unknown): Record<string, never> {
  if (p !== undefined && p !== null && !isObject(p)) fail('payload must be object');
  return {};
}

// Top-level validateRequest

export interface ValidateOptions {
  /**
   * Optional namespace prefix (e.g. `editor_`). When set, the input action name
   * MUST start with the prefix; the prefix is stripped before regular action
   * resolution. An action that does not match the prefix yields UNKNOWN_ACTION.
   */
  prefix?: string;
}

export function validateRequest(
  input: unknown,
  options: ValidateOptions = {},
): Result<AnyRequest, ProseRpcError> {
  try {
    if (!isObject(input)) {
      throw new ProseRpcError('INVALID_PAYLOAD', 'request must be an object');
    }
    if (!('id' in input) || (typeof input.id !== 'string' && typeof input.id !== 'number')) {
      throw new ProseRpcError('INVALID_PAYLOAD', 'request.id must be string or number');
    }
    if (!isString(input.action)) {
      throw new ProseRpcError('INVALID_PAYLOAD', 'request.action must be string');
    }
    const prefix = options.prefix ?? '';
    let actionName = input.action;
    if (prefix) {
      if (!actionName.startsWith(prefix)) {
        throw new ProseRpcError('UNKNOWN_ACTION', `unknown action '${input.action}'`);
      }
      actionName = actionName.slice(prefix.length);
    }
    if (!isActionName(actionName)) {
      throw new ProseRpcError('UNKNOWN_ACTION', `unknown action '${input.action}'`);
    }
    const action = actionName;
    const payload = input.payload;

    let req: AnyRequest;
    switch (action) {
      case 'insert_content':
        req = { id: input.id, action, payload: vInsert(payload) };
        break;
      case 'update_content':
        req = { id: input.id, action, payload: vUpdate(payload) };
        break;
      case 'delete_content':
        req = { id: input.id, action, payload: vDelete(payload) };
        break;
      case 'set_cursor':
        req = { id: input.id, action, payload: vSetCursor(payload) };
        break;
      case 'set_selection':
        req = { id: input.id, action, payload: vSetSelection(payload) };
        break;
      case 'select_range':
        req = { id: input.id, action, payload: vSelectRange(payload) };
        break;
      case 'get_content':
        req = { id: input.id, action, payload: vGetContent(payload) };
        break;
      case 'get_cursor':
      case 'get_selection':
      case 'get_schema':
      case 'get_commands':
        req = { id: input.id, action, payload: vEmptyObject(payload) };
        break;
      default: {
        const _exhaustive: never = action;
        throw new ProseRpcError('UNKNOWN_ACTION', `unknown action '${String(_exhaustive)}'`);
      }
    }
    return { ok: true, value: req };
  } catch (e) {
    if (e instanceof ProseRpcError) return { ok: false, error: e };
    const message = e instanceof Error ? e.message : String(e);
    return { ok: false, error: new ProseRpcError('INVALID_PAYLOAD', message) };
  }
}
