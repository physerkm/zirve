import type { ExerciseRunRequest, ExerciseRunResult, LogEntry } from './execute';

type WorkerMessage = { type: 'log'; entry: LogEntry } | { type: 'done'; result: ExerciseRunResult };

/**
 * Kodu ayrı bir Web Worker'da çalıştırır; süre aşılırsa (ör. sonsuz döngü) worker sonlandırılır. Varsayılan süre,
 * zamanlayıcıları bekleme payının (3 sn) ve denetim başına sürenin (1 sn) toplamından biraz fazladır.
 */
export function runExercise(request: ExerciseRunRequest, timeoutMs = 4000 + 1000 * (request.checks?.length ?? 0)): Promise<ExerciseRunResult> {
  const worker = new Worker(new URL('./exercise.worker.ts', import.meta.url), { type: 'module' });
  const logs: LogEntry[] = [];

  return new Promise((resolve) => {
    const finish = (result: ExerciseRunResult) => {
      clearTimeout(timer);
      worker.terminate();
      resolve(result);
    };

    const timer = setTimeout(
      () => finish({ logs, error: null, checks: request.checks ? request.checks.map((check) => ({ name: check.name, kind: check.kind, passed: false, skipped: true })) : null, timedOut: true }),
      timeoutMs,
    );

    worker.onmessage = (event: MessageEvent<WorkerMessage>) => {
      if (event.data.type === 'log') logs.push(event.data.entry);
      else finish(event.data.result);
    };

    worker.onerror = (event) => {
      event.preventDefault();
      finish({ logs, error: { message: event.message || 'Kod çalıştırılamadı.' }, checks: null });
    };

    worker.postMessage(request);
  });
}
