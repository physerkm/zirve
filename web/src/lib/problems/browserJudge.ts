import { getLocale } from '@/i18n/locale';
import { api } from '@/lib/api';
import type { CompileDiagnostic, JudgeResponse, Language, ProblemDetail } from '@/lib/types';
import type { HarnessEvent, HarnessOutcome, HarnessRequest } from './harness';
import { judge, type ProblemTest, type RunEnd } from './judge';

/**
 * JavaScript ve TypeScript çözümlerini sunucuya göndermeden, tarayıcıda değerlendirir. Okuma sürümünde (sunucu yok)
 * ve tam sürümde giriş yapmamış kullanıcılar için kullanılır; giriş yapan kullanıcının kodu yine sunucuda çalışır ve
 * gönderimi kaydedilir. C# tarayıcıda derlenemez: o dil yalnızca sunucuda çalışır.
 *
 * Kod, kullanıcının kendi tarayıcısında, kendi sekmesindeki ayrı bir worker'da çalışır; sunucu açısından bir risk
 * yoktur. Gizli testler de tarayıcıya gelir; çözüm anlatımı ve referans çözümler zaten herkese açıktır.
 */

export const browserLanguages: readonly Language[] = ['javascript', 'typescript'];

export const canJudgeInBrowser = (language: Language) => browserLanguages.includes(language);

// Sunucudaki sınırlar (Runner: PerTestTimeoutMs, TestsTimeoutSeconds). İlk süre, worker'ın açılması ve kodun
// yüklenmesi için biraz pay içerir.
const FirstTestTimeoutMs = 5000;
const PerTestTimeoutMs = 3000;
const TotalTimeoutMs = 20000;

export interface BrowserJudgeRequest {
  problem: ProblemDetail;
  language: Language;
  code: string;
  mode: 'run' | 'submit';
  /** Editördeki modelin yolu: TypeScript, editörün kendi derleyicisiyle JavaScript'e çevrilir. */
  editorPath: string;
}

async function loadTests(problem: ProblemDetail, mode: 'run' | 'submit'): Promise<ProblemTest[]> {
  if (mode === 'run') return problem.sampleTests.map((test) => ({ ...test, sample: true }));
  return api.get<ProblemTest[]>(`/problems/${problem.slug}/tests`);
}

async function compile(language: Language, code: string, editorPath: string): Promise<{ code: string } | { error: CompileDiagnostic }> {
  if (language !== 'typescript') return { code };

  // Monaco yalnızca TypeScript için ve editör zaten açıkken yüklenir.
  const { emitJavaScript, syntaxErrors } = await import('@/lib/exercises/emit');
  const [first] = await syntaxErrors(editorPath);
  if (first) return { error: { line: first.line, column: first.column, message: `TypeScript: ${first.message}` } };
  return { code: await emitJavaScript(editorPath) };
}

interface WorkerRun {
  outcomes: HarnessOutcome[];
  compileError: CompileDiagnostic | null;
  end: RunEnd;
}

type WorkerMessage = HarnessEvent | { type: 'done' };

function runInWorker(request: HarnessRequest, crashMessage: string): Promise<WorkerRun> {
  const worker = new Worker(new URL('./judge.worker.ts', import.meta.url), { type: 'module' });
  const outcomes: HarnessOutcome[] = [];
  let compileError: CompileDiagnostic | null = null;

  return new Promise((resolve) => {
    let testTimer: ReturnType<typeof setTimeout>;

    const finish = (end: RunEnd) => {
      clearTimeout(testTimer);
      clearTimeout(totalTimer);
      worker.terminate();
      resolve({ outcomes, compileError, end });
    };

    // Her test biter bitmez bildirilir; sayaç her bildirimde yeniden kurulur. Zaman uyumlu bir sonsuz döngü
    // ancak worker sonlandırılarak durdurulabilir.
    const armTestTimer = (ms: number) => {
      clearTimeout(testTimer);
      testTimer = setTimeout(() => finish({ kind: 'timeout' }), ms);
    };

    const totalTimer = setTimeout(() => finish({ kind: 'timeout' }), TotalTimeoutMs);
    armTestTimer(FirstTestTimeoutMs);

    worker.onmessage = (event: MessageEvent<WorkerMessage>) => {
      const message = event.data;
      if (message.type === 'test') {
        outcomes.push(message.outcome);
        armTestTimer(PerTestTimeoutMs);
      } else if (message.type === 'compileError') {
        compileError = { line: message.line, column: message.column, message: message.message };
      } else {
        finish({ kind: 'completed' });
      }
    };

    // Yakalanamayan hatalar (ör. bellek tükenmesi) worker'ı düşürür.
    worker.onerror = (event) => {
      event.preventDefault();
      finish({ kind: 'crashed', message: event.message || crashMessage });
    };

    worker.postMessage(request);
  });
}

export async function judgeInBrowser({ problem, language, code, mode, editorPath }: BrowserJudgeRequest): Promise<JudgeResponse> {
  const locale = getLocale();
  const started = performance.now();
  const tests = await loadTests(problem, mode);
  const compiled = await compile(language, code, editorPath);
  const elapsed = () => Math.round(performance.now() - started);

  if ('error' in compiled) {
    return judge({ spec: problem.spec, tests, outcomes: [], compileError: compiled.error, end: { kind: 'completed' }, durationMs: elapsed(), locale });
  }

  const run = await runInWorker(
    {
      code: compiled.code,
      spec: problem.spec,
      tests: tests.map(({ id, args, ops }) => ({ id, args, ops })),
      locale,
      // Derlenmiş TypeScript'te satırlar kaynakla örtüşmeyebilir; yanlış satırı işaretlemektense hiç işaretlenmez.
      reportLines: language === 'javascript',
    },
    locale === 'en' ? 'The program exited unexpectedly.' : 'Program beklenmedik biçimde sonlandı.',
  );

  return judge({ spec: problem.spec, tests, ...run, durationMs: elapsed(), locale });
}
