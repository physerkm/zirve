import { getLocale } from '@/i18n/locale';
import { api } from '@/lib/api';
import type { CompileDiagnostic, JudgeResponse, Language, ProblemDetail } from '@/lib/types';
import type { HarnessEvent, HarnessOutcome, HarnessRequest, Locale } from './harness';
import { judge, type ProblemTest, type RunEnd } from './judge';

/**
 * Problem çözümlerini sunucuya göndermeden, tarayıcıda değerlendirir. Okuma sürümünde (sunucu yok) ve tam sürümde
 * giriş yapmamış kullanıcılar için kullanılır; giriş yapan kullanıcının kodu yine sunucuda çalışır ve gönderimi
 * kaydedilir. JavaScript ve TypeScript ayrı bir worker'da (harness.ts), C# sunucuyla aynı derleyici ve aynı test
 * koşucusuyla .NET WebAssembly worker'ında (lib/exercises/csharpRunner.ts) çalışır.
 *
 * Kod, kullanıcının kendi tarayıcısında, kendi sekmesindeki ayrı bir worker'da çalışır; sunucu açısından bir risk
 * yoktur. Gizli testler de tarayıcıya gelir; çözüm anlatımı ve referans çözümler zaten herkese açıktır.
 */

// Sunucudaki sınırlar (Runner: PerTestTimeoutMs, TestsTimeoutSeconds). İlk süre, worker'ın açılması ve kodun
// yüklenmesi için biraz pay içerir. C#'ta süreler derleme bittikten sonra başlar; tarayıcıda yorumlanarak (JIT
// olmadan) çalışsa da referans çözümlerin en yavaş testi birkaç on milisaniyedir (scripts/verify-csharp-browser.mjs).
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

async function compileScript(language: Language, code: string, editorPath: string): Promise<{ code: string } | { error: CompileDiagnostic }> {
  if (language !== 'typescript') return { code };

  // Monaco yalnızca TypeScript için ve editör zaten açıkken yüklenir.
  const { emitJavaScript, syntaxErrors } = await import('@/lib/exercises/emit');
  const [first] = await syntaxErrors(editorPath);
  if (first) return { error: { line: first.line, column: first.column, message: `TypeScript: ${first.message}` } };
  return { code: await emitJavaScript(editorPath) };
}

interface WorkerRun {
  outcomes: HarnessOutcome[];
  compileErrors: CompileDiagnostic[];
  end: RunEnd;
}

type WorkerMessage = HarnessEvent | { type: 'done' };

function runInWorker(request: HarnessRequest, crashMessage: string): Promise<WorkerRun> {
  const worker = new Worker(new URL('./judge.worker.ts', import.meta.url), { type: 'module' });
  const outcomes: HarnessOutcome[] = [];
  const compileErrors: CompileDiagnostic[] = [];

  return new Promise((resolve) => {
    let testTimer: ReturnType<typeof setTimeout>;

    const finish = (end: RunEnd) => {
      clearTimeout(testTimer);
      clearTimeout(totalTimer);
      worker.terminate();
      resolve({ outcomes, compileErrors, end });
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
        compileErrors.push({ line: message.line, column: message.column, message: message.message });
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
  if (language === 'csharp') return judgeCSharp(problem, tests, code, locale);

  const compiled = await compileScript(language, code, editorPath);
  const elapsed = () => Math.round(performance.now() - started);

  if ('error' in compiled) {
    return judge({ spec: problem.spec, tests, outcomes: [], compileErrors: [compiled.error], end: { kind: 'completed' }, durationMs: elapsed(), locale });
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

async function judgeCSharp(problem: ProblemDetail, tests: ProblemTest[], code: string, locale: Locale): Promise<JudgeResponse> {
  const { runCSharpTests } = await import('@/lib/exercises/csharpRunner');
  const { spec } = problem;

  let result: Awaited<ReturnType<typeof runCSharpTests>>;
  try {
    result = await runCSharpTests({
      code,
      payload: { kind: spec.kind, name: spec.name, tests: tests.map(({ id, args, ops }) => ({ id, args, ops })) },
      locale,
      limits: { firstTestMs: FirstTestTimeoutMs, perTestMs: PerTestTimeoutMs, totalMs: TotalTimeoutMs },
    });
  } catch (error) {
    // Çalışma zamanı yüklenemedi: hiçbir test çalışmadı.
    const message = error instanceof Error ? error.message : String(error);
    return judge({ spec, tests, outcomes: [], end: { kind: 'crashed', message }, durationMs: 0, locale });
  }

  if (!result.compiled) {
    const compileErrors = result.errors.map(({ line, column, message }) => ({ line, column: column ?? 0, message }));
    // Süre yalnızca derlemedir: ilk seferdeki indirme ve ısınma dahil edilmez.
    return judge({ spec, tests, outcomes: [], compileErrors, end: { kind: 'completed' }, durationMs: result.compileMs, locale });
  }

  return judge({ spec, tests, outcomes: result.outcomes, end: result.end, durationMs: result.runMs, locale });
}
