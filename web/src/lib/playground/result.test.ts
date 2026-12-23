// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { fromCSharp, fromScript, fromSyntaxErrors } from './result';

// Deneme alanında tarayıcıda çalışan kodun sonucu, sunucudan gelenle aynı biçimde (ExecutionResult) gösterilir.

describe('fromCSharp', () => {
  const run = { compiled: true as const, runMs: 12, output: 'merhaba\n', errorOutput: '', outputTruncated: false, error: null, checksStarted: false, tests: [] };

  it('derleme hatalarını satır ve sütunuyla verir', () => {
    const result = fromCSharp({ compiled: false, errors: [{ line: 2, column: 5, message: "CS1002: ; expected" }, { line: 0, message: 'Derleme zamanında bitmedi.' }] }, 40, 'tr');

    expect(result).toEqual({
      status: 'compileError',
      durationMs: 40,
      diagnostics: [
        { line: 2, column: 5, message: 'CS1002: ; expected' },
        { line: 0, column: 0, message: 'Derleme zamanında bitmedi.' },
      ],
    });
  });

  it('başarılı çalıştırmada çıktıyı ve çalışma süresini verir', () => {
    expect(fromCSharp(run, 900, 'tr')).toEqual({ status: 'completed', diagnostics: [], stdout: 'merhaba\n', stderr: undefined, message: undefined, durationMs: 12 });
  });

  it('hata çıktısını ve yakalanmamış hatayı stderr\'e yazar', () => {
    const result = fromCSharp({ ...run, errorOutput: 'uyarı\n', error: { message: 'InvalidOperationException: Bozuk.' } }, 0, 'tr');

    expect(result.status).toBe('runtimeError');
    expect(result.stdout).toBe('merhaba\n');
    expect(result.stderr).toBe('uyarı\nInvalidOperationException: Bozuk.');
    expect(result.message).toBe('InvalidOperationException: Bozuk.');
  });

  it('çıktı sınırını ve süre aşımını bildirir', () => {
    expect(fromCSharp({ ...run, outputTruncated: true }, 0, 'tr').status).toBe('outputLimit');
    expect(fromCSharp({ compiled: true, timedOut: true }, 10_000, 'en')).toMatchObject({ status: 'timeout', durationMs: 10_000, message: expect.stringContaining('did not finish') });
  });
});

describe('fromScript', () => {
  it('console.log/info stdout\'a, warn/error stderr\'e gider', () => {
    const result = fromScript(
      { logs: [{ level: 'log', text: '1' }, { level: 'warn', text: 'dikkat' }, { level: 'info', text: '2' }, { level: 'error', text: 'hata' }], error: null, checks: null },
      7,
      'tr',
    );

    expect(result).toEqual({ status: 'completed', diagnostics: [], stdout: '1\n2', stderr: 'dikkat\nhata', durationMs: 7 });
  });

  it('yakalanmamış hatayı satırıyla stderr\'e yazar', () => {
    const result = fromScript({ logs: [{ level: 'log', text: 'önce' }], error: { message: 'TypeError: x is undefined', line: 3 }, checks: null }, 5, 'tr');

    expect(result).toEqual({
      status: 'runtimeError',
      message: 'Satır 3: TypeError: x is undefined',
      diagnostics: [],
      stdout: 'önce',
      stderr: 'Satır 3: TypeError: x is undefined',
      durationMs: 5,
    });
  });

  it('süre aşımında o ana kadarki çıktıyı korur', () => {
    const result = fromScript({ logs: [{ level: 'log', text: 'başladı' }], error: null, checks: null, timedOut: true }, 4000, 'tr');

    expect(result).toMatchObject({ status: 'timeout', stdout: 'başladı', durationMs: 4000 });
  });
});

describe('fromSyntaxErrors', () => {
  it('TypeScript söz dizimi hatalarını derleme hatası olarak verir', () => {
    expect(fromSyntaxErrors([{ line: 1, column: 7, message: "',' expected." }], 3)).toEqual({
      status: 'compileError',
      diagnostics: [{ line: 1, column: 7, message: "',' expected." }],
      durationMs: 3,
    });
  });
});
