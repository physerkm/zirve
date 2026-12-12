import { fileURLToPath, URL } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

const apiTarget = process.env.ZIRVE_API_URL ?? 'http://localhost:5080';
const siteUrl = process.env.ZIRVE_SITE_URL?.replace(/\/+$/, '');

/**
 * Paylaşım önizlemesinin görseli (public/og.jpg). Open Graph görsel adresi tam URL olmalıdır; sitenin adresi
 * yalnızca yayımlanan derlemede bilindiği için etiketler ZIRVE_SITE_URL verildiğinde eklenir.
 *
 * Görsel 1200x630'dur ve önemli içerik ortadaki 630x630 karededir: WhatsApp gibi uygulamalar küçük önizlemede
 * görselin ortasından kare keser. JPEG'dir ve küçük tutulur (~40 KB): WhatsApp ~300 KB'tan büyük görselleri göstermez.
 * Görsel değişirse dosya adı da değişmeli; uygulamalar önizlemeyi adrese göre önbelleğe alır.
 */
function socialPreview(): Plugin {
  return {
    name: 'zirve-social-preview',
    transformIndexHtml(html) {
      if (!siteUrl) return html;
      const meta = (attrs: Record<string, string>) => ({ tag: 'meta', attrs, injectTo: 'head' as const });
      return {
        html,
        tags: [
          meta({ property: 'og:url', content: `${siteUrl}/` }),
          meta({ property: 'og:image', content: `${siteUrl}/og.jpg` }),
          meta({ property: 'og:image:type', content: 'image/jpeg' }),
          meta({ property: 'og:image:width', content: '1200' }),
          meta({ property: 'og:image:height', content: '630' }),
          meta({ property: 'og:image:alt', content: 'Zirve: yazılım mühendisliği mülakatlarına uçtan uca hazırlanın.' }),
          meta({ name: 'twitter:card', content: 'summary_large_image' }),
        ],
      };
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), socialPreview()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    port: 5173,
    strictPort: true,
    // API ile aynı kökenden (origin) sunulur: çerezler SameSite=Strict kalabilir, CORS gerekmez.
    proxy: {
      '/api': { target: apiTarget, changeOrigin: false },
      '/health': { target: apiTarget, changeOrigin: false },
    },
  },
  // PGlite, WebAssembly ve veri dosyalarını kendi konumuna göre (import.meta.url) yükler; önceden
  // paketlenirse bu yollar bozulur (SQL alıştırmaları, bkz. src/lib/exercises/sql.worker.ts).
  optimizeDeps: {
    exclude: ['@electric-sql/pglite'],
  },
  worker: {
    format: 'es',
  },
  build: {
    target: 'es2022',
    // Monaco editörü ayrı ve tembel yüklenen büyük bir parçadır; uyarı eşiğini buna göre ayarlıyoruz.
    chunkSizeWarningLimit: 5000,
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    restoreMocks: true,
  },
});
