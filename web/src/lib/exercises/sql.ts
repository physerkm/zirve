import type { ExerciseCheck } from '@/lib/types';
import type { CheckResult, ExerciseRunResult, SqlTable } from './execute';

/**
 * SQL alıştırmalarını çalıştırır ve denetler. Ortamdan bağımsızdır: tarayıcıda PGlite'ı (WebAssembly ile
 * derlenmiş PostgreSQL) çalıştıran bir worker'da (bkz. sql.worker.ts), testlerde doğrudan Node.js'te çağrılır.
 *
 * Her çalıştırma temiz bir veritabanında yapılır: önce görünmeyen hazırlık kodu (şema ve örnek veri), sonra
 * kullanıcının SQL'i. Denetimler aynı veritabanında, kullanıcının kodundan sonra çalışır.
 */

export interface SqlRunRequest {
  code: string;
  setup?: string | null;
  /** "result" denetimleri için örnek çözüm; sonucu kullanıcınınkiyle karşılaştırılır. */
  solution?: string;
  /** Verilmezse kod yalnızca çalıştırılır. */
  checks?: ExerciseCheck[];
}

/** PGlite'ın burada kullanılan kısmı; testlerde ve worker'da aynı arayüz verilir. */
export interface SqlResults {
  rows: unknown[][];
  fields: { name: string; dataTypeID: number }[];
  command?: string;
  affectedRows?: number;
}

export interface SqlDatabase {
  exec(sql: string, options: { rowMode: 'array' }): Promise<SqlResults[]>;
  query(sql: string, params: unknown[], options: { rowMode: 'array' }): Promise<SqlResults>;
  close(): Promise<void>;
}

const ARRAY = { rowMode: 'array' } as const;

// PostgreSQL tip numaraları: tarih ve zaman değerleri JavaScript Date olarak gelir.
const DATE = 1082;
const TIMESTAMP = 1114;
const TIMESTAMPTZ = 1184;

