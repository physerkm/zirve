// docker-compose.yml ile kurulan bütün yığına (web/nginx -> api -> db, runner) karşı duman testi.
// CI'da yığın ayağa kalktıktan sonra çalışır:
//   STACK_URL=http://localhost:8080 node tests/stack/stack-smoke.mjs
//
// Sınananlar: nginx statik siteyi güvenlik başlıklarıyla sunar ve SPA yönlendirmesi çalışır; API veritabanı
// şemasını kurup içeriği eşitlemiştir; oturum çerezi + CSRF akışıyla kayıt olunur; giriş yapmış kullanıcının
// C# ve Dart alıştırmaları API üzerinden Runner'da derlenip denetlenir (örnek çözüm geçer, başlangıç kodu kalır).
// Bağımlılığı yoktur; Node 22+ yeterlidir.

const base = (process.env.STACK_URL ?? 'http://localhost:8080').replace(/\/$/, '');
let failures = 0;

function check(label, ok, detail = '') {
  console.log(`${ok ? 'GEÇTİ ' : 'KALDI '} ${label}${!ok && detail ? `\n       ${detail}` : ''}`);
  if (!ok) failures++;
  return ok;
}

// ---------------------------------------------------------------- çerezli istemci (tarayıcı gibi)

const cookies = new Map();
let csrfToken = null;

async function request(method, path, body) {
  const headers = { Accept: 'application/json', 'Accept-Language': 'tr' };
  if (cookies.size > 0) headers.Cookie = [...cookies].map(([name, value]) => `${name}=${value}`).join('; ');
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (method !== 'GET' && csrfToken) headers['X-CSRF-TOKEN'] = csrfToken;

  const response = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  for (const cookie of response.headers.getSetCookie()) {
    const [pair] = cookie.split(';');
    const separator = pair.indexOf('=');
    cookies.set(pair.slice(0, separator).trim(), pair.slice(separator + 1).trim());
  }

  const text = await response.text();
  let data;
  try {
    data = text ? JSON.parse(text) : undefined;
  } catch {
    data = text;
  }
  if (data && typeof data === 'object' && typeof data.csrfToken === 'string') csrfToken = data.csrfToken;
  return { status: response.status, headers: response.headers, data, text };
}

// ---------------------------------------------------------------- yığının ayağa kalkmasını bekle

