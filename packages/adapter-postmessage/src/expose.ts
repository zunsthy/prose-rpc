import type { AnyResponse, RequestId } from '@prose-rpc/protocol';
import { err } from '@prose-rpc/protocol';
import { ENVELOPE_RESPONSE, isRequestEnvelope, type ResponseEnvelope } from './envelope.js';

const DEFAULT_CONTROLLER_NAME = '__CONTROL_PROSE_EDITOR__';

interface ControllerLike {
  send(request: unknown): AnyResponse;
}

type PortLike = {
  postMessage(message: unknown): void;
  start?: () => void;
  addEventListener(type: 'message', listener: (e: MessageEvent) => void): void;
  removeEventListener(type: 'message', listener: (e: MessageEvent) => void): void;
};

export interface ExposeWindowOptions {
  /** Allowed sender origins. '*' is forbidden. */
  allowOrigins: string[];
  /** Optional override for the global controller key. */
  controllerName?: string;
}

export interface ExposePortOptions {
  port: PortLike;
  controllerName?: string;
}

export type ExposeOptions = ExposeWindowOptions | ExposePortOptions;

function isPortOptions(o: ExposeOptions): o is ExposePortOptions {
  return (o as ExposePortOptions).port !== undefined;
}

function getController(name: string): ControllerLike | null {
  if (typeof window === 'undefined') return null;
  const ctrl = (window as unknown as Record<string, unknown>)[name];
  if (ctrl && typeof ctrl === 'object' && typeof (ctrl as ControllerLike).send === 'function') {
    return ctrl as ControllerLike;
  }
  return null;
}

/**
 * Expose the locally-mounted prose-rpc controller (default key
 * `__CONTROL_PROSE_EDITOR__`, set up by `connectEditorToController`) over a
 * postMessage / MessageChannel transport.
 *
 * Returns a dispose function that removes listeners.
 */
export function exposeOverPostMessage(options: ExposeOptions): () => void {
  const controllerName = options.controllerName ?? DEFAULT_CONTROLLER_NAME;
  let warnedNoController = false;
  let warnedRejectedOrigin = false;

  const handle = (event: MessageEvent): void => {
    const data: unknown = event.data;
    if (!isRequestEnvelope(data)) return;

    // Origin gate (Window mode only).
    if (!isPortOptions(options)) {
      const allow = options.allowOrigins;
      if (!allow || allow.length === 0 || allow.includes('*')) {
        // Configuration error — never auto-allow.
        if (!warnedRejectedOrigin) {
          console.warn(
            '[adapter-postmessage] exposeOverPostMessage: allowOrigins must be a non-empty list and cannot include "*"',
          );
          warnedRejectedOrigin = true;
        }
        return;
      }
      if (!allow.includes(event.origin)) {
        if (!warnedRejectedOrigin) {
          console.warn(
            `[adapter-postmessage] rejected message from disallowed origin: ${event.origin}`,
          );
          warnedRejectedOrigin = true;
        }
        return;
      }
    }

    const id: RequestId =
      typeof data.req === 'object' && data.req !== null && 'id' in data.req
        ? ((data.req as { id: RequestId }).id ?? 'unknown')
        : 'unknown';

    let response: AnyResponse;
    const controller = getController(controllerName);
    if (!controller) {
      if (!warnedNoController) {
        console.warn(
          `[adapter-postmessage] no controller mounted at window['${controllerName}']; ` +
            'did you forget to call connectEditorToController?',
        );
        warnedNoController = true;
      }
      response = err(id, 'EXECUTION_FAILED', `no controller at window['${controllerName}']`);
    } else {
      try {
        response = controller.send(data.req);
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        response = err(id, 'EXECUTION_FAILED', `controller threw: ${msg}`);
      }
    }

    const envelope: ResponseEnvelope = { kind: ENVELOPE_RESPONSE, id, res: response };

    if (isPortOptions(options)) {
      try {
        options.port.postMessage(envelope);
      } catch {
        /* ignore — port closed */
      }
    } else {
      // Reply to the originating window.
      const source = event.source as {
        postMessage?: (msg: unknown, target: string) => void;
      } | null;
      if (source && typeof source.postMessage === 'function') {
        try {
          source.postMessage(envelope, event.origin);
        } catch {
          /* ignore */
        }
      }
    }
  };

  if (isPortOptions(options)) {
    options.port.addEventListener('message', handle);
    options.port.start?.();
    return () => options.port.removeEventListener('message', handle);
  }

  if (typeof window === 'undefined') {
    console.warn('[adapter-postmessage] exposeOverPostMessage: window is undefined; no-op');
    return () => {};
  }
  window.addEventListener('message', handle);
  return () => {
    if (typeof window !== 'undefined') window.removeEventListener('message', handle);
  };
}
