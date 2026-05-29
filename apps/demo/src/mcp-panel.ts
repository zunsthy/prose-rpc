import type { EditorView } from 'prosemirror-view';
import { receiveModelAction } from '@prose-rpc/core';
import type { ActionDescriptor, AnyRequest } from '@prose-rpc/protocol';
import { allActionJsonSchemas } from '@prose-rpc/protocol';
import { createProseMcpServer } from '@prose-rpc/adapter-mcp';
import { connectWsBridge } from '@prose-rpc/adapter-mcp/bridge/client';
import type { WsBridgeClientHandle } from '@prose-rpc/adapter-mcp/bridge/client';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';

interface FrameLog {
  ts: number;
  direction: 'request' | 'response';
  payload: unknown;
}

type Mode = 'memory' | 'remote';

interface ToolEntry {
  name: string;
  description?: string;
  inputSchema: unknown;
  annotations?: { readOnlyHint?: boolean; title?: string };
}

export interface InitMcpPanelOptions {
  view: EditorView;
}

export function initMcpPanel({ view }: InitMcpPanelOptions): void {
  const root = document.querySelector<HTMLElement>('#panel-mcp')!;
  const modeRadios = Array.from(root.querySelectorAll<HTMLInputElement>('input[name="mcp-mode"]'));
  const remoteCfg = root.querySelector<HTMLDivElement>('#mcp-remote-config')!;
  const hostInput = root.querySelector<HTMLInputElement>('#mcp-host')!;
  const portInput = root.querySelector<HTMLInputElement>('#mcp-port')!;
  const pathInput = root.querySelector<HTMLInputElement>('#mcp-path')!;
  const bridgeInput = root.querySelector<HTMLInputElement>('#mcp-bridge')!;
  const connectBtn = root.querySelector<HTMLButtonElement>('#mcp-connect')!;
  const disconnectBtn = root.querySelector<HTMLButtonElement>('#mcp-disconnect')!;
  const refreshBtn = root.querySelector<HTMLButtonElement>('#mcp-refresh')!;
  const readonlyToggle = root.querySelector<HTMLInputElement>('#mcp-readonly')!;
  const statusEl = root.querySelector<HTMLSpanElement>('#mcp-status')!;
  const toolListEl = root.querySelector<HTMLUListElement>('#mcp-tool-list')!;
  const argsArea = root.querySelector<HTMLTextAreaElement>('#mcp-args')!;
  const callBtn = root.querySelector<HTMLButtonElement>('#mcp-call')!;
  const callTitle = root.querySelector<HTMLHeadingElement>('#mcp-call-title')!;
  const framesPre = root.querySelector<HTMLPreElement>('#mcp-frames')!;

  let mode: Mode = 'memory';
  let client: Client | null = null;
  let serverClose: (() => Promise<void>) | null = null;
  let bridge: WsBridgeClientHandle | null = null;
  let tools: ToolEntry[] = [];
  let selectedTool: string | null = null;
  let lastResult: unknown = null;
  const frames: FrameLog[] = [];

  function setStatus(text: string, state: 'idle' | 'connected' | 'error' = 'idle'): void {
    statusEl.textContent = text;
    statusEl.dataset.state = state;
  }

  function pushFrame(direction: FrameLog['direction'], payload: unknown): void {
    frames.push({ ts: Date.now(), direction, payload });
    if (frames.length > 40) frames.shift();
    framesPre.textContent = frames
      .map(
        (f) =>
          `[${new Date(f.ts).toISOString().slice(11, 23)} ${f.direction}]\n${JSON.stringify(
            f.payload,
            null,
            2,
          )}`,
      )
      .join('\n\n');
    framesPre.scrollTop = framesPre.scrollHeight;
  }

  function defaultArgsFor(name: string): string {
    const action = name.replace(/^editor_/, '');
    const presets: Record<string, unknown> = {
      insert_content: {
        position: { at: 'doc', offset: -1 },
        content: { format: 'text', value: 'MCP-INSERT' },
      },
      update_content: {
        position: { at: 'cursor' },
        marks: [{ name: 'strong', op: 'toggle' }],
      },
      delete_content: { type: 'selection' },
      get_cursor: {},
      set_cursor: { position: { at: 'doc', offset: -1 } },
      get_selection: {},
      set_selection: { from: { at: 'doc', offset: 0 }, to: { at: 'doc', offset: -1 } },
      select_range: { scope: 'line', direction: 'both' },
      get_content: { scope: 'doc', format: 'text' },
      get_schema: {},
      get_commands: {},
    };
    return JSON.stringify(presets[action] ?? {}, null, 2);
  }

  function renderTools(): void {
    toolListEl.innerHTML = '';
    for (const t of tools) {
      const li = document.createElement('li');
      li.textContent = t.name;
      const ro = t.annotations?.readOnlyHint === true;
      li.dataset.readonly = String(ro);
      if (ro) {
        const flag = document.createElement('span');
        flag.className = 'mcp-flag';
        flag.textContent = 'read-only';
        li.appendChild(flag);
      }
      if (t.name === selectedTool) li.setAttribute('aria-selected', 'true');
      li.addEventListener('click', () => {
        selectedTool = t.name;
        callTitle.textContent = `Call: ${t.name}`;
        argsArea.value = defaultArgsFor(t.name);
        renderTools();
      });
      toolListEl.appendChild(li);
    }
  }

  async function teardown(): Promise<void> {
    try {
      await client?.close();
    } catch {
      /* ignore */
    }
    client = null;
    if (serverClose) {
      try {
        await serverClose();
      } catch {
        /* ignore */
      }
      serverClose = null;
    }
    if (bridge) {
      try {
        bridge.close();
      } catch {
        /* ignore */
      }
      bridge = null;
    }
  }

  function buildFilter(): ((d: ActionDescriptor) => boolean) | undefined {
    return readonlyToggle.checked ? (d: ActionDescriptor): boolean => !d.mutating : undefined;
  }

  async function listToolsAndRender(): Promise<void> {
    if (!client) return;
    const result = await client.listTools();
    tools = result.tools as unknown as ToolEntry[];
    if (selectedTool && !tools.some((t) => t.name === selectedTool)) {
      selectedTool = null;
      argsArea.value = '';
      callTitle.textContent = 'Call';
    }
    renderTools();
  }

  async function startInMemory(): Promise<void> {
    await teardown();
    setStatus('In-Memory: starting…');
    const filter = buildFilter();
    const dispatcher = (req: AnyRequest): ReturnType<typeof receiveModelAction> =>
      receiveModelAction(view, req);
    const opts: Parameters<typeof createProseMcpServer>[0] = { dispatcher };
    if (filter) opts.filter = filter;
    const server = createProseMcpServer(opts);
    const [serverTransport, clientTransport] = InMemoryTransport.createLinkedPair();
    const c = new Client({ name: 'demo-mcp-client', version: '0.0.0' });
    await server.connect(serverTransport);
    await c.connect(clientTransport);
    client = c;
    serverClose = async () => {
      await server.close();
    };
    setStatus('In-Memory: connected', 'connected');
    await listToolsAndRender();
  }

  async function startRemote(): Promise<void> {
    await teardown();
    setStatus('Remote: connecting…');
    const host = hostInput.value.trim() || '127.0.0.1';
    const port = Number(portInput.value) || 4040;
    const path = pathInput.value.trim() || '/mcp';
    const bridgeUrl = bridgeInput.value.trim();

    try {
      // 1) bridge: browser PM ⟵ Node
      if (bridgeUrl) {
        bridge = connectWsBridge(view, bridgeUrl, {
          onConnect: () => setStatus('Bridge: WS connected | MCP: connecting…', 'connected'),
          onDisconnect: () => {
            setStatus('Bridge: disconnected', 'error');
          },
        });
      }

      // 2) MCP HTTP client
      const transport = new StreamableHTTPClientTransport(new URL(`http://${host}:${port}${path}`));
      const c = new Client({ name: 'demo-mcp-client', version: '0.0.0' });
      await c.connect(transport);
      client = c;
      setStatus('Bridge: WS connected | MCP: HTTP connected', 'connected');
      await listToolsAndRender();
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      setStatus(`Remote connect failed: ${message}`, 'error');
      await teardown();
    }
  }

  async function applyMode(): Promise<void> {
    if (mode === 'memory') {
      remoteCfg.classList.add('hidden');
      await startInMemory();
    } else {
      remoteCfg.classList.remove('hidden');
      setStatus('Remote: not connected');
      await teardown();
      tools = [];
      renderTools();
    }
  }

  for (const r of modeRadios) {
    r.addEventListener('change', () => {
      if (!r.checked) return;
      mode = r.value as Mode;
      void applyMode();
    });
  }

  refreshBtn.addEventListener('click', () => {
    if (mode === 'memory') {
      void startInMemory();
    } else if (client) {
      void listToolsAndRender();
    }
  });

  readonlyToggle.addEventListener('change', () => {
    if (mode === 'memory') {
      void startInMemory();
    }
  });

  connectBtn.addEventListener('click', () => {
    if (mode === 'remote') void startRemote();
  });
  disconnectBtn.addEventListener('click', () => {
    if (mode === 'remote') {
      setStatus('Remote: disconnected');
      void teardown().then(() => {
        tools = [];
        renderTools();
      });
    }
  });

  callBtn.addEventListener('click', async () => {
    if (!client || !selectedTool) {
      framesPre.dataset.status = 'error';
      pushFrame('response', { error: 'no client / tool selected' });
      return;
    }
    let parsed: Record<string, unknown>;
    try {
      parsed = argsArea.value.trim() ? JSON.parse(argsArea.value) : {};
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      framesPre.dataset.status = 'error';
      pushFrame('response', { error: `args parse: ${message}` });
      return;
    }
    pushFrame('request', { name: selectedTool, arguments: parsed });
    try {
      const result = await client.callTool({ name: selectedTool, arguments: parsed });
      lastResult = result;
      framesPre.dataset.status = result.isError ? 'error' : 'success';
      pushFrame('response', result);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      framesPre.dataset.status = 'error';
      pushFrame('response', { error: message });
    }
  });

  // Activate by default mode = memory; lazy-start when MCP tab is shown.
  let started = false;
  function maybeStart(): void {
    if (started) return;
    started = true;
    void applyMode();
  }

  // Start when the MCP tab is opened.
  document
    .querySelector<HTMLButtonElement>('.tab[data-tab="mcp"]')
    ?.addEventListener('click', maybeStart);

  // E2E hook
  (
    window as unknown as {
      __demo_mcp__: {
        getTools(): ToolEntry[];
        getMode(): Mode;
        getStatus(): string;
        getLastResult(): unknown;
        getFrames(): FrameLog[];
        startInMemory(): Promise<void>;
        startRemote(): Promise<void>;
        setMode(m: Mode): Promise<void>;
        setReadOnlyFilter(on: boolean): Promise<void>;
        callTool(name: string, args: Record<string, unknown>): Promise<unknown>;
        teardown(): Promise<void>;
      };
    }
  ).__demo_mcp__ = {
    getTools: () => tools,
    getMode: () => mode,
    getStatus: () => statusEl.textContent ?? '',
    getLastResult: () => lastResult,
    getFrames: () => frames.slice(),
    startInMemory: async () => {
      mode = 'memory';
      modeRadios.find((r) => r.value === 'memory')!.checked = true;
      await applyMode();
    },
    startRemote,
    setMode: async (m) => {
      mode = m;
      modeRadios.find((r) => r.value === m)!.checked = true;
      await applyMode();
    },
    setReadOnlyFilter: async (on) => {
      readonlyToggle.checked = on;
      if (mode === 'memory') await startInMemory();
    },
    callTool: async (name, args) => {
      if (!client) throw new Error('client not connected');
      pushFrame('request', { name, arguments: args });
      const result = await client.callTool({ name, arguments: args });
      lastResult = result;
      framesPre.dataset.status = result.isError ? 'error' : 'success';
      pushFrame('response', result);
      return result;
    },
    teardown,
  };

  // Auto-start on first load so e2e doesn't have to click the tab.
  // Falls inside try/catch since this runs on DOM ready before the tab is selected.
  void Promise.resolve().then(() => {
    if (!started) maybeStart();
  });

  // Cache filter list to enable static alignment with descriptors
  void allActionJsonSchemas;
}
