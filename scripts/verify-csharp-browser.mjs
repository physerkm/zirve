// Web uygulamasının tarayıcıdaki C# çalıştırıcısını (web/src/lib/exercises/csharpRunner.ts: worker, .NET WebAssembly
// ve değerlendiriciler) sitedeki bütün C# içeriğiyle sınar:
//   - deneme alanının betik kipi: birkaç örnek,
//   - problemler: bütün C# referans çözümleri, bütün testleriyle, arayüzün kullandığı yoldan
//     (web/src/lib/problems/browserJudge.ts) kabul edilmeli (sunucuda: ContentValidationTests); ayrıca süre aşımı,
//     çalışma ve derleme hatası, yanlış yanıt ve İngilizce iletiler için birkaç örnek,
//   - ders alıştırmaları: kurallar sunucudaki tests/Zirve.Tests/Content/ServerExerciseContentTests.cs ile aynıdır:
//     örnek çözüm (Türkçe ve İngilizce) hatasız çalışmalı ve bütün denetimleri geçmeli; başlangıç kodu derlenmeli,
//     en az bir denetimde kalmalı ve hiçbir denetimi "derlenemedi" olmamalı. Yalnızca sunucuda çalışan (serverOnly)
//     alıştırmalar atlanır.
//
// Uygulama Vite geliştirme sunucusunda açılır; C# worker'ına yayındakiyle (firebase.json) aynı içerik politikası
// (CSP) uygulanır: politika çalışma zamanını engellerse bütün alıştırmalar düşer.
//
//   node scripts/build-csharp-runner.mjs      (bir kez; web/public/csharp)
//   node scripts/verify-csharp-browser.mjs [süzgeç]
// Süzgeç verilirse yalnızca adında geçen problemler ve alıştırmalar sınanır (ör. "problems/001", "temeller/01").
// Tarayıcı yolu BROWSER (ya da CHROME_PATH) ortam değişkeniyle verilebilir; verilmezse bilinen yerlerde aranır.
// FROM=<n> verilirse n. alıştırmadan (1'den sayılır) başlar. Bir şey kurala uymazsa çıkış kodu 1 olur.
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const web = join(root, 'web');
const requireWeb = createRequire(join(web, 'package.json'));
const { parse } = requireWeb('yaml');
const [filter = ''] = process.argv.slice(2);

if (!existsSync(join(web, 'public/csharp/_framework/dotnet.js'))) {
  console.error('C# çalıştırıcısı derlenmemiş: önce node scripts/build-csharp-runner.mjs');
  process.exit(1);
}

function* yamlFiles(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) yield* yamlFiles(path);
    else if (entry.name.endsWith('.yaml')) yield path;
  }
}

// Problemler: ön bilgi (imza), testler ve C# referans çözümü, içerik yükleyicisinin (ContentLoader.cs) okuduğu gibi.
const problems = [];
for (const name of readdirSync(join(root, 'content/problems')).filter((n) => n.endsWith('.md')).sort()) {
  const label = `problems/${name}`;
  if (!label.includes(filter)) continue;
  const text = readFileSync(join(root, 'content/problems', name), 'utf8').replaceAll('\r\n', '\n');
  const meta = parse(text.match(/^---\n([\s\S]*?)\n---\n/)[1]);
  const solution = text.match(/\n```csharp solution\n([\s\S]*?)\n```\n/)?.[1];
  const testsJson = text.slice(text.indexOf('\n## Testler')).match(/```json\n([\s\S]*?)\n```/)[1];
  if (!solution) continue;
  const kind = meta.kind ?? 'function';
  const spec = { kind, name: kind === 'class' ? meta.class : meta.function, params: [], returns: '', methods: [], compare: meta.compare ?? 'exact' };
  const tests = JSON.parse(testsJson).map((test, index) => ({ id: index + 1, args: test.args, ops: test.ops, expected: test.expected, sample: true }));
  problems.push({ label, slug: name.replace(/\.md$/, ''), spec, tests, solution: solution + '\n' });
}

