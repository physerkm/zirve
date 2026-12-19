// Denemeyi başsız bir Chromium tarayıcıda (Edge ya da Chrome) ölçer ve doğrular.
//   node measure.mjs <url> [yayın klasörü]
// Tarayıcı yolu BROWSER ortam değişkeniyle değiştirilebilir. Yayın klasörü verilirse indirme boyutu da hesaplanır.
// Bir denemenin çıktısı beklenenden farklıysa çıkış kodu 1 olur.
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [url, publishDir] = process.argv.slice(2);
const edge = process.env.BROWSER ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const port = 9300 + Math.floor(Math.random() * 500);
const browser = spawn(edge, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'edge-'))}`, '--no-first-run', 'about:blank']);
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
const errors = [];
ws.addEventListener('message', (e) => {
  const msg = JSON.parse(e.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg.result ?? msg.error); pending.delete(msg.id); }
  if (msg.method === 'Runtime.exceptionThrown') errors.push(msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text);
});
const send = (method, params = {}) => new Promise((r) => { const n = ++id; pending.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
const evaluate = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  return r.result.value;
};

await send('Runtime.enable');
await send('Page.navigate', { url });
for (let i = 0; i < 240; i++) {
  await sleep(250);
  try { if (await evaluate(`!document.getElementById('run').disabled`)) break; } catch {}
}

const cases = {
  ilk: `Console.WriteLine("Merhaba, dünya! " + Enumerable.Range(1, 10).Sum());`,
  ikinci: `var words = new[] { "elma", "armut", "erik" };\nforeach (var w in words.OrderBy(x => x)) Console.WriteLine(w.ToUpperInvariant());\nrecord P(int X);`,
  derlemeHatasi: `int x = "metin";`,
  calismaHatasi: `int[] a = new int[1];\nConsole.WriteLine(a[3]);`,
  asenkron: `await Task.Delay(50);\nConsole.WriteLine("bekledi");`,
  sonsuzDongu: `while (true) { }`,
  sonrasi: `Console.WriteLine(string.Join(",", new List<int>{3,1,2}.Order()));`,
  bigInteger: `Console.WriteLine(System.Numerics.BigInteger.Pow(2, 100));`,
  regex: `Console.WriteLine(System.Text.RegularExpressions.Regex.Replace("a1b22c333", @"\\d+", "#"));`,
  json: `Console.WriteLine(System.Text.Json.JsonSerializer.Serialize(new P(1, "ş")));\nrecord P(int Id, string Ad);`,
  koleksiyonlar: `var pq = new PriorityQueue<string, int>(); pq.Enqueue("b", 2); pq.Enqueue("a", 1);\nvar im = System.Collections.Immutable.ImmutableArray.Create(3, 1, 2).Sort();\nvar ss = new SortedSet<int> { 5, 1, 3 };\nConsole.WriteLine($"{pq.Dequeue()} {string.Join(",", im)} {ss.Min} {new LinkedList<int>(new[] {1}).Count}");`,
  channel: `var ch = System.Threading.Channels.Channel.CreateUnbounded<int>();\nawait ch.Writer.WriteAsync(7); ch.Writer.Complete();\nawait foreach (var x in ch.Reader.ReadAllAsync()) Console.WriteLine(x);`,
  parallel: `var sum = 0; Parallel.For(0, 100, i => System.Threading.Interlocked.Add(ref sum, i)); Console.WriteLine(sum);`,
  linqIfade: `System.Linq.Expressions.Expression<Func<int, int>> e = x => x * 2; Console.WriteLine(e.Compile()(21) + " " + e);`,
  kultur: `var tr = new System.Globalization.CultureInfo("tr-TR");\nConsole.WriteLine("istanbul".ToUpper() + " " + 3.5.ToString() + " " + "istanbul".ToUpper(tr) + " " + 3.5.ToString(tr));`,
  dosyaErisimi: `Console.WriteLine(System.IO.File.Exists("/etc/passwd"));`,
};

// Her denemenin beklenen sonucu: çıktı, derleme hatası, çalışma hatası ya da süre aşımı.
const expected = {
  ilk: 'Merhaba, dünya! 55',
  ikinci: 'ARMUT\nELMA\nERIK',
  derlemeHatasi: /CS0029/,
  // Tarayıcıda hata ayıklama bilgisi üretilemediğinden çalışma hatasının satırı bilinmez.
  calismaHatasi: /\[-\] IndexOutOfRangeException: Index was outside/,
  asenkron: 'bekledi',
  sonsuzDongu: 'SÜRE AŞILDI',
  sonrasi: '1,2,3',
  bigInteger: '1267650600228229401496703205376',
  regex: 'a#b#c#',
  json: '{"Id":1,"Ad":"\\u015F"}',
  koleksiyonlar: 'a 1,2,3 1 1',
  channel: '7',
  parallel: '4950',
  linqIfade: /System\.Linq\.Expressions/,
  // Varsayılan kültür sunucudaki gibi sabit kültür; tr-TR açıkça istenince çalışır.
  kultur: 'ISTANBUL 3.5 İSTANBUL 3,5',
  dosyaErisimi: /System\.IO/,
};
let failures = 0;

console.log('hazırlık:', await evaluate(`document.getElementById('status').textContent`));
const runner = `(window.__r ??= import('./runner.js').then(m => new m.CSharpRunner({ runTimeoutMs: 3000 })))`;
await evaluate(`${runner}.then(r => r.ready()).then(() => 1)`);
for (const [name, code] of Object.entries(cases)) {
  const started = Date.now();
  const r = await evaluate(`${runner}.then(r => r.run(${JSON.stringify(code)}))`);
  const shown = r.timedOut ? 'SÜRE AŞILDI' : !r.compiled ? r.errors.map((e) => `[${e.line}] ${e.message}`).join(' | ') : (r.output.trim() + (r.error ? ` ⚠ [${r.error.line ?? '-'}] ${r.error.message}` : ''));
  const want = expected[name];
  const ok = want instanceof RegExp ? want.test(shown) : shown === want;
  if (!ok) failures++;
  console.log(`${ok ? '✓' : '✗'} ${name.padEnd(14)} ${String(Date.now() - started).padStart(5)} ms (derleme ${r.compileMs ?? '-'}, çalıştırma ${r.runMs ?? '-'}) → ${shown}`);
}

if (publishDir) {
  const files = readdirSync(join(publishDir, '_framework')).map((name) => ({ name, size: statSync(join(publishDir, '_framework', name)).size }));
  const total = (list) => (list.reduce((t, f) => t + f.size, 0) / 1048576).toFixed(1);
  const raw = files.filter((f) => !/\.(br|gz)$/.test(f.name));
  console.log(`indirme: ${raw.length} dosya, ham ${total(raw)} MB, brotli ${total(files.filter((f) => f.name.endsWith('.br')))} MB`);
}
console.log('sayfa hataları:', errors.length ? errors.join('\n') : 'yok');
console.log(failures ? `${failures} deneme beklenenden farklı` : 'bütün denemeler beklendiği gibi');
ws.close();
closeBrowser();
process.exitCode = failures || errors.length ? 1 : 0;
