import * as monaco from 'monaco-editor';

/*
 * TypeScript alıştırmaları için Monaco'nun TypeScript worker'ını kullanır: kod JavaScript'e çevrilir ve tip
 * hataları toplanır. Derleyici ayarları CodeEditor bileşeninde yapılır; bu yüzden fonksiyonlar yalnızca
 * editör yüklendikten ve ilgili model açıldıktan sonra çağrılmalıdır.
 */

export interface TypeDiagnostic {
  line: number;
  message: string;
}

async function workerFor(path: string) {
  const uri = monaco.Uri.parse(path);
  const getWorker = await monaco.typescript.getTypeScriptWorker();
  return { uri, worker: await getWorker(uri) };
}

/** Editörde açık olan modeli JavaScript'e çevirir; tip hataları çeviriyi durdurmaz. */
export async function emitJavaScript(path: string): Promise<string> {
  const { uri, worker } = await workerFor(path);
  const output = await worker.getEmitOutput(uri.toString());
  const file = output.outputFiles.find((candidate) => candidate.name.endsWith('.js'));

  if (!file) throw new Error("TypeScript kodu JavaScript'e çevrilemedi.");
  return file.text;
}

type MessageChain = string | { messageText: string; next?: MessageChain[] };

function flatten(message: MessageChain): string {
  if (typeof message === 'string') return message;
  return [message.messageText, ...(message.next ?? []).map(flatten)].join(' ');
}

/**
 * Editörde açık olan modelin yalnızca söz dizimi hatalarını, sütunuyla döndürür. Problem çözümlerinde sunucu da
 * tip hatalarında durmaz (tipleri yalnızca siler); kodu çalıştırmaya engel olan, söz dizimi hatalarıdır.
 */
export async function syntaxErrors(path: string): Promise<(TypeDiagnostic & { column: number })[]> {
  const { uri, worker } = await workerFor(path);
  const model = monaco.editor.getModel(uri);
  const diagnostics = await worker.getSyntacticDiagnostics(uri.toString());

  return diagnostics.map((diagnostic) => {
    const position = model && diagnostic.start !== undefined ? model.getPositionAt(diagnostic.start) : null;
    return {
      line: position?.lineNumber ?? 0,
      column: position?.column ?? 0,
      message: flatten(diagnostic.messageText as MessageChain),
    };
  });
}

/** Editörde açık olan modelin söz dizimi ve tip hatalarını döndürür. */
export async function typeErrors(path: string): Promise<TypeDiagnostic[]> {
  const { uri, worker } = await workerFor(path);
  const model = monaco.editor.getModel(uri);
  const file = uri.toString();
  const diagnostics = [...(await worker.getSyntacticDiagnostics(file)), ...(await worker.getSemanticDiagnostics(file))];

  return diagnostics.map((diagnostic) => ({
    line: model && diagnostic.start !== undefined ? model.getPositionAt(diagnostic.start).lineNumber : 0,
    message: flatten(diagnostic.messageText as MessageChain),
  }));
}
