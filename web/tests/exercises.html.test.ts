// @vitest-environment node
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ExerciseCheck } from '@/lib/types';
import { exerciseCases, type ExerciseCase } from './exerciseCases';

/**
 * HTML/CSS alıştırmalarını gerçek bir tarayıcıda doğrular: denetimler hesaplanmış stillere ve yerleşime
 * baktığı için jsdom yetmez. public/exercise-frame/ sayfası, firebase.json'daki güvenlik politikasıyla
 * sunulur ve başsız (headless) Chrome ya da Edge'de açılır; denetimler arayüzdekiyle aynı kodla çalışır.
 *
 * Tarayıcı CHROME_PATH ile verilebilir; bulunamazsa testler yerelde atlanır, CI'da başarısız olur.
 */

const publicRoot = join(import.meta.dirname, '../public');
const firebaseJson = join(import.meta.dirname, '../../firebase.json');

const browserCandidates = [
  process.env.CHROME_PATH,
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/usr/bin/microsoft-edge',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
];
const browserPath = browserCandidates.find((path): path is string => Boolean(path) && existsSync(path!));

const cases = exerciseCases().filter((exercise) => exercise.language === 'html');

/** Önizleme sayfasının üretimdeki başlıkları (firebase.json'dan). */
function frameHeaders(): Record<string, string> {
  const rules = (JSON.parse(readFileSync(firebaseJson, 'utf8')) as { hosting: { headers: { source: string; headers: { key: string; value: string }[] }[] } })
    .hosting.headers;
  const rule = rules.find((candidate) => candidate.source === '/exercise-frame/**');
  if (!rule) throw new Error('firebase.json: /exercise-frame/** kuralı yok.');
  return Object.fromEntries(rule.headers.map((header) => [header.key, header.value]));
}

const contentTypes: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

function serve(): Promise<Server> {
  const headers = frameHeaders();
  const server = createServer((request, response) => {
    const path = normalize(decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname));
    const file = join(publicRoot, path);
    if (!path.startsWith(normalize('/exercise-frame/')) || !existsSync(file)) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, { ...headers, 'Content-Type': contentTypes[extname(file)] ?? 'application/octet-stream' });
    response.end(readFileSync(file));
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

/** DevTools protokolüyle tek bir sayfada ifade çalıştıran küçük istemci. */
class Page {
  private nextId = 0;
  private readonly pending = new Map<number, (message: { result?: unknown; error?: { message: string } }) => void>();

  private constructor(private readonly socket: WebSocket) {
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(String(event.data)) as { id?: number; result?: unknown; error?: { message: string } };
      if (message.id !== undefined) this.pending.get(message.id)?.(message);
    });
  }

  static async connect(url: string): Promise<Page> {
    const socket = new WebSocket(url);
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve, { once: true });
      socket.addEventListener('error', reject, { once: true });
    });
    return new Page(socket);
  }

  async evaluate<T>(expression: string): Promise<T> {
    const id = ++this.nextId;
    const message = await new Promise<{ result?: unknown; error?: { message: string } }>((resolve) => {
      this.pending.set(id, resolve);
      this.socket.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }));
    });
    this.pending.delete(id);
    const result = message.result as { result?: { value?: T }; exceptionDetails?: { exception?: { description?: string } } } | undefined;
    if (message.error || result?.exceptionDetails) {
      throw new Error(message.error?.message ?? result?.exceptionDetails?.exception?.description ?? 'Runtime.evaluate failed');
    }
    return result?.result?.value as T;
  }

  close() {
    this.socket.close();
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor<T>(probe: () => Promise<T | undefined>, timeoutMs = 15_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const value = await probe();
      if (value !== undefined) return value;
    } catch {
      // henüz hazır değil
    }
    await sleep(100);
  }
  throw new Error('Tarayıcı zamanında hazır olmadı.');
}

