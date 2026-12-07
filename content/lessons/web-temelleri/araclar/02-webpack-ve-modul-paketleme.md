---
title: Webpack ve Modül Paketleme
summary: Paketleyici neden gerekir, Webpack'in çekirdek kavramları, örnek yapılandırma, dev server ve HMR, kod bölme, tree shaking, içerik hash'i ile önbellek, source map türleri, ortam değişkenleri, paket analizi ve Vite, esbuild gibi modern alternatifler.
minutes: 22
level: intermediate
---

Tarayıcı, yazdığınız kodu olduğu gibi çalıştıramaz: TypeScript ve JSX anlamaz, `import React from 'react'` gibi çıplak paket adlarını çözemez, yüzlerce küçük dosyayı tek tek indirmek de yavaştır. **Paketleyici** (bundler) bu kaynak kodu tarayıcının yükleyebileceği, küçültülmüş ve önbelleğe uygun dosyalara dönüştürür. Webpack yıllarca bu işin standardıydı ve hâlâ çok sayıda kurumsal projede çalışıyor. Yeni projelerde ise çoğunlukla Vite tercih ediliyor; bu proje de web tarafında Vite kullanıyor.

## Paketleyici ne yapar

- **Modül çözümleme:** `import` ve `require` zincirini izleyip bir **bağımlılık grafiği** kurar; çıplak paket adlarını `node_modules`'tan bulur.
- **Dönüştürme (transpile):** TypeScript, JSX ve yeni JavaScript sözdizimini hedef tarayıcıların anlayacağı koda çevirir.
- **Küçültme (minify):** boşlukları ve yorumları siler, yerel değişken adlarını kısaltır, ölü kodu atar.
- **Varlıklar:** CSS, resim ve fontları da modül gibi ele alır; `import logo from './logo.svg'` bir URL döndürür.
- **Optimizasyon:** kod bölme, kullanılmayan dışa aktarımları atma (tree shaking), içerik hash'li dosya adları.

## Çekirdek kavramlar

| Kavram | Ne yapar | Örnek |
| --- | --- | --- |
| **entry** | Grafiğin başladığı dosya | `./src/index.tsx` |
| **output** | Çıktı dosyalarının yeri ve adı | `dist/js/[name].[contenthash:8].js` |
| **loader** | **Tek bir dosyayı** dönüştürür; Webpack yalnızca JS ve JSON'u bilir, gerisi loader'la gelir | `babel-loader`, `ts-loader`, `css-loader` |
| **plugin** | **Derlemenin bütününe** müdahale eder: dosya üretir, optimize eder, değişken tanımlar | `HtmlWebpackPlugin`, `MiniCssExtractPlugin`, `DefinePlugin` |
| **mode** | Ön tanımlı ayar seti | `development`: hızlı derleme, okunur çıktı. `production`: küçültme, tree shaking, `process.env.NODE_ENV` |

Loader ile plugin farkı mülakatın klasiğidir: loader **dosya başına** bir dönüştürücüdür (girdi kaynak, çıktı kaynak), plugin derleme yaşam döngüsünün kancalarına bağlanır.

## Örnek yapılandırma

