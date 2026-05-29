import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  type CallToolResult,
  type Tool,
  type ToolAnnotations,
} from '@modelcontextprotocol/sdk/types.js';

import type { ActionDescriptor, AnyRequest, AnyResponse, RpcError } from '@prose-rpc/protocol';
import { allActionJsonSchemas } from '@prose-rpc/protocol';
import { parseToolCall } from '@prose-rpc/adapter-tools';

import { serializeDispatcher, type CreateProseMcpServerOptions, type Dispatcher } from './types.js';

const DEFAULT_PREFIX = 'editor_';
const DEFAULT_NAME = '@prose-rpc/adapter-mcp';
const DEFAULT_VERSION = '0.2.0';

function titleCase(action: string): string {
  return action
    .split('_')
    .filter((part) => part.length > 0)
    .map((part) => part[0]!.toUpperCase() + part.slice(1))
    .join(' ');
}

function descriptorToTool(descriptor: ActionDescriptor): Tool {
  const annotations: ToolAnnotations = {
    title: titleCase(descriptor.action),
    readOnlyHint: descriptor.mutating === false,
    destructiveHint: descriptor.mutating === true,
  };
  return {
    name: descriptor.name,
    description: descriptor.description,
    // Cast: our JSON-Schema is the same draft-07 subset MCP expects.
    inputSchema: descriptor.parameters as Tool['inputSchema'],
    annotations,
  };
}

function fallbackId(): string {
  const g = globalThis as { crypto?: { randomUUID?: () => string } };
  if (g.crypto?.randomUUID) return g.crypto.randomUUID();
  return `prose-mcp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function errorResultFromRpc(error: RpcError): CallToolResult {
  return {
    isError: true,
    content: [{ type: 'text', text: error.message }],
    structuredContent: {
      code: error.code,
      message: error.message,
      ...(error.data !== undefined ? { data: error.data } : {}),
    },
  };
}

function successResult(data: unknown): CallToolResult {
  // `data` may be a plain object — wrap into structuredContent verbatim,
  // and mirror as JSON-stringified text for hosts that only read `content`.
  const text = (() => {
    try {
      return JSON.stringify(data);
    } catch {
      return String(data);
    }
  })();
  return {
    isError: false,
    content: [{ type: 'text', text }],
    structuredContent:
      data !== null && typeof data === 'object'
        ? (data as Record<string, unknown>)
        : { value: data },
  };
}

/**
 * Build an MCP {@link Server} that exposes prose-rpc actions as MCP tools.
 *
 * The returned instance is **not** connected to a transport — call
 * `server.connect(transport)` yourself, or use one of the higher-level
 * helpers (`startStdioServer` / `startHttpServer`).
 */
export function createProseMcpServer(opts: CreateProseMcpServerOptions): Server {
  if (typeof opts.dispatcher !== 'function') {
    throw new TypeError('createProseMcpServer: `dispatcher` is required and must be a function');
  }

  const prefix = opts.toolPrefix ?? DEFAULT_PREFIX;
  const descriptors = allActionJsonSchemas({
    prefix,
    ...(opts.filter ? { filter: opts.filter } : {}),
  });
  const tools = descriptors.map(descriptorToTool);

  const serialDispatcher: Dispatcher = serializeDispatcher(opts.dispatcher);

  const server = new Server(
    {
      name: opts.serverInfo?.name ?? DEFAULT_NAME,
      version: opts.serverInfo?.version ?? DEFAULT_VERSION,
    },
    {
      capabilities: { tools: {} },
    },
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools }));

  server.setRequestHandler(CallToolRequestSchema, async (req) => {
    const { name, arguments: rawArgs } = req.params;
    const parsed = parseToolCall(
      { name, arguments: (rawArgs ?? {}) as Record<string, unknown> },
      { prefix },
    );

    if (!parsed.ok) {
      return errorResultFromRpc(parsed.error);
    }

    // TM2.3: ensure dispatcher always sees a fully-formed AnyRequest with id.
    const request: AnyRequest = parsed.request.id
      ? parsed.request
      : ({ ...parsed.request, id: fallbackId() } as AnyRequest);

    let response: AnyResponse;
    try {
      response = await serialDispatcher(request);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      return errorResultFromRpc({
        code: 'EXECUTION_FAILED',
        message: `dispatcher threw: ${message}`,
      });
    }

    if (response.ok) {
      return successResult(response.data);
    }
    return errorResultFromRpc(response.error);
  });

  return server;
}
