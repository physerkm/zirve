import { ChevronLeft, ChevronRight, CircleCheck, CircleMinus, CircleX, Eye, EyeOff, Lightbulb, Play, RotateCcw, SquareCheckBig, TriangleAlert } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import CodeEditor from '@/components/CodeEditor';
import { Markdown } from '@/components/Markdown';
import { Button, Spinner } from '@/components/ui';
import { useLocale } from '@/i18n/locale';
import { defineMessages, useMessages } from '@/i18n/messages';
import { api, ApiError } from '@/lib/api';
import { emitJavaScript, typeErrors } from '@/lib/exercises/emit';
import type { CheckResult, ExerciseRunResult, SqlTable } from '@/lib/exercises/execute';
import type { FrameController } from '@/lib/exercises/htmlFrame';
import { isCSharpReady, runCSharp, warmUpCSharp } from '@/lib/exercises/csharpRunner';
import { runExercise } from '@/lib/exercises/runner';
import { runSql, warmUpSql } from '@/lib/exercises/sqlRunner';
import { cn } from '@/lib/format';
import { useUser } from '@/lib/queries';
import { isStaticSite } from '@/lib/staticSite';
import { readStorage, writeStorage } from '@/lib/storage';
import type { ExerciseLanguage, LessonExercise } from '@/lib/types';
import { HtmlPreview } from './HtmlPreview';

const EXTENSIONS: Record<ExerciseLanguage, string> = { javascript: 'js', typescript: 'ts', html: 'html', sql: 'sql', csharp: 'cs', dart: 'dart' };

/** Sunucuda (Runner'da) derlenip çalışan alıştırma dilleri ve gösterilen adları. */
const SERVER_LANGUAGES: Partial<Record<ExerciseLanguage, string>> = { csharp: 'C#', dart: 'Dart' };

/** Editörün en az yüksekliği: 12 satır (22 px) ve üst-alt boşluk; kısa başlangıç kodunda da yazacak yer kalır. */
const EDITOR_MIN_HEIGHT = 12 * 22 + 24;

/** Editör kapsayıcısının üst kenarlığı; içerik yüksekliğine eklenir ki son satır kesilmesin. */
const EDITOR_BORDERS = 1;

/** SQL sonuç tablolarında gösterilen en fazla satır. */
const MAX_TABLE_ROWS = 100;
/** Etkilenen satır sayısının anlamlı olduğu komutlar; diğerleri (CREATE, BEGIN…) psql'deki gibi yalnızca adıyla gösterilir. */
const ROW_COMMANDS = new Set(['INSERT', 'UPDATE', 'DELETE', 'MERGE', 'COPY']);

