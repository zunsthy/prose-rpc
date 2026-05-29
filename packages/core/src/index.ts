export { controlPlugin, controlPluginKey, getPluginState } from './plugin.js';
export type { ControlPluginOptions, ControlPluginState } from './plugin.js';

export { receiveModelAction } from './dispatch.js';
export type { ActionHandler } from './dispatch.js';

export { introspectSchema } from './introspect.js';
export type { IntrospectOptions } from './introspect.js';

export { resolvePosition } from './position.js';
export { parseContentToSlice, serializeRangeToContent } from './content.js';

// Re-export protocol for convenience
export * from '@prose-rpc/protocol';
