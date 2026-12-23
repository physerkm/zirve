import type { Locale } from '@/i18n/locale';
import { currentMessages, defineMessages } from '@/i18n/messages';
import type { ExerciseCheck } from '@/lib/types';
import { judgeCSharp, testExpressions, type CSharpRawResult, type CSharpWorkerMessage, type CSharpWorkerRequest } from './csharp';
import type { ExerciseRunResult } from './execute';

/**
 * C# alıştırmalarını tarayıcıda çalıştırır (okuma sürümü ve giriş yapmamış kullanıcı). Worker sayfa boyunca açık kalır:
 * .NET çalışma zamanı ve derleyici (~7 MB) yalnızca bir kez yüklenir ve ısınır. Süre sınırları ayrıdır:
 * - hazırlık: ilk ziyarette indirme ve derleyicinin ısınması; yavaş bağlantıda uzun sürebilir,
 * - derleme: kullanıcının elinde değildir,
 * - çalıştırma: yalnızca kullanıcının kodu; aşılırsa (sonsuz döngü) worker sonlandırılır ve sonraki çalıştırmada
 *   yeniden açılır. Tek iş parçacıklı WebAssembly'de kod başka türlü durdurulamaz.
 */

const READY_TIMEOUT_MS = 180_000;
const COMPILE_TIMEOUT_MS = 30_000;
const RUN_TIMEOUT_MS = 10_000;

const messages = defineMessages({
  tr: {
    loadFailed: (reason: string) => `C# çalıştırıcısı yüklenemedi: ${reason}`,
    loadTimedOut: 'C# çalıştırıcısı zamanında yüklenemedi. Bağlantınızı kontrol edip yeniden deneyin.',
    compileTimedOut: 'Derleme zamanında bitmedi.',
    crashed: 'C# çalıştırıcısı beklenmedik biçimde durdu (bellek yetmemiş olabilir). Yeniden deneyin.',
  },
  en: {
    loadFailed: (reason: string) => `The C# runner could not be loaded: ${reason}`,
    loadTimedOut: 'The C# runner did not load in time. Check your connection and try again.',
    compileTimedOut: 'Compilation did not finish in time.',
    crashed: 'The C# runner stopped unexpectedly (it may have run out of memory). Try again.',
  },
});

interface Session {
  worker: Worker;
  ready: Promise<void>;
  isReady: boolean;
}

let session: Session | null = null;
let nextId = 0;

function open(): Session {
  if (session) return session;

  const worker = new Worker(new URL('./csharp.worker.ts', import.meta.url), { type: 'module' });
  const current: Session = { worker, isReady: false, ready: Promise.resolve() };

  current.ready = new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => fail(new Error(currentMessages(messages).loadTimedOut)), READY_TIMEOUT_MS);

    const cleanup = () => {
      clearTimeout(timer);
      worker.removeEventListener('message', onMessage);
      worker.removeEventListener('error', onError);
    };

    function fail(error: Error) {
      cleanup();
      close(current);
      reject(error);
    }

    function onMessage(event: MessageEvent<CSharpWorkerMessage>) {
      if (event.data.type === 'ready') {
        cleanup();
        current.isReady = true;
        resolve();
      } else if (event.data.type === 'failed') {
        fail(new Error(currentMessages(messages).loadFailed(event.data.message)));
      }
    }

    function onError(event: ErrorEvent) {
      event.preventDefault();
      fail(new Error(currentMessages(messages).loadFailed(event.message || 'worker')));
    }

    worker.addEventListener('message', onMessage);
    worker.addEventListener('error', onError);
  });

  // Hazırlık hatası çalıştırmada gösterilir; burada yakalanmazsa konsola işlenmemiş ret olarak düşer.
  current.ready.catch(() => {});
  session = current;
  return current;
}

function close(current: Session) {
  current.worker.terminate();
  if (session === current) session = null;
}

/** Çalışma zamanını indirip derleyiciyi ısıtmaya başlar; kullanıcı kodu yazarken hazırlanır. */
export function warmUpCSharp(): void {
  open();
}

