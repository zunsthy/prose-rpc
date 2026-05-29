import type { ActionDescriptor, AnyRequest, AnyResponse } from '@prose-rpc/protocol';

/**
 * Bridge between MCP `tools/call` and a real prose-rpc executor.
 *
 *  - In-process: `(req) => receiveModelAction(view, req)`.
 *  - Remote: user-defined IPC bridge (e.g. WebSocket / postMessage).
 */
export type Dispatcher = (request: AnyRequest) => AnyResponse | Promise<AnyResponse>;

export interface CreateProseMcpServerOptions {
  /** Required: how to execute a parsed prose-rpc request. */
  dispatcher: Dispatcher;
  /** Action → MCP tool name prefix; defaults to `'editor_'`. */
  toolPrefix?: string;
  /** Optional descriptor filter (e.g. only read-only actions). */
  filter?: (descriptor: ActionDescriptor) => boolean;
  /** Optional MCP server identity overrides. */
  serverInfo?: { name?: string; version?: string };
}

/**
 * Wrap a {@link Dispatcher} so concurrent invocations are serialised — preserves
 * editor state consistency under bursty `tools/call`.
 *
 * The returned dispatcher has the same signature; rejections / throws are
 * surfaced unchanged to the caller after all earlier requests have settled.
 */
export function serializeDispatcher(inner: Dispatcher): Dispatcher {
  let tail: Promise<unknown> = Promise.resolve();
  return (request: AnyRequest): Promise<AnyResponse> => {
    const next = tail.then(async () => inner(request));
    // Swallow errors on the chain so one failure doesn't break the queue,
    // but still propagate them to the actual caller via `next`.
    tail = next.catch(() => undefined);
    return next;
  };
}
