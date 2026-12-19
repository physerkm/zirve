// .NET çalışma zamanı bu worker'da başlar; ana sayfa donmaz ve süre aşılınca worker sonlandırılabilir.
import { dotnet } from './_framework/dotnet.js';

let runner;
try {
  const started = performance.now();
  const { getAssemblyExports, getConfig } = await dotnet.create();
  const exports = await getAssemblyExports(getConfig().mainAssemblyName);
  runner = exports.Zirve.BrowserRunner.Runner;
  const runtimeMs = Math.round(performance.now() - started);
  const prepareMs = runner.Prepare();
  postMessage({ type: 'ready', runtimeMs, prepareMs });
} catch (error) {
  // Başlangıç hatası sessizce kaybolmasın: sayfa nedenini göstersin.
  postMessage({ type: 'failed', message: String(error?.message ?? error), stack: String(error?.stack ?? '') });
}

onmessage = async ({ data }) => {
  const locale = data.locale === 'en' ? 'en' : 'tr';
  const compile = JSON.parse(
    data.kind === 'exercise'
      ? runner.CompileExercise(data.code, JSON.stringify(data.checks ?? []), data.setup ?? null, locale)
      : runner.Compile(data.code, locale),
  );
  postMessage({ type: 'compiled', id: data.id, ...compile });
  if (!compile.compiled) return;

  const run = JSON.parse(await runner.RunAsync());
  postMessage({ type: 'result', id: data.id, ...run });
};