function formatValue(value: unknown, type: number): string {
  if (value === null || value === undefined) return 'NULL';
  if (value instanceof Date) {
    // Veritabanının saat dilimi UTC'dir; psql'in gösterimine benzer biçim.
    const iso = value.toISOString();
    if (type === DATE) return iso.slice(0, 10);
    if (type === TIMESTAMP) return iso.slice(0, 19).replace('T', ' ');
    if (type === TIMESTAMPTZ) return `${iso.slice(0, 19).replace('T', ' ')}+00`;
    return iso;
  }
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function toTable(result: SqlResults): SqlTable {
  return {
    command: result.command ?? '',
    fields: result.fields.map((field) => field.name),
    rows: result.rows.map((row) => row.map((value, index) => formatValue(value, result.fields[index]?.dataTypeID ?? 0))),
    affectedRows: result.affectedRows ?? 0,
  };
}

/** Sütunları hizalanmış düz metin tablo; "result" denetiminde beklenen ve gerçek sonucu göstermek için. */
export function formatTable(table: SqlTable | undefined, maxRows = 20): string {
  if (!table) return '';
  const rows = table.rows.slice(0, maxRows);
  const widths = table.fields.map((field, column) => Math.max(field.length, ...rows.map((row) => row[column]?.length ?? 0)));
  const line = (cells: string[]) => cells.map((cell, column) => cell.padEnd(widths[column])).join(' | ').trimEnd();
  const lines = [line(table.fields), ...rows.map(line)];
  if (table.rows.length > maxRows) lines.push(`… (+${table.rows.length - maxRows})`);
  return lines.join('\n');
}

/** Son satır döndüren sonuç (SELECT ya da RETURNING); "result" denetimi bununla yapılır. */
function lastTable(tables: SqlTable[]): SqlTable | undefined {
  return tables.findLast((table) => table.fields.length > 0);
}

function sameRows(expected: SqlTable, actual: SqlTable, ordered: boolean): boolean {
  if (expected.fields.length !== actual.fields.length || expected.rows.length !== actual.rows.length) return false;
  const encode = (rows: string[][]) => {
    const lines = rows.map((row) => JSON.stringify(row));
    return ordered ? lines : lines.sort();
  };
  const a = encode(expected.rows);
  const b = encode(actual.rows);
  return a.every((row, index) => row === b[index]);
}

function errorOf(error: unknown, source: string): { message: string; line?: number } {
  const message = error instanceof Error ? error.message : String(error);
  // PostgreSQL hatanın yerini 1 tabanlı karakter sırası olarak verir; satıra çevrilir.
  const position = (error as { position?: unknown })?.position;
  const offset = typeof position === 'string' || typeof position === 'number' ? Number(position) - 1 : Number.NaN;
  if (!Number.isInteger(offset) || offset < 0 || offset > source.length) return { message };
  return { message, line: source.slice(0, offset).split('\n').length };
}

async function runChecks(db: SqlDatabase, request: SqlRunRequest, source: string, tables: SqlTable[], open: () => Promise<SqlDatabase>, failed: boolean): Promise<CheckResult[]> {
  const checks = request.checks ?? [];
  const results: CheckResult[] = [];
  let expected: SqlTable | undefined | null = null;

  // "fails" denetimleri veriyi değiştirebileceği için en sona bırakılır ve her biri geri alınır.
  const order = checks.map((check, index) => ({ check, index })).sort((a, b) => Number(a.check.kind === 'fails') - Number(b.check.kind === 'fails'));

  for (const { check, index } of order) {
    const base = { name: check.name, kind: check.kind };

    if (check.kind === 'pattern') {
      // SQL'de anahtar sözcükler büyük/küçük harfe duyarsızdır; kalıplar da öyle aranır.
      results[index] = { ...base, passed: new RegExp(check.value, 'i').test(source) };
      continue;
    }

    if (failed) {
      results[index] = { ...base, passed: false, skipped: true };
      continue;
    }

    try {
      if (check.kind === 'test') {
        const result = await db.query(check.value, [], ARRAY);
        results[index] = { ...base, passed: result.rows[0]?.[0] === true };
      } else if (check.kind === 'fails') {
        let threw = false;
        await db.exec('BEGIN', ARRAY);
        try {
          await db.exec(check.value, ARRAY);
        } catch {
          threw = true;
        } finally {
          await db.exec('ROLLBACK', ARRAY);
        }
        results[index] = { ...base, passed: threw };
      } else if (check.kind === 'result') {
        if (expected === null) expected = await solutionTable(request, open);
        const actual = lastTable(tables);
        const passed = expected !== undefined && actual !== undefined && sameRows(expected, actual, check.value === 'ordered');
        results[index] = passed ? { ...base, passed } : { ...base, passed, expected: formatTable(expected), actual: formatTable(actual) };
      } else {
        results[index] = { ...base, passed: false, error: `Bilinmeyen denetim türü: ${check.kind}` };
      }
    } catch (error) {
      results[index] = { ...base, passed: false, error: error instanceof Error ? error.message : String(error) };
    }
  }

  return results;
}

/** Örnek çözümü ayrı ve temiz bir veritabanında çalıştırıp son tablosunu döndürür. */
async function solutionTable(request: SqlRunRequest, open: () => Promise<SqlDatabase>): Promise<SqlTable | undefined> {
  if (!request.solution) return undefined;
  const db = await open();
  try {
    if (request.setup) await db.exec(request.setup, ARRAY);
    return lastTable((await db.exec(request.solution, ARRAY)).map(toTable));
  } finally {
    await db.close();
  }
}

/** open: her çağrıda yeni ve boş bir veritabanı döndürmeli (tarayıcıda hazır bir veritabanının kopyası). */
export async function executeSql(request: SqlRunRequest, open: () => Promise<SqlDatabase>): Promise<ExerciseRunResult> {
  const db = await open();
  try {
    if (request.setup) await db.exec(request.setup, ARRAY);

    let tables: SqlTable[] = [];
    let error: ExerciseRunResult['error'] = null;
    try {
      tables = (await db.exec(request.code, ARRAY)).map(toTable);
    } catch (caught) {
      error = errorOf(caught, request.code);
    }

    const checks = request.checks ? await runChecks(db, request, request.code, tables, open, error !== null) : null;
    return { logs: [], error, checks, tables };
  } finally {
    await db.close();
  }
}
