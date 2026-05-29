import { EditorState } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import { Schema, DOMParser } from 'prosemirror-model';
import { schema as basicSchema } from 'prosemirror-schema-basic';
import { addListNodes } from 'prosemirror-schema-list';
import { exampleSetup } from 'prosemirror-example-setup';
import { controlPlugin } from '@prose-rpc/core';
import { connectEditorToController } from '@prose-rpc/global';
import { exposeOverPostMessage } from '@prose-rpc/adapter-postmessage';

const mySchema = new Schema({
  nodes: addListNodes(basicSchema.spec.nodes, 'paragraph block*', 'block'),
  marks: basicSchema.spec.marks,
});

const initialHtml = `<p>Embedded editor.</p>`;
const tmp = document.createElement('div');
tmp.innerHTML = initialHtml;
const doc = DOMParser.fromSchema(mySchema).parse(tmp);

const state = EditorState.create({
  doc,
  plugins: [controlPlugin(), ...exampleSetup({ schema: mySchema, menuBar: false })],
});

const editorEl = document.querySelector<HTMLDivElement>('#editor')!;
const view = new EditorView(editorEl, { state });
connectEditorToController(view);

// Only allow same-origin host messages.
exposeOverPostMessage({ allowOrigins: [location.origin] });

// Mark embed as ready (used by e2e).
(window as unknown as { __embed_ready__: boolean }).__embed_ready__ = true;
