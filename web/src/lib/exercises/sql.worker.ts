/// <reference lib="webworker" />
import { PGlite } from '@electric-sql/pglite';
import { executeSql, type SqlDatabase, type SqlRunRequest } from './sql';

// PostgreSQL (PGlite) ilk açılışta yaklaşık bir saniyede hazırlanır; bu yüzden worker çalıştırmalar arasında
// açık kalır ve boş bir veritabanını saklar. Her çalıştırma bu veritabanının kopyasında yapılır; kopya
// yaklaşık 100 ms'de hazırdır ve önceki çalıştırmadan iz taşımaz. Süre aşılırsa sqlRunner worker'ı kapatır.

declare const self: DedicatedWorkerGlobalScope;

let base: Promise<PGlite> | null = null;

const open = async (): Promise<SqlDatabase> => {
  base ??= PGlite.create();
  // PGlite'ın tipleri satırları nesne olarak tanımlar; executeSql her çağrıda rowMode: 'array' ister.
  return (await (await base).clone()) as unknown as SqlDatabase;
};

self.onmessage = async (event: MessageEvent<{ id: number; request: SqlRunRequest }>) => {
  const { id, request } = event.data;
  try {
    self.postMessage({ id, result: await executeSql(request, open) });
  } catch (error) {
    self.postMessage({ id, result: { logs: [], error: { message: error instanceof Error ? error.message : String(error) }, checks: null } });
  }
};
