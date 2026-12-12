import Editor, { loader, type OnMount } from '@monaco-editor/react';
import * as monaco from 'monaco-editor';
import EditorWorker from 'monaco-editor/editor/editor.worker.js?worker';
import CssWorker from 'monaco-editor/language/css/css.worker.js?worker';
import HtmlWorker from 'monaco-editor/language/html/html.worker.js?worker';
import TsWorker from 'monaco-editor/language/typescript/ts.worker.js?worker';
import { useEffect, useRef, useState } from 'react';
import { defineMessages, useMessages } from '@/i18n/messages';
import { SANDBOX_GLOBALS } from '@/lib/sandboxGlobals';
import { useTheme } from '@/lib/theme';
import type { CompileDiagnostic, ExerciseLanguage, Language } from '@/lib/types';

const messages = defineMessages({
  tr: {
    runtimeError: 'Çalışma zamanı hatası bu satırda oluştu.',
    run: 'Çalıştır',
    submit: 'Gönder',
  },
  en: {
    runtimeError: 'The runtime error occurred on this line.',
    run: 'Run',
    submit: 'Submit',
  },
});

// ------------------------------------------------------------------ tek seferlik Monaco kurulumu
// Monaco CDN yerine paketten yüklenir: çevrim dışı çalışır ve katı bir CSP ile uyumludur.

self.MonacoEnvironment = {
  getWorker(_workerId: string, label: string) {
    if (label === 'typescript' || label === 'javascript') return new TsWorker();
    // HTML alıştırmalarında etiket ve CSS özelliği tamamlama; HTML içindeki <style> da CSS worker'ını kullanır.
    if (label === 'html') return new HtmlWorker();
    if (label === 'css') return new CssWorker();
    return new EditorWorker();
  },
};

loader.config({ monaco });

monaco.editor.defineTheme('zirve-dark', {
  base: 'vs-dark',
  inherit: true,
  rules: [],
  colors: {
    'editor.background': '#0f121a',
    'editor.lineHighlightBackground': '#171b26',
    'editorLineNumber.foreground': '#4a5068',
    'editorLineNumber.activeForeground': '#9ba1b4',
    'editorGutter.background': '#0f121a',
    'editorWidget.background': '#13161f',
    'editorWidget.border': '#252a38',
  },
});

monaco.editor.defineTheme('zirve-light', {
  base: 'vs',
  inherit: true,
  rules: [],
  colors: {
    'editor.background': '#ffffff',
    'editor.lineHighlightBackground': '#f7f6f2',
    'editorLineNumber.foreground': '#b3b0a6',
    'editorLineNumber.activeForeground': '#5c6070',
    'editorGutter.background': '#ffffff',
  },
});

const typescript = monaco.typescript;

const compilerOptions = {
  target: typescript.ScriptTarget.ESNext,
  lib: ['esnext'],
  strict: true,
  allowNonTsExtensions: true,
};

// TypeScript dosyalarında çıktı üretimi açıktır: ders alıştırmaları tarayıcıda çalıştığı için kod önce
// bu worker'da JavaScript'e çevrilir (bkz. lib/exercises/emit.ts). Çıktı yalnızca istendiğinde üretilir.
typescript.typescriptDefaults.setCompilerOptions({ ...compilerOptions, noEmit: false });
typescript.javascriptDefaults.setCompilerOptions({ ...compilerOptions, noEmit: true, strict: false, allowJs: true, checkJs: false });
typescript.typescriptDefaults.addExtraLib(SANDBOX_GLOBALS, 'file:///zirve/sandbox-globals.d.ts');
typescript.javascriptDefaults.addExtraLib(SANDBOX_GLOBALS, 'file:///zirve/sandbox-globals.d.ts');

const MARKER_OWNER = 'zirve';

interface EditorHandlers {
  onRun?: () => void;
  onSubmit?: () => void;
}

// Eylem etiketleri dile bağlıdır; dil değişince eylemler yeni etiketlerle yeniden kaydedilir.
function addActions(
  editor: monaco.editor.IStandaloneCodeEditor,
  labels: { run: string; submit: string },
  handlers: { current: EditorHandlers },
): monaco.IDisposable[] {
  return [
    editor.addAction({
      id: 'zirve.run',
      label: labels.run,
      keybindings: [monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter],
      run: () => handlers.current.onRun?.(),
    }),
    editor.addAction({
      id: 'zirve.submit',
      label: labels.submit,
      keybindings: [monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.Enter],
      run: () => handlers.current.onSubmit?.(),
    }),
  ];
}

// ------------------------------------------------------------------ bileşen

interface CodeEditorProps {
  /** Modelin benzersiz yolu. Her (içerik, dil) çifti için farklı olmalıdır. */
  path: string;
  /** Problemlerin dilleri ve ders alıştırmalarının dilleri (HTML, SQL). */
  language: Language | ExerciseLanguage;
  value: string;
  onChange: (value: string) => void;
  /** Derleme hataları; editörde ilgili satırların altı çizilir. */
  diagnostics?: CompileDiagnostic[];
  /** Çalışma zamanı hatasının satırı; editörde vurgulanır. */
  errorLine?: number;
  onRun?: () => void;
  onSubmit?: () => void;
  ariaLabel: string;
  /**
   * Verilirse editör içeriğinin yüksekliğini (piksel) bildirir; kapsayıcı bu değerle büyüyüp küçülerek bütün satırları
   * gösterir. Bu kipte editör kendi içinde kaymadığı için fare tekerleği sayfayı (ya da paneli) kaydırır.
   */
  onContentHeightChange?: (height: number) => void;
}

