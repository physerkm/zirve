import type { Locale } from '@/i18n/locale';
import { defineMessages } from '@/i18n/messages';
import type { ExerciseCheck, Json } from '@/lib/types';
import type { CheckResult, ExerciseRunResult } from './execute';

/**
 * Tarayıcıda çalışan C# alıştırmalarının sonucunu değerlendirir. Kurallar sunucudaki
 * src/Zirve.Api/Features/Exercises/ExerciseJudge.cs ile aynıdır; böylece bir alıştırma sunucuda ve tarayıcıda aynı
 * sonucu verir: "test" denetimleri kodla aynı programda (worker'da) çalışır, "output" ve "pattern" burada değerlendirilir.
 */

/** Derleyicinin bildirdiği hata; satır kullanıcının kodundadır, 0 ise belirli bir satıra bağlı değildir. */
export interface CSharpCompileError {
  line: number;
  /** 1 tabanlı; eski çalıştırıcı derlemelerinde bulunmayabilir. */
  column?: number;
  message: string;
}

export interface CSharpCompileResponse {
  compiled: boolean;
  compileMs: number;
  errors: CSharpCompileError[];
}

/** Bir "test" denetiminin sonucu; id, "test" denetimleri arasındaki sıradır. */
export interface CSharpTestOutcome {
  id: number;
  actual?: boolean;
  error?: string;
}

export interface CSharpRunResponse {
  runMs: number;
  /** Standart çıktı; alıştırmalarda "output" denetimleri buna bakar. */
  output: string;
  /** Hata çıktısı (Console.Error). */
  errorOutput?: string;
  /** Çıktı sınırı aşıldı; fazlası atıldı. */
  outputTruncated?: boolean;
  /** Kullanıcının kodu (denetimlerden önce) yakalanmamış bir hata fırlattı. Tarayıcıda satır bilinmez. */
  error?: { message: string; line?: number | null } | null;
  checksStarted: boolean;
  tests: CSharpTestOutcome[];
}

/**
 * Worker'a giden istek. exercise: ders alıştırması (kod, "test" denetimlerinin ifadeleri, görünmeyen hazırlık kodu);
 * script: deneme alanındaki serbest kod (üst düzey ifadeler, hazır using'ler; sunucudaki betik kipiyle aynı).
 */
export interface CSharpWorkerRequest {
  id: number;
  /** exercise: ders alıştırması; script: deneme alanı; tests: problem çözümü (payload'daki testlerle). */
  kind: 'exercise' | 'script' | 'tests';
  code: string;
  checks: string[];
  setup?: string;
  /** Yalnızca tests: sunucudaki test koşucusunun yükü (kind, name, tests). */
  payload?: string;
  locale: string;
}

/** Problem testlerinden birinin sonucu; biçimi sunucudaki ve JavaScript koşucusununkiyle aynıdır. */
export interface CSharpProblemTestOutcome {
  id: number;
  actual?: Json;
  error?: string;
  line?: number;
  stdout?: string;
  ms: number;
}

export type CSharpWorkerMessage =
  | { type: 'ready'; runtimeMs: number; prepareMs: number }
  | { type: 'failed'; message: string }
  | ({ type: 'compiled'; id: number } & CSharpCompileResponse)
  | ({ type: 'result'; id: number } & CSharpRunResponse)
  | { type: 'test'; id: number; outcome: CSharpProblemTestOutcome }
  | { type: 'testsDone'; id: number; runMs: number; error?: { message: string } | null };

/** Worker'ın ham sonucu; süre aşıldıysa çalıştırma sonucu yoktur. */
export type CSharpRawResult =
  | { compiled: false; errors: CSharpCompileError[] }
  | ({ compiled: true; timedOut?: false } & CSharpRunResponse)
  | { compiled: true; timedOut: true };

const messages = defineMessages({
  tr: { line: (line: number) => `Satır ${line}`, compileFailed: 'Kod derlenemedi.' },
  en: { line: (line: number) => `Line ${line}`, compileFailed: 'The code could not be compiled.' },
});

/** Sunucudaki karşılaştırmayla aynı: satır sonları birleştirilir, satır sonu boşlukları ve baş/son boşluk atılır. */
export const normalizeOutput = (text: string) =>
  text.replaceAll('\r\n', '\n').replace(/[ \t]+$/gm, '').trim();

function splitLines(output: string): string[] {
  let text = output.replaceAll('\r\n', '\n');
  if (text.endsWith('\n')) text = text.slice(0, -1);
  return text.length === 0 ? [] : text.split('\n');
}

/** "test" denetimlerinin ifadeleri, alıştırmadaki sırayla; worker'a bunlar gönderilir. */
export const testExpressions = (checks: ExerciseCheck[]) => checks.filter((check) => check.kind === 'test').map((check) => check.value);

/**
 * Ham sonucu arayüzün gösterdiği biçime çevirir.
 * @param checks Denetlenecekse alıştırmanın bütün denetimleri; yalnızca çalıştırılıyorsa undefined.
 */
export function judgeCSharp(
  raw: CSharpRawResult,
  code: string,
  checks: ExerciseCheck[] | undefined,
  locale: Locale,
): ExerciseRunResult {
  const t = messages[locale];

  if (!raw.compiled) {
    const message = raw.errors.map((e) => (e.line > 0 ? `${t.line(e.line)}: ${e.message}` : e.message)).join('\n');
    const line = raw.errors.find((e) => e.line > 0)?.line;
    return {
      logs: [],
      error: { message: message || t.compileFailed, ...(line ? { line } : {}) },
      checks: checks ? checks.map((check) => skippedOrPattern(check, code)) : null,
    };
  }

  const timedOut = raw.timedOut === true;
  const run = raw.timedOut ? null : raw;
  const logs = run ? splitLines(run.output).map((text) => ({ level: 'log' as const, text })) : [];
  const error = run?.error ? { message: run.error.message, ...(run.error.line ? { line: run.error.line } : {}) } : null;

  if (!checks) return { logs, error, checks: null, timedOut };

  const codeFailed = error !== null || timedOut;
  const actualOutput = normalizeOutput(run?.output ?? '');
  let testIndex = 0;

  const results = checks.map((check): CheckResult => {
    if (check.kind === 'pattern') return skippedOrPattern(check, code);

    if (check.kind === 'test') {
      const outcome = run?.tests.find((test) => test.id === testIndex);
      testIndex++;
      if (!outcome) return { name: check.name, kind: check.kind, passed: false, skipped: true };
      return { name: check.name, kind: check.kind, passed: outcome.actual === true && !outcome.error, ...(outcome.error ? { error: outcome.error } : {}) };
    }

    if (codeFailed) return { name: check.name, kind: check.kind, passed: false, skipped: true };
    const expected = normalizeOutput(check.value);
    return { name: check.name, kind: check.kind, passed: expected === actualOutput, expected, actual: actualOutput };
  });

  return { logs, error, checks: results, timedOut };
}

/** Desen denetimi koddan bağımsızdır, kod derlenmese de değerlendirilir; diğerleri atlanır. */
function skippedOrPattern(check: ExerciseCheck, code: string): CheckResult {
  if (check.kind === 'pattern') return { name: check.name, kind: check.kind, passed: new RegExp(check.value).test(code) };
  return { name: check.name, kind: check.kind, passed: false, skipped: true };
}
