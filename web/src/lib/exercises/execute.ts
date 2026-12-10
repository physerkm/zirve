import type { ExerciseCheck } from '@/lib/types';
import { formatLogArgs } from './inspect';

/**
 * Alıştırma kodunu çalıştırır ve denetler. Ortamdan bağımsızdır: tarayıcıda bir Web Worker içinde
 * (bkz. exercise.worker.ts), testlerde doğrudan Node.js'te çağrılır.
 *
 * Kod tek bir async fonksiyonun gövdesine yerleştirilir: önce görünmeyen hazırlık kodu (setup), sonra
 * kullanıcının kodu, en sonda da denetim ifadelerini döndüren kapanışlar. Böylece denetimler kullanıcının
 * tanımladığı değişken ve fonksiyonları doğrudan görür. console ve zamanlayıcılar parametre olarak verilir:
 * çıktı yakalanır ve kod, bekleyen zamanlayıcılar bitene kadar "çalışıyor" sayılır.
 */

export interface ExerciseRunRequest {
  /** Çalıştırılacak JavaScript; TypeScript alıştırmalarında derlenmiş hali. */
  code: string;
  /** Kullanıcının yazdığı özgün kod; "pattern" denetimleri bunun üzerinde aranır. */
  source: string;
  setup?: string | null;
  /** Verilmezse kod yalnızca çalıştırılır. */
  checks?: ExerciseCheck[];
}

export type LogLevel = 'log' | 'info' | 'warn' | 'error';

export interface LogEntry {
  level: LogLevel;
  text: string;
}

export interface CheckResult {
  name: string;
  kind: ExerciseCheck['kind'];
  passed: boolean;
  /** Kod hata verdiği için denetim yapılamadı. */
  skipped?: boolean;
  /** Denetim ifadesinin fırlattığı hata. */
  error?: string;
  /** "output" ve "result" denetimlerinde beklenen çıktı. */
  expected?: string;
  /** "output" ve "result" denetimlerinde kodun gerçek çıktısı. */
  actual?: string;
}

/** SQL alıştırmalarında bir komutun sonucu; değerler gösterim için metne çevrilmiştir (NULL dahil). */
export interface SqlTable {
  command: string;
  fields: string[];
  rows: string[][];
  affectedRows: number;
}

export interface ExerciseRunResult {
  logs: LogEntry[];
  error: { message: string; line?: number } | null;
  /** Denetim istenmediyse null. */
  checks: CheckResult[] | null;
  /** Kod süre sınırında bitmedi (sonsuz döngü ya da durdurulmayan zamanlayıcı). */
  timedOut?: boolean;
  /** SQL alıştırmalarında her komutun sonucu, sırasıyla. */
  tables?: SqlTable[];
}

export interface ExecuteOptions {
  /** Her çıktı satırında çağrılır; worker satırları anında ana iş parçacığına iletir. */
  onLog?: (entry: LogEntry) => void;
  /** Bekleyen zamanlayıcılar için azami bekleme (ms). */
  settleTimeoutMs?: number;
  /** Tek bir denetim ifadesi için azami süre (ms). */
  checkTimeoutMs?: number;
}

type AsyncFunctionConstructor = new (...args: string[]) => (...args: unknown[]) => Promise<unknown>;

const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor as AsyncFunctionConstructor;

