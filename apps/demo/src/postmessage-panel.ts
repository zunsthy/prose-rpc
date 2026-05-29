import { createHostBridge, type HostBridge } from '@prose-rpc/adapter-postmessage';
import type { AnyRequest, AnyResponse } from '@prose-rpc/protocol';

export function initPostMessagePanel(): void {
  const iframe = document.querySelector<HTMLIFrameElement>('#embed-frame')!;
  const insertBtn = document.querySelector<HTMLButtonElement>('#pm-insert')!;
  const getBtn = document.querySelector<HTMLButtonElement>('#pm-get')!;
  const badOriginBtn = document.querySelector<HTMLButtonElement>('#pm-bad-origin')!;
  const responsePre = document.querySelector<HTMLPreElement>('#pm-response')!;

  let bridge: HostBridge | null = null;
  let badBridge: HostBridge | null = null;

  function ensureBridges() {
    if (!iframe.contentWindow) return;
    if (!bridge) {
      bridge = createHostBridge({
        target: iframe.contentWindow,
        origin: location.origin,
        timeoutMs: 2000,
      });
    }
  }

  function ensureBadBridge() {
    if (!iframe.contentWindow) return;
    if (!badBridge) {
      // Send to a fake origin → embed will reject; expect timeout.
      badBridge = createHostBridge({
        target: iframe.contentWindow,
        origin: 'https://evil.example',
        timeoutMs: 1500,
      });
    }
  }

  async function send(req: AnyRequest): Promise<AnyResponse> {
    ensureBridges();
    if (!bridge) throw new Error('iframe not ready');
    return bridge.send(req);
  }

  function show(value: unknown, ok: boolean) {
    responsePre.dataset.status = ok ? 'success' : 'error';
    responsePre.textContent = JSON.stringify(value, null, 2);
  }

  insertBtn.addEventListener('click', async () => {
    const resp = await send({
      id: `pm-${Date.now()}`,
      action: 'insert_content',
      payload: {
        position: { at: 'doc', offset: -1 },
        content: { format: 'text', value: 'PM-INSERT' },
      },
    });
    show(resp, resp.ok);
  });

  getBtn.addEventListener('click', async () => {
    const resp = await send({
      id: `pm-${Date.now()}`,
      action: 'get_content',
      payload: { scope: 'doc', format: 'text' },
    });
    show(resp, resp.ok);
  });

  badOriginBtn.addEventListener('click', async () => {
    ensureBadBridge();
    if (!badBridge) return;
    const resp = await badBridge.send({
      id: `pm-bad-${Date.now()}`,
      action: 'get_content',
      payload: { scope: 'doc', format: 'text' },
    });
    show(resp, resp.ok);
  });

  // E2E hooks
  (window as unknown as { __demo_pm__: unknown }).__demo_pm__ = {
    send: (req: AnyRequest) => send(req),
    sendBadOrigin: async (req: AnyRequest) => {
      ensureBadBridge();
      if (!badBridge) throw new Error('iframe not ready');
      return badBridge.send(req);
    },
  };
}
