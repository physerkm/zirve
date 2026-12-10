// Ders alıştırmalarındaki HTML/CSS kodunun önizlemesi ve denetimi.
//
// Bu sayfa alıştırma panelinde aynı kökten, sandbox'lı bir iframe olarak açılır (nedeni HtmlPreview.tsx'te).
// Kullanıcının HTML'i içteki #preview iframe'inde gösterilir; orada betik çalışmaz, form gönderilemez, ağ
// isteği de bu sayfanın güvenlik politikası (CSP) yüzünden yapılamaz. Denetim ifadeleri
// içerik dosyalarından gelir ve burada önizlemenin DOM'u ile hesaplanmış stilleri üzerinde çalışır; eval
// yalnızca bu sayfanın politikasında açıktır.
//
// İleti biçimi (ana sayfa ↔ bu sayfa):
//   → { type: 'zirve:render', id, html }               önizlemeyi günceller
//   → { type: 'zirve:check', id, html, checks, lang }  önizlemeyi günceller ve denetimleri çalıştırır
//   → { type: 'zirve:ping' }                           "hazır mısın?"; yanıtı zirve:ready
//   ← { type: 'zirve:ready' }                          sayfa ileti almaya hazır (açılışta ve her ping'e)
//   ← { type: 'zirve:done', id, results? }             results: [{ passed, error? }]
(() => {
  'use strict';

  const preview = document.getElementById('preview');
  const AsyncFunction = (async () => {}).constructor;
  const CHECK_TIMEOUT_MS = 2000;

  const messages = {
    tr: {
      notFound: (selector) => `Sayfada "${selector}" bulunamadı.`,
      timeout: 'Denetim zamanında bitmedi.',
    },
    en: {
      notFound: (selector) => `Could not find "${selector}" on the page.`,
      timeout: 'The check did not finish in time.',
    },
  };

  // Arka plandaki sekmede requestAnimationFrame hiç çalışmaz; denetim beklemede kalmasın diye zamanlayıcı da
  // kurulur. Ölçümler (getBoundingClientRect, getComputedStyle) yerleşimi zaten anında hesaplatır.
  const nextFrame = () =>
    new Promise((resolve) => {
      const timer = setTimeout(resolve, 50);
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          clearTimeout(timer);
          resolve();
        }),
      );
    });

  function render(html) {
    return new Promise((resolve) => {
      preview.style.width = '';
      preview.addEventListener('load', () => resolve(), { once: true });
      preview.srcdoc = html;
    });
  }

  /** Denetim ifadelerinin kullanabildiği yardımcılar. */
  function helpers(t) {
    const doc = preview.contentDocument;
    const win = preview.contentWindow;
    const element = (target) => {
      const found = typeof target === 'string' ? doc.querySelector(target) : target;
      if (!found) throw new Error(t.notFound(target));
      return found;
    };

    return {
      doc,
      win,
      $: (selector) => doc.querySelector(selector),
      $$: (selector) => Array.from(doc.querySelectorAll(selector)),
      /** Hesaplanmış stil değeri; ör. style('nav', 'display') → "flex". */
      style: (target, property) => win.getComputedStyle(element(target)).getPropertyValue(property).trim(),
      rect: (target) => element(target).getBoundingClientRect(),
      text: (target) => element(target).textContent.replace(/\s+/g, ' ').trim(),
      /** Önizlemenin genişliğini değiştirir (media query denetimleri için); denetimden sonra geri alınır. */
      viewport: async (width) => {
        preview.style.width = `${width}px`;
        preview.getBoundingClientRect(); // yeni genişlik hemen uygulansın
        await nextFrame();
      },
    };
  }

  async function evaluate(html, checks, lang) {
    const t = messages[lang] ?? messages.tr;
    await render(html);
    await nextFrame();

    const results = [];
    for (const expression of checks) {
      const tools = helpers(t);
      const names = Object.keys(tools);
      let timer;
      try {
        const run = new AsyncFunction(...names, `return (${expression});`);
        const timeout = new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error(t.timeout)), CHECK_TIMEOUT_MS);
        });
        const value = await Promise.race([run(...names.map((name) => tools[name])), timeout]);
        results.push({ passed: Boolean(value) });
      } catch (error) {
        results.push({ passed: false, error: error instanceof Error ? error.message : String(error) });
      } finally {
        clearTimeout(timer);
      }

      if (preview.style.width) {
        preview.style.width = '';
        await nextFrame();
      }
    }
    return results;
  }

  const post = (message) => window.parent.postMessage(message, window.location.origin);

  window.addEventListener('message', async (event) => {
    if (event.source !== window.parent || event.origin !== window.location.origin) return;
    if (typeof event.data !== 'object' || event.data === null) return;
    const { type, id, html, checks, lang } = event.data;

    if (type === 'zirve:ping') {
      post({ type: 'zirve:ready' });
    } else if (type === 'zirve:render' && typeof html === 'string') {
      await render(html);
      post({ type: 'zirve:done', id });
    } else if (type === 'zirve:check' && typeof html === 'string' && Array.isArray(checks)) {
      post({ type: 'zirve:done', id, results: await evaluate(html, checks, lang) });
    }
  });

  // Testler sayfayı doğrudan açıp bu fonksiyonu çağırır (bkz. web/tests/exercises.html.test.ts).
  window.zirveFrame = { evaluate };

  post({ type: 'zirve:ready' });
})();
