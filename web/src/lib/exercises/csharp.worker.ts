/// <reference lib="webworker" />
import type { CSharpCompileResponse, CSharpProblemTestOutcome, CSharpRunResponse, CSharpWorkerMessage, CSharpWorkerRequest } from './csharp';

// C# alıştırmalarını, deneme alanını ve problem çözümlerini tarayıcıda çalıştıran worker. .NET çalışma zamanı (src/Zirve.BrowserRunner, derlemede
// /csharp/_framework altına kopyalanır) burada başlar: ana sayfa donmaz ve süre aşılınca worker sonlandırılabilir.
// Kod sunucuyla aynı derleyiciyle (src/Zirve.CSharp) ve aynı API kısıtlamalarıyla derlenir.

declare const self: DedicatedWorkerGlobalScope;

interface RunnerExports {
  Prepare(): number;
  Compile(code: string, locale: string): string;
  CompileExercise(code: string, checksJson: string, setup: string | null, locale: string): string;
  CompileTests(code: string, locale: string): string;
  RunAsync(): Promise<string>;
  RunTestsAsync(payload: string): Promise<string>;
}

interface DotnetModule {
  dotnet: {
    create(): Promise<{
      getAssemblyExports(name: string): Promise<unknown>;
      getConfig(): { mainAssemblyName: string };
      setModuleImports(name: string, imports: Record<string, unknown>): void;
    }>;
  };
}

const post = (message: CSharpWorkerMessage) => self.postMessage(message);

// Problem testlerinin sonuçları çalıştırma sürerken, C#'tan (Program.cs: ReportTest) tek tek gelir. Kod zaman uyumlu
// bir sonsuz döngüde takılsa bile o ana kadar biten testler sayfaya ulaşmış olur.
let testsRequestId = 0;
const reportTest = (result: string) =>
  post({ type: 'test', id: testsRequestId, outcome: JSON.parse(result) as CSharpProblemTestOutcome });

async function start(): Promise<RunnerExports> {
  const started = performance.now();
  // Çalışma zamanı paketlenmez: derleme çıktısındaki konumundan, çalışma anında yüklenir.
  const url = new URL('/csharp/_framework/dotnet.js', self.location.origin).href;
  const { dotnet } = (await import(/* @vite-ignore */ url)) as DotnetModule;
  const { getAssemblyExports, getConfig, setModuleImports } = await dotnet.create();
  setModuleImports('zirve', { reportTest });
  const exports = (await getAssemblyExports(getConfig().mainAssemblyName)) as { Zirve: { BrowserRunner: { Runner: RunnerExports } } };
  const runner = exports.Zirve.BrowserRunner.Runner;
  const runtimeMs = Math.round(performance.now() - started);
  const prepareMs = runner.Prepare();
  post({ type: 'ready', runtimeMs, prepareMs });
  return runner;
}

const runner = start().catch((error: unknown) => {
  post({ type: 'failed', message: error instanceof Error ? error.message : String(error) });
  return null;
});

// onmessage değil addEventListener: çalışma zamanı başlarken self.onmessage doluysa dotnet.create() hiç bitmiyor
// (.NET 10'da denendi); addEventListener ile kurulan işleyici çalışma zamanını etkilemiyor.
self.addEventListener('message', async (event: MessageEvent<CSharpWorkerRequest>) => {
  const request = event.data;
  const current = await runner;
  if (!current) return;

  const compile = JSON.parse(
    request.kind === 'script'
      ? current.Compile(request.code, request.locale)
      : request.kind === 'tests'
        ? current.CompileTests(request.code, request.locale)
        : current.CompileExercise(request.code, JSON.stringify(request.checks), request.setup ?? null, request.locale),
  ) as CSharpCompileResponse;
  post({ type: 'compiled', id: request.id, ...compile });
  if (!compile.compiled) return;

  if (request.kind === 'tests') {
    testsRequestId = request.id;
    const done = JSON.parse(await current.RunTestsAsync(request.payload ?? '')) as { runMs: number; error?: { message: string } | null };
    post({ type: 'testsDone', id: request.id, ...done });
    return;
  }

  const run = JSON.parse(await current.RunAsync()) as CSharpRunResponse;
  post({ type: 'result', id: request.id, ...run });
});
