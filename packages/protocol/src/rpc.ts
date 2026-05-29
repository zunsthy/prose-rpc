import type { RpcError } from './errors.js';

export type RequestId = string | number;

export interface BaseRequest<A extends string, P> {
  id: RequestId;
  action: A;
  payload: P;
}

export interface SuccessResponse<D = unknown> {
  id: RequestId;
  ok: true;
  data: D;
}

export interface ErrorResponse {
  id: RequestId;
  ok: false;
  error: RpcError;
}

export type Response<D = unknown> = SuccessResponse<D> | ErrorResponse;
