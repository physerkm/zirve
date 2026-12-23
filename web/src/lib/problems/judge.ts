import type { CompileDiagnostic, JudgedTest, JudgeResponse, Json, ProblemSpec, TestStatus, Verdict } from '@/lib/types';
import { areEqual } from './compare';
import type { HarnessOutcome, Locale } from './harness';

/**
 * Tarayıcıda çalıştırılan testlerin sonuçlarını hükme bağlar: sunucudaki ProblemJudge.cs ile aynı kurallar.
 * Yanıt, API'nin JudgeResponse biçimindedir; sonuç paneli iki kaynağı ayırt etmez.
 */

export interface ProblemTest {
  id: number;
  args: Json[];
  ops?: string[];
  expected: Json;
  sample: boolean;
}

/** Çalıştırma nasıl bitti: hepsi tamamlandı, bir test süreyi aştı ya da worker çöktü. */
export type RunEnd = { kind: 'completed' } | { kind: 'timeout' } | { kind: 'crashed'; message: string };

export interface JudgeInput {
  spec: ProblemSpec;
  tests: ProblemTest[];
  outcomes: HarnessOutcome[];
  /** Derleme hataları; boş değilse hiçbir test çalışmamıştır. */
  compileErrors?: readonly CompileDiagnostic[];
  end: RunEnd;
  durationMs: number;
  locale: Locale;
}

function statusOf(test: ProblemTest, outcome: HarnessOutcome | undefined, spec: ProblemSpec): TestStatus {
  if (!outcome) return 'skipped';
  if (outcome.error !== undefined) return 'error';
  return areEqual(test.expected, outcome.actual, spec.compare, test.args) ? 'passed' : 'failed';
}

export function judge(input: JudgeInput): JudgeResponse {
  const { spec, tests, end, durationMs, locale } = input;
  const t = (turkish: string, english: string) => (locale === 'en' ? english : turkish);

  if (input.compileErrors?.length) {
    return {
      verdict: 'compileError',
      diagnostics: [...input.compileErrors],
      tests: [],
      passedCount: 0,
      totalCount: tests.length,
      durationMs,
    };
  }

  const outcomes = new Map(input.outcomes.map((outcome) => [outcome.id, outcome]));
  // Süre aşımında, sonucu gelmeyen ilk test süreyi aşan testtir; ondan sonrakiler hiç çalışmadı.
  const timedOutId = end.kind === 'timeout' ? tests.find((test) => !outcomes.has(test.id))?.id : undefined;

  const judged: JudgedTest[] = tests.map((test) => {
    const outcome = outcomes.get(test.id);
    const status: TestStatus = test.id === timedOutId ? 'timeout' : statusOf(test, outcome, spec);
    return {
      id: test.id,
      status,
      sample: test.sample,
      args: test.args,
      ops: test.ops,
      expected: test.expected,
      actual: outcome?.error === undefined ? outcome?.actual : undefined,
      stdout: outcome?.stdout,
      error: test.id === timedOutId ? t('Süre sınırı aşıldı.', 'Time limit exceeded.') : outcome?.error,
      errorLine: outcome?.line,
      durationMs: outcome?.ms ?? 0,
    };
  });

  return {
    verdict: decide(end, judged),
    message:
      end.kind === 'crashed' ? end.message : end.kind === 'timeout' ? t('Süre sınırı aşıldı.', 'Time limit exceeded.') : undefined,
    diagnostics: [],
    tests: judged,
    passedCount: judged.filter((test) => test.status === 'passed').length,
    totalCount: judged.length,
    durationMs,
  };
}

/** Hüküm, ilk başarısız testin türüne göre verilir. */
function decide(end: RunEnd, tests: JudgedTest[]): Verdict {
  for (const test of tests) {
    switch (test.status) {
      case 'timeout':
        return 'timeLimitExceeded';
      case 'error':
        return 'runtimeError';
      case 'failed':
        return 'wrongAnswer';
      case 'skipped':
        return end.kind === 'timeout' ? 'timeLimitExceeded' : 'runtimeError';
    }
  }

  if (end.kind === 'timeout') return 'timeLimitExceeded';
  if (end.kind === 'crashed') return 'runtimeError';
  return 'accepted';
}