const exercises = [];
const skipped = [];
for (const file of yamlFiles(join(root, 'content/exercises'))) {
  const items = parse(readFileSync(file, 'utf8'))?.exercises ?? [];
  const englishFile = join(root, 'content/en', relative(join(root, 'content'), file));
  const english = existsSync(englishFile) ? parse(readFileSync(englishFile, 'utf8'))?.exercises ?? [] : [];
  items.forEach((exercise, index) => {
    if (exercise.language !== 'csharp' || (exercise.type ?? 'code') !== 'code') return;
    const label = `${relative(join(root, 'content/exercises'), file).replaceAll('\\', '/')} › ${index + 1}. ${exercise.title}`;
    if (!label.includes(filter)) return;
    if (exercise.serverOnly) {
      skipped.push(label);
      return;
    }
    // İçerik yükleyicisi (ContentLoader) gibi: denetimin türü dolu alandan gelir, değer kırpılır.
    const checks = exercise.checks.map((check) => {
      const kind = ['test', 'output', 'pattern'].find((k) => check[k] !== undefined);
      return { name: check.name, kind, value: String(check[kind]).replaceAll('\r\n', '\n').trim() };
    });
    exercises.push({ label, exercise: { ...exercise, checks }, english: english[index] });
  });
}
exercises.splice(0, Math.max(0, Number(process.env.FROM ?? 1) - 1));

// Yayındaki C# worker politikası (firebase.json); nginx'teki (deploy/nginx.conf) bununla aynıdır.
const firebase = JSON.parse(readFileSync(join(root, 'firebase.json'), 'utf8'));
const workerPolicy = firebase.hosting.headers
  .find((rule) => rule.source === '/assets/csharp.worker-*.js')
  .headers.find((header) => header.key === 'Content-Security-Policy').value;

const { createServer } = await import(pathToFileURL(requireWeb.resolve('vite')).href);
const server = await createServer({
  root: web,
  configFile: join(web, 'vite.config.ts'),
  logLevel: 'error',
  server: { port: 0, strictPort: false, open: false },
  plugins: [
    {
      name: 'csharp-worker-csp',
      configureServer(vite) {
        vite.middlewares.use((request, response, next) => {
          if (request.url?.includes('csharp.worker')) response.setHeader('Content-Security-Policy', workerPolicy);
          next();
        });
      },
    },
  ],
});
await server.listen();
const url = server.resolvedUrls.local[0];

// Tarayıcı: BROWSER ile verilen ya da bilinen yerlerdeki ilk Chromium tabanlı tarayıcı (web/tests/exercises.html.test.ts ile aynı).
const browserPath = [
  process.env.BROWSER,
  process.env.CHROME_PATH,
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/usr/bin/microsoft-edge',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
].find((path) => path && existsSync(path));
if (!browserPath) {
  console.error('Chrome ya da Edge bulunamadı; BROWSER ile yolunu verin.');
  process.exit(1);
}

// Hata ayıklama kapısını tarayıcı seçer ve profil klasörüne yazar: rastgele seçilen bir kapı başka bir süreçle çakışabilir.
const profile = mkdtempSync(join(tmpdir(), 'zirve-csharp-'));
const browser = spawn(
  browserPath,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    // Tarayıcının dili her makinede İngilizce: .NET kültür verisini tarayıcının diline göre seçebilir; Türkçe bir
    // tarayıcıda gizlenen bir eksik (ör. İngilizce tarayıcıda tr-TR kültürünün olmaması) yerelde de görünsün.
    '--lang=en-US',
    '--remote-debugging-port=0',
    `--user-data-dir=${profile}`,
    // Ubuntu 24.04'te (GitHub Actions) Chrome'un kendi sandbox'ı AppArmor yüzünden açılamıyor; açılan sayfa yerel sunucudur.
    ...(process.platform === 'linux' ? ['--no-sandbox'] : []),
    'about:blank',
  ],
  { stdio: 'ignore', detached: process.platform !== 'win32' },
);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Tarayıcıyı bütün alt süreçleriyle kapatır; yalnızca ana süreci öldürmek GPU, ağ ve çizim süreçlerini geride bırakır.
// Betik hata verip yarıda kalsa da çalışır.
let browserClosed = false;
function closeBrowser() {
  if (browserClosed) return;
  browserClosed = true;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(browser.pid), '/T', '/F'], { stdio: 'ignore' });
    // Edge bazı alt süreçlerini başlatılan sürecin ağacının dışında açar; bunlar bu çalıştırmanın profil klasöründen tanınır.
    spawnSync(
      'powershell',
      [
        '-NoProfile',
        '-Command',
        `Get-CimInstance Win32_Process -Filter "Name='msedge.exe' OR Name='chrome.exe'" | Where-Object { $_.CommandLine -like '*${profile}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`,
      ],
      { stdio: 'ignore' },
    );
  }
  else {
    try {
      process.kill(-browser.pid, 'SIGKILL');
    } catch {
      browser.kill('SIGKILL');
    }
  }
}
process.on('exit', closeBrowser);