/** Çalışma zamanı hazır mı? Değilse ilk çalıştırma indirme ve ısınmayı da bekler. */
export function isCSharpReady(): boolean {
  return session?.isReady ?? false;
}

export interface CSharpRunRequest {
  code: string;
  setup?: string | null;
  /** Denetlenecekse alıştırmanın bütün denetimleri; yalnızca çalıştırılıyorsa undefined. */
  checks?: ExerciseCheck[];
  locale: Locale;
}

/** Kodu çalıştırır ve sonucu sunucudaki ExerciseJudge'ın kurallarıyla değerlendirir. */
export async function runCSharp(request: CSharpRunRequest): Promise<ExerciseRunResult> {
  let raw: CSharpRawResult;
  try {
    raw = await executeCSharp(request);
  } catch (error) {
    return { logs: [], error: { message: error instanceof Error ? error.message : String(error) }, checks: null };
  }
  return judgeCSharp(raw, request.code, request.checks, request.locale);
}

/**
 * Deneme alanındaki serbest C# kodunu (betik kipi: üst düzey ifadeler, hazır using'ler) çalıştırır ve ham sonucu
 * döndürür. Çalışma zamanı yüklenemezse hata fırlatır.
 */
export async function executeCSharpScript(code: string, locale: Locale): Promise<CSharpRawResult> {
  const current = open();
  await current.ready;
  return execute(current, { id: ++nextId, kind: 'script', code, checks: [], locale });
}

/**
 * Kodu çalıştırır, ham sonucu (derlendi mi, çıktı, "test" denetimlerinin sonuçları) döndürür. Çalışma zamanı
 * yüklenemezse hata fırlatır. İçerik doğrulaması (scripts/verify-csharp-browser.mjs) derlenip derlenmediğini buradan okur.
 */
export async function executeCSharp(request: CSharpRunRequest): Promise<CSharpRawResult> {
  const current = open();
  await current.ready;
  return execute(current, {
    id: ++nextId,
    kind: 'exercise',
    code: request.code,
    checks: request.checks ? testExpressions(request.checks) : [],
    setup: request.setup ?? undefined,
    locale: request.locale,
  });
}

function execute(current: Session, request: CSharpWorkerRequest): Promise<CSharpRawResult> {
  const { worker } = current;

  return new Promise((resolve) => {
    let compiled = false;
    let timer: ReturnType<typeof setTimeout>;

    const finish = (result: CSharpRawResult) => {
      clearTimeout(timer);
      worker.removeEventListener('message', onMessage);
      worker.removeEventListener('error', onError);
      resolve(result);
    };

    const abort = (result: CSharpRawResult) => {
      close(current);
      finish(result);
    };

    const onMessage = (event: MessageEvent<CSharpWorkerMessage>) => {
      const message = event.data;
      if (!('id' in message) || message.id !== request.id) return;

      if (message.type === 'compiled') {
        if (!message.compiled) {
          finish({ compiled: false, errors: message.errors });
          return;
        }
        compiled = true;
        clearTimeout(timer);
        timer = setTimeout(() => abort({ compiled: true, timedOut: true }), RUN_TIMEOUT_MS);
      } else if (message.type === 'result' && compiled) {
        const { runMs, output, errorOutput, outputTruncated, error, checksStarted, tests } = message;
        finish({ compiled: true, runMs, output, errorOutput, outputTruncated, error, checksStarted, tests });
      }
    };

    // Çalışma zamanı çökerse (ör. bellek tükenir) süre sınırını beklemeden bildirilir.
    const onError = (event: ErrorEvent) => {
      event.preventDefault();
      abort({ compiled: true, runMs: 0, output: '', error: { message: currentMessages(messages).crashed }, checksStarted: false, tests: [] });
    };

    worker.addEventListener('message', onMessage);
    worker.addEventListener('error', onError);
    timer = setTimeout(
      () => abort({ compiled: false, errors: [{ line: 0, message: currentMessages(messages).compileTimedOut }] }),
      COMPILE_TIMEOUT_MS,
    );
    worker.postMessage(request);
  });
}
