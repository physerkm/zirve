// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { ExerciseCheck } from '@/lib/types';
import { judgeCSharp, normalizeOutput, testExpressions, type CSharpRunResponse } from './csharp';

// Tarayıcıdaki C# değerlendirmesi sunucudaki ExerciseJudge ile aynı kuralları izlemeli
// (tests/Zirve.Tests/Exercises içindeki sunucu testleriyle aynı durumlar).

const checks: ExerciseCheck[] = [
  { name: 'Toplar', kind: 'test', value: 'Topla(1, 2) == 3' },
  { name: 'Yazar', kind: 'output', value: 'Merhaba\nDünya\n' },
  { name: 'Döngü yok', kind: 'pattern', value: 'Topla' },
  { name: 'Negatif', kind: 'test', value: 'Topla(-1, -2) == -3' },
];

const run = (overrides: Partial<CSharpRunResponse> = {}) => ({
  compiled: true as const,
  runMs: 1,
  output: 'Merhaba  \r\nDünya\t\n',
  error: null,
  checksStarted: true,
  tests: [
    { id: 0, actual: true },
    { id: 1, actual: false },
  ],
  ...overrides,
});

const code = 'int Topla(int a, int b) => a + b;';

describe('normalizeOutput', () => {
  it('satır sonlarını birleştirir, satır sonu boşluklarını ve baştaki/sondaki boşluğu atar', () => {
    expect(normalizeOutput('\n a \r\nb\t \n\n')).toBe('a\nb');
  });
});

describe('testExpressions', () => {
  it('yalnızca test denetimlerinin ifadelerini sırayla verir', () => {
    expect(testExpressions(checks)).toEqual(['Topla(1, 2) == 3', 'Topla(-1, -2) == -3']);
  });
});

describe('judgeCSharp', () => {
  it('test sonuçlarını sırayla eşler, çıktıyı normalleştirip karşılaştırır, deseni kodda arar', () => {
    const result = judgeCSharp(run(), code, checks, 'tr');

    expect(result.logs.map((log) => log.text)).toEqual(['Merhaba  ', 'Dünya\t']);
    expect(result.error).toBeNull();
    expect(result.checks).toEqual([
      { name: 'Toplar', kind: 'test', passed: true },
      { name: 'Yazar', kind: 'output', passed: true, expected: 'Merhaba\nDünya', actual: 'Merhaba\nDünya' },
      { name: 'Döngü yok', kind: 'pattern', passed: true },
      { name: 'Negatif', kind: 'test', passed: false },
    ]);
  });

  it('denetimin hatasını gösterir, eksik test sonucunu atlanmış sayar', () => {
    const result = judgeCSharp(run({ tests: [{ id: 0, error: 'DivideByZeroException: Sıfıra bölme.' }] }), code, checks, 'tr');

    expect(result.checks?.[0]).toEqual({ name: 'Toplar', kind: 'test', passed: false, error: 'DivideByZeroException: Sıfıra bölme.' });
    expect(result.checks?.[3]).toEqual({ name: 'Negatif', kind: 'test', passed: false, skipped: true });
  });

  it('kod hata verince çıktı denetimini atlar', () => {
    const result = judgeCSharp(run({ error: { message: 'InvalidOperationException: Bozuk.' }, tests: [] }), code, checks, 'tr');

    expect(result.error).toEqual({ message: 'InvalidOperationException: Bozuk.' });
    expect(result.checks?.[1]).toEqual({ name: 'Yazar', kind: 'output', passed: false, skipped: true });
  });

  it('derleme hatasında yalnızca deseni değerlendirir ve ilk satırı gösterir', () => {
    const result = judgeCSharp(
      {
        compiled: false,
        errors: [
          { line: 0, message: 'CS5001: Giriş noktası yok' },
          { line: 3, message: "CS1002: ';' bekleniyor" },
        ],
      },
      code,
      checks,
      'tr',
    );

    expect(result.error).toEqual({ message: "CS5001: Giriş noktası yok\nSatır 3: CS1002: ';' bekleniyor", line: 3 });
    expect(result.checks?.map((check) => check.skipped ?? false)).toEqual([true, true, false, true]);
    expect(result.checks?.[2].passed).toBe(true);
  });

  it('süre aşılınca test ve çıktı denetimlerini atlar', () => {
    const result = judgeCSharp({ compiled: true, timedOut: true }, code, checks, 'tr');

    expect(result.timedOut).toBe(true);
    expect(result.checks?.filter((check) => check.skipped).map((check) => check.name)).toEqual(['Toplar', 'Yazar', 'Negatif']);
  });

  it('yalnızca çalıştırırken denetim sonucu vermez', () => {
    const result = judgeCSharp(run({ output: '' }), code, undefined, 'tr');

    expect(result).toEqual({ logs: [], error: null, checks: null, timedOut: false });
  });
});