```javascript
// webpack.config.js (CommonJS)
const path = require('path');
const webpack = require('webpack');
const HtmlWebpackPlugin = require('html-webpack-plugin');
const MiniCssExtractPlugin = require('mini-css-extract-plugin');

module.exports = (env, argv) => {
  const isProd = argv.mode === 'production';

  return {
    entry: './src/index.tsx',
    output: {
      path: path.resolve(__dirname, 'dist'),
      filename: isProd ? 'js/[name].[contenthash:8].js' : 'js/[name].js',
      publicPath: '/',
      clean: true,                                  // her derlemede dist'i temizler
    },
    resolve: {
      extensions: ['.tsx', '.ts', '.js'],
      alias: { '@': path.resolve(__dirname, 'src') },
    },
    module: {
      rules: [
        { test: /\.[jt]sx?$/, exclude: /node_modules/, use: 'babel-loader' },
        {
          test: /\.css$/,
          // loader'lar sağdan sola çalışır: önce css-loader, sonra style-loader ya da çıkarma
          use: [isProd ? MiniCssExtractPlugin.loader : 'style-loader', 'css-loader'],
        },
        { test: /\.(png|jpe?g|svg|webp)$/i, type: 'asset' },   // küçükse data URL, büyükse ayrı dosya
        { test: /\.woff2?$/i, type: 'asset/resource' },          // her zaman ayrı dosya
      ],
    },
    plugins: [
      new HtmlWebpackPlugin({ template: './public/index.html' }),   // script etiketlerini ekler
      isProd && new MiniCssExtractPlugin({ filename: 'css/[name].[contenthash:8].css' }),
      new webpack.DefinePlugin({
        __API_URL__: JSON.stringify(process.env.API_URL ?? '/api'),
      }),
    ].filter(Boolean),
    devtool: isProd ? 'source-map' : 'eval-cheap-module-source-map',
    devServer: {
      port: 3000,
      hot: true,
      historyApiFallback: true,                     // SPA: bilinmeyen yollar index.html'e düşer
      proxy: [{ context: ['/api'], target: 'http://localhost:5080' }],
    },
    optimization: {
      splitChunks: { chunks: 'all' },
      runtimeChunk: 'single',
    },
  };
};
```

```json
{
  "presets": [
    ["@babel/preset-env", { "useBuiltIns": "usage", "corejs": 3 }],
    ["@babel/preset-react", { "runtime": "automatic" }],
    "@babel/preset-typescript"
  ]
}
```

- **babel-loader** TypeScript'i yalnızca **siler**, tip denetimi yapmaz; tipler ayrıca `tsc --noEmit` ile denetlenir. `@babel/preset-env` hedef tarayıcıları `browserslist` ayarından okur. **ts-loader** gerçek TypeScript derleyicisini kullanır; hız için `transpileOnly: true` ve tip denetimini ayrı süreçte yapan `ForkTsCheckerWebpackPlugin` ile birlikte kullanılır.
- **css-loader** CSS içindeki `@import` ve `url()`'leri modül bağımlılığına çevirir. **style-loader** CSS'i çalışma anında `<style>` etiketiyle sayfaya ekler (geliştirmede hızlı, HMR dostu). Üretimde **MiniCssExtractPlugin** CSS'i ayrı `.css` dosyalarına çıkarır: JS'ten bağımsız, paralel indirilir ve önbelleğe alınır.
- **Asset modules** (Webpack 5) eski `file-loader`/`url-loader`'ın yerini aldı: `asset/resource` ayrı dosya, `asset/inline` data URL, `asset` boyuta göre seçer (varsayılan eşik 8 KB).

## Dev server ve HMR

`webpack serve` (webpack-dev-server) derlenmiş dosyaları diske yazmadan **bellekten** sunar ve değişiklikte yeniden derler. **HMR** (Hot Module Replacement) sayfayı yenilemeden yalnızca değişen modülü çalışan uygulamada değiştirir. React'te bileşen durumunun korunması için React Refresh eklentisi gerekir. `proxy`, geliştirmede API isteklerini arka uca yönlendirir; istekler aynı kökenden gittiği için CORS ayarına gerek kalmaz.

## Kod bölme

Tek dev bir paket, kullanıcı yalnızca giriş sayfasını açsa bile bütün uygulamayı indirir. Kod bölme, paketi ihtiyaç anında yüklenen parçalara (chunk) ayırır.

```javascript
import { lazy, Suspense } from 'react';

// Dinamik import ayrı bir parça üretir; sayfa ilk açıldığında indirilir
const ReportsPage = lazy(() => import('./pages/ReportsPage'));

// Webpack'e özgü "sihirli yorumlar": parça adı ve boşta önceden indirme
const loadCharts = () => import(/* webpackChunkName: "charts", webpackPrefetch: true */ './charts');
```

