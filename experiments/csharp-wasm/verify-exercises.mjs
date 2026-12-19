// Sitedeki bütün C# ders alıştırmalarını tarayıcı çalıştırıcısında sınar. Kurallar sunucudaki
// tests/Zirve.Tests/Content/ServerExerciseContentTests.cs ile aynıdır:
//   - örnek çözüm (Türkçe ve İngilizce) hatasız çalışmalı ve bütün denetimleri geçmeli,
//   - başlangıç kodu derlenmeli, en az bir denetimde kalmalı ve hiçbir denetimi "derlenemedi" olmamalı.
// "test" denetimleri tarayıcıda kodla aynı programda, "output" ve "pattern" denetimleri burada, sunucudaki
// ExerciseJudge ile aynı biçimde değerlendirilir.
//
//   node verify-exercises.mjs <url> [süzgeç]
// Tarayıcı yolu BROWSER ortam değişkeniyle değiştirilebilir. FROM=<n> verilirse n. alıştırmadan (1'den sayılır) başlar. Bir alıştırma kurala uymazsa çıkış kodu 1 olur.
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const { parse } = createRequire(join(root, 'web/package.json'))('yaml');
const [url, filter = ''] = process.argv.slice(2);

function* yamlFiles(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) yield* yamlFiles(path);
    else if (entry.name.endsWith('.yaml')) yield path;
  }
}

const exercises = [];
for (const file of yamlFiles(join(root, 'content/exercises'))) {
  const items = parse(readFileSync(file, 'utf8'))?.exercises ?? [];
  const englishFile = join(root, 'content/en', relative(join(root, 'content'), file));
  const english = existsSync(englishFile) ? parse(readFileSync(englishFile, 'utf8'))?.exercises ?? [] : [];
  items.forEach((exercise, index) => {
    if (exercise.language !== 'csharp') return;
    const label = `${relative(join(root, 'content/exercises'), file).replaceAll('\\', '/')} › ${index + 1}. ${exercise.title}`;
    if (label.includes(filter)) exercises.push({ label, exercise, english: english[index] });
  });
}
exercises.splice(0, Math.max(0, Number(process.env.FROM ?? 1) - 1));

const normalize = (text) => text.replaceAll('\r\n', '\n').replace(/[ \t]+$/gm, '').trim();

/** Sunucudaki ExerciseJudge'ın denetim değerlendirmesi. */
function judge(exercise, code, result) {
  const codeFailed = !result.compiled || Boolean(result.error) || Boolean(result.timedOut);
  let testIndex = 0;
  return exercise.checks.map((check) => {
    if (check.pattern !== undefined) return { name: check.name, passed: new RegExp(check.pattern).test(code) };
    if (check.test !== undefined) {
      const outcome = result.tests?.find((t) => t.id === testIndex);
      testIndex++;
      if (!outcome || !result.compiled) return { name: check.name, passed: false, skipped: true };
      return { name: check.name, passed: outcome.actual === true && !outcome.error, error: outcome.error };
    }
    if (codeFailed) return { name: check.name, passed: false, skipped: true };
    return { name: check.name, passed: normalize(String(check.output)) === normalize(result.output ?? ''), actual: normalize(result.output ?? '') };
  });
}

const browserPath = process.env.BROWSER ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const port = 9300 + Math.floor(Math.random() * 500);
const browser = spawn(browserPath, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'edge-'))}`, '--no-first-run', 'about:blank']);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Tarayıcıyı bütün alt süreçleriyle kapatır; yalnızca ana süreci öldürmek GPU, ağ ve çizim süreçlerini geride bırakır.
// Betik hata verip yarıda kalsa da çalışır.
let browserClosed = false;
function closeBrowser() {
  if (browserClosed) return;
  browserClosed = true;
  if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(browser.pid), '/T', '/F'], { stdio: 'ignore' });
  else browser.kill();
}
process.on('exit', closeBrowser);
let target;
for (let i = 0; i < 50 && !target; i++) {
  try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'); } catch {}
  if (!target) await sleep(200);
}
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let id = 0;
const pending = new Map();
ws.addEventListener('message', (e) => {
  const msg = JSON.parse(e.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg.result ?? msg.error); pending.delete(msg.id); }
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

await send('Page.navigate', { url });
await sleep(1000);
const runner = `(window.__r ??= import('./runner.js').then(m => new m.CSharpRunner({ runTimeoutMs: 15000 })))`;
const ready = await evaluate(`${runner}.then(r => r.ready())`);
console.log(`hazır: çalışma zamanı ${ready.runtimeMs} ms, derleyici hazırlığı ${ready.prepareMs} ms; ${exercises.length} C# alıştırması\n`);

const run = (exercise, code, locale) => evaluate(
  `${runner}.then(r => r.runExercise(${JSON.stringify(code)}, ${JSON.stringify(exercise.checks.filter((c) => c.test !== undefined).map((c) => String(c.test)))}, ${JSON.stringify(exercise.setup ?? null)}, { locale: '${locale}' }))`,
);

const describe = (result) => result.timedOut ? 'süre aşıldı'
  : !result.compiled ? `derlenmedi: ${result.errors.map((e) => `[${e.line}] ${e.message}`).join(' | ')}`
  : result.error ? `çalışma hatası: [${result.error.line ?? '-'}] ${result.error.message}` : 'çalıştı';

const failures = [];
const started = Date.now();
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
        const failed = judge(exercise, solution, result).filter((c) => !c.passed);
        if (!result.compiled || result.error || result.timedOut) problems.push(`çözüm (${locale}) ${describe(result)}`);
        else if (failed.length) problems.push(`çözüm (${locale}) şu denetimlerde kaldı: ${failed.map((c) => `${c.name}${c.error ? ` (${c.error})` : c.actual !== undefined ? ` (çıktı: ${JSON.stringify(c.actual)})` : ''}`).join('; ')}`);
      }

      if (starter && !seen.has(`b${starter}`)) {
        seen.add(`b${starter}`);
        const t = Date.now();
        const result = await run(exercise, starter, locale);
        slowest = Math.max(slowest, Date.now() - t);
        const checks = judge(exercise, starter, result);
        if (!result.compiled) problems.push(`başlangıç kodu (${locale}) ${describe(result)}`);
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

console.log(`\n${exercises.length - failures.length}/${exercises.length} alıştırma kurala uydu; toplam ${Math.round((Date.now() - started) / 1000)} s`);
ws.close();
closeBrowser();
process.exitCode = failures.length ? 1 : 0;
