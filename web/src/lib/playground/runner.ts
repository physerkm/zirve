import type { Locale } from '@/i18n/locale';
import { executeCSharpScript } from '@/lib/exercises/csharpRunner';
import { emitJavaScript, syntaxErrors } from '@/lib/exercises/emit';
import { runExercise } from '@/lib/exercises/runner';
import type { ExecutionResult, Language } from '@/lib/types';
import { fromCSharp, fromScript, fromSyntaxErrors } from './result';

/**
 * Deneme alanındaki kodu tarayıcıda çalıştırır (okuma sürümü ve giriş yapmamış kullanıcı): C# sunucuyla aynı
 * derleyiciyle WebAssembly worker'ında (src/lib/exercises/csharpRunner.ts), JavaScript ve TypeScript ders
 * alıştırmalarının worker'ında. Sayfa, Monaco editörü yüklendikten sonra çağırır: TypeScript, editörde açık modelden
 * (path) JavaScript'e çevrilir.
 */
export async function runInBrowser(language: Language, code: string, path: string, locale: Locale): Promise<ExecutionResult> {
  // Süre, sunucudaki gibi yalnızca kodun çalışmasıdır: ilk seferdeki yükleme ve TypeScript çevirisi dahil edilmez.
  // C#'ta çalışan kodun süresini çalıştırıcı ölçer; derleme hatası ve süre aşımında beklenen toplam süre gösterilir.
  const timed = async (javascript: string) => {
    const started = performance.now();
    const result = await runExercise({ code: javascript, source: code });
    return fromScript(result, Math.round(performance.now() - started), locale);
  };

  try {
    if (language === 'csharp') {
      const started = performance.now();
      const raw = await executeCSharpScript(code, locale);
      return fromCSharp(raw, Math.round(performance.now() - started), locale);
    }

    if (language === 'typescript') {
      const errors = await syntaxErrors(path);
      if (errors.length > 0) return fromSyntaxErrors(errors, 0);
      return await timed(await emitJavaScript(path));
    }

    return await timed(code);
  } catch (error) {
    // Çalışma zamanı yüklenemedi ya da editör hazır değil: kullanıcıya nedeni gösterilir.
    return { status: 'internalError', message: error instanceof Error ? error.message : String(error), diagnostics: [], durationMs: 0 };
  }
}