// Tarayıcıyı kendi komutuyla (CDP Browser.close) kapatır: Edge, Windows'ta alt süreçlerinin bir kısmını başlatılan
// sürecin dışında açar ve taskkill /T bunları yakalayamaz. Kapanmazsa yukarıdaki zorla kapatma devreye girer.
async function shutdownBrowser() {
  try {
    const { webSocketDebuggerUrl } = await (await fetch(`http://127.0.0.1:${debuggingPort}/json/version`)).json();
    const socket = new WebSocket(webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve);
      socket.addEventListener('error', reject);
    });
    const exited = new Promise((resolve) => browser.once('exit', resolve));
    socket.send(JSON.stringify({ id: 1, method: 'Browser.close' }));
    await Promise.race([exited, sleep(5000)]);
  } catch {
    // Tarayıcı zaten kapanmış ya da yanıt vermiyor.
  }
  closeBrowser();
}

// Yavaş bir CI makinesinde tarayıcının açılması birkaç saniyeyi bulabilir: bir dakikaya kadar beklenir.
let target;
let debuggingPort;
for (let i = 0; i < 300 && !target; i++) {
  try {
    debuggingPort = readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0];
    target = (await (await fetch(`http://127.0.0.1:${debuggingPort}/json/list`)).json()).find((t) => t.type === 'page');
  } catch {}
  if (!target) await sleep(200);
}
if (!target) {
  console.error(`Tarayıcı bir dakikada açılmadı: ${browserPath}`);
  process.exit(1);
}
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let id = 0;
const pending = new Map();
ws.addEventListener('message', (e) => {
  const msg = JSON.parse(e.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg.result ?? msg.error); pending.delete(msg.id); }
  // Worker'lardaki hatalar ve konsol uyarıları (ör. içerik politikasının engellediği bir yükleme) gösterilir.
  if (msg.method === 'Target.attachedToTarget') {
    ws.send(JSON.stringify({ id: ++id, sessionId: msg.params.sessionId, method: 'Runtime.enable' }));
    ws.send(JSON.stringify({ id: ++id, sessionId: msg.params.sessionId, method: 'Log.enable' }));
    ws.send(JSON.stringify({ id: ++id, sessionId: msg.params.sessionId, method: 'Runtime.runIfWaitingForDebugger' }));
  }
  if (msg.method === 'Runtime.exceptionThrown') console.log(`  [tarayıcı] ${msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text}`);
  if (msg.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(msg.params.type)) {
    console.log(`  [tarayıcı ${msg.params.type}] ${msg.params.args.map((a) => a.value ?? a.description ?? '').join(' ')}`);
  }
  if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error' && !msg.params.entry.url?.endsWith('/favicon.ico')) console.log(`  [tarayıcı] ${msg.params.entry.text}${msg.params.entry.url ? ` (${msg.params.entry.url})` : ""}`);
});
// Tarayıcı ya da sekme çökerse bekleyen istekler sessizce asılı kalmasın.
ws.addEventListener('close', () => {
  for (const resolve of pending.values()) resolve({ exceptionDetails: { text: 'Tarayıcı bağlantısı koptu (sekme ya da tarayıcı çöktü).' } });
  pending.clear();
});
const send = (method, params = {}) => new Promise((r) => { const n = ++id; pending.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
const evaluate = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  return r.result.value;
};

await send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true });
await send('Runtime.enable');
await send('Log.enable');

