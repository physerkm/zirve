// @vitest-environment node
import { PGlite } from '@electric-sql/pglite';
import ts from 'typescript';
import { afterAll, describe, expect, it } from 'vitest';
import { executeExercise, type ExerciseRunResult } from '@/lib/exercises/execute';
import { executeSql, type SqlDatabase } from '@/lib/exercises/sql';
import { SANDBOX_GLOBALS } from '@/lib/sandboxGlobals';
import { exerciseCases, type ExerciseCase } from './exerciseCases';

/**
 * Depodaki gerçek JavaScript, TypeScript ve SQL alıştırmalarını doğrular: her örnek çözüm bütün denetimleri
 * geçmeli, başlangıç kodu ise en az bir denetimde kalmalı (aksi halde alıştırma hiçbir şey yapmadan çözülmüş
 * olur). İngilizce dosyalarda kod verilmişse aynı kurallar o kod için de geçerlidir. SQL, tarayıcıdakiyle aynı
 * PostgreSQL (PGlite) ile çalışır. HTML alıştırmaları gerçek bir tarayıcı gerektirir: exercises.html.test.ts.
 */

function compile(code: string, language: ExerciseCase['language']): string {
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

// Tarayıcıdaki worker gibi: motor bir kez açılır, her çalıştırma onun temiz bir kopyasında yapılır.
let database: Promise<PGlite> | null = null;
const openDatabase = async (): Promise<SqlDatabase> => {
  database ??= PGlite.create();
  return (await (await database).clone()) as unknown as SqlDatabase;
};

afterAll(async () => {
  await (await database)?.close();
});

async function run(exercise: ExerciseCase, code: string): Promise<ExerciseRunResult> {
  if (exercise.language === 'sql') {
    return executeSql({ code, setup: exercise.setup, solution: exercise.solution, checks: exercise.checks }, openDatabase);
  }
  return executeExercise(
    { code: compile(code, exercise.language), source: code, setup: exercise.setup, checks: exercise.checks },
    { settleTimeoutMs: 2000 },
  );
}

// HTML tarayıcıda (exercises.html.test.ts); C# ve Dart sunucuda çalıştığı için Zirve.Tests altında, gerçek
// Runner'la (ServerExerciseContentTests) sınanır.
const cases = exerciseCases().filter((exercise) => exercise.language !== 'html' && exercise.language !== 'csharp' && exercise.language !== 'dart');

describe('lesson exercises', { timeout: 30_000 }, () => {
  it('exist', () => {
    expect(cases.length).toBeGreaterThan(0);
  });

  it('type-check TypeScript like the editor does', () => {
    expect(typeErrors("const n: number = 'a';")).toHaveLength(1);
    expect(typeErrors('function f(value: unknown) { return value * 1; }')).toHaveLength(1);
    expect(typeErrors('console.log(1); setTimeout(() => {}, 0);')).toEqual([]);
  });

  it.each(cases)('$label: the solution passes every check', async (exercise) => {
    const result = await run(exercise, exercise.solution);
    expect(result.error).toBeNull();
    expect(result.timedOut ?? false).toBe(false);
    expect(result.checks?.filter((check) => !check.passed)).toEqual([]);
    if (exercise.language === 'typescript') expect(typeErrors(exercise.solution)).toEqual([]);
  });

  it.each(cases)('$label: the starter code fails at least one check', async (exercise) => {
    const result = await run(exercise, exercise.starter);
    const typeCheckFails = exercise.language === 'typescript' && typeErrors(exercise.starter).length > 0;
    expect(result.checks?.some((check) => !check.passed) || typeCheckFails).toBe(true);
  });
});
