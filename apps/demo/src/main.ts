import { EditorState } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import { Schema, DOMParser } from 'prosemirror-model';
import { schema as basicSchema } from 'prosemirror-schema-basic';
import { addListNodes } from 'prosemirror-schema-list';
import { exampleSetup } from 'prosemirror-example-setup';
import { controlPlugin, PROTOCOL_VERSION, type AnyResponse } from '@prose-rpc/core';
import { connectEditorToController } from '@prose-rpc/global';
import { PRESETS } from './presets.js';
import { initToolsPanel } from './tools-panel.js';
import { initPostMessagePanel } from './postmessage-panel.js';
import { initMcpPanel } from './mcp-panel.js';

const mySchema = new Schema({
  nodes: addListNodes(basicSchema.spec.nodes, 'paragraph block*', 'block'),
  marks: basicSchema.spec.marks,
});

const initialHtml = `
  <h1>prose-rpc demo</h1>
  <p>This is a <strong>ProseMirror</strong> editor controllable via <em>JSON-RPC</em>.</p>
  <p>Try the presets on the right and click <code>Send</code>.</p>
`;
const tmp = document.createElement('div');
tmp.innerHTML = initialHtml;
const doc = DOMParser.fromSchema(mySchema).parse(tmp);

const state = EditorState.create({
  doc,
  plugins: [controlPlugin(), ...exampleSetup({ schema: mySchema, menuBar: false })],
});

const editorEl = document.querySelector<HTMLDivElement>('#editor')!;
const view = new EditorView(editorEl, { state });

const unmount = connectEditorToController(view);

document.querySelector<HTMLSpanElement>('#version')!.textContent = `protocol v${PROTOCOL_VERSION}`;

// Debug panel

interface DemoGlobals {
  editorView: EditorView;
  lastResponse: AnyResponse | null;
}

const demo: DemoGlobals = { editorView: view, lastResponse: null };
(window as unknown as { __demo__: DemoGlobals }).__demo__ = demo;

const presetSelect = document.querySelector<HTMLSelectElement>('#preset')!;
const requestArea = document.querySelector<HTMLTextAreaElement>('#request')!;
const responsePre = document.querySelector<HTMLPreElement>('#response')!;
const sendBtn = document.querySelector<HTMLButtonElement>('#send')!;
const formatBtn = document.querySelector<HTMLButtonElement>('#format')!;

PRESETS.forEach((p, i) => {
  const opt = document.createElement('option');
  opt.value = String(i);
  opt.textContent = p.label;
  presetSelect.appendChild(opt);
});

function loadPreset(idx: number) {
  const preset = PRESETS[idx];
  if (!preset) return;
  requestArea.value = JSON.stringify(preset.request, null, 2);
}

presetSelect.addEventListener('change', () => loadPreset(Number(presetSelect.value)));
loadPreset(0);

sendBtn.addEventListener('click', () => {
  let req: unknown;
  try {
    req = JSON.parse(requestArea.value);
  } catch (e) {
    responsePre.dataset.status = 'error';
    responsePre.textContent = `JSON parse error: ${e instanceof Error ? e.message : String(e)}`;
    return;
  }
  const ctrl = (window as unknown as Record<string, { send: (r: unknown) => AnyResponse }>)[
    '__CONTROL_PROSE_EDITOR__'
  ];
  const resp = ctrl.send(req);
  demo.lastResponse = resp;
  responsePre.dataset.status = resp.ok ? 'success' : 'error';
  responsePre.textContent = JSON.stringify(resp, null, 2);
  view.focus();
});

formatBtn.addEventListener('click', () => {
  try {
    const obj = JSON.parse(requestArea.value);
    requestArea.value = JSON.stringify(obj, null, 2);
  } catch {
    /* ignore */
  }
});

window.addEventListener('beforeunload', () => unmount());

// Tabs

const tabs = Array.from(document.querySelectorAll<HTMLButtonElement>('.tab'));
const panels = Array.from(document.querySelectorAll<HTMLElement>('[data-tab-panel]'));
function activateTab(name: string) {
  for (const tab of tabs) {
    tab.setAttribute('aria-selected', tab.dataset.tab === name ? 'true' : 'false');
  }
  for (const panel of panels) {
    panel.classList.toggle('hidden', panel.dataset.tabPanel !== name);
  }
}
tabs.forEach((tab) => tab.addEventListener('click', () => activateTab(tab.dataset.tab ?? 'rpc')));
activateTab('rpc');

// Sub-panels

initToolsPanel({ view });
initPostMessagePanel();
initMcpPanel({ view });
