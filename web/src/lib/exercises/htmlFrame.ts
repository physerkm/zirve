/**
 * HTML/CSS alıştırmalarının önizleme sayfasıyla (public/exercise-frame/) konuşur. Sayfa aynı kökten,
 * sandbox'lı bir iframe'de açılır (nedeni HtmlPreview'da); iletiler postMessage ile gider ve yalnızca o
 * iframe'den, kendi kökenimizden gelen yanıtlar kabul edilir. İleti biçimi frame.js'in başındaki açıklamadadır.
 */

/** Önizleme sayfasının adresi; iframe'in src'si. */
export const EXERCISE_FRAME_URL = '/exercise-frame/index.html';

export interface FrameCheckResult {
  passed: boolean;
  error?: string;
}

export interface FrameController {
  render(html: string): Promise<void>;
  check(html: string, checks: string[], lang: string): Promise<FrameCheckResult[]>;
  dispose(): void;
}

type Incoming = { type: 'zirve:ready' } | { type: 'zirve:done'; id: number; results?: FrameCheckResult[] };

export function connectFrame(iframe: HTMLIFrameElement): FrameController {
  let nextId = 0;
  let markReady: () => void = () => {};
  const ready = new Promise<void>((resolve) => {
    markReady = resolve;
  });
  const pending = new Map<number, (results: FrameCheckResult[] | undefined) => void>();

  const onMessage = (event: MessageEvent<Incoming>) => {
    if (event.source !== iframe.contentWindow || event.origin !== window.location.origin) return;
    if (typeof event.data !== 'object' || event.data === null) return;
    if (event.data.type === 'zirve:ready') markReady();
    else if (event.data.type === 'zirve:done') {
      pending.get(event.data.id)?.(event.data.results);
      pending.delete(event.data.id);
    }
  };
  window.addEventListener('message', onMessage);

  // Sayfa önbellekten hızlı yüklenirse "hazır" iletisini biz dinlemeye başlamadan gönderebilir. Bu yüzden
  // bağlanınca ve her yüklemede sorarız; sayfa her soruya "hazır" diye yanıt verir.
  const ping = () => iframe.contentWindow?.postMessage({ type: 'zirve:ping' }, window.location.origin);
  iframe.addEventListener('load', ping);
  ping();

  const send = (message: Record<string, unknown>, timeoutMs: number) => {
    const id = ++nextId;
    return new Promise<FrameCheckResult[] | undefined>((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error('Önizleme yanıt vermedi.'));
      }, timeoutMs);
      pending.set(id, (results) => {
        clearTimeout(timer);
        resolve(results);
      });
      void ready.then(() => iframe.contentWindow?.postMessage({ ...message, id }, window.location.origin));
    });
  };

  return {
    render: async (html) => {
      await send({ type: 'zirve:render', html }, 10_000);
    },
    check: async (html, checks, lang) => (await send({ type: 'zirve:check', html, checks, lang }, 10_000 + 2500 * checks.length)) ?? [],
    dispose: () => {
      window.removeEventListener('message', onMessage);
      iframe.removeEventListener('load', ping);
      pending.clear();
    },
  };
}
