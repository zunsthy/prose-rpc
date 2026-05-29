import type { EditorView } from 'prosemirror-view';
import type { GetContentPayload, GetContentData } from '@prose-rpc/protocol';
import { serializeRangeToContent } from '../content.js';

export function getContentHandler(view: EditorView, payload: GetContentPayload): GetContentData {
  const content = serializeRangeToContent(view, payload.scope, payload.format);
  return { content };
}
