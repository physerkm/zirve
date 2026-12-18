// .NET çalışma zamanı bu worker'da başlar; ana sayfa donmaz ve süre aşılınca worker sonlandırılabilir.
import { dotnet } from './_framework/dotnet.js';

const started = performance.now();
const { getAssemblyExports, getConfig } = await dotnet.create();
const exports = await getAssemblyExports(getConfig().mainAssemblyName);
const runner = exports.Zirve.BrowserRunner.Runner;
const runtimeMs = Math.round(performance.now() - started);
const prepareMs = runner.Prepare();

postMessage({ type: 'ready', runtimeMs, prepareMs });

onmessage = async ({ data }) => {
  const compile = JSON.parse(runner.Compile(data.code));
  postMessage({ type: 'compiled', id: data.id, ...compile });
  if (!compile.compiled) return;

  const run = JSON.parse(await runner.RunAsync());
  postMessage({ type: 'result', id: data.id, ...run });
};
