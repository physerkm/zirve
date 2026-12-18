import { ArrowLeft, ArrowRight } from 'lucide-react';
import { lazy, Suspense, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { Markdown } from '@/components/Markdown';
import { Button } from '@/components/ui';
import { defineMessages, useMessages } from '@/i18n/messages';
import { buildSteps, splitSections } from '@/lib/exercises/sections';
import { cn } from '@/lib/format';
import { useMediaQuery } from '@/lib/hooks';
import { readStorage, writeStorage } from '@/lib/storage';
import type { LessonExercise } from '@/lib/types';
import ChoicePanel from './ChoicePanel';

// Editör (Monaco) büyük bir parçadır; yalnızca alıştırması olan derslerde yüklenir.
const ExercisePanel = lazy(() => import('./ExercisePanel'));

const messages = defineMessages({
  tr: {
    step: 'Bölüm',
    solved: 'çözüldü',
    progress: (solved: number, total: number) => `${total} alıştırmadan ${solved} tanesi çözüldü`,
    previousStep: 'Önceki bölüm',
    nextStep: 'Sonraki bölüm',
  },
  en: {
    step: 'Part',
    solved: 'solved',
    progress: (solved: number, total: number) => `${solved} of ${total} exercises solved`,
    previousStep: 'Previous part',
    nextStep: 'Next part',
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
  /**
   * Ders başlığını çizer; verilen öğe başlığın bilgi satırının sağ ucuna konur. compact: iki sütunlu
   * düzende başlık, metinle birlikte küçük ölçeğe iner.
   */
  renderHeader: (aside: ReactNode, compact: boolean) => ReactNode;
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
 * Adım göstergesi başlıkta; adımlar arasında altındaki düğmelerle ve paneldeki oklarla gezilir. Ders tamamlama
 * ve dersler arası gezinme son adımdadır.
 */
/** Yan panelin altında bırakılan boşluk (piksel). */
const SIDE_PANEL_GAP = 16;

/**
 * Yapışkan yan paneli görünür alana sığdırır. Panel yapıştığında (top-20) yüksekliği CSS'teki gibi ekran eksi 6rem
 * olur; sayfa en üstteyken ise panel başlığın altından başladığı için aynı yükseklik alt kenarı ekranın dışına taşırdı
 * ve alttaki "Çalıştır" / "Kontrol et" düğmeleri görünmezdi. Yükseklik, panelin o anki üst kenarına göre ayarlanır.
 */
function useFitToViewport(enabled: boolean) {
  const ref = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    const element = ref.current;
    if (!enabled || !element) return;

    // Sayfanın sonunda panel kapsayıcısıyla birlikte yukarı kayar; üst kenar yapışma çizgisinin üstüne çıkınca
    // yükseklik artmaz (artarsa panel kendi kapsayıcısını uzatırdı).
    const stickyTop = Number.parseFloat(getComputedStyle(element).top) || 0;
    let frame = 0;
    const fit = () => {
      frame = 0;
      const top = Math.max(element.getBoundingClientRect().top, stickyTop);
      element.style.height = `${window.innerHeight - top - SIDE_PANEL_GAP}px`;
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(fit);
    };

    fit();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      element.style.height = '';
    };
  }, [enabled]);

  return ref;
}

export default function LessonWithExercises({ lessonKey, content, exercises, breadcrumb, renderHeader, footer }: LessonWithExercisesProps) {
  const t = useMessages(messages);
  const split = useMediaQuery(SPLIT_QUERY);
  const sidePanel = useFitToViewport(split);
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
  const stepSolved = solved.includes(step.exercise);

  // Başlığın bilgi satırının sağ ucundaki küçük adım göstergesi; adımın alıştırması çözüldüyse sayı yeşil yuvarlak içindedir.
  const indicator = (
    <p className="flex items-center gap-1 text-sm text-muted tabular-nums" title={t.progress(solved.length, exercises.length)}>
      {t.step}
      <span
        className={cn(
          'inline-flex size-6 items-center justify-center rounded-full font-semibold',
          stepSolved ? 'bg-emerald-700 text-white' : 'border border-border-strong text-fg',
        )}
      >
        {current + 1}
      </span>
      / {steps.length}
      <span className="sr-only">
        {stepSolved && `(${t.solved}) `}
        {t.progress(solved.length, exercises.length)}
      </span>
    </p>
  );

  const exercise = exercises[step.exercise];
  const key = `${lessonKey}/${step.exercise}`;
  const common = {
    storageKey: `exercise:${lessonKey}/${step.exercise}`,
    number: current + 1,
    total: steps.length,
    solved: stepSolved,
    onSolved: () => markSolved(step.exercise),
    onPrevious: previous,
    onNext: next,
  };

  // Sorular hafif bir bileşendir; kod editörü (Monaco) yalnızca kod alıştırmalarında yüklenir.
  const panel = (variant: 'side' | 'inline') =>
    exercise.type === 'choice' ? (
      <ChoicePanel {...common} key={key} question={exercise} variant={variant} />
    ) : (
      <Suspense fallback={<div className={cn('animate-pulse rounded-xl bg-surface-2', variant === 'side' ? 'h-full' : 'h-96')} />}>
        <ExercisePanel
          {...common}
          key={key}
          exercise={exercise}
          // lessonKey "yol/ders" biçimindedir; sunucuda çalışan (C#) alıştırmaların adresi.
          runPath={`/tracks/${lessonKey.replace('/', '/lessons/')}/exercises/${step.exercise}/run`}
          variant={variant}
        />
      </Suspense>
    );

  return (
    <div className="mx-auto w-full max-w-[100rem] px-4 py-8 lg:px-6">
      {breadcrumb}

      <div className="mt-6 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-8">
        <article className="mx-auto w-full max-w-3xl min-w-0 lg:mx-0 lg:max-w-none">
          {renderHeader(indicator, split)}

          {/* İki sütunlu düzende ders metni, yanındaki alıştırmayla aynı (küçük) ölçekte yazılır; sütun dar olduğu
              için satır başına düşen sözcük sayısı da okunur aralıkta kalır. Tek sütunda tam okuma ölçeği korunur.
              Adımın bölümleri tek bir metin olarak çizilir: bölümler arasındaki boşluğu yalnızca başlıkların kendi
              boşluğu belirler, ayrı kutular arasına fazladan boşluk girmez. */}
          <Markdown key={current} playground size={split ? 'sm' : 'base'} className={split ? 'mt-5' : 'mt-8'}>
            {step.chunks
              .map((chunk) => chunks[chunk])
              .filter(Boolean)
              .join('\n\n')}
          </Markdown>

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
            <div ref={sidePanel} className="sticky top-20 h-[calc(100dvh-6rem)]">
              {panel('side')}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