// Uygulamanın kendisi açılmaz (API ister); aynı kökenden düz bir dosya yeterli: modüller oradan içe aktarılır.
await send('Page.navigate', { url: new URL('/theme-init.js', url).href });
await sleep(1500);
console.log(`tarayıcı dili: ${await evaluate('navigator.language')}`);
// Uygulamanın kendi modülleri: ham sonuç (derlendi mi) ve onu arayüzdekiyle aynı biçimde değerlendiren işlev.
const modules = `(window.__m ??= Promise.all([import('/src/lib/exercises/csharpRunner.ts'), import('/src/lib/exercises/csharp.ts')]))`;
const started = Date.now();
await evaluate(`${modules}.then(([r]) => r.executeCSharp({ code: 'Console.WriteLine(1);', checks: [], locale: 'tr' }))`);
console.log(`hazır: ${Date.now() - started} ms (çalışma zamanı + derleyici + ilk çalıştırma); ${exercises.length} C# alıştırması${skipped.length ? `, ${skipped.length} yalnızca sunucuda (atlandı)` : ''}\n`);

/** Ham sonuç ve arayüzdeki değerlendirme (denetim sonuçları). */
const run = (exercise, code, locale) => evaluate(`${modules}.then(async ([r, j]) => {
  const request = { code: ${JSON.stringify(code)}, setup: ${JSON.stringify(exercise.setup ?? undefined)}, checks: ${JSON.stringify(exercise.checks)}, locale: '${locale}' };
  const raw = await r.executeCSharp(request);
  return { raw, judged: j.judgeCSharp(raw, request.code, request.checks, request.locale) };
})`);

const describe = ({ raw, judged }) => raw.timedOut ? 'süre aşıldı'
  : !raw.compiled ? `derlenmedi: ${raw.errors.map((e) => `[${e.line}] ${e.message}`).join(' | ')}`
  : judged.error ? `çalışma hatası: ${judged.error.message}` : 'çalıştı';

const failures = [];

// Deneme alanı: serbest kod, sunucudaki betik kipiyle (üst düzey ifadeler, hazır using'ler) ve arayüzün gösterdiği
// biçimde (src/lib/playground/result.ts) sınanır.
const scriptModules = `(window.__s ??= Promise.all([import('/src/lib/exercises/csharpRunner.ts'), import('/src/lib/playground/result.ts')]))`;
const runScript = (code, locale = 'tr') => evaluate(`${scriptModules}.then(async ([r, p]) =>
  p.fromCSharp(await r.executeCSharpScript(${JSON.stringify(code)}, '${locale}'), 0, '${locale}'))`);
const scriptCases = [
  {
    name: 'üst düzey await, LINQ ve hazır using\'ler',
    code: 'var kareler = new[] { 3, 1, 2 }.Select(n => n * n).Order();\nawait Task.Delay(10);\nConsole.WriteLine(string.Join(",", kareler));',
    expect: (r) => r.status === 'completed' && r.stdout === '1,4,9\n',
  },
  {
    name: 'hata çıktısı ayrı tutulur',
    code: 'Console.WriteLine("çıktı");\nConsole.Error.WriteLine("uyarı");',
    expect: (r) => r.status === 'completed' && r.stdout === 'çıktı\n' && r.stderr === 'uyarı',
  },
  {
    name: 'çalışma hatası',
    code: 'Console.WriteLine("önce");\nint[] dizi = [];\nConsole.WriteLine(dizi[1]);',
    expect: (r) => r.status === 'runtimeError' && r.stdout === 'önce\n' && /IndexOutOfRangeException/.test(r.stderr),
  },
  {
    name: 'derleme hatasının satırı ve sütunu',
    code: 'var x = 1;\nConsole.WriteLine(y);',
    expect: (r) => r.status === 'compileError' && r.diagnostics.some((d) => d.line === 2 && d.column === 19 && /CS0103/.test(d.message)),
  },
  {
    name: 'çıktı sınırı',
    code: 'for (var i = 0; i < 100_000; i++) Console.WriteLine("satır " + i);',
    expect: (r) => r.status === 'outputLimit' && r.stdout.endsWith('[çıktı kesildi]'),
  },
  {
    name: 'İngilizce iletiler',
    locale: 'en',
    code: 'for (var i = 0; i < 100_000; i++) Console.WriteLine(i);',
    expect: (r) => r.status === 'outputLimit' && r.stdout.endsWith('[output truncated]'),
  },
];
for (const { name, code, locale, expect } of scriptCases) {
  const result = await runScript(code, locale);
  const ok = expect(result);
  console.log(`${ok ? '✓' : '✗'} deneme alanı › ${name}`);
  if (!ok) {
    console.log(`    sonuç: ${JSON.stringify({ ...result, stdout: result.stdout?.slice(-200) })}`);
    failures.push(`deneme alanı › ${name}`);
  }
}
console.log('');

