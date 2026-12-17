// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import type { Json, ProblemSpec } from '@/lib/types';
import { runHarness, type HarnessOutcome } from '@/lib/problems/harness';
import { judge, type ProblemTest } from '@/lib/problems/judge';

/**
 * Tarayıcıdaki değerlendirici, sunucudakiyle aynı hükmü vermeli. Sunucu tarafında her problemin referans çözümü
 * gerçek koşucuyla bütün testlerden geçirilir (tests/Zirve.Tests); burada aynı TypeScript çözümleri tarayıcı
 * koşucusundan (src/lib/problems/harness.ts + judge.ts) geçirilir. Bir karşılaştırma kipi ya da dönüşüm farklı davranırsa bu test düşer.
 *
 * İmza, içerik dosyasının başlığından ContentLoader.cs'teki kurallarla kurulur.
 */

const problemsDirectory = fileURLToPath(new URL('../../content/problems/', import.meta.url));

interface Meta {
  kind?: 'function' | 'class';
  function?: string;
  class?: string;
  params?: { name: string; type: string }[];
  constructor?: { name: string; type: string }[];
  returns?: string;
  methods?: { name: string; params?: { name: string; type: string }[]; returns?: string }[];
  compare?: string;
}

function toSpec(meta: Meta): ProblemSpec {
  const methods = (meta.methods ?? []).map((method) => ({ name: method.name, params: method.params ?? [], returns: method.returns ?? 'void' }));
  return meta.kind === 'class'
    ? { kind: 'class', name: meta.class!, params: Array.isArray(meta.constructor) ? meta.constructor : [], returns: 'void', methods, compare: meta.compare ?? 'exact' }
    : { kind: 'function', name: meta.function!, params: meta.params ?? [], returns: meta.returns ?? 'void', methods: [], compare: meta.compare ?? 'exact' };
}

/** Kod blokları dışındaki "## Başlık" satırından sonraki ilk ```dil bloğunu ya da işaretli bloğu bulur. */
function fencedBlock(body: string, opening: string, after?: string): string {
  const lines = body.replace(/\r\n/g, '\n').split('\n');
  let start = after ? lines.findIndex((line) => line.trim() === after) : 0;
  if (start < 0) throw new Error(`"${after}" bölümü yok`);
  start = lines.findIndex((line, index) => index > start && line.trim() === opening);
  if (start < 0) throw new Error(`${opening} bloğu yok`);
  const end = lines.findIndex((line, index) => index > start && line.trim() === '```');
  return lines.slice(start + 1, end).join('\n');
}

function loadProblem(file: string) {
  const text = readFileSync(problemsDirectory + file, 'utf8').replace(/\r\n/g, '\n');
  const [, frontMatter, body] = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text)!;
  const spec = toSpec(parse(frontMatter) as Meta);
  const solution = fencedBlock(body, '```typescript solution');
  const stored = JSON.parse(fencedBlock(body, '```json', '## Testler')) as { args: Json[]; ops?: string[]; expected: Json; sample?: boolean }[];
  const tests: ProblemTest[] = stored.map((test, id) => ({ id, args: test.args, ops: test.ops, expected: test.expected, sample: test.sample === true }));
  return { spec, solution, tests };
}

const files = readdirSync(problemsDirectory).filter((file) => file.endsWith('.md'));

describe('browser judge parity with the server', () => {
  it('finds the problems', () => {
    expect(files.length).toBeGreaterThan(100);
  });

  it.each(files)('accepts the TypeScript reference solution of %s', (file) => {
    const { spec, solution, tests } = loadProblem(file);
    const code = ts.transpileModule(solution, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;

    const outcomes: HarnessOutcome[] = [];
    runHarness({ code, spec, tests, locale: 'tr', reportLines: false }, (event) => {
      if (event.type === 'compileError') throw new Error(event.message);
      outcomes.push(event.outcome);
    });

    const result = judge({ spec, tests, outcomes, end: { kind: 'completed' }, durationMs: 0, locale: 'tr' });
    const failed = result.tests.filter((test) => test.status !== 'passed');
    expect(failed, JSON.stringify(failed.slice(0, 2))).toEqual([]);
    expect(result.verdict).toBe('accepted');
  });
});
