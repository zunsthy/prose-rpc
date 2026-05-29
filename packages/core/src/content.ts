import {
  DOMParser as PMDOMParser,
  DOMSerializer,
  Node as PMNode,
  Slice,
  Fragment,
} from 'prosemirror-model';
import type { Schema } from 'prosemirror-model';
import type { EditorView } from 'prosemirror-view';
import type { Content } from '@prose-rpc/protocol';
import { ProseRpcError } from '@prose-rpc/protocol';

/** Parse a Content payload into a PM Slice ready for replaceRange(). */
export function parseContentToSlice(schema: Schema, content: Content): Slice {
  switch (content.format) {
    case 'text': {
      const node = schema.text(content.value);
      return new Slice(Fragment.from(node), 0, 0);
    }
    case 'html': {
      try {
        const dom = htmlToDom(content.value);
        return PMDOMParser.fromSchema(schema).parseSlice(dom);
      } catch (e) {
        if (e instanceof ProseRpcError) throw e;
        const msg = e instanceof Error ? e.message : String(e);
        throw new ProseRpcError('SCHEMA_VIOLATION', `failed to parse html: ${msg}`);
      }
    }
    case 'pm-json': {
      try {
        const node = PMNode.fromJSON(
          schema,
          content.value as Parameters<typeof PMNode.fromJSON>[1],
        );
        const frag = node.isInline ? Fragment.from(node) : node.content;
        return new Slice(frag, 0, 0);
      } catch (e) {
        if (e instanceof ProseRpcError) throw e;
        const msg = e instanceof Error ? e.message : String(e);
        throw new ProseRpcError('SCHEMA_VIOLATION', `invalid pm-json: ${msg}`);
      }
    }
    default: {
      const _exhaustive: never = content;
      throw new ProseRpcError('INVALID_PAYLOAD', `unknown content: ${String(_exhaustive)}`);
    }
  }
}

function htmlToDom(html: string): HTMLElement {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
    throw new ProseRpcError('NOT_SUPPORTED', 'html parsing requires a browser DOM');
  }
  const tmp = document.createElement('div');
  tmp.innerHTML = html;
  return tmp;
}

// Serialize back to Content

export function serializeRangeToContent(
  view: EditorView,
  scope: 'doc' | 'selection',
  format: Content['format'],
): Content {
  const { doc, schema, selection } = view.state;
  const from = scope === 'doc' ? 0 : selection.from;
  const to = scope === 'doc' ? doc.content.size : selection.to;
  const slice = doc.slice(from, to);

  switch (format) {
    case 'text': {
      const text = doc.textBetween(from, to, '\n', '\n');
      return { format: 'text', value: text };
    }
    case 'html': {
      if (typeof document === 'undefined') {
        throw new ProseRpcError('NOT_SUPPORTED', 'html serialization requires DOM');
      }
      const serializer = DOMSerializer.fromSchema(schema);
      const fragmentDom = serializer.serializeFragment(slice.content);
      const tmp = document.createElement('div');
      tmp.appendChild(fragmentDom);
      return { format: 'html', value: tmp.innerHTML };
    }
    case 'pm-json': {
      const json = slice.content.toJSON() ?? [];
      return { format: 'pm-json', value: { type: 'fragment', content: json } as object };
    }
    default: {
      const _exhaustive: never = format;
      throw new ProseRpcError('INVALID_PAYLOAD', `unknown format: ${String(_exhaustive)}`);
    }
  }
}