let server: Server | undefined;
let browser: ChildProcess | undefined;
let profile: string | undefined;
let page: Page | undefined;

beforeAll(async () => {
  if (!browserPath || cases.length === 0) return;
  server = await serve();
  const { port } = server.address() as AddressInfo;
  profile = mkdtempSync(join(tmpdir(), 'zirve-html-exercises-'));

  browser = spawn(
    browserPath,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      '--remote-debugging-port=0',
      `--user-data-dir=${profile}`,
      // Ubuntu 24.04'te (GitHub Actions) Chrome'un kendi sandbox'ı AppArmor yüzünden açılamıyor; açılan sayfa
      // depodaki önizleme sayfasıdır.
      ...(process.platform === 'linux' ? ['--no-sandbox'] : []),
      `http://127.0.0.1:${port}/exercise-frame/index.html`,
    ],
    { stdio: 'ignore' },
  );

  // Yavaş bir CI makinesinde tarayıcının açılması 15 saniyeyi aşabiliyor (main'de bir kez görüldü): açılış için bir
  // dakikaya kadar beklenir.
  const debuggingPort = await waitFor(
    async () => readFileSync(join(profile!, 'DevToolsActivePort'), 'utf8').split('\n')[0] || undefined,
    60_000,
  );
  const target = await waitFor(async () => {
    const targets = (await (await fetch(`http://127.0.0.1:${debuggingPort}/json/list`)).json()) as { type: string; url: string; webSocketDebuggerUrl: string }[];
    return targets.find((candidate) => candidate.type === 'page' && candidate.url.includes('/exercise-frame/'));
  }, 60_000);
  page = await Page.connect(target.webSocketDebuggerUrl);
  await waitFor(async () => ((await page!.evaluate<string>('typeof window.zirveFrame?.evaluate')) === 'function' ? true : undefined));
}, 150_000);

afterAll(async () => {
  page?.close();
  if (browser && browser.exitCode === null) {
    const exited = new Promise((resolve) => browser!.once('exit', resolve));
    browser.kill();
    await Promise.race([exited, sleep(5000)]);
  }
  server?.closeAllConnections();
  await new Promise((resolve) => (server ? server.close(resolve) : resolve(undefined)));
  if (profile) {
    try {
      rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      // Windows'ta tarayıcının yan süreçleri dosyaları bir süre daha tutabilir; geçici klasör, test sonucu değil.
    }
  }
}, 20_000);

/** Arayüzdeki gibi: test denetimleri önizleme sayfasında, pattern denetimleri kodun kendisinde. */
async function run(exercise: ExerciseCase, code: string): Promise<boolean[]> {
  const tests = exercise.checks.filter((check) => check.kind === 'test').map((check) => check.value);
  const results = await page!.evaluate<{ passed: boolean; error?: string }[]>(
    `window.zirveFrame.evaluate(${JSON.stringify(code)}, ${JSON.stringify(tests)}, 'tr')`,
  );
  let next = 0;
  return exercise.checks.map((check: ExerciseCheck) => (check.kind === 'test' ? results[next++].passed : new RegExp(check.value).test(code)));
}

describe.skipIf(!browserPath && !process.env.CI)('HTML lesson exercises', { timeout: 30_000 }, () => {
  it('have a browser to run in', () => {
    expect(browserPath, 'Chrome ya da Edge bulunamadı; CHROME_PATH ile yolu verin.').toBeDefined();
  });

  it('exist', () => {
    expect(cases.length).toBeGreaterThan(0);
  });

  it.each(cases)('$label: the solution passes every check', async (exercise) => {
    const passed = await run(exercise, exercise.solution);
    expect(exercise.checks.filter((_, index) => !passed[index]).map((check) => check.name)).toEqual([]);
  });

  it.each(cases)('$label: the starter code fails at least one check', async (exercise) => {
    expect((await run(exercise, exercise.starter)).some((passed) => !passed)).toBe(true);
  });
});
