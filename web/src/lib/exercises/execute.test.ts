// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { executeExercise } from './execute';
import { inspect } from './inspect';
import { buildSteps, splitSections } from './sections';

describe('executeExercise', () => {
  it('captures console output and runs test checks in the code scope', async () => {
    const result = await executeExercise({
      code: 'function topla(a, b) { return a + b; }\nconsole.log("toplam", topla(2, 3));',
      source: '',
      checks: [
        { name: 'topla çalışır', kind: 'test', value: 'topla(2, 3) === 5' },
        { name: 'yanlış', kind: 'test', value: 'topla(1, 1) === 3' },
        { name: 'çıktı', kind: 'output', value: 'toplam 5' },
      ],
    });

    expect(result.error).toBeNull();
    expect(result.logs).toEqual([{ level: 'log', text: 'toplam 5' }]);
    expect(result.checks?.map((check) => check.passed)).toEqual([true, false, true]);
  });

  it('waits for timers and promise chains before checking output', async () => {
    const result = await executeExercise({
      code: [
        "console.log('1');",
        "setTimeout(() => console.log('4'), 10);",
        "Promise.resolve().then(() => console.log('3'));",
        "console.log('2');",
      ].join('\n'),
      source: '',
      checks: [{ name: 'sıra', kind: 'output', value: '1\n2\n3\n4' }],
    });

    expect(result.checks?.[0].passed).toBe(true);
  });

  it('supports top-level await, async checks and hidden setup code', async () => {
    const result = await executeExercise({
      setup: 'const veriGetir = async (id) => ({ id, ad: "Ada" });',
      code: 'const kisi = await veriGetir(7);',
      source: '',
      checks: [{ name: 'async', kind: 'test', value: '(await veriGetir(1)).ad === "Ada" && kisi.id === 7' }],
    });

    expect(result.error).toBeNull();
    expect(result.checks?.[0].passed).toBe(true);
  });

  it('reports runtime errors with the line in the user code and skips the checks', async () => {
    const result = await executeExercise({
      setup: 'const a = 1;\nconst b = 2;',
      code: 'const x = 1;\nnull.foo;',
      source: 'const x = 1;\nnull.foo;',
      checks: [
        { name: 'test', kind: 'test', value: 'true' },
        { name: 'kalıp', kind: 'pattern', value: '\\bconst\\b' },
      ],
    });

    expect(result.error?.message).toMatch(/^TypeError/);
    expect(result.error?.line).toBe(2);
    expect(result.checks?.[0]).toMatchObject({ passed: false, skipped: true });
    // Kalıp denetimi kodun çalışmasına bağlı değildir.
    expect(result.checks?.[1].passed).toBe(true);
  });

  it('reports syntax errors', async () => {
    const result = await executeExercise({ code: 'const = ;', source: '' });
    expect(result.error?.message).toMatch(/^SyntaxError/);
  });

  it('reports a check that throws instead of failing silently', async () => {
    const result = await executeExercise({
      code: 'const x = 1;',
      source: '',
      checks: [{ name: 'tanımsız', kind: 'test', value: 'yok() === 1' }],
    });

    expect(result.checks?.[0].passed).toBe(false);
    expect(result.checks?.[0].error).toMatch(/ReferenceError/);
  });

  it('stops waiting for timers that never finish', async () => {
    const result = await executeExercise({ code: 'setInterval(() => {}, 5);', source: '' }, { settleTimeoutMs: 50 });
    expect(result.timedOut).toBe(true);
  });

  it('only runs the code when no checks are requested', async () => {
    const result = await executeExercise({ code: 'console.warn("dikkat")', source: '' });
    expect(result.checks).toBeNull();
    expect(result.logs).toEqual([{ level: 'warn', text: 'dikkat' }]);
  });
});

describe('inspect', () => {
  it('formats values like Node.js on a single line', () => {
    expect(inspect([1, 'a', null, undefined])).toBe("[ 1, 'a', null, undefined ]");
    expect(inspect({ ad: 'Ada', 'yaş-grubu': 3, liste: [] })).toBe("{ ad: 'Ada', 'yaş-grubu': 3, liste: [] }");
    expect(inspect(new Map([['a', 1]]))).toBe("Map(1) { 'a' => 1 }");
    expect(inspect(new Set([1, 2]))).toBe('Set(2) { 1, 2 }');
    expect(inspect(function topla() {})).toBe('[Function: topla]');
    expect(inspect(new (class Kisi { ad = 'Ada'; })())).toBe("Kisi { ad: 'Ada' }");
    expect(inspect(new RangeError('sınır'))).toBe('RangeError: sınır');

    const circular: Record<string, unknown> = { a: 1 };
    circular.self = circular;
    expect(inspect(circular)).toBe('{ a: 1, self: [Circular] }');
  });
});

describe('splitSections', () => {
  it('splits on level-two headings outside code fences', () => {
    const markdown = ['Giriş', '', '## Bir', 'metin', '```js', '## kod içinde', '```', '## İki', 'son'].join('\n');
    expect(splitSections(markdown)).toEqual(['Giriş', '## Bir\nmetin\n```js\n## kod içinde\n```', '## İki\nson']);
  });
});

describe('strict mode and patterns', () => {
  it('runs user code in strict mode', async () => {
    const result = await executeExercise({ code: 'tanimsiz = 5;', source: '' });
    expect(result.error?.message).toMatch(/^ReferenceError/);
    expect(result.error?.line).toBe(1);
  });

  it('can require the absence of a keyword with a negative lookahead', async () => {
    const check = { name: 'var yok', kind: 'pattern' as const, value: String.raw`^(?![\s\S]*\bvar\b)` };
    const withVar = await executeExercise({ code: '', source: 'let a;\nvar b;', checks: [check] });
    const without = await executeExercise({ code: '', source: 'let a;\nconst b = 1;', checks: [check] });
    expect(withVar.checks?.[0].passed).toBe(false);
    expect(without.checks?.[0].passed).toBe(true);
  });
});

describe('buildSteps', () => {
  it('gives each exercise its own step and covers every chunk once in order', () => {
    // Parçalar: 0 giriş, 1..6 bölümler. Alıştırmalar bölüm 0, 1, 1, 3'e bağlı.
    expect(buildSteps(7, [0, 1, 1, 3])).toEqual([
      { chunks: [0, 1], exercise: 0 },
      { chunks: [2], exercise: 1 },
      { chunks: [2], exercise: 2 },
      { chunks: [3, 4, 5, 6], exercise: 3 },
    ]);
  });

  it('starts later steps where the previous one stopped', () => {
    expect(buildSteps(5, [2, 3])).toEqual([
      { chunks: [0, 1, 2, 3], exercise: 0 },
      { chunks: [4], exercise: 1 },
    ]);
  });
});