- **Rota bazlı bölme** en çok kazandıran yerdir; ağır bileşenler (editör, grafik, harita) da iyi adaylardır.
- **`splitChunks: { chunks: 'all' }`** `node_modules`'tan gelen ve parçalar arasında ortak kullanılan kodu ayrı parçalara çıkarır. Kütüphaneler uygulama kodundan seyrek değiştiği için tarayıcı önbelleğinde daha uzun kalır.
- **`runtimeChunk: 'single'`** Webpack'in parça yükleme kodunu ayrı küçük bir dosyaya alır; böylece bir parçanın değişmesi diğerlerinin hash'ini bozmaz.

## Tree shaking ve sideEffects

**Tree shaking**, hiç kullanılmayan dışa aktarımları paketten atmaktır. ES modüllerinin `import`/`export`'u **statik** olduğu için derleme anında analiz edilebilir; CommonJS'in `require`'ı ise çalışma anında hesaplanabildiği için edilemez.

```javascript
import { debounce } from 'lodash-es';   // ESM: yalnızca debounce pakete girer
import _ from 'lodash';                 // CommonJS: kütüphanenin tamamı girer
```

`production` modunda Webpack kullanılan dışa aktarımları işaretler, küçültücü (Terser) kullanılmayanları siler. Bir modülün dışa aktarımları hiç kullanılmasa bile, modülün **yan etkisi** (global bir şeyi değiştirmek, CSS eklemek) olabileceği için Webpack onu varsayılan olarak tutar. Kütüphane bunu `package.json`'da bildirir:

```json
{
  "sideEffects": ["*.css", "./src/polyfills.js"]
}
```

`"sideEffects": false` "hiçbir dosyamın yan etkisi yok" demektir; o zaman CSS importlarını da listeye eklemeyi unutmamak gerekir, yoksa stiller kaybolur. Tree shaking'i bozan yaygın nedenler: CommonJS paketler, Babel'in modülleri CommonJS'e çevirmesi (`preset-env`'de `modules: 'commonjs'`), her şeyi yeniden dışa aktaran büyük "barrel" `index.js` dosyaları ve modülün üst düzeyinde yan etkili kod.

## İçerik hash'i ve önbellek

`[contenthash]` dosya içeriğinden hesaplanır: içerik değişmedikçe ad da değişmez. Bu sayede şu önbellek stratejisi mümkün olur:

| Dosya | `Cache-Control` | Neden |
| --- | --- | --- |
| `js/main.3f9c2ab1.js`, `css/...`, resimler | `public, max-age=31536000, immutable` | Ad içerikle değişir; aynı adlı dosya asla değişmez |
| `index.html` | `no-cache` | Her ziyarette yeni hash'li dosya adlarını getirebilmeli |

Yeni sürüm yayınlanınca yalnızca değişen parçaların adı değişir; kullanıcı değişmeyen kütüphane parçalarını yeniden indirmez. `[fullhash]` gibi derleme başına değişen bir hash kullanmak bu avantajı yok eder.

## Source map

Source map, küçültülmüş koddaki bir konumu orijinal dosya, satır ve sütuna eşler. DevTools'ta hata ayıklarken ve hata izleme araçlarında yığın izini okurken gereklidir. Webpack'te `devtool` ile seçilir:

| `devtool` | Kalite | Kullanım |
| --- | --- | --- |
| `eval-cheap-module-source-map` | Orijinal kaynak, yalnızca satır eşlemesi; hızlı yeniden derleme | Geliştirme (yaygın tercih) |
| `eval-source-map` | Orijinal kaynak, satır ve sütun; daha yavaş | Geliştirme, en iyi kalite |
| `source-map` | Ayrı `.map` dosyası, tam kalite; yavaş | Üretim |
| `hidden-source-map` | `.map` üretilir ama paket ona referans vermez | Üretim: hata izleme aracına (Sentry gibi) yüklenir, tarayıcıya verilmez |
| `nosources-source-map` | Yığın izinde dosya ve satır görünür, kaynak kodun kendisi yok | Üretim |

