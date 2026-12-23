import type { Locale } from '@/i18n/locale';
import { defineMessages } from '@/i18n/messages';
import type { CSharpRawResult } from '@/lib/exercises/csharp';
import type { ExerciseRunResult } from '@/lib/exercises/execute';
import type { CompileDiagnostic, ExecutionResult } from '@/lib/types';

/**
 * Deneme alanında tarayıcıda çalışan kodun sonucunu, sunucudan gelen sonucun biçimine (ExecutionResult) çevirir;
 * sayfa iki yolu aynı biçimde gösterir. Sunucudaki gibi: standart çıktı stdout'a, hata çıktısı ve yakalanmamış hata
 * stderr'e yazılır.
 */

const messages = defineMessages({
  tr: {
    line: (line: number) => `Satır ${line}: `,
    timedOut: 'Kod zamanında bitmedi. Sonsuz bir döngü ya da hiç tamamlanmayan bir iş olabilir.',
  },
  en: {
    line: (line: number) => `Line ${line}: `,
    timedOut: 'The code did not finish in time. There may be an infinite loop or work that never completes.',
  },
});

const joinLines = (lines: (string | undefined)[]) => {
  const text = lines.filter((line) => line !== undefined && line !== '').join('\n');
  return text === '' ? undefined : text;
};

/** Tarayıcıdaki C# çalıştırıcısının ham sonucu (betik kipi). */
export function fromCSharp(raw: CSharpRawResult, durationMs: number, locale: Locale): ExecutionResult {
  const t = messages[locale];

  if (!raw.compiled) {
    const diagnostics: CompileDiagnostic[] = raw.errors.map((error) => ({
      line: error.line,
      column: error.column ?? 0,
      message: error.message,
    }));
    return { status: 'compileError', diagnostics, durationMs };
  }

  if (raw.timedOut) return { status: 'timeout', message: t.timedOut, diagnostics: [], durationMs };

  const stderr = joinLines([raw.errorOutput?.replace(/\n$/, ''), raw.error?.message]);
  const status = raw.error ? 'runtimeError' : raw.outputTruncated ? 'outputLimit' : 'completed';
  return {
    status,
    diagnostics: [],
    stdout: raw.output || undefined,
    stderr,
    message: raw.error?.message,
    durationMs: raw.runMs,
  };
}

/**
 * Tarayıcıdaki JavaScript koşucusunun sonucu (JavaScript ve TypeScript). Node'daki gibi console.log/info standart
 * çıktıya, console.warn/error hata çıktısına gider.
 */
export function fromScript(result: ExerciseRunResult, durationMs: number, locale: Locale): ExecutionResult {
  const t = messages[locale];
  const stdout = joinLines(result.logs.filter((log) => log.level === 'log' || log.level === 'info').map((log) => log.text));
  const errors = result.logs.filter((log) => log.level === 'warn' || log.level === 'error').map((log) => log.text);

  if (result.timedOut) {
    return { status: 'timeout', message: t.timedOut, diagnostics: [], stdout, stderr: joinLines(errors), durationMs };
  }

  if (result.error) {
    const message = (result.error.line ? t.line(result.error.line) : '') + result.error.message;
    return { status: 'runtimeError', message, diagnostics: [], stdout, stderr: joinLines([...errors, message]), durationMs };
  }

  return { status: 'completed', diagnostics: [], stdout, stderr: joinLines(errors), durationMs };
}

/** TypeScript'in söz dizimi hataları: kod çalıştırılmaz (sunucu da tipleri yalnızca siler, söz diziminde durur). */
export function fromSyntaxErrors(diagnostics: CompileDiagnostic[], durationMs: number): ExecutionResult {
  return { status: 'compileError', diagnostics, durationMs };
}
