import { ArrowLeft, ArrowRight, Check, SquareTerminal } from 'lucide-react';
import { lazy, Suspense, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { Markdown } from '@/components/Markdown';
import { Button } from '@/components/ui';
import { defineMessages, useMessages } from '@/i18n/messages';
import { buildSteps, splitSections } from '@/lib/exercises/sections';
import { cn } from '@/lib/format';
import { useMediaQuery } from '@/lib/hooks';
import { readStorage, writeStorage } from '@/lib/storage';
import type { LessonExercise } from '@/lib/types';

// Editör (Monaco) büyük bir parçadır; yalnızca alıştırması olan derslerde yüklenir.
const ExercisePanel = lazy(() => import('./ExercisePanel'));

const messages = defineMessages({
  tr: {
    steps: 'Dersin adımları',
    step: (n: number, total: number) => `Adım ${n} / ${total}`,
    goToStep: (n: number, title: string) => `Adım ${n}: ${title}`,
    solved: 'çözüldü',
    progress: (solved: number, total: number) => `${solved} / ${total} alıştırma çözüldü`,
    previousStep: 'Önceki adım',
    nextStep: 'Sonraki adım',
  },
  en: {
    steps: 'Lesson steps',
    step: (n: number, total: number) => `Step ${n} of ${total}`,
    goToStep: (n: number, title: string) => `Step ${n}: ${title}`,
    solved: 'solved',
    progress: (solved: number, total: number) => `${solved} of ${total} exercises solved`,
    previousStep: 'Previous step',
    nextStep: 'Next step',
  },
});

/** Ekranı ikiye bölmek için gereken en küçük genişlik (Tailwind lg). */
const SPLIT_QUERY = '(min-width: 1024px)';

/** Açık adımı tutan adres parametresi (1 tabanlı); yenilemede ve geri tuşunda adım korunur. */
const STEP_PARAM = 'adim';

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
 * Alıştırması olan dersin düzeni: ders, alıştırma başına bir adıma bölünür. Her adımda solda dersin o
 * alıştırmaya ait bölümü, sağda alıştırmanın kendisi durur; dar ekranda alıştırma metnin altına gelir.
 * Ders tamamlama ve dersler arası gezinme son adımdadır.
 */
export default function LessonWithExercises({ lessonKey, content, exercises, breadcrumb, header, footer }: LessonWithExercisesProps) {
  const t = useMessages(messages);
  const split = useMediaQuery(SPLIT_QUERY);
  const [params, setParams] = useSearchParams();
  const solvedKey = `exercise:${lessonKey}:solved`;
  const [solved, setSolved] = useState(() => readSolved(solvedKey));

  const chunks = splitSections(content);
  const steps = buildSteps(
    chunks.length,
    exercises.map((exercise) => exercise.section),
  );
  const requested = Number.parseInt(params.get(STEP_PARAM) ?? '1', 10);
  const current = Number.isNaN(requested) ? 0 : Math.min(Math.max(requested, 1), steps.length) - 1;
  const step = steps[current];
  const isLast = current === steps.length - 1;

  const goTo = (index: number) => {
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        if (index === 0) next.delete(STEP_PARAM);
        else next.set(STEP_PARAM, String(index + 1));
        return next;
      },
      { preventScrollReset: true },
    );
    window.scrollTo({ top: 0 });
  };

  const markSolved = (index: number) => {
    setSolved((list) => {
      if (list.includes(index)) return list;
      const next = [...list, index].sort((a, b) => a - b);
      writeStorage(solvedKey, JSON.stringify(next));
      return next;
    });
  };

  const previous = current > 0 ? () => goTo(current - 1) : undefined;
  const next = isLast ? undefined : () => goTo(current + 1);

  const panel = (variant: 'side' | 'inline') => (
    <Suspense fallback={<div className={cn('animate-pulse rounded-xl bg-surface-2', variant === 'side' ? 'h-full' : 'h-96')} />}>
      <ExercisePanel
        key={`${lessonKey}/${step.exercise}`}
        exercise={exercises[step.exercise]}
        storageKey={`exercise:${lessonKey}/${step.exercise}`}
        number={current + 1}
        total={steps.length}
        solved={solved.includes(step.exercise)}
        onSolved={() => markSolved(step.exercise)}
        variant={variant}
        onPrevious={previous}
        onNext={next}
      />
    </Suspense>
  );

  return (
    <div className="mx-auto w-full max-w-[100rem] px-4 py-8 lg:px-6">
      {breadcrumb}

      <div className="mt-6 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-8">
        <article className="mx-auto w-full max-w-3xl min-w-0 lg:mx-0 lg:max-w-none">
          {header}

          <nav aria-label={t.steps} className="mt-4">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm">
              <span className="font-medium tabular-nums">{t.step(current + 1, steps.length)}</span>
              <span className="flex items-center gap-1.5 text-muted">
                <SquareTerminal className="size-4" aria-hidden />
                {t.progress(solved.length, exercises.length)}
              </span>
            </div>
            <ol className="mt-3 flex gap-1.5">
              {steps.map((item, index) => {
                const done = solved.includes(item.exercise);
                const active = index === current;
                const title = exercises[item.exercise].title;
                return (
                  <li key={index} className="min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => goTo(index)}
                      aria-current={active ? 'step' : undefined}
                      aria-label={`${t.goToStep(index + 1, title)}${done ? ` (${t.solved})` : ''}`}
                      title={title}
                      className={cn(
                        'flex h-8 w-full items-center justify-center rounded-md border text-xs font-medium tabular-nums transition-colors',
                        active
                          ? 'border-primary bg-primary text-primary-fg'
                          : done
                            ? 'border-emerald-600/40 bg-emerald-600/10 text-emerald-700 hover:bg-emerald-600/15 dark:text-emerald-400'
                            : 'border-border bg-surface text-muted hover:border-border-strong hover:text-fg',
                      )}
                    >
                      {done && !active ? <Check className="size-3.5" aria-hidden /> : index + 1}
                    </button>
                  </li>
                );
              })}
            </ol>
          </nav>

          {step.chunks.map((chunk, index) =>
            chunks[chunk] ? (
              <Markdown key={`${current}-${chunk}`} playground className={index === 0 ? 'mt-8' : 'mt-12'}>
                {chunks[chunk]}
              </Markdown>
            ) : null,
          )}

          {!split && <div className="mt-8">{panel('inline')}</div>}

          <div className="mt-10 flex items-center justify-between gap-3">
            {previous ? (
              <Button variant="secondary" onClick={previous}>
                <ArrowLeft className="size-4" aria-hidden />
                {t.previousStep}
              </Button>
            ) : (
              <span />
            )}
            {next && (
              <Button onClick={next}>
                {t.nextStep}
                <ArrowRight className="size-4" aria-hidden />
              </Button>
            )}
          </div>

          {isLast && footer}
        </article>

        {split && (
          <aside className="min-w-0">
            <div className="sticky top-20 h-[calc(100dvh-6rem)]">{panel('side')}</div>
          </aside>
        )}
      </div>
    </div>
  );
}
