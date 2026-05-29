// Browser- and Node-safe bridge exports (protocol constants only).
// For Node dispatcher: `@prose-rpc/adapter-mcp/bridge/dispatcher`.
// For browser client: `@prose-rpc/adapter-mcp/bridge/client`.
export {
  BRIDGE_PROTOCOL,
  BRIDGE_HEADER,
  encodeFrame,
  decodeFrame,
  type BridgeFrame,
} from './protocol.js';