export default function CodeEditor({
  path,
  language,
  value,
  onChange,
  diagnostics,
  errorLine,
  onRun,
  onSubmit,
  ariaLabel,
  onContentHeightChange,
}: CodeEditorProps) {
  const t = useMessages(messages);
  const { theme } = useTheme();
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const [editor, setEditor] = useState<monaco.editor.IStandaloneCodeEditor | null>(null);
  const handlers = useRef<EditorHandlers>({ onRun, onSubmit });
  const heightListener = useRef(onContentHeightChange);
  const autoHeight = onContentHeightChange !== undefined;

  useEffect(() => {
    handlers.current = { onRun, onSubmit };
  }, [onRun, onSubmit]);

  useEffect(() => {
    heightListener.current = onContentHeightChange;
  }, [onContentHeightChange]);

  useEffect(() => {
    if (!editor || !autoHeight) return;
    heightListener.current?.(editor.getContentHeight());
    const subscription = editor.onDidContentSizeChange((event) => {
      if (event.contentHeightChanged) heightListener.current?.(event.contentHeight);
    });
    return () => subscription.dispose();
  }, [editor, autoHeight]);

  useEffect(() => {
    if (!editor) return;
    const actions = addActions(editor, t, handlers);
    return () => actions.forEach((action) => action.dispose());
  }, [editor, t]);

  useEffect(() => {
    const model = editorRef.current?.getModel();
    if (!model) return;

    const markers: monaco.editor.IMarkerData[] = (diagnostics ?? [])
      .filter((diagnostic) => diagnostic.line > 0)
      .map((diagnostic) => {
        const line = Math.min(diagnostic.line, model.getLineCount());
        const column = Math.max(1, diagnostic.column);
        const word = model.getWordAtPosition({ lineNumber: line, column });

        return {
          severity: monaco.MarkerSeverity.Error,
          message: diagnostic.message,
          startLineNumber: line,
          startColumn: word?.startColumn ?? column,
          endLineNumber: line,
          endColumn: word?.endColumn ?? model.getLineMaxColumn(line),
        };
      });

    if (errorLine && errorLine > 0 && errorLine <= model.getLineCount()) {
      markers.push({
        severity: monaco.MarkerSeverity.Warning,
        message: t.runtimeError,
        startLineNumber: errorLine,
        startColumn: model.getLineFirstNonWhitespaceColumn(errorLine) || 1,
        endLineNumber: errorLine,
        endColumn: model.getLineMaxColumn(errorLine),
      });
    }

    monaco.editor.setModelMarkers(model, MARKER_OWNER, markers);
  }, [diagnostics, errorLine, path, t]);

  const handleMount: OnMount = (mounted) => {
    editorRef.current = mounted;
    setEditor(mounted);
  };

  return (
    <Editor
      // key: yol değişince editör yeniden kurulur ve eski model atılır. Aksi halde farklı
      // problemlerin modelleri aynı TypeScript projesinde kalıp "yinelenen tanım" hatası üretir.
      key={path}
      path={path}
      language={language}
      value={value}
      theme={theme === 'dark' ? 'zirve-dark' : 'zirve-light'}
      onChange={(next) => onChange(next ?? '')}
      onMount={handleMount}
      loading={<div className="h-full w-full animate-pulse bg-surface-2" />}
      options={{
        ariaLabel,
        fontFamily: "'JetBrains Mono Variable', ui-monospace, Consolas, monospace",
        fontSize: 14,
        lineHeight: 22,
        fontLigatures: false,
        tabSize: language === 'csharp' ? 4 : 2,
        minimap: { enabled: false },
        scrollBeyondLastLine: false,
        automaticLayout: true,
        padding: { top: 12, bottom: 12 },
        renderLineHighlight: 'line',
        smoothScrolling: true,
        bracketPairColorization: { enabled: true },
        fixedOverflowWidgets: true,
        // Boyu içeriğe göre ayarlanan editör kendi içinde kaymaz; tekerlek olayını yutmazsa sayfa ya da panel kayar.
        scrollbar: { verticalScrollbarSize: 10, horizontalScrollbarSize: 10, alwaysConsumeMouseWheel: !autoHeight },
        overviewRulerBorder: false,
        // Türkçe "ı" gibi harfler "karıştırılabilir karakter" diye kutu içine alınmasın; görünmez karakter uyarısı kalır.
        unicodeHighlight: { ambiguousCharacters: false },
        // Sekme tuşu editörde tuzak oluşturmasın: Ctrl+M ile "Tab odağı taşır" kipi açılabilir.
        tabFocusMode: false,
      }}
    />
  );
}