const messages = defineMessages({
  tr: {
    exercise: (n: number, total: number) => `Alıştırma ${n} / ${total}`,
    solved: 'Çözüldü',
    previous: 'Önceki bölüm',
    next: 'Sonraki bölüm',
    editorLabel: (title: string) => `${title}: kod editörü`,
    run: 'Çalıştır',
    check: 'Kontrol et',
    hint: (shown: number, total: number) => `İpucu (${shown}/${total})`,
    hints: 'İpuçları',
    showSolution: 'Çözümü göster',
    hideSolution: 'Çözümü gizle',
    solution: 'Örnek çözüm',
    useSolution: 'Editöre aktar',
    reset: 'Baştan başla',
    resetConfirm: 'Yazdığınız kod silinip başlangıç koduna dönülecek. Emin misiniz?',
    running: 'Çalışıyor…',
    emptyCheck: ' ile doğrulayın.',
    allPassed: 'Tebrikler! Bütün denetimler geçti.',
    passedCount: (passed: number, total: number) => `${passed} / ${total} denetim geçti`,
    checks: 'Denetimler',
    skipped: 'Kod hata verdiği ya da bitmediği için denetlenemedi.',
    expected: 'Beklenen çıktı',
    actual: 'Çıktınız',
    expectedResult: 'Beklenen sonuç',
    actualResult: 'Sonucunuz',
    emptyOutput: '(boş)',
    error: 'Hata',
    errorAtLine: (line: number) => `Hata (satır ${line})`,
    timedOut: 'Kod zamanında bitmedi. Sonsuz bir döngü ya da durdurulmayan bir zamanlayıcı (setInterval) olabilir.',
    console: 'Konsol çıktısı',
    noOutput: 'Konsola bir şey yazılmadı.',
    ranOk: 'Kod çalıştı. Doğru olup olmadığını görmek için "Kontrol et"e basın.',
    noTypeErrors: 'Tip hatası yok',
    line: (line: number) => `Satır ${line}`,
    emptyHtml: 'Önizleme siz yazdıkça güncellenir; ',
    preview: 'Önizleme',
    previewTitle: (title: string) => `${title}: önizleme`,
    previewUnavailable: 'Önizleme henüz hazır değil; birkaç saniye sonra yeniden deneyin.',
    result: 'Sonuç',
    noResult: 'Sorgu çalıştı; tablo döndüren bir komut yok.',
    affected: (command: string, count: number) => `${command}: ${count} satır`,
    moreRows: (shown: number, total: number) => `İlk ${shown} satır gösteriliyor (toplam ${total}).`,
    noRows: '(satır yok)',
    sqlTimedOut: 'Sorgu zamanında bitmedi. Sonu gelmeyen bir özyinelemeli sorgu (WITH RECURSIVE) olabilir.',
    csharpTimedOut: 'Kod zamanında bitmedi. Sonsuz bir döngü ya da hiç tamamlanmayan bir Task olabilir.',
    dartTimedOut: 'Kod zamanında bitmedi. Sonsuz bir döngü ya da hiç tamamlanmayan bir Future olabilir.',
    serverBefore: (name: string) => `${name} alıştırmaları sunucuda derlenip çalışır; çalıştırmak için `,
    serverLink: 'giriş yapın',
    serverAfter: '. Yazdığınız kod bu tarayıcıda saklanır.',
    serverStatic: (name: string) =>
      `${name} alıştırmaları sunucuda çalıştığı için okuma sürümünde çalıştırılamaz; görevi, ipuçlarını ve örnek çözümü yine de inceleyebilirsiniz.`,
    serverOnlyBefore: 'Bu alıştırma bellek kullanımını ölçtüğü için tarayıcıda değil, yalnızca sunucuda çalışır; çalıştırmak için ',
    serverOnlyStatic:
      'Bu alıştırma bellek kullanımını ölçtüğü için tarayıcıda değil, yalnızca sunucuda çalışır; okuma sürümünde çalıştırılamaz. Görevi, ipuçlarını ve örnek çözümü yine de inceleyebilirsiniz.',
    csharpLoading: 'C# derleyicisi yükleniyor; ilk seferde birkaç saniye sürebilir…',
  },
  en: {
    exercise: (n: number, total: number) => `Exercise ${n} of ${total}`,
    solved: 'Solved',
    previous: 'Previous part',
    next: 'Next part',
    editorLabel: (title: string) => `${title}: code editor`,
    run: 'Run',
    check: 'Check',
    hint: (shown: number, total: number) => `Hint (${shown}/${total})`,
    hints: 'Hints',
    showSolution: 'Show solution',
    hideSolution: 'Hide solution',
    solution: 'Sample solution',
    useSolution: 'Copy to editor',
    reset: 'Start over',
    resetConfirm: 'Your code will be replaced with the starter code. Are you sure?',
    running: 'Running…',
    emptyCheck: ' to check it.',
    allPassed: 'Well done! Every check passed.',
    passedCount: (passed: number, total: number) => `${passed} of ${total} checks passed`,
    checks: 'Checks',
    skipped: 'Not checked because the code threw an error or did not finish.',
    expected: 'Expected output',
    actual: 'Your output',
    expectedResult: 'Expected result',
    actualResult: 'Your result',
    emptyOutput: '(empty)',
    error: 'Error',
    errorAtLine: (line: number) => `Error (line ${line})`,
    timedOut: 'The code did not finish in time. There may be an infinite loop or a timer (setInterval) that is never cleared.',
    console: 'Console output',
    noOutput: 'Nothing was written to the console.',
    ranOk: 'Your code ran. Press "Check" to see whether it is correct.',
    noTypeErrors: 'No type errors',
    line: (line: number) => `Line ${line}`,
    emptyHtml: 'The preview updates as you type; press ',
    preview: 'Preview',
    previewTitle: (title: string) => `${title}: preview`,
    previewUnavailable: 'The preview is not ready yet; try again in a few seconds.',
    result: 'Result',
    noResult: 'The query ran; no statement returned a table.',
    affected: (command: string, count: number) => `${command}: ${count} ${count === 1 ? 'row' : 'rows'}`,
    moreRows: (shown: number, total: number) => `Showing the first ${shown} rows (${total} in total).`,
    noRows: '(no rows)',
    sqlTimedOut: 'The query did not finish in time. There may be a recursive query (WITH RECURSIVE) that never ends.',
    csharpTimedOut: 'The code did not finish in time. There may be an infinite loop or a Task that never completes.',
    dartTimedOut: 'The code did not finish in time. There may be an infinite loop or a Future that never completes.',
    serverBefore: (name: string) => `${name} exercises are compiled and run on the server; `,
    serverLink: 'sign in',
    serverAfter: ' to run them. The code you write is saved in this browser.',
    serverStatic: (name: string) =>
      `${name} exercises run on the server, so they cannot be run in the reading version; you can still read the task, the hints and the sample solution.`,
    serverOnlyBefore: 'This exercise measures memory use, so it runs only on the server, not in the browser; ',
    serverOnlyStatic:
      'This exercise measures memory use, so it runs only on the server, not in the browser; it cannot be run in the reading version. You can still read the task, the hints and the sample solution.',
    csharpLoading: 'Loading the C# compiler; the first time can take a few seconds…',
  },
});

