/// <reference lib="webworker" />
import { runHarness, type HarnessRequest } from './harness';

// Her çalıştırma yeni bir worker'da yapılır: önceki çalıştırmadan kalan genel durum olmaz ve sonsuz döngüde ana iş
// parçacığı worker'ı sonlandırabilir. Her test biter bitmez bildirilir; süre aşımında o ana kadarki sonuçlar korunur.
// Bu dosyaya, kullanıcının kodunu new Function ile çalıştırabilmesi için 'unsafe-eval' tanınır (firebase.json,
// deploy/nginx.conf); sitenin geri kalanı eval'e izin vermez.

declare const self: DedicatedWorkerGlobalScope;

self.onmessage = (event: MessageEvent<HarnessRequest>) => {
  runHarness(event.data, (harnessEvent) => self.postMessage(harnessEvent));
  self.postMessage({ type: 'done' });
};
