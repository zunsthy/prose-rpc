import type { ActionDescriptor } from '@prose-rpc/protocol';
import { allActionJsonSchemas } from '@prose-rpc/protocol';

export type ToolFormat = 'openai' | 'anthropic' | 'raw';

export interface ToolDescriptorOptions {
  /** Prefix prepended to descriptor names. */
  prefix?: string;
  /** Optional filter applied after generation. */
  filter?: (descriptor: ActionDescriptor) => boolean;
  /** Output format. Defaults to `'raw'`. */
  format?: ToolFormat;
}

/** OpenAI Chat Completions / Responses Function Calling tool entry. */
export interface OpenAIToolDescriptor {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: ActionDescriptor['parameters'];
  };
}

/** Anthropic Tool Use tool entry. */
export interface AnthropicToolDescriptor {
  name: string;
  description: string;
  input_schema: ActionDescriptor['parameters'];
}

export type AnyToolDescriptor = ActionDescriptor | OpenAIToolDescriptor | AnthropicToolDescriptor;

function toOpenAI(d: ActionDescriptor): OpenAIToolDescriptor {
  return {
    type: 'function',
    function: {
      name: d.name,
      description: d.description,
      parameters: d.parameters,
    },
  };
}

function toAnthropic(d: ActionDescriptor): AnthropicToolDescriptor {
  return {
    name: d.name,
    description: d.description,
    input_schema: d.parameters,
  };
}

/**
 * Generate tool descriptors for all (or filtered) actions in the requested format.
 * Stateless and side-effect free; safe to call on the server.
 */
export function toolDescriptors(options: ToolDescriptorOptions = {}): AnyToolDescriptor[] {
  const { prefix, filter, format = 'raw' } = options;
  const opts: { prefix?: string; filter?: (d: ActionDescriptor) => boolean } = {};
  if (prefix !== undefined) opts.prefix = prefix;
  if (filter !== undefined) opts.filter = filter;
  const descriptors = allActionJsonSchemas(opts);
  switch (format) {
    case 'openai':
      return descriptors.map(toOpenAI);
    case 'anthropic':
      return descriptors.map(toAnthropic);
    case 'raw':
    default:
      return descriptors;
  }
}