type Mode = 'run' | 'check';

interface ExercisePanelProps {
  exercise: LessonExercise;
  /** Yazılan kodun kaydedildiği anahtar; ders ve alıştırma için benzersiz olmalı. */
  storageKey: string;
  number: number;
  total: number;
  solved: boolean;
  onSolved: () => void;
  /** side: ekranın sağında sabit, tam yükseklikte panel; inline: ders metninin içinde kart. */
  variant: 'side' | 'inline';
  onPrevious?: () => void;
  onNext?: () => void;
  /** Sunucuda çalışan (C#, Dart) alıştırmanın API adresi. */
  runPath: string;
}

/**
 * Bir ders alıştırması: görev, kod editörü, çalıştırma ve denetim sonuçları. JavaScript, TypeScript, HTML ve SQL
 * tarayıcıda çalışır, giriş gerektirmez. C# giriş yapan kullanıcıda sunucudaki Runner'da, okuma sürümünde ve giriş
 * yapmamış kullanıcıda tarayıcıda (WebAssembly, aynı derleyici) çalışır; serverOnly alıştırmalar yalnızca sunucuda.
 * Dart yalnızca sunucuda çalışır ve giriş ister. Yazılan kod tarayıcıda saklanır.
 */
export default function ExercisePanel({
  exercise,
  storageKey,
  number,
  total,
  solved,
  onSolved,
  variant,
  onPrevious,
  onNext,
  runPath,
}: ExercisePanelProps) {
  const t = useMessages(messages);
  const codeKey = `${storageKey}:code`;
  const [code, setCode] = useState(() => readStorage(codeKey) ?? exercise.starter);
  const [running, setRunning] = useState<Mode | null>(null);
  const [result, setResult] = useState<(ExerciseRunResult & { mode: Mode }) | null>(null);
  const [hintsShown, setHintsShown] = useState(0);
  const [solutionShown, setSolutionShown] = useState(false);
  const [contentHeight, setContentHeight] = useState(EDITOR_MIN_HEIGHT);
  const locale = useLocale();
  const frame = useRef<FrameController | null>(null);
  const outputArea = useRef<HTMLDivElement | null>(null);

  const { language } = exercise;
  const path = `file:///exercises/${storageKey.replace(/[^a-z0-9]+/gi, '-')}.${EXTENSIONS[language]}`;
  const side = variant === 'side';
  const html = language === 'html';
  const { user } = useUser();
  const location = useLocation();
  // C# ve Dart sunucuda çalışır: okuma sürümünde hiç, tam sürümde yalnızca giriş yapınca çalıştırılabilir. C# bunun
  // dışında (okuma sürümü, giriş yapmamış kullanıcı) tarayıcıda çalışır; giriş yapan kullanıcı sunucuyu kullanmaya
  // devam eder. Bellek ölçen (serverOnly) alıştırmalar tarayıcıda farklı sonuç verdiği için yalnızca sunucuda çalışır.
  const serverName = SERVER_LANGUAGES[language];
  const signedIn = !isStaticSite && Boolean(user);
  const browserCSharp = language === 'csharp' && !exercise.serverOnly && !signedIn;
  const server = serverName !== undefined && !browserCSharp;
  const canRun = !server || signedIn;

  // Veritabanı motoru ilk açılışta yaklaşık bir saniyede yüklenir; C# çalışma zamanı ve derleyicisi ilk seferde
  // birkaç saniyede iner ve ısınır. İkisi de kullanıcı kodu yazarken hazırlanır.
  useEffect(() => {
    if (language === 'sql') warmUpSql();
    if (browserCSharp) warmUpCSharp();
  }, [language, browserCSharp]);

  // Sonuç gelince, görünmüyorsa çıktı alanı görünür alana kaydırılır (panelde ya da sayfada en yakın kaydırıcıda).
  useEffect(() => {
    if (!result) return;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    outputArea.current?.scrollIntoView({ block: 'nearest', behavior: reduceMotion ? 'auto' : 'smooth' });
  }, [result]);

  const updateCode = (next: string) => {
    setCode(next);
    writeStorage(codeKey, next);
  };

  /** HTML'de "çalıştırmak" önizlemeyi yenilemektir; denetimler önizleme sayfasında, DOM üzerinde çalışır. */
  const runHtml = async (mode: Mode): Promise<ExerciseRunResult> => {
    const controller = frame.current;
    if (!controller) return { logs: [], error: { message: t.previewUnavailable }, checks: null };
    if (mode === 'run') {
      await controller.render(code);
      return { logs: [], error: null, checks: null };
    }

    const tests = exercise.checks.filter((check) => check.kind === 'test');
    const outcomes = await controller.check(code, tests.map((check) => check.value), locale);
    const checks = exercise.checks.map((check): CheckResult => {
      if (check.kind === 'pattern') return { name: check.name, kind: check.kind, passed: new RegExp(check.value).test(code) };
      const outcome = outcomes[tests.indexOf(check)] ?? { passed: false };
      return { name: check.name, kind: check.kind, ...outcome };
    });
    return { logs: [], error: null, checks };
  };

  const execute = async (mode: Mode): Promise<ExerciseRunResult> => {
    const checks = mode === 'check' ? exercise.checks : undefined;
    if (language === 'html') return runHtml(mode);
    if (language === 'sql') return runSql({ code, setup: exercise.setup, solution: mode === 'check' ? exercise.solution : undefined, checks });
    if (browserCSharp) return runCSharp({ code, setup: exercise.setup, checks, locale });
    if (server) {
      try {
        return await api.post<ExerciseRunResult>(runPath, { code, check: mode === 'check' });
      } catch (caught) {
        return { logs: [], error: { message: caught instanceof ApiError ? caught.message : String(caught) }, checks: null };
      }
    }

    const typescript = language === 'typescript';
    const outcome = await runExercise({ code: typescript ? await emitJavaScript(path) : code, source: code, setup: exercise.setup, checks });

    // TypeScript alıştırmalarında tip hatası olmaması da bir denetimdir: kod çalışsa bile tipler doğru olmalı.
    if (typescript && mode === 'check' && outcome.checks) {
      const errors = await typeErrors(path);
      outcome.checks.push({
        name: t.noTypeErrors,
        kind: 'test',
        passed: errors.length === 0,
        error: errors.length > 0 ? `${t.line(errors[0].line)}: ${errors[0].message}` : undefined,
      });
    }
    return outcome;
  };

  const run = async (mode: Mode) => {
    if (running || !canRun) return;
    setRunning(mode);

    try {
      const outcome = await execute(mode);
      setResult({ ...outcome, mode });
      if (mode === 'check' && !outcome.error && !outcome.timedOut && outcome.checks?.every((check) => check.passed)) {
        onSolved();
      }
    } catch (caught) {
      setResult({ logs: [], error: { message: caught instanceof Error ? caught.message : String(caught) }, checks: null, mode });
    } finally {
      setRunning(null);
    }
  };

  const reset = () => {
    if (code !== exercise.starter && !window.confirm(t.resetConfirm)) return;
    updateCode(exercise.starter);
    setResult(null);
  };

  const iconButton = 'inline-flex size-8 items-center justify-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-fg disabled:opacity-40 disabled:hover:bg-transparent';

  // Henüz çalıştırılmamış alıştırmada çıktı alanı boştur; yalnızca HTML'de önizlemenin nasıl çalıştığı söylenir.
  // İlk C# çalıştırması derleyicinin inmesini bekler (yavaş bağlantıda birkaç saniye): beklemenin nedeni yazılır.
  const output = running ? (
    browserCSharp && !isCSharpReady() ? (
      <div className="flex items-center gap-2 text-sm text-muted">
        <Spinner label={t.csharpLoading} />
        <span aria-hidden>{t.csharpLoading}</span>
      </div>
    ) : (
      <Spinner label={t.running} />
    )
  ) : result ? (
    <Result result={result} language={language} onNext={onNext} />
  ) : html ? (
    <p className="text-muted">
      {t.emptyHtml}
      <Kbd>Ctrl</Kbd> + <Kbd>Shift</Kbd> + <Kbd>Enter</Kbd>
      {t.emptyCheck}
    </p>
  ) : null;

  return (
    <section
      aria-label={exercise.title}
      // Yan panel tek parça kayar: görev, editör ve sonuç alt alta durur, iç içe kaydırma alanı yoktur.
      className={cn(
        'flex flex-col overflow-hidden rounded-xl border border-border bg-surface shadow-card',
        side && 'scrollbar-thin max-h-full overflow-y-auto',
      )}
    >
      <header className={cn('flex items-center gap-2 border-b border-border py-1.5 pr-1.5 pl-4', side && 'sticky top-0 z-10 bg-surface')}>
        <span className="text-xs font-medium text-muted tabular-nums">{t.exercise(number, total)}</span>
        {solved && (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">
            <CircleCheck className="size-3.5" aria-hidden />
            {t.solved}
          </span>
        )}
        <div className="ml-auto flex items-center">
          {side && (
            <>
              <button type="button" onClick={onPrevious} disabled={!onPrevious} className={iconButton} title={t.previous} aria-label={t.previous}>
                <ChevronLeft className="size-4" aria-hidden />
              </button>
              <button type="button" onClick={onNext} disabled={!onNext} className={iconButton} title={t.next} aria-label={t.next}>
                <ChevronRight className="size-4" aria-hidden />
              </button>
            </>
          )}
        </div>
      </header>

      <div className="px-4 py-3">
        <h2 className="font-semibold text-balance">{exercise.title}</h2>
        <Markdown size="sm" className="mt-1.5">
          {exercise.instructions}
        </Markdown>

        {hintsShown > 0 && (
          <div className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm">
            <p className="mb-1 flex items-center gap-1.5 font-medium text-amber-800 dark:text-amber-300">
              <Lightbulb className="size-4" aria-hidden />
              {t.hints}
            </p>
            <ol className="list-decimal space-y-1 pl-5">
              {exercise.hints.slice(0, hintsShown).map((hint, index) => (
                <li key={index}>
                  <Markdown size="sm" className="[&>*]:my-0">
                    {hint}
                  </Markdown>
                </li>
              ))}
            </ol>
          </div>
        )}

        {solutionShown && (
          <div className="mt-3">
            <div className="mb-1 flex items-center justify-between gap-2">
              <p className="text-sm font-medium">{t.solution}</p>
              <Button size="sm" variant="ghost" onClick={() => updateCode(exercise.solution)}>
                {t.useSolution}
              </Button>
            </div>
            <Markdown size="sm" className="[&_pre]:my-0">
              {'```' + exercise.language + '\n' + exercise.solution + '\n```'}
            </Markdown>
          </div>
        )}
      </div>

      {!canRun && (
        <p className="border-t border-border bg-primary-soft px-4 py-2 text-sm">
          {isStaticSite ? (
            exercise.serverOnly ? t.serverOnlyStatic : t.serverStatic(serverName ?? '')
          ) : (
            <>
              {exercise.serverOnly ? t.serverOnlyBefore : t.serverBefore(serverName ?? '')}
              <Link to="/login" state={{ from: location.pathname + location.search }} className="font-medium text-primary-text underline underline-offset-2">
                {t.serverLink}
              </Link>
              {t.serverAfter}
            </>
          )}
        </p>
      )}

      {/* Editör içeriği kadar uzar (en az EDITOR_MIN_HEIGHT); çok uzun kodda üst sınıra gelince yalnızca editör kayar. */}
      <div
        className={cn('shrink-0 border-t border-border', side ? 'max-h-[calc(100dvh-14rem)]' : 'max-h-[70vh]')}
        style={{ height: Math.max(EDITOR_MIN_HEIGHT, contentHeight) + EDITOR_BORDERS }}
      >
        <CodeEditor
          onContentHeightChange={setContentHeight}
          path={path}
          language={language}
          value={code}
          onChange={updateCode}
          errorLine={language === 'javascript' || language === 'sql' || language === 'csharp' || server ? result?.error?.line : undefined}
          onRun={() => void run('run')}
          onSubmit={() => void run('check')}
          ariaLabel={t.editorLabel(exercise.title)}
        />
      </div>

      {/* Yan panelde düğmeler alta yapışır: görev metni okunurken de "Çalıştır" ve "Denetle" el altında kalır. */}
      <div className={cn('flex flex-wrap items-center gap-2 border-t border-border px-3 py-2', side && 'sticky bottom-0 z-10 bg-surface')}>
        {/* HTML'de önizleme yazarken kendiliğinden güncellenir; ayrı bir "Çalıştır" gerekmez. */}
        {!html && (
          <Button size="sm" variant="secondary" onClick={() => void run('run')} loading={running === 'run'} disabled={running !== null || !canRun}>
            {running !== 'run' && <Play className="size-3.5" aria-hidden />}
            {t.run}
          </Button>
        )}
        <Button size="sm" onClick={() => void run('check')} loading={running === 'check'} disabled={running !== null || !canRun}>
          {running !== 'check' && <SquareCheckBig className="size-3.5" aria-hidden />}
          {t.check}
        </Button>

        <div className="ml-auto flex flex-wrap items-center gap-1">
          {exercise.hints.length > 0 && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setHintsShown((shown) => Math.min(shown + 1, exercise.hints.length))}
              disabled={hintsShown >= exercise.hints.length}
            >
              <Lightbulb className="size-3.5" aria-hidden />
              {t.hint(hintsShown, exercise.hints.length)}
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={() => setSolutionShown((shown) => !shown)}>
            {solutionShown ? <EyeOff className="size-3.5" aria-hidden /> : <Eye className="size-3.5" aria-hidden />}
            {solutionShown ? t.hideSolution : t.showSolution}
          </Button>
          <Button size="sm" variant="ghost" onClick={reset} title={t.reset} aria-label={t.reset}>
            <RotateCcw className="size-3.5" aria-hidden />
          </Button>
        </div>
      </div>

      {/* Çıktı alanı her zaman yerindedir (aria-live bölgesi içerik gelmeden önce var olmalı); boşken yer kaplamaz. */}
      <div className={cn('flex flex-col', (output !== null || html) && 'border-t border-border')}>
        <div ref={outputArea} aria-live="polite" className={cn('scroll-mb-16 text-sm', output !== null && 'px-4 py-3')}>
          {output}
        </div>

        {html && (
          <div className="flex h-80 shrink-0 flex-col border-t border-border">
            <p className="px-4 pt-2 pb-1 text-xs font-medium text-muted">{t.preview}</p>
            <HtmlPreview html={code} controllerRef={frame} title={t.previewTitle(exercise.title)} className="min-h-0 w-full flex-1 bg-white" />
          </div>
        )}
      </div>
    </section>
  );
}