`eval` içeren türler kodu `eval()` ile çalıştırdığı için üretimde kullanılmaz. Herkese açık `.map` dosyaları kaynak kodunuzu okunur halde verir; bu bir güvenlik açığı değildir (önyüz kodu zaten tarayıcıdadır) ama yorumlar ve iç yapı da görünür. Çoğu ekip üretimde `hidden-source-map` ile haritaları yalnızca hata izleme aracına yükler.

## Ortam değişkenleri

`DefinePlugin` derleme anında **metin değiştirme** yapar: koddaki `__API_URL__` ifadesi verilen değerin kodu ile değiştirilir. Değer bir kod parçası olarak eklendiği için dizgiler `JSON.stringify` ile sarılmalıdır; yoksa `/api` tırnaksız bir ifade olarak koda girer.

- `process.env.NODE_ENV`'i `mode` kendisi tanımlar; React gibi kütüphaneler üretimde geliştirme uyarılarını bununla atar.
- Webpack 5, Node'un `process` nesnesini tarayıcıya taşımaz; tanımlanmamış bir `process.env.X` çalışma anında `ReferenceError` verir.
- **Pakete giren her değer herkese açıktır.** API anahtarı, veritabanı parolası gibi gizli bilgiler önyüz derlemesine asla konmaz.

Vite'ta karşılığı `import.meta.env`'dir: yalnızca `VITE_` önekiyle başlayan değişkenler istemci koduna açılır, böylece gizli bir değişken yanlışlıkla pakete girmez.

## Paket analizi

```bash
npx webpack --mode production --profile --json > stats.json
npx webpack-bundle-analyzer stats.json
```

Analizci her parçayı içindeki modüllerin boyutuna göre kutularla gösterir. Aranacaklar: aynı kütüphanenin iki sürümü, tamamı paketlenen büyük kütüphaneler (`lodash`, ikon setleri, tarih kütüphanelerinin bütün dil dosyaları), ana parçada olup tembel yüklenebilecek ağır bileşenler. `performance.maxEntrypointSize` gibi bütçeler sınır aşılınca derlemede uyarı verir.

## Modern alternatifler

**Vite** iki ayrı strateji kullanır:

- **Geliştirmede paketlemez.** Tarayıcının yerel ES modül desteğinden yararlanır: tarayıcı her `import`'u ayrı bir istek olarak sorar, Vite yalnızca istenen dosyayı o anda dönüştürür (TS, JSX). Bu yüzden başlangıç süresi uygulamanın boyutundan neredeyse bağımsızdır ve HMR yalnızca değişen modülü yeniler. `node_modules`'taki bağımlılıklar ise bir kez **ön paketlenir**: CommonJS ESM'ye çevrilir, yüzlerce dosyalı paketler tek dosyaya indirilir.
- **Üretimde paketler.** Ağ üzerinden yüzlerce modül yüklemek hâlâ yavaş olduğu için klasik bir derleme yapar. Vite 7'ye kadar bu iş Rollup ile, ön paketleme esbuild ile yapılıyordu. Vite 8'den itibaren ikisinin yerini Rust ile yazılmış, Rollup uyumlu API'ye sahip **Rolldown** aldı; varsayılan JS küçültücü de Oxc oldu. Bu proje Vite 8 kullanıyor.

Bu projenin `web/vite.config.ts` dosyası, yukarıdaki Webpack yapılandırmasının karşılığının ne kadar kısa olduğunu gösterir. TS/JSX, CSS, varlıklar, HTML ve içerik hash'i ön tanımlıdır; yalnızca farklı olanlar yazılır:

