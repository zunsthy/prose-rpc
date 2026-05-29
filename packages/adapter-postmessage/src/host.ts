import type { AnyRequest, AnyResponse, RequestId } from '@prose-rpc/protocol';
import { err } from '@prose-rpc/protocol';
import { ENVELOPE_REQUEST, isResponseEnvelope, type RequestEnvelope } from './envelope.js';

/**
 * Minimal Window-like surface used by createHostBridge. Compatible with
 * both real Window targets and MessagePort.
 */
type WindowLike = {
  postMessage(message: unknown, targetOrigin: string, transfer?: Transferable[]): void;
};
type PortLike = {
  postMessage(message: unknown): void;
  start?: () => void;
  close?: () => void;
  addEventListener(type: 'message', listener: (e: MessageEvent) => void): void;
  removeEventListener(type: 'message', listener: (e: MessageEvent) => void): void;
};

export interface HostBridgeWindowOptions {
  target: WindowLike;
  /** Required for Window targets; '*' is forbidden. */
  origin: string;
  /** Default 5000 ms. */
  timeoutMs?: number;
}

export interface HostBridgePortOptions {
  port: PortLike;
  timeoutMs?: number;
}

export type HostBridgeOptions = HostBridgeWindowOptions | HostBridgePortOptions;

export interface HostBridge {
  send(req: AnyRequest): Promise<AnyResponse>;
  dispose(): void;
}

interface PendingEntry {
  resolve: (response: AnyResponse) => void;
  timer: ReturnType<typeof setTimeout>;
}

const DEFAULT_TIMEOUT_MS = 5000;

function isWindowOptions(o: HostBridgeOptions): o is HostBridgeWindowOptions {
  return (o as HostBridgeWindowOptions).target !== undefined;
}

/**
 * Create a host-side bridge that talks to a remote prose-rpc editor exposed
 * over postMessage / MessageChannel.
 *
 * Behavior:
 *  - `send(req)` returns a Promise that resolves to an AnyResponse (never rejects).
 *  - On timeout, an EXECUTION_FAILED response is resolved.
 *  - Non-envelope or id-mismatched messages are silently ignored.
 *  - `dispose()` removes listeners and resolves any pending requests with
 *    EXECUTION_FAILED ('host bridge disposed').
 */
export function createHostBridge(options: HostBridgeOptions): HostBridge {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const pending = new Map<RequestId, PendingEntry>();

  const onMessage = (event: MessageEvent) => {
    const data: unknown = event.data;
    if (!isResponseEnvelope(data)) return;
    if (isWindowOptions(options)) {
      // Origin already gated by browser? It's not — recipients must verify.
      if (event.origin && event.origin !== options.origin) return;
    }
    const entry = pending.get(data.id);
    if (!entry) return;
    clearTimeout(entry.timer);
    pending.delete(data.id);
    entry.resolve(data.res);
  };

  let disposed = false;

  if (isWindowOptions(options)) {
    if (options.origin === '*' || !options.origin) {
      throw new Error(
        '[adapter-postmessage] createHostBridge: explicit non-wildcard origin is required',
      );
    }
    if (typeof window === 'undefined') {
      throw new Error('[adapter-postmessage] createHostBridge: window is undefined');
    }
    window.addEventListener('message', onMessage);
  } else {
    options.port.addEventListener('message', onMessage);
    options.port.start?.();
  }

  function send(req: AnyRequest): Promise<AnyResponse> {
    if (disposed) {
      return Promise.resolve(err(req.id, 'EXECUTION_FAILED', 'host bridge disposed'));
    }
    return new Promise<AnyResponse>((resolve) => {
      const timer = setTimeout(() => {
        if (pending.delete(req.id)) {
          resolve(err(req.id, 'EXECUTION_FAILED', `request timed out after ${timeoutMs}ms`));
        }
      }, timeoutMs);
      pending.set(req.id, { resolve, timer });

      const envelope: RequestEnvelope = { kind: ENVELOPE_REQUEST, req };
      try {
        if (isWindowOptions(options)) {
          options.target.postMessage(envelope, options.origin);
        } else {
          options.port.postMessage(envelope);
        }
      } catch (e) {
        clearTimeout(timer);
        pending.delete(req.id);
        const msg = e instanceof Error ? e.message : String(e);
        resolve(err(req.id, 'EXECUTION_FAILED', `postMessage failed: ${msg}`));
      }
    });
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    if (isWindowOptions(options)) {
      if (typeof window !== 'undefined') {
        window.removeEventListener('message', onMessage);
      }
    } else {
      options.port.removeEventListener('message', onMessage);
    }
    for (const [id, entry] of pending) {
      clearTimeout(entry.timer);
      entry.resolve(err(id, 'EXECUTION_FAILED', 'host bridge disposed'));
    }
    pending.clear();
  }

  return { send, dispose };
}
