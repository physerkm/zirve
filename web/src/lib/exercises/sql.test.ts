// @vitest-environment node
import { PGlite } from '@electric-sql/pglite';
import { afterAll, describe, expect, it } from 'vitest';
import type { ExerciseCheck } from '@/lib/types';
import { executeSql, formatTable, type SqlDatabase } from './sql';

// Tarayıcıdaki worker gibi: motor bir kez açılır, her çalıştırma temiz bir kopyada yapılır.
let engine: Promise<PGlite> | null = null;
const open = async (): Promise<SqlDatabase> => {
  engine ??= PGlite.create();
  return (await (await engine).clone()) as unknown as SqlDatabase;
};

afterAll(async () => {
  await (await engine)?.close();
});

const setup = `
  CREATE TABLE items (id int PRIMARY KEY, name text NOT NULL, price numeric(6, 2), added date);
  INSERT INTO items VALUES (1, 'kalem', 12.50, '2026-01-05'), (2, 'defter', NULL, '2026-02-10'), (3, 'silgi', 4.00, NULL);
`;

const check = (kind: ExerciseCheck['kind'], value: string, name: string = kind): ExerciseCheck => ({ name, kind, value });

describe('executeSql', { timeout: 30_000 }, () => {
  it('returns every statement and shows NULLs, numerics and dates like psql', async () => {
    const result = await executeSql({ code: "UPDATE items SET name = 'KALEM' WHERE id = 1;\nSELECT * FROM items ORDER BY id;", setup }, open);

    expect(result.error).toBeNull();
    expect(result.tables).toHaveLength(2);
    expect(result.tables?.[0]).toMatchObject({ command: 'UPDATE', affectedRows: 1, fields: [] });
    expect(result.tables?.[1].rows).toEqual([
      ['1', 'KALEM', '12.50', '2026-01-05'],
      ['2', 'defter', 'NULL', '2026-02-10'],
      ['3', 'silgi', '4.00', 'NULL'],
    ]);
  });

  it('reports the line of a syntax error', async () => {
    const result = await executeSql({ code: 'SELECT 1;\n\nSELEC name FROM items;' }, open);
    expect(result.error?.line).toBe(3);
    expect(result.error?.message).toMatch(/SELEC/);
  });

  it('compares the last table with the solution, in order or not', async () => {
    const solution = 'SELECT name FROM items ORDER BY id';
    const reversed = 'SELECT name FROM items ORDER BY id DESC';

    const unordered = await executeSql({ code: reversed, setup, solution, checks: [check('result', 'unordered')] }, open);
    expect(unordered.checks?.[0].passed).toBe(true);

    const ordered = await executeSql({ code: reversed, setup, solution, checks: [check('result', 'ordered')] }, open);
    expect(ordered.checks?.[0]).toMatchObject({ passed: false, expected: expect.stringContaining('kalem') as string });
    expect(ordered.checks?.[0].actual?.split('\n')).toEqual(['name', 'silgi', 'defter', 'kalem']);
  });

  it('a different column count is a different result', async () => {
    const result = await executeSql(
      { code: 'SELECT id, name FROM items', setup, solution: 'SELECT name FROM items', checks: [check('result', 'unordered')] },
      open,
    );
    expect(result.checks?.[0].passed).toBe(false);
  });

  it('runs test queries on the database the code changed', async () => {
    const result = await executeSql(
      {
        code: 'DELETE FROM items WHERE price IS NULL;',
        setup,
        checks: [check('test', 'SELECT count(*) = 2 FROM items'), check('test', "SELECT 'evet'"), check('test', 'SELECT * FROM nothing')],
      },
      open,
    );
    expect(result.checks?.map((item) => item.passed)).toEqual([true, false, false]);
    expect(result.checks?.[2].error).toMatch(/nothing/);
  });

  it('a fails check passes only when the statement is rejected, and leaves no trace', async () => {
    const result = await executeSql(
      {
        code: 'ALTER TABLE items ADD CHECK (price > 0);',
        setup,
        checks: [
          check('test', 'SELECT count(*) = 3 FROM items', 'before'),
          check('fails', "INSERT INTO items VALUES (4, 'cetvel', -1, NULL)", 'negative'),
          check('fails', "INSERT INTO items VALUES (5, 'makas', 9, NULL)", 'valid'),
          check('test', 'SELECT count(*) = 3 FROM items', 'after'),
        ],
      },
      open,
    );
    expect(result.checks?.map((item) => [item.name, item.passed])).toEqual([
      ['before', true],
      ['negative', true],
      ['valid', false],
      ['after', true],
    ]);
  });

  it('matches patterns case-insensitively', async () => {
    const result = await executeSql({ code: 'select name from items having true', setup, checks: [check('pattern', '\\bHAVING\\b')] }, open);
    expect(result.checks?.[0].passed).toBe(true);
  });

  it('skips the checks when the code fails', async () => {
    const result = await executeSql({ code: 'SELECT * FROM nothing', setup, checks: [check('test', 'SELECT true')] }, open);
    expect(result.error).not.toBeNull();
    expect(result.checks?.[0]).toMatchObject({ passed: false, skipped: true });
  });
});

describe('formatTable', () => {
  it('aligns columns and cuts long results', () => {
    const table = { command: 'SELECT', fields: ['id', 'name'], rows: [['1', 'kalem'], ['20', 'defter'], ['3', 'silgi']], affectedRows: 0 };
    expect(formatTable(table, 2).split('\n')).toEqual(['id | name', '1  | kalem', '20 | defter', '… (+1)']);
    expect(formatTable(undefined)).toBe('');
  });
});