async function waitReady() {
  // İlk açılışta API migration'ları uygular ve bütün içeriği veritabanına eşitler; bu bir dakikayı bulabilir.
  for (let attempt = 0; attempt < 150; attempt++) {
    try {
      const response = await fetch(`${base}/api/tracks`, { headers: { Accept: 'application/json' } });
      if (response.ok) return true;
    } catch {
      // henüz ayağa kalkmadı
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  return false;
}

if (!check('Yığın 5 dakika içinde yanıt veriyor (/api/tracks)', await waitReady())) process.exit(1);

// ---------------------------------------------------------------- web (nginx)

const home = await fetch(`${base}/`);
const homeHtml = await home.text();
check('Ana sayfa 200 ve uygulama kökünü içeriyor', home.ok && homeHtml.includes('id="root"'), `HTTP ${home.status}`);
check('İçerik güvenlik politikası (CSP) gönderiliyor', (home.headers.get('content-security-policy') ?? '').includes("default-src 'self'"));
check('X-Content-Type-Options: nosniff', home.headers.get('x-content-type-options') === 'nosniff');

const deepLink = await fetch(`${base}/tracks/flutter/dart-dili?adim=2`);
check('SPA yönlendirmesi: derin bağlantı index.html döndürüyor', deepLink.ok && (await deepLink.text()).includes('id="root"'), `HTTP ${deepLink.status}`);

const script = homeHtml.match(/src="(\/assets\/[^"]+\.js)"/)?.[1];
const asset = script ? await fetch(base + script) : null;
check('Derlenmiş betik sunuluyor ve uzun süre önbelleğe alınabiliyor', Boolean(asset?.ok) && (asset?.headers.get('cache-control') ?? '').includes('immutable'), script ?? 'index.html içinde betik bulunamadı');

// ---------------------------------------------------------------- API ve içerik

const tracks = await request('GET', '/api/tracks');
check('Öğrenme yolları veritabanından geliyor', tracks.status === 200 && Array.isArray(tracks.data) && tracks.data.length > 0, `HTTP ${tracks.status}`);

const search = await request('GET', `/api/search?q=${encodeURIComponent('ağaç')}`);
check('Türkçe tam metin arama çalışıyor', search.status === 200, `HTTP ${search.status}: ${search.text.slice(0, 200)}`);

// ---------------------------------------------------------------- oturum: çerez + CSRF

const noToken = await request('POST', '/api/auth/register', { email: 'x@example.test', password: 'xxxxxxxx', displayName: 'xx' });
check('CSRF belirteci olmayan istek reddediliyor', noToken.status === 400 && noToken.data?.code === 'csrf_invalid', `HTTP ${noToken.status}: ${noToken.text.slice(0, 200)}`);

const session = await request('GET', '/api/auth/session');
check('Oturum ucu CSRF belirteci veriyor', session.status === 200 && Boolean(csrfToken), `HTTP ${session.status}`);

// Geçerli CSRF belirteciyle bile giriş yapmamış kullanıcı sunucuda kod çalıştıramaz.
const anonymousRun = await request('POST', '/api/tracks/flutter/lessons/dart-dili/exercises/1/run', { code: '', check: false });
check('Girişsiz kullanıcı kod çalıştıramıyor (401)', anonymousRun.status === 401, `HTTP ${anonymousRun.status}`);

const register = await request('POST', '/api/auth/register', {
  email: `duman-${Date.now()}@example.test`,
  password: `Duman-${crypto.randomUUID()}`,
  displayName: 'Duman Testi',
});
const signedIn = check('Kayıt olunuyor ve oturum açılıyor', register.status === 200 && Boolean(register.data?.user), `HTTP ${register.status}: ${register.text.slice(0, 300)}`);

const me = await request('GET', '/api/auth/session');
check('Oturum çerezi sonraki isteklerde tanınıyor', me.status === 200 && Boolean(me.data?.user), `HTTP ${me.status}`);

// ---------------------------------------------------------------- alıştırmalar: API -> Runner

async function exerciseRoundTrip(track, lesson, language) {
  const detail = await request('GET', `/api/tracks/${track}/lessons/${lesson}`);
  const exercises = detail.data?.exercises ?? [];
  const index = exercises.findIndex((exercise) => (exercise.type ?? 'code') === 'code' && exercise.language === language);
  if (!check(`${track}/${lesson}: ${language} alıştırması bulundu`, detail.status === 200 && index >= 0, `HTTP ${detail.status}`)) return;

  const exercise = exercises[index];
  const path = `/api/tracks/${track}/lessons/${lesson}/exercises/${index}/run`;

  const solved = await request('POST', path, { code: exercise.solution, check: true });
  const solvedChecks = solved.data?.checks ?? [];
  check(
    `${language}: örnek çözüm bütün denetimleri geçiyor (${exercise.title})`,
    solved.status === 200 && !solved.data?.error && solvedChecks.length > 0 && solvedChecks.every((item) => item.passed),
    `HTTP ${solved.status}: ${solved.text.slice(0, 400)}`,
  );

  const starter = await request('POST', path, { code: exercise.starter, check: true });
  check(
    `${language}: başlangıç kodu en az bir denetimde kalıyor`,
    starter.status === 200 && (starter.data?.error || (starter.data?.checks ?? []).some((item) => !item.passed)),
    `HTTP ${starter.status}: ${starter.text.slice(0, 400)}`,
  );
}

if (signedIn) {
  await exerciseRoundTrip('kutuphane-api', 'faz-1-domain-katmani', 'csharp');
  await exerciseRoundTrip('flutter', 'dart-dili', 'dart');
}

console.log(failures === 0 ? '\nBütün denetimler geçti.' : `\n${failures} denetim kaldı.`);
process.exit(failures === 0 ? 0 : 1);
