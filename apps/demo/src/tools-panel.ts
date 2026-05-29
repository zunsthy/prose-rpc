import type { EditorView } from 'prosemirror-view';
import {
  toolDescriptors,
  dispatchToolCall,
  type ToolCall,
  type ToolFormat,
  type ToolResult,
} from '@prose-rpc/adapter-tools';

interface ToolPreset {
  label: string;
  call: ToolCall;
}

const TOOL_PRESETS: ToolPreset[] = [
  {
    label: 'insert_content (text @ doc end)',
    call: {
      id: 'tool_1',
      name: 'insert_content',
      arguments: JSON.stringify(
        {
          position: { at: 'doc', offset: -1 },
          content: { format: 'text', value: 'TOOL-INSERT' },
        },
        null,
        2,
      ),
    },
  },
  {
    label: 'get_content (doc as text)',
    call: {
      id: 'tool_2',
      name: 'get_content',
      arguments: JSON.stringify({ scope: 'doc', format: 'text' }, null, 2),
    },
  },
  {
    label: 'select_range (line both)',
    call: {
      id: 'tool_3',
      name: 'select_range',
      arguments: JSON.stringify({ scope: 'line', direction: 'both' }, null, 2),
    },
  },
  {
    label: 'unknown tool name (error demo)',
    call: { id: 'tool_4', name: 'no_such_action', arguments: '{}' },
  },
  {
    label: 'malformed JSON arguments (error demo)',
    call: { id: 'tool_5', name: 'insert_content', arguments: '{ not json' },
  },
];

export interface InitToolsPanelOptions {
  view: EditorView;
}

export function initToolsPanel({ view }: InitToolsPanelOptions): void {
  const descriptorsPre = document.querySelector<HTMLPreElement>('#descriptors')!;
  const showOpenAi = document.querySelector<HTMLButtonElement>('#show-openai')!;
  const showAnthropic = document.querySelector<HTMLButtonElement>('#show-anthropic')!;
  const showRaw = document.querySelector<HTMLButtonElement>('#show-raw')!;
  const presetSelect = document.querySelector<HTMLSelectElement>('#tool-preset')!;
  const callArea = document.querySelector<HTMLTextAreaElement>('#tool-call')!;
  const dispatchBtn = document.querySelector<HTMLButtonElement>('#dispatch-tool')!;
  const resultPre = document.querySelector<HTMLPreElement>('#tool-result')!;

  function renderDescriptors(format: ToolFormat) {
    const list = toolDescriptors({ format });
    descriptorsPre.dataset.status = 'success';
    descriptorsPre.textContent = JSON.stringify(list, null, 2);
  }
  showOpenAi.addEventListener('click', () => renderDescriptors('openai'));
  showAnthropic.addEventListener('click', () => renderDescriptors('anthropic'));
  showRaw.addEventListener('click', () => renderDescriptors('raw'));

  TOOL_PRESETS.forEach((p, i) => {
    const opt = document.createElement('option');
    opt.value = String(i);
    opt.textContent = p.label;
    presetSelect.appendChild(opt);
  });
  function loadPreset(idx: number) {
    const preset = TOOL_PRESETS[idx];
    if (!preset) return;
    callArea.value = JSON.stringify(preset.call, null, 2);
  }
  presetSelect.addEventListener('change', () => loadPreset(Number(presetSelect.value)));
  loadPreset(0);

  function runDispatch(): ToolResult | null {
    let call: ToolCall;
    try {
      call = JSON.parse(callArea.value);
    } catch (e) {
      resultPre.dataset.status = 'error';
      resultPre.textContent = `JSON parse error: ${e instanceof Error ? e.message : String(e)}`;
      return null;
    }
    const result = dispatchToolCall(view, call);
    resultPre.dataset.status = result.response.ok ? 'success' : 'error';
    resultPre.textContent = JSON.stringify(result, null, 2);
    return result;
  }
  dispatchBtn.addEventListener('click', () => {
    runDispatch();
  });

  // E2E hook
  (window as unknown as { __demo_tools__: unknown }).__demo_tools__ = {
    dispatchToolCall: (call: ToolCall) => dispatchToolCall(view, call),
    toolDescriptors: (format: ToolFormat) => toolDescriptors({ format }),
  };
}
