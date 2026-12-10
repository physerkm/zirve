import type { ExerciseRunResult } from './execute';
import type { SqlRunRequest } from './sql';

/**
 * SQL'i PGlite worker'ında çalıştırır. Worker çalıştırmalar arasında açık kalır (veritabanı motoru bir kez
 * yüklenir); süre aşılırsa (ör. sonu gelmeyen özyinelemeli sorgu) kapatılır ve sonraki çalıştırmada yeniden
 * açılır. Süre, ilk açılıştaki motor yüklemesini de kapsayacak kadar geniştir.
 */

let worker: Worker | null = null;
let nextId = 0;

function ensureWorker(): Worker {
  worker ??= new Worker(new URL('./sql.worker.ts', import.meta.url), { type: 'module' });
  return worker;
}

/** Sayfa açılır açılmaz motoru yüklemeye başlar; ilk "Çalıştır" beklemesini kısaltır. */
export function warmUpSql(): void {
  ensureWorker();
}

export function runSql(request: SqlRunRequest, timeoutMs = 20_000 + 2000 * (request.checks?.length ?? 0)): Promise<ExerciseRunResult> {
  const current = ensureWorker();
  const id = ++nextId;

  return new Promise((resolve) => {
    const finish = (result: ExerciseRunResult) => {
      clearTimeout(timer);
      current.removeEventListener('message', onMessage);
      current.removeEventListener('error', onError);
      resolve(result);
    };

    const restart = () => {
      current.terminate();
      if (worker === current) worker = null;
    };

    const onMessage = (event: MessageEvent<{ id: number; result: ExerciseRunResult }>) => {
      if (event.data.id === id) finish(event.data.result);
    };

    const onError = (event: ErrorEvent) => {
      event.preventDefault();
      restart();
      finish({ logs: [], error: { message: event.message || 'SQL çalıştırılamadı.' }, checks: null });
    };

    const timer = setTimeout(() => {
      restart();
      finish({
        logs: [],
        error: null,
        checks: request.checks ? request.checks.map((check) => ({ name: check.name, kind: check.kind, passed: false, skipped: true })) : null,
        timedOut: true,
      });
    }, timeoutMs);

    current.addEventListener('message', onMessage);
    current.addEventListener('error', onError);
    current.postMessage({ id, request });
  });
}
