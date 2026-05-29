/**
 * Error code enumeration for prose-rpc protocol.
 * Codes are append-only across minor versions.
 */
export const ERROR_CODES = [
  'UNKNOWN_ACTION',
  'INVALID_PAYLOAD',
  'INVALID_POSITION',
  'SCHEMA_VIOLATION',
  'EXECUTION_FAILED',
  'NOT_SUPPORTED',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export interface RpcError {
  code: ErrorCode;
  message: string;
  data?: unknown;
}

/** Custom Error subclass that carries an ErrorCode. */
export class ProseRpcError extends Error {
  readonly code: ErrorCode;
  readonly data?: unknown;

  constructor(code: ErrorCode, message: string, data?: unknown) {
    super(message);
    this.name = 'ProseRpcError';
    this.code = code;
    this.data = data;
  }

  toRpcError(): RpcError {
    const out: RpcError = { code: this.code, message: this.message };
    if (this.data !== undefined) out.data = this.data;
    return out;
  }
}

export function isErrorCode(value: unknown): value is ErrorCode {
  return typeof value === 'string' && (ERROR_CODES as readonly string[]).includes(value);
}