function Kbd({ children }: { children: string }) {
  return <kbd className="rounded border border-border px-1.5 font-mono text-xs">{children}</kbd>;
}

function Result({ result, language, onNext }: { result: ExerciseRunResult & { mode: Mode }; language: ExerciseLanguage; onNext?: () => void }) {
  const t = useMessages(messages);
  const script = language !== 'html' && language !== 'sql';
  const checks = result.checks ?? [];
  const passed = checks.filter((check) => check.passed).length;
  const allPassed = result.mode === 'check' && !result.error && !result.timedOut && checks.length > 0 && passed === checks.length;

  return (
    <div className="space-y-3">
      {result.mode === 'check' &&
        (allPassed ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2">
            <p className="flex items-center gap-2 font-medium text-emerald-800 dark:text-emerald-300">
              <CircleCheck className="size-4" aria-hidden />
              {t.allPassed}
            </p>
            {onNext && (
              <Button size="sm" variant="success" onClick={onNext}>
                {t.next}
                <ChevronRight className="size-3.5" aria-hidden />
              </Button>
            )}
          </div>
        ) : (
          <p className="font-medium text-rose-700 tabular-nums dark:text-rose-400">{t.passedCount(passed, checks.length)}</p>
        ))}

      {result.error && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 font-mono text-[13px] whitespace-pre-wrap text-rose-800 dark:text-rose-300">
          <span className="mr-2 font-semibold">{result.error.line ? t.errorAtLine(result.error.line) : t.error}:</span>
          {result.error.message}
        </div>
      )}

      {result.timedOut && (
        <p className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-amber-800 dark:text-amber-300">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {language === 'sql' ? t.sqlTimedOut : language === 'csharp' ? t.csharpTimedOut : language === 'dart' ? t.dartTimedOut : t.timedOut}
        </p>
      )}

      {result.mode === 'check' && checks.length > 0 && (
        <ul aria-label={t.checks} className="space-y-1.5">
          {checks.map((check, index) => (
            <CheckRow key={index} check={check} sql={language === 'sql'} />
          ))}
        </ul>
      )}

      {result.mode === 'run' && script && !result.error && !result.timedOut && <p className="text-muted">{t.ranOk}</p>}

      {language === 'sql' && !result.error && !result.timedOut && <SqlResult tables={result.tables ?? []} />}

      {script && (
        <div>
          <p className="mb-1 text-xs font-medium text-muted">{t.console}</p>
          {result.logs.length > 0 ? (
            <pre className="scrollbar-thin overflow-x-auto rounded-lg bg-surface-2 px-3 py-2 font-mono text-[13px] leading-relaxed">
              {result.logs.map((entry, index) => (
                <div
                  key={index}
                  className={cn(entry.level === 'error' && 'text-rose-700 dark:text-rose-400', entry.level === 'warn' && 'text-amber-700 dark:text-amber-400')}
                >
                  {entry.text || ' '}
                </div>
              ))}
            </pre>
          ) : (
            <p className="text-muted">{t.noOutput}</p>
          )}
        </div>
      )}
    </div>
  );
}

