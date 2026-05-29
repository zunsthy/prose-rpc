import type { AnyRequest, AnyResponse, RequestId } from '@prose-rpc/protocol';

export const ENVELOPE_REQUEST = 'prose-rpc/req' as const;
export const ENVELOPE_RESPONSE = 'prose-rpc/res' as const;

export type EnvelopeKind = typeof ENVELOPE_REQUEST | typeof ENVELOPE_RESPONSE;

export interface RequestEnvelope {
  kind: typeof ENVELOPE_REQUEST;
  req: AnyRequest;
}

export interface ResponseEnvelope {
  kind: typeof ENVELOPE_RESPONSE;
  id: RequestId;
  res: AnyResponse;
}

export type Envelope = RequestEnvelope | ResponseEnvelope;

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export function isEnvelope(value: unknown): value is Envelope {
  if (!isObject(value)) return false;
  if (value.kind === ENVELOPE_REQUEST) {
    return isObject(value.req);
  }
  if (value.kind === ENVELOPE_RESPONSE) {
    return isObject(value.res) && (typeof value.id === 'string' || typeof value.id === 'number');
  }
  return false;
}

export function isRequestEnvelope(value: unknown): value is RequestEnvelope {
  return isEnvelope(value) && value.kind === ENVELOPE_REQUEST;
}

export function isResponseEnvelope(value: unknown): value is ResponseEnvelope {
  return isEnvelope(value) && value.kind === ENVELOPE_RESPONSE;
}