const PARAMETERS = ['console', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'];

// Fonksiyon gövdesinin ilk satırının, hata yığınında kaçıncı satır olarak göründüğü (motora göre değişir).
let bodyFirstLine: number | null | undefined;

function stackLine(error: unknown): number | null {
  const stack = error instanceof Error ? error.stack ?? '' : '';
  const match = /(?:<anonymous>|> Function|> AsyncFunction):(\d+):\d+/.exec(stack);
  return match ? Number(match[1]) : null;
}

function getBodyFirstLine(): number | null {
  if (bodyFirstLine === undefined) {
    try {
      new Function('throw new Error("probe")')();
    } catch (probe) {
      bodyFirstLine = stackLine(probe);
    }
  }
  return bodyFirstLine ?? null;
}

const normalize = (text: string) => text.replace(/\r\n/g, '\n').replace(/[ \t]+$/gm, '').trim();

const delay = (ms: number) => new Promise<void>((resolve) => globalThis.setTimeout(resolve, ms));

function describe(error: unknown): string {
  if (error instanceof Error) return `${error.name}: ${error.message}`;
  return `Uncaught ${formatLogArgs([error])}`;
}

export async function executeExercise(request: ExerciseRunRequest, options: ExecuteOptions = {}): Promise<ExerciseRunResult> {
  const { onLog, settleTimeoutMs = 3000, checkTimeoutMs = 1000 } = options;
  const logs: LogEntry[] = [];
  const codeOutput: string[] = [];
  let phase: 'code' | 'checks' = 'code';
  let error = null as ExerciseRunResult['error'];
  let timedOut = false;

  const write =
    (level: LogLevel) =>
    (...args: unknown[]) => {
      const entry = { level, text: formatLogArgs(args) };
      logs.push(entry);
      if (phase === 'code') codeOutput.push(entry.text);
      onLog?.(entry);
    };

  const sandboxConsole = {
    log: write('log'),
    info: write('info'),
    debug: write('log'),
    warn: write('warn'),
    error: write('error'),
    table: write('log'),
    dir: write('log'),
    assert: (condition?: unknown, ...data: unknown[]) => {
      if (!condition) write('error')('Assertion failed', ...data);
    },
  };

  // Kullanıcı kodundan önceki satırlar: "use strict" yönergesi ve varsa hazırlık kodu.
  const setupLines = 1 + (request.setup ? request.setup.split('\n').length : 0);

  const recordError = (caught: unknown) => {
    if (error) return;
    const line = stackLine(caught);
    const first = getBodyFirstLine();
    const userLine = line !== null && first !== null ? line - first + 1 - setupLines : undefined;
    const codeLines = request.code.split('\n').length;
    error = { message: describe(caught), line: userLine && userLine >= 1 && userLine <= codeLines ? userLine : undefined };
  };

  // Zamanlayıcılar izlenir: kod, bekleyen zamanlayıcılar bitene kadar sürüyor sayılır.
  const timeouts = new Set<ReturnType<typeof globalThis.setTimeout>>();
  const intervals = new Set<ReturnType<typeof globalThis.setInterval>>();

  const sandboxSetTimeout = (callback: (...args: unknown[]) => void, ms?: number, ...args: unknown[]) => {
    const id = globalThis.setTimeout(() => {
      timeouts.delete(id);
      try {
        callback(...args);
      } catch (caught) {
        recordError(caught);
      }
    }, ms);
    timeouts.add(id);
    return id;
  };

  const sandboxClearTimeout = (id?: ReturnType<typeof globalThis.setTimeout>) => {
    if (id === undefined) return;
    timeouts.delete(id);
    globalThis.clearTimeout(id);
  };

  const sandboxSetInterval = (callback: (...args: unknown[]) => void, ms?: number, ...args: unknown[]) => {
    const id = globalThis.setInterval(() => {
      try {
        callback(...args);
      } catch (caught) {
        recordError(caught);
      }
    }, ms);
    intervals.add(id);
    return id;
  };

  const sandboxClearInterval = (id?: ReturnType<typeof globalThis.setInterval>) => {
    if (id === undefined) return;
    intervals.delete(id);
    globalThis.clearInterval(id);
  };

  const tests = (request.checks ?? []).filter((check) => check.kind === 'test');
  const body = [
    // Gerçek projelerdeki modüller ve sınıflar gibi katı kipte çalışır: bildirilmemiş değişkene atama
    // hata verir, metodundan koparılan fonksiyonda this undefined olur.
    "'use strict';",
    ...(request.setup ? [request.setup] : []),
    request.code,
    // Denetim ifadeleri kullanıcının kapsamında, ama kod ve zamanlayıcılar bittikten sonra çalışır.
    `;return [${tests.map((check) => `async () => (\n${check.value}\n)`).join(',\n')}];`,
  ].join('\n');

  let thunks: (() => Promise<unknown>)[] = [];

  try {
    const run = new AsyncFunction(...PARAMETERS, body);
    thunks = (await run(sandboxConsole, sandboxSetTimeout, sandboxClearTimeout, sandboxSetInterval, sandboxClearInterval)) as typeof thunks;
  } catch (caught) {
    recordError(caught);
  }

  // Bekleyen zamanlayıcıların ve onlara bağlı Promise zincirlerinin bitmesini bekle.
  const deadline = Date.now() + settleTimeoutMs;
  while ((timeouts.size > 0 || intervals.size > 0) && Date.now() < deadline) {
    await delay(5);
  }
  await delay(0);

  if (timeouts.size > 0 || intervals.size > 0) {
    timedOut = true;
    timeouts.forEach((id) => globalThis.clearTimeout(id));
    intervals.forEach((id) => globalThis.clearInterval(id));
  }

  phase = 'checks';

  if (!request.checks) {
    return { logs, error, checks: null, timedOut };
  }

  const output = normalize(codeOutput.join('\n'));
  const results: CheckResult[] = [];
  let testIndex = 0;

  for (const check of request.checks) {
    const base = { name: check.name, kind: check.kind };

    if (check.kind === 'pattern') {
      results.push({ ...base, passed: new RegExp(check.value).test(request.source) });
      continue;
    }

    if (error || timedOut) {
      if (check.kind === 'test') testIndex++;
      results.push({ ...base, passed: false, skipped: true });
      continue;
    }

    if (check.kind === 'output') {
      const expected = normalize(check.value);
      results.push({ ...base, passed: output === expected, expected, actual: output });
      continue;
    }

    const thunk = thunks[testIndex++];
    try {
      const value = await Promise.race([
        thunk(),
        delay(checkTimeoutMs).then(() => {
          throw new Error(`Denetim ${checkTimeoutMs} ms içinde bitmedi.`);
        }),
      ]);
      results.push({ ...base, passed: Boolean(value) });
    } catch (caught) {
      results.push({ ...base, passed: false, error: describe(caught) });
    }
  }

  return { logs, error, checks: results, timedOut };
}
