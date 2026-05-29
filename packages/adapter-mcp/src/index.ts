// Main entry: browser- and Node-safe MCP server constructor.
// Node-only helpers (stdio / HTTP transports) live under subpaths
// to keep `node:http` / `node:stream` out of browser bundles.
export { type Dispatcher, type CreateProseMcpServerOptions, serializeDispatcher } from './types.js';
export { createProseMcpServer } from './server.js';
