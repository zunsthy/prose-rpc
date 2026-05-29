import type { BaseRequest, SuccessResponse, ErrorResponse } from './rpc.js';
import type {
  Position,
  Content,
  MarkSpec,
  Direction,
  DeleteType,
  SelectScope,
  GetContentScope,
  ContentFormat,
} from './types.js';

// Action payload types

export interface InsertContentPayload {
  position: Position;
  content: Content;
}
export interface InsertContentData {
  from: number;
  to: number;
}

export interface UpdateContentPayload {
  position: Position;
  marks?: MarkSpec[];
  attrs?: Record<string, unknown>;
}
export interface UpdateContentData {
  from: number;
  to: number;
}

export interface DeleteContentPayload {
  type: DeleteType;
  direction?: Direction;
  count?: number;
  /** required when type === 'mark' */
  markName?: string;
}
export interface DeleteContentData {
  from: number;
  to: number;
}

export type GetCursorPayload = Record<string, never>;
export interface GetCursorData {
  pos: number;
  resolved: { parent: string; offset: number };
}

export interface SetCursorPayload {
  position: Position;
}
export interface SetCursorData {
  pos: number;
}

export type GetSelectionPayload = Record<string, never>;
export interface GetSelectionData {
  from: number;
  to: number;
  empty: boolean;
}

export interface SetSelectionPayload {
  from: Position;
  to: Position;
}
export interface SetSelectionData {
  from: number;
  to: number;
}

export interface SelectRangePayload {
  scope: SelectScope;
  direction?: Direction;
}
export interface SelectRangeData {
  from: number;
  to: number;
}

export interface GetContentPayload {
  scope: GetContentScope;
  format: ContentFormat;
}
export interface GetContentData {
  content: Content;
}

export type GetSchemaPayload = Record<string, never>;
export interface GetSchemaData {
  schema: object;
}

export type GetCommandsPayload = Record<string, never>;
export interface GetCommandsData {
  commands: Array<{ name: string; description?: string }>;
}

// Discriminated unions

export type InsertContentRequest = BaseRequest<'insert_content', InsertContentPayload>;
export type UpdateContentRequest = BaseRequest<'update_content', UpdateContentPayload>;
export type DeleteContentRequest = BaseRequest<'delete_content', DeleteContentPayload>;
export type GetCursorRequest = BaseRequest<'get_cursor', GetCursorPayload>;
export type SetCursorRequest = BaseRequest<'set_cursor', SetCursorPayload>;
export type GetSelectionRequest = BaseRequest<'get_selection', GetSelectionPayload>;
export type SetSelectionRequest = BaseRequest<'set_selection', SetSelectionPayload>;
export type SelectRangeRequest = BaseRequest<'select_range', SelectRangePayload>;
export type GetContentRequest = BaseRequest<'get_content', GetContentPayload>;
export type GetSchemaRequest = BaseRequest<'get_schema', GetSchemaPayload>;
export type GetCommandsRequest = BaseRequest<'get_commands', GetCommandsPayload>;

export type AnyRequest =
  | InsertContentRequest
  | UpdateContentRequest
  | DeleteContentRequest
  | GetCursorRequest
  | SetCursorRequest
  | GetSelectionRequest
  | SetSelectionRequest
  | SelectRangeRequest
  | GetContentRequest
  | GetSchemaRequest
  | GetCommandsRequest;

/** Map action name → data type */
export interface ActionDataMap {
  insert_content: InsertContentData;
  update_content: UpdateContentData;
  delete_content: DeleteContentData;
  get_cursor: GetCursorData;
  set_cursor: SetCursorData;
  get_selection: GetSelectionData;
  set_selection: SetSelectionData;
  select_range: SelectRangeData;
  get_content: GetContentData;
  get_schema: GetSchemaData;
  get_commands: GetCommandsData;
}

/** Map action name → payload type */
export interface ActionPayloadMap {
  insert_content: InsertContentPayload;
  update_content: UpdateContentPayload;
  delete_content: DeleteContentPayload;
  get_cursor: GetCursorPayload;
  set_cursor: SetCursorPayload;
  get_selection: GetSelectionPayload;
  set_selection: SetSelectionPayload;
  select_range: SelectRangePayload;
  get_content: GetContentPayload;
  get_schema: GetSchemaPayload;
  get_commands: GetCommandsPayload;
}

export type AnyResponse = SuccessResponse<ActionDataMap[ActionName]> | ErrorResponse;

export const ACTION_NAMES = [
  'insert_content',
  'update_content',
  'delete_content',
  'get_cursor',
  'set_cursor',
  'get_selection',
  'set_selection',
  'select_range',
  'get_content',
  'get_schema',
  'get_commands',
] as const satisfies readonly AnyRequest['action'][];

export type ActionName = (typeof ACTION_NAMES)[number];

export function isActionName(value: unknown): value is ActionName {
  return typeof value === 'string' && (ACTION_NAMES as readonly string[]).includes(value);
}
