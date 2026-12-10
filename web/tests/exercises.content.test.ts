// @vitest-environment node
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { executeExercise } from '@/lib/exercises/execute';
import { SANDBOX_GLOBALS } from '@/lib/sandboxGlobals';
import type { ExerciseCheck } from '@/lib/types';

/**
 * Depodaki gerçek alıştırmaları doğrular: her örnek çözüm bütün denetimleri geçmeli, başlangıç kodu ise en
 * az bir denetimde kalmalı (aksi halde alıştırma hiçbir şey yapmadan çözülmüş olur). İngilizce dosyalarda
 * kod verilmişse aynı kurallar o kod için de geçerlidir. Biçim doğrulaması sunucudaki ContentLoader'dadır.
 */

const contentRoot = join(import.meta.dirname, '../../content');

interface CheckYaml {
  name: string;
  test?: string;
  output?: string;
  pattern?: string;
}

interface ExerciseYaml {
  title: string;
  language?: 'javascript' | 'typescript';
  starter?: string;
  solution: string;
  setup?: string;
  checks: CheckYaml[];
}

function yamlFiles(directory: string): string[] {
  try {
    return readdirSync(directory).flatMap((name) => {
      const path = join(directory, name);
      return statSync(path).isDirectory() ? yamlFiles(path) : name.endsWith('.yaml') ? [path] : [];
    });
  } catch {
    return [];
  }
}

function toChecks(checks: CheckYaml[]): ExerciseCheck[] {
  return checks.map((check) => {
    if (check.test !== undefined) return { name: check.name, kind: 'test', value: check.test.trim() };
    if (check.output !== undefined) return { name: check.name, kind: 'output', value: check.output.trim() };
    return { name: check.name, kind: 'pattern', value: (check.pattern ?? '').trim() };
  });
}

function compile(code: string, language: ExerciseYaml['language']): string {
  if (language !== 'typescript') return code;
  return ts.transpileModule(code, { compilerOptions: { target: ts.ScriptTarget.ESNext, strict: true } }).outputText;
}

const compilerOptions: ts.CompilerOptions = {
  target: ts.ScriptTarget.ESNext,
  lib: ['lib.esnext.d.ts'],
  strict: true,
  noEmit: true,
  types: [],
};

/** Arayüzdeki "Tip hatası yok" denetiminin karşılığı: editörle aynı ayarlar ve aynı global bildirimler. */
function typeErrors(code: string): string[] {
  const files: Record<string, string> = { 'exercise.ts': code, 'sandbox-globals.d.ts': SANDBOX_GLOBALS };
  const host = ts.createCompilerHost(compilerOptions);
  const getSourceFile = host.getSourceFile.bind(host);

  host.getSourceFile = (name, languageVersion, ...rest) =>
    name in files ? ts.createSourceFile(name, files[name], languageVersion) : getSourceFile(name, languageVersion, ...rest);
  host.fileExists = (name) => name in files || ts.sys.fileExists(name);
  host.readFile = (name) => files[name] ?? ts.sys.readFile(name);

  const program = ts.createProgram(Object.keys(files), compilerOptions, host);
  return ts.getPreEmitDiagnostics(program).map((diagnostic) => ts.flattenDiagnosticMessageText(diagnostic.messageText, ' '));
}

async function run(exercise: ExerciseYaml, code: string) {
  return executeExercise(
    { code: compile(code, exercise.language), source: code, setup: exercise.setup?.trim() || null, checks: toChecks(exercise.checks) },
    { settleTimeoutMs: 2000 },
  );
}

const cases = ['exercises', 'en/exercises'].flatMap((folder) =>
  yamlFiles(join(contentRoot, folder)).flatMap((file) => {
    const turkish = folder === 'exercises' ? null : join(contentRoot, 'exercises', relative(join(contentRoot, folder), file));
    const exercises = (parse(readFileSync(file, 'utf8')) as { exercises: Partial<ExerciseYaml>[] }).exercises;
    const base = turkish ? (parse(readFileSync(turkish, 'utf8')) as { exercises: ExerciseYaml[] }).exercises : null;

    return exercises.map((exercise, index) => {
      // İngilizce dosya yalnızca metin ve isteğe bağlı kod taşır; denetimler Türkçe dosyadan gelir.
      const merged: ExerciseYaml = base ? { ...base[index], starter: exercise.starter ?? base[index].starter, solution: exercise.solution ?? base[index].solution } : (exercise as ExerciseYaml);
      return { label: `${relative(contentRoot, file).replace(/\\/g, '/')} › ${index + 1}. ${merged.title}`, exercise: merged };
    });
  }),
);

describe('lesson exercises', { timeout: 20_000 }, () => {
  it('exist', () => {
    expect(cases.length).toBeGreaterThan(0);
  });

  it('type-check TypeScript like the editor does', () => {
    expect(typeErrors("const n: number = 'a';")).toHaveLength(1);
    expect(typeErrors('function f(value: unknown) { return value * 1; }')).toHaveLength(1);
    expect(typeErrors('console.log(1); setTimeout(() => {}, 0);')).toEqual([]);
  });

  it.each(cases)('$label: the solution passes every check', async ({ exercise }) => {
    const result = await run(exercise, exercise.solution);
    expect(result.error).toBeNull();
    expect(result.timedOut).toBe(false);
    expect(result.checks?.filter((check) => !check.passed)).toEqual([]);
    if (exercise.language === 'typescript') expect(typeErrors(exercise.solution)).toEqual([]);
  });

  it.each(cases)('$label: the starter code fails at least one check', async ({ exercise }) => {
    const starter = exercise.starter ?? '';
    const result = await run(exercise, starter);
    const typeCheckFails = exercise.language === 'typescript' && typeErrors(starter).length > 0;
    expect(result.checks?.some((check) => !check.passed) || typeCheckFails).toBe(true);
  });
});
