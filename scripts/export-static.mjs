// Okuma sürümü (zirve.web.app) için veriyi dışa aktarır: çalışan API'yi gezer ve yanıtlarını iki dilde
// statik JSON dosyalarına yazar. İstemci okuma modunda (VITE_STATIC_SITE=true) bu dosyaları okur
// (bkz. web/src/lib/staticSite.ts). İçerik ayrıştırma mantığı ikinci kez yazılmaz; veri, tam sürümün
// gösterdiğiyle birebir aynıdır.
//
//   node scripts/export-static.mjs <api-adresi> <çıktı-klasörü> [site-adresi]
//   node scripts/export-static.mjs http://localhost:5080 web/dist/data https://zirve.web.app
//
// Site adresi verilirse arama motorları için çıktı klasörünün üstüne (web/dist) sitemap.xml ve robots.txt yazılır.
//
// API'nin istek sınırı bu betik için yükseltilmelidir (ör. RateLimiting__GlobalPerMinute=100000).
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const [base = 'http://localhost:5080', output = 'web/dist/data', siteUrl] = process.argv.slice(2);
const locales = ['tr', 'en'];
const parallelism = 8;

let cookies = '';
let csrfToken = '';
let written = 0;

// Site haritasındaki sayfalar. Dil istemcide seçildiği için her sayfanın tek bir adresi vardır.
const sitePaths = new Set(['/', '/roles', '/tracks', '/problems', '/quizzes', '/about']);

// Rol sayfaları API'den değil istemcideki web/src/lib/roles.ts dosyasından gelir; adresleri oradan okunur.
const rolesSource = await readFile(new URL('../web/src/lib/roles.ts', import.meta.url), 'utf8');
for (const [, slug] of rolesSource.matchAll(/^  slug: '([^']+)',$/gm)) sitePaths.add(`/roles/${slug}`);

async function call(method, path, locale, body) {
  const headers = { Accept: 'application/json', 'Accept-Language': locale };
  if (cookies) headers.Cookie = cookies;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (method !== 'GET') headers['X-CSRF-TOKEN'] = csrfToken;

  const response = await fetch(base + '/api' + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const setCookies = response.headers.getSetCookie?.() ?? [];
  if (setCookies.length) {
    cookies = setCookies.map((cookie) => cookie.split(';')[0]).join('; ');
  }

  if (!response.ok) throw new Error(`${method} ${path} (${locale}) → HTTP ${response.status}: ${await response.text()}`);
  return response.json();
}

async function save(locale, path, data) {
  const file = join(output, locale, `${path}.json`);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(data));
  written++;
}

/** Görevleri en fazla `parallelism` kadar eşzamanlı çalıştırır. */
async function inParallel(items, task) {
  const queue = [...items];
  await Promise.all(Array.from({ length: parallelism }, async () => {
    while (queue.length) await task(queue.shift());
  }));
}

// Test cevapları için anonim bir oturum ve CSRF belirteci (POST isteği gerekir; kaydedilmez).
csrfToken = (await call('GET', '/auth/session', 'tr')).csrfToken;

for (const locale of locales) {
  const searchIndex = [];
  const lower = (text) => (text ?? '').toLocaleLowerCase(locale);

  // ---------------------------------------------------------------- yollar ve dersler
  const tracks = await call('GET', '/tracks', locale);
  await save(locale, '/tracks', tracks);

  await inParallel(tracks, async (track) => {
    const detail = await call('GET', `/tracks/${track.slug}`, locale);
    await save(locale, `/tracks/${track.slug}`, detail);
    sitePaths.add(`/tracks/${track.slug}`);

    const lessons = detail.modules.flatMap((module) => module.lessons);
    for (const lesson of lessons) {
      sitePaths.add(`/tracks/${track.slug}/${lesson.slug}`);
      searchIndex.push({
        type: 'lesson', slug: lesson.slug, trackSlug: track.slug, trackTitle: track.title,
        title: lesson.title, summary: lesson.summary, text: lower(`${lesson.title} ${lesson.summary}`),
      });
    }

    await inParallel(lessons, async (lesson) => {
      await save(locale, `/tracks/${track.slug}/lessons/${lesson.slug}`, await call('GET', `/tracks/${track.slug}/lessons/${lesson.slug}`, locale));
    });
  });

  // ---------------------------------------------------------------- testler
  const quizzes = await call('GET', '/quizzes', locale);
  await save(locale, '/quizzes', quizzes);

  await inParallel(quizzes, async (quiz) => {
    await save(locale, `/quizzes/${quiz.slug}`, await call('GET', `/quizzes/${quiz.slug}`, locale));
    sitePaths.add(`/quizzes/${quiz.slug}`);

    // Boş bir deneme, her sorunun doğru şıklarını ve açıklamasını döndürür; tarayıcıda puanlama bununla yapılır.
    const attempt = await call('POST', `/quizzes/${quiz.slug}/attempts`, locale, { answers: {}, durationSeconds: 0 });
    await save(locale, `/quizzes/${quiz.slug}.answers`, {
      questions: attempt.questions.map(({ id, correctOptionIds, explanation }) => ({ id, correctOptionIds, explanation })),
    });

    searchIndex.push({
      type: 'quiz', slug: quiz.slug, title: quiz.title, trackTitle: quiz.track.title,
      text: lower(`${quiz.title} ${quiz.description}`),
    });
  });

  // ---------------------------------------------------------------- problemler
  const problems = await call('GET', '/problems', locale);
  await save(locale, '/problems', problems);

  await inParallel(problems, async (problem) => {
    const detail = await call('GET', `/problems/${problem.slug}`, locale);
    await save(locale, `/problems/${problem.slug}`, detail);
    sitePaths.add(`/problems/${problem.slug}`);

    if (detail.hasEditorial) {
      await save(locale, `/problems/${problem.slug}/editorial`, await call('GET', `/problems/${problem.slug}/editorial`, locale));
    }

    // Bütün testler: "Gönder", JavaScript/TypeScript çözümlerini tarayıcıda bunlarla değerlendirir.
    await save(locale, `/problems/${problem.slug}/tests`, await call('GET', `/problems/${problem.slug}/tests`, locale));

    searchIndex.push({
      type: 'problem', slug: problem.slug, number: problem.number, title: problem.title, difficulty: problem.difficulty,
      text: lower(`${problem.number} ${problem.title}`),
    });
  });

  // Sıra kararlı olsun: yol/numara sırası.
  searchIndex.sort((a, b) => (a.number ?? 0) - (b.number ?? 0) || a.slug.localeCompare(b.slug));
  await save(locale, '/search', searchIndex);

  console.log(`${locale}: ${tracks.length} yol, ${quizzes.length} test, ${problems.length} problem`);
}

console.log(`${written} dosya yazıldı → ${output}`);

// ---------------------------------------------------------------- arama motorları
if (siteUrl) {
  const site = siteUrl.replace(/\/+$/, '');
  const root = dirname(output);
  const escape = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const urls = [...sitePaths].sort().map((path) => `  <url><loc>${escape(site + path)}</loc></url>`);

  const sitemap = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls,
    '</urlset>',
    '',
  ].join('\n');
  await writeFile(join(root, 'sitemap.xml'), sitemap);
  await writeFile(join(root, 'robots.txt'), ['User-agent: *', 'Allow: /', '', `Sitemap: ${site}/sitemap.xml`, ''].join('\n'));
  console.log(`sitemap.xml (${urls.length} adres) ve robots.txt yazıldı → ${root}`);
}