// Problemler: arayüzün kullandığı yol (judgeInBrowser). "run" kipi testleri problemden alır; burada bütün testler verilir.
const problemModules = `(window.__p ??= import('/src/lib/problems/browserJudge.ts'))`;
const judgeProblem = (problem, code, locale = 'tr') => evaluate(`${problemModules}.then(async (b) => {
  document.documentElement.lang = '${locale}';
  const problem = { slug: ${JSON.stringify(problem.slug)}, spec: ${JSON.stringify(problem.spec)}, sampleTests: ${JSON.stringify(problem.tests)} };
  return b.judgeInBrowser({ problem, language: 'csharp', code: ${JSON.stringify(code)}, mode: 'run', editorPath: '' });
})`);
const summary = (r) => `${r.verdict} ${r.passedCount}/${r.totalCount}${r.message ? ` (${r.message})` : ''}${r.diagnostics.length ? ` [${r.diagnostics.map((d) => `${d.line}:${d.column} ${d.message}`).join(' | ')}]` : ''}`;

const twoSum = problems.find((p) => p.slug === '001-iki-sayinin-toplami');
if (twoSum) {
  const body = (inner) => `public class Solution\n{\n    public int[] TwoSum(int[] nums, int target)\n    {\n${inner}\n    }\n}\n`;
  const problemCases = [
    {
      name: 'yanlış yanıt ve test başına çıktı',
      code: body('        Console.WriteLine("deneme " + nums.Length);\n        return new[] { 0, 0 };'),
      expect: (r) => r.verdict === 'wrongAnswer' && r.passedCount === 0 && r.tests[0].stdout === 'deneme 4\n',
    },
    {
      name: 'çalışma hatası',
      code: body('        return new[] { nums[100], 0 };'),
      expect: (r) => r.verdict === 'runtimeError' && /IndexOutOfRangeException/.test(r.tests[0].error),
    },
    {
      name: 'derleme hatasının satırı ve sütunu',
      code: body('        return yok;'),
      expect: (r) => r.verdict === 'compileError' && r.diagnostics.some((d) => d.line === 5 && d.column === 16 && /CS0103/.test(d.message)),
    },
    {
      name: 'sonsuz döngü: önceki testler korunur, süreyi aşan test işaretlenir',
      code: body('        if (target == 0) while (true) { }\n        for (var i = 0; i < nums.Length; i++)\n            for (var j = i + 1; j < nums.Length; j++)\n                if (nums[i] + nums[j] == target) return new[] { i, j };\n        return null;'),
      expect: (r) => r.verdict === 'timeLimitExceeded' && r.passedCount === 4 && r.tests[4].status === 'timeout' && r.tests[5].status === 'skipped',
    },
    {
      name: 'süre aşımından sonra çalıştırıcı yeniden açılır',
      code: twoSum.solution,
      expect: (r) => r.verdict === 'accepted',
    },
    {
      name: 'İngilizce iletiler (metot bulunamadı)',
      locale: 'en',
      code: 'public class Solution\n{\n    public int[] Other(int[] nums, int target) => nums;\n}\n',
      expect: (r) => r.verdict === 'runtimeError' && /^No method 'twoSum'/.test(r.tests[0].error),
    },
  ];
  for (const { name, code, locale, expect } of problemCases) {
    const result = await judgeProblem(twoSum, code, locale);
    const ok = expect(result);
    console.log(`${ok ? '✓' : '✗'} problem › ${name}`);
    if (!ok) {
      console.log(`    sonuç: ${summary(result)}; testler: ${JSON.stringify(result.tests.map((t) => [t.status, t.error ?? '']))}`);
      failures.push(`problem › ${name}`);
    }
  }
  console.log('');
}

