import type { RequestId, SuccessResponse, ErrorResponse, Response } from './rpc.js';
import type { ErrorCode, RpcError } from './errors.js';

export function ok<D>(id: RequestId, data: D): SuccessResponse<D> {
  return { id, ok: true, data };
}

export function err(
  id: RequestId,
  code: ErrorCode,
  message: string,
  data?: unknown,
): ErrorResponse {
  const error: RpcError = { code, message };
  if (data !== undefined) error.data = data;
  return { id, ok: false, error };
}

export function isSuccess<D>(resp: Response<D>): resp is SuccessResponse<D> {
  return resp.ok === true;
}

export function isError<D>(resp: Response<D>): resp is ErrorResponse {
  return resp.ok === false;
}