```javascript
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': { target: apiTarget, changeOrigin: false },
    },
  },
  build: {
    target: 'es2022',
    // Monaco editörü ayrı ve tembel yüklenen büyük bir parçadır
    chunkSizeWarningLimit: 5000,
  },
});
```

**esbuild** Go ile yazılmış, son derece hızlı bir paketleyici ve dönüştürücüdür. Çoğu zaman tek başına değil, başka araçların (eski Vite sürümleri, tsup) yapı taşı olarak kullanılır. Kütüphane ve Node betiği paketlemek için yeterlidir; ama tip denetimi yapmaz, HMR'li bir geliştirme sunucusu sunmaz ve kod bölmesi yalnızca ESM çıktısında çalışır. Ekosistemdeki diğer adlar: Webpack uyumlu API'ye sahip Rust tabanlı **Rspack** ve Next.js'in paketleyicisi **Turbopack**.

| Durum | Tercih |
| --- | --- |
| Yeni SPA ya da kütüphane | Vite |
| Büyük, olgun bir Webpack projesi; özel loader ve plugin'ler, Module Federation ile mikro önyüzler | Webpack'te kal ya da Rspack'e geç |
| Next.js gibi bir çerçeve | Çerçevenin kendi aracı |
| Kütüphane, CLI ya da Node betiği paketlemek | esbuild ya da onun üzerine kurulu araçlar |

Kavramlar araçtan bağımsızdır: giriş noktası, dönüştürme, kod bölme, tree shaking, içerik hash'i ve source map Vite'ta da aynen vardır.

## Mülakatta sorulur

- **"Loader ile plugin farkı?"** Loader tek bir dosyayı dönüştürür (TS'i JS'e, CSS'i modüle). Plugin derlemenin bütününe kancalanır (HTML üretmek, CSS'i ayırmak, değişken tanımlamak).
- **"Tree shaking nasıl çalışır, ne zaman çalışmaz?"** ESM'nin statik yapısıyla kullanılmayan dışa aktarımlar işaretlenir, küçültücü siler. CommonJS, yan etkili modüller ve yanlış `sideEffects` bildirimi engeller.
- **"Dosya adlarında neden `[contenthash]`?"** Değişmeyen dosyalar sonsuza kadar önbelleğe alınabilsin, değişenler yeni adla anında gelsin diye. `index.html` önbelleğe alınmaz.
- **"Vite geliştirmede neden bu kadar hızlı?"** Kaynak kodu paketlemez; tarayıcının istediği modülü istendiğinde dönüştürür. Bağımlılıklar bir kez ön paketlenir.
- **"Paket 3 MB oldu. Ne yaparsın?"** Analizciyle neyin yer kapladığını bulurum; rotaları ve ağır bileşenleri tembel yüklerim; büyük kütüphaneleri hafif ya da tree shaking'e uygun alternatiflerle değiştiririm; çift sürümleri temizlerim; bütçe koyarım.
- **"Üretimde source map kullanır mısın?"** Evet ama genellikle gizli: haritalar hata izleme aracına yüklenir, herkese sunulmaz.

## Özet

- Paketleyici modül grafiğini kurar, kodu dönüştürür, küçültür, varlıkları işler ve tarayıcıya uygun dosyalar üretir.
- Webpack: entry, output, loader (dosya başına), plugin (derlemenin bütünü), mode.
- Performans: rota bazlı kod bölme, ESM ile tree shaking, `sideEffects`, `[contenthash]` ile uzun süreli önbellek.
- Geliştirmede hızlı `eval` source map, üretimde ayrı ve tercihen gizli harita. Pakete giren her değişken herkese açıktır.
- Yeni projelerde Vite (geliştirmede yerel ESM, üretimde Rolldown/Rollup derlemesi); mevcut büyük projelerde Webpack ya da Rspack.