let slowestTest = { ms: 0 };
for (const problem of problems) {
  const t = Date.now();
  let line;
  try {
    const result = await judgeProblem(problem, problem.solution);
    const slowest = result.tests.reduce((a, b) => (b.durationMs > a.durationMs ? b : a), { durationMs: 0 });
    if (slowest.durationMs > slowestTest.ms) slowestTest = { ms: slowest.durationMs, label: `${problem.label} #${slowest.id}` };
    line = result.verdict === 'accepted' ? null : summary(result);
    console.log(`${line ? '✗' : '✓'} ${problem.label} (${Date.now() - t} ms; testler ${result.durationMs} ms, en yavaşı ${Math.round(slowest.durationMs)} ms)`);
  } catch (error) {
    line = `tarayıcı hatası: ${error.message}`;
    console.log(`✗ ${problem.label}`);
  }
  if (line) {
    console.log(`    ${line}`);
    failures.push(problem.label);
  }
}
if (problems.length) {
  const problemFailures = failures.filter((f) => f.startsWith('problems/')).length;
  console.log(`\n${problems.length - problemFailures}/${problems.length} problemin C# çözümü kabul edildi; en yavaş test: ${Math.round(slowestTest.ms)} ms (${slowestTest.label ?? '-'})\n`);
}
for (const { label, exercise, english } of exercises) {
  const problems = [];
  let slowest = 0;
  const variants = [['tr', exercise.solution, exercise.starter], ['en', english?.solution, english?.starter]];
  const seen = new Set();
  let connectionLost = false;
  try {
    for (const [locale, solution, starter] of variants) {
      if (solution && !seen.has(`s${solution}`)) {
        seen.add(`s${solution}`);
        const t = Date.now();
        const result = await run(exercise, solution, locale);
        slowest = Math.max(slowest, Date.now() - t);
        const failed = result.judged.checks.filter((c) => !c.passed);
        if (!result.raw.compiled || result.judged.error || result.raw.timedOut) problems.push(`çözüm (${locale}) ${describe(result)}`);
        else if (failed.length) problems.push(`çözüm (${locale}) şu denetimlerde kaldı: ${failed.map((c) => `${c.name}${c.error ? ` (${c.error})` : c.actual !== undefined ? ` (çıktı: ${JSON.stringify(c.actual)})` : ''}`).join('; ')}`);
      }

      if (starter && !seen.has(`b${starter}`)) {
        seen.add(`b${starter}`);
        const t = Date.now();
        const result = await run(exercise, starter, locale);
        slowest = Math.max(slowest, Date.now() - t);
        const checks = result.judged.checks;
        if (!result.raw.compiled) problems.push(`başlangıç kodu (${locale}) ${describe(result)}`);
        else if (checks.every((c) => c.passed)) problems.push(`başlangıç kodu (${locale}) bütün denetimleri geçti`);
        if (checks.some((c) => c.error?.startsWith('Denetim derlenemedi') || c.error?.startsWith('The check could not'))) {
          problems.push(`başlangıç kodu (${locale}) bir denetimi derleyemedi`);
        }
      }
    }

  } catch (error) {
    problems.push(`tarayıcı hatası: ${error.message}`);
    connectionLost = /bağlantısı koptu/.test(error.message);
  }

  console.log(`${problems.length ? '✗' : '✓'} ${label} (${slowest} ms)`);
  for (const problem of problems) console.log(`    ${problem}`);
  if (problems.length) failures.push(label);
  if (connectionLost) {
    console.log(`\nTarayıcı bağlantısı koptu; ${exercises.indexOf(exercises.find((e) => e.label === label)) + 1}. alıştırmada durdu.`);
    break;
  }
}

console.log(`\n${exercises.length - failures.filter((f) => !/^(deneme alanı|problem)/.test(f)).length}/${exercises.length} alıştırma kurala uydu; toplam ${Math.round((Date.now() - started) / 1000)} s`);
ws.close();
await shutdownBrowser();
await server.close();
process.exitCode = failures.length ? 1 : 0;
