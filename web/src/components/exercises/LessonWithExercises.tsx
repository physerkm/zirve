import { CircleCheck, SquareTerminal } from 'lucide-react';
import { Fragment, lazy, Suspense, useState, type ReactNode } from 'react';
import { Markdown } from '@/components/Markdown';
import { Button } from '@/components/ui';
import { defineMessages, useMessages } from '@/i18n/messages';
import { splitSections } from '@/lib/exercises/sections';
import { cn } from '@/lib/format';
import { useMediaQuery } from '@/lib/hooks';
import { readStorage, writeStorage } from '@/lib/storage';
import type { LessonExercise } from '@/lib/types';

// Editör (Monaco) büyük bir parçadır; yalnızca alıştırması olan derslerde yüklenir.
const ExercisePanel = lazy(() => import('./ExercisePanel'));

const messages = defineMessages({
  tr: {
    exercise: (n: number) => `Alıştırma ${n}`,
    solved: 'Çözüldü',
    openRight: 'Sağda aç',
    openNow: 'Şu an açık',
    start: 'Başla',
    progress: (solved: number, total: number) => `${solved} / ${total} alıştırma çözüldü`,
  },
  en: {
    exercise: (n: number) => `Exercise ${n}`,
    solved: 'Solved',
    openRight: 'Open on the right',
    openNow: 'Currently open',
    start: 'Start',
    progress: (solved: number, total: number) => `${solved} of ${total} exercises solved`,
  },
});

/** Ekranı ikiye bölmek için gereken en küçük genişlik (Tailwind lg). */
const SPLIT_QUERY = '(min-width: 1024px)';

interface LessonWithExercisesProps {
  /** Alıştırma kodlarının ve çözüldü bilgisinin saklandığı anahtarın öneki, ör. "javascript/kapsam". */
  lessonKey: string;
  content: string;
  exercises: LessonExercise[];
  breadcrumb: ReactNode;
  header: ReactNode;
  footer: ReactNode;
}

function readSolved(key: string): number[] {
  try {
    const parsed: unknown = JSON.parse(readStorage(key) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter((value): value is number => typeof value === 'number') : [];
  } catch {
    return [];
  }
}

/**
 * Alıştırması olan dersin düzeni. Geniş ekranda ders metni solda, seçili alıştırma sağda sabit bir panelde
 * durur; dar ekranda her alıştırma ilgili bölümün sonunda, açılıp kapanan bir kart olarak gösterilir.
 */
export default function LessonWithExercises({ lessonKey, content, exercises, breadcrumb, header, footer }: LessonWithExercisesProps) {
  const t = useMessages(messages);
  const split = useMediaQuery(SPLIT_QUERY);
  const sections = splitSections(content);
  const solvedKey = `exercise:${lessonKey}:solved`;
  const [solved, setSolved] = useState(() => readSolved(solvedKey));
  const [active, setActive] = useState(() => Math.max(0, exercises.findIndex((_, index) => !solved.includes(index))));
  // Dar ekranda alıştırmalar kullanıcı açana kadar kapalı durur.
  const [inlineOpen, setInlineOpen] = useState(false);

  const markSolved = (index: number) => {
    setSolved((current) => {
      if (current.includes(index)) return current;
      const next = [...current, index].sort((a, b) => a - b);
      writeStorage(solvedKey, JSON.stringify(next));
      return next;
    });
  };

  const scrollToSection = (index: number) => {
    document.getElementById(`ders-bolum-${exercises[index].section + 1}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const open = (index: number, scroll: 'section' | 'card' | 'none') => {
    setActive(index);
    setInlineOpen(true);
    if (scroll === 'section') scrollToSection(index);
    // Kart yeni açıldığında düzen değişir; kaydırma bir sonraki karede yapılır.
    if (scroll === 'card') requestAnimationFrame(() => document.getElementById(`alistirma-${index + 1}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };

  const panel = (index: number, variant: 'side' | 'inline') => (
    <ExercisePanel
      key={`${lessonKey}/${index}`}
      exercise={exercises[index]}
      storageKey={`exercise:${lessonKey}/${index}`}
      number={index + 1}
      total={exercises.length}
      solved={solved.includes(index)}
      onSolved={() => markSolved(index)}
      variant={variant}
      onPrevious={index > 0 ? () => open(index - 1, variant === 'side' ? 'section' : 'card') : undefined}
      onNext={index < exercises.length - 1 ? () => open(index + 1, variant === 'side' ? 'section' : 'card') : undefined}
      onShowInLesson={variant === 'side' ? () => scrollToSection(index) : undefined}
    />
  );

  return (
    <div className="mx-auto w-full max-w-[100rem] px-4 py-8 lg:px-6">
      {breadcrumb}

      <div className="mt-6 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-8">
        <article className="mx-auto w-full max-w-3xl min-w-0 lg:mx-0 lg:max-w-none">
          {header}

          <p className="mt-4 flex items-center gap-2 text-sm text-muted">
            <SquareTerminal className="size-4" aria-hidden />
            {t.progress(solved.length, exercises.length)}
          </p>

          {sections.map((chunk, sectionIndex) => (
            <Fragment key={sectionIndex}>
              <div id={`ders-bolum-${sectionIndex}`} className="scroll-mt-24">
                {chunk && (
                  <Markdown playground className={sectionIndex === 0 ? 'mt-8' : 'mt-12'}>
                    {chunk}
                  </Markdown>
                )}
              </div>

              {exercises.map((exercise, index) => {
                if (exercise.section + 1 !== sectionIndex) return null;
                const isSolved = solved.includes(index);
                const isActive = active === index;

                if (!split && inlineOpen && isActive) {
                  return (
                    <div key={index} id={`alistirma-${index + 1}`} className="mt-6 scroll-mt-20">
                      <Suspense fallback={<div className="h-96 animate-pulse rounded-xl bg-surface-2" />}>{panel(index, 'inline')}</Suspense>
                    </div>
                  );
                }

                return (
                  <div
                    key={index}
                    id={`alistirma-${index + 1}`}
                    className={cn(
                      'mt-6 flex scroll-mt-20 items-center gap-3 rounded-xl border px-4 py-3 transition-colors',
                      split && isActive ? 'border-primary/60 bg-primary/5' : 'border-border bg-surface',
                    )}
                  >
                    {isSolved ? (
                      <CircleCheck className="size-5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-label={t.solved} />
                    ) : (
                      <SquareTerminal className="size-5 shrink-0 text-primary-text" aria-hidden />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-muted">{t.exercise(index + 1)}</p>
                      <p className="font-medium text-pretty">{exercise.title}</p>
                    </div>
                    {split ? (
                      <Button size="sm" variant={isActive ? 'secondary' : 'primary'} disabled={isActive} onClick={() => open(index, 'none')} className="shrink-0">
                        {isActive ? t.openNow : t.openRight}
                      </Button>
                    ) : (
                      <Button size="sm" onClick={() => open(index, 'card')} className="shrink-0">
                        {t.start}
                      </Button>
                    )}
                  </div>
                );
              })}
            </Fragment>
          ))}

          {footer}
        </article>

        {split && (
          <aside className="min-w-0">
            <div className="sticky top-20 h-[calc(100dvh-6rem)]">
              <Suspense fallback={<div className="h-full animate-pulse rounded-xl bg-surface-2" />}>{panel(active, 'side')}</Suspense>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