/** SQL komutlarının sonuçları: satır döndürenler tablo, diğerleri (INSERT, UPDATE…) etkilenen satır sayısı. */
function SqlResult({ tables }: { tables: SqlTable[] }) {
  const t = useMessages(messages);
  const withRows = tables.filter((table) => table.fields.length > 0);
  const others = tables.filter((table) => table.fields.length === 0 && table.command);

  return (
    <div className="space-y-2">
      <p className="text-xs font-medium text-muted">{t.result}</p>
      {others.length > 0 && (
        <ul className="font-mono text-xs text-muted">
          {others.map((table, index) => (
            <li key={index}>{ROW_COMMANDS.has(table.command) ? t.affected(table.command, table.affectedRows) : table.command}</li>
          ))}
        </ul>
      )}
      {withRows.length === 0 && <p className="text-muted">{t.noResult}</p>}
      {withRows.map((table, index) => (
        <div key={index}>
          <div className="scrollbar-thin overflow-x-auto rounded-lg border border-border">
            <table className="w-full font-mono text-[13px]">
              <thead className="bg-surface-2 text-left">
                <tr>
                  {table.fields.map((field, column) => (
                    <th key={column} scope="col" className="px-2.5 py-1.5 font-semibold whitespace-nowrap">
                      {field}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {table.rows.slice(0, MAX_TABLE_ROWS).map((row, rowIndex) => (
                  <tr key={rowIndex} className="border-t border-border">
                    {row.map((cell, column) => (
                      <td key={column} className={cn('px-2.5 py-1 whitespace-nowrap', cell === 'NULL' && 'text-subtle italic')}>
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
                {table.rows.length === 0 && (
                  <tr className="border-t border-border">
                    <td colSpan={table.fields.length} className="px-2.5 py-1 text-muted">
                      {t.noRows}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {table.rows.length > MAX_TABLE_ROWS && <p className="mt-1 text-xs text-muted">{t.moreRows(MAX_TABLE_ROWS, table.rows.length)}</p>}
        </div>
      ))}
    </div>
  );
}

function CheckRow({ check, sql }: { check: CheckResult; sql: boolean }) {
  const t = useMessages(messages);
  const Icon = check.passed ? CircleCheck : check.skipped ? CircleMinus : CircleX;

  return (
    <li className="flex items-start gap-2">
      <Icon
        className={cn(
          'mt-0.5 size-4 shrink-0',
          check.passed ? 'text-emerald-600 dark:text-emerald-400' : check.skipped ? 'text-subtle' : 'text-rose-600 dark:text-rose-400',
        )}
        aria-hidden
      />
      <div className="min-w-0 flex-1">
        <span className={cn(!check.passed && !check.skipped && 'font-medium')}>{check.name}</span>
        {check.skipped && <p className="text-xs text-muted">{t.skipped}</p>}
        {check.error && <p className="mt-0.5 font-mono text-xs break-words text-rose-700 dark:text-rose-400">{check.error}</p>}
        {!check.passed && check.actual !== undefined && (
          <div className="mt-1 grid gap-2 text-xs sm:grid-cols-2">
            <OutputBlock label={sql ? t.expectedResult : t.expected} text={check.expected ?? ''} />
            <OutputBlock label={sql ? t.actualResult : t.actual} text={check.actual} />
          </div>
        )}
      </div>
    </li>
  );
}

function OutputBlock({ label, text }: { label: string; text: string }) {
  const t = useMessages(messages);
  return (
    <div className="min-w-0">
      <p className="mb-0.5 text-muted">{label}</p>
      <pre className="scrollbar-thin overflow-x-auto rounded-md bg-surface-2 px-2 py-1 font-mono">{text || t.emptyOutput}</pre>
    </div>
  );
}
