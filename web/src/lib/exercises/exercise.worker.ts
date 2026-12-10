/// <reference lib="webworker" />
import { executeExercise, type ExerciseRunRequest } from './execute';

// Her çalıştırma yeni bir worker'da yapılır: önceki çalıştırmadan kalan global durum olmaz ve sonsuz
// döngüde ana iş parçacığı worker'ı sonlandırabilir. Çıktı satırları anında iletilir; böylece süre
// aşımında da o ana kadarki çıktı gösterilebilir.

declare const self: DedicatedWorkerGlobalScope;

self.onmessage = async (event: MessageEvent<ExerciseRunRequest>) => {
  const result = await executeExercise(event.data, {
    onLog: (entry) => self.postMessage({ type: 'log', entry }),
  });
  self.postMessage({ type: 'done', result });
};
