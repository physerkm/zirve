import { ChevronLeft, ChevronRight, CircleCheck, CircleX, Eye, SquareCheckBig } from 'lucide-react';
import { useState } from 'react';
import { InlineMarkdown, Markdown } from '@/components/Markdown';
import { Button } from '@/components/ui';
import { defineMessages, useMessages } from '@/i18n/messages';
import { cn } from '@/lib/format';
import { readStorage, writeStorage } from '@/lib/storage';
import type { LessonExercise } from '@/lib/types';

const messages = defineMessages({
  tr: {
    question: (n: number, total: number) => `Soru ${n} / ${total}`,
    solved: 'Çözüldü',
    previous: 'Önceki bölüm',
    next: 'Sonraki bölüm',
    check: 'Kontrol et',
    showAnswer: 'Cevabı göster',
    correct: 'Doğru!',
    wrong: 'Bu seçenek doğru değil. Bölümü yeniden okuyup tekrar deneyin.',
    revealed: 'Doğru cevap işaretlendi.',
    choose: 'Bir seçenek işaretleyin, sonra kontrol edin.',
    explanation: 'Açıklama',
    correctAnswer: 'Doğru cevap',
    wrongAnswer: 'Sizin yanlış cevabınız',
  },
  en: {
    question: (n: number, total: number) => `Question ${n} of ${total}`,
    solved: 'Solved',
    previous: 'Previous part',
    next: 'Next part',
    check: 'Check',
    showAnswer: 'Show answer',
    correct: 'Correct!',
    wrong: 'That option is not right. Re-read the section and try again.',
    revealed: 'The correct answer is marked.',
    choose: 'Pick an option, then check it.',
    explanation: 'Explanation',
    correctAnswer: 'Correct answer',
    wrongAnswer: 'Your wrong answer',
  },
});

interface ChoicePanelProps {
  question: LessonExercise;
  /** Seçimin kaydedildiği anahtar; ders ve adım için benzersiz olmalı. */
  storageKey: string;
  number: number;
  total: number;
  solved: boolean;
  onSolved: () => void;
  /** side: ekranın sağında sabit panel; inline: ders metninin içinde kart. */
  variant: 'side' | 'inline';
  onPrevious?: () => void;
  onNext?: () => void;
}

/** Durum: henüz denenmedi, yanlış seçenek denendi, doğru bulundu ya da cevap gösterildi. */
type Outcome = 'idle' | 'wrong' | 'correct' | 'revealed';

function readChoice(key: string): number | null {
  const value = Number.parseInt(readStorage(key) ?? '', 10);
  return Number.isNaN(value) ? null : value;
}

/**
 * Kod dışı konular için derse bağlı çoktan seçmeli soru. Tamamen tarayıcıda değerlendirilir; okuma sürümünde de çalışır.
 * Doğru cevap bulunursa adım çözülmüş sayılır; cevabı göstermek adımı çözmez.
 */
export default function ChoicePanel({ question, storageKey, number, total, solved, onSolved, variant, onPrevious, onNext }: ChoicePanelProps) {
  const t = useMessages(messages);
  const choiceKey = `${storageKey}:choice`;
  const options = question.options ?? [];
  const answer = question.answer ?? -1;
  const [selected, setSelected] = useState<number | null>(() => (solved ? answer : readChoice(choiceKey)));
  const [outcome, setOutcome] = useState<Outcome>(solved ? 'correct' : 'idle');
  const side = variant === 'side';
  const finished = outcome === 'correct' || outcome === 'revealed';

  const choose = (index: number) => {
    if (finished) return;
    setSelected(index);
    setOutcome('idle');
    writeStorage(choiceKey, String(index));
  };

  const check = () => {
    if (selected === null) return;
    if (selected === answer) {
      setOutcome('correct');
      onSolved();
    } else {
      setOutcome('wrong');
    }
  };

  const iconButton = 'inline-flex size-8 items-center justify-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-fg disabled:opacity-40 disabled:hover:bg-transparent';

  return (
    <section
      aria-label={question.title}
      className={cn('flex flex-col overflow-hidden rounded-xl border border-border bg-surface shadow-card', side && 'max-h-full min-h-0')}
    >
      <header className="flex items-center gap-2 border-b border-border py-1.5 pr-1.5 pl-4">
        <span className="text-xs font-medium text-muted tabular-nums">{t.question(number, total)}</span>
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

      <div className={cn('px-4 py-4', side && 'scrollbar-thin min-h-0 overflow-y-auto')}>
        <fieldset className="min-w-0">
          <legend className="float-left mb-4 w-full">
            <h2 className="font-semibold text-balance">{question.title}</h2>
            <Markdown size="sm" className="mt-1.5">
              {question.instructions}
            </Markdown>
          </legend>

          <div className="clear-both space-y-2">
            {options.map((option, index) => {
              const isSelected = selected === index;
              const isAnswer = index === answer;
              const showCorrect = finished && isAnswer;
              const showWrong = isSelected && !isAnswer && (outcome === 'wrong' || outcome === 'revealed');

              return (
                <label
                  key={index}
                  className={cn(
                    'flex items-start gap-3 rounded-lg border px-4 py-3 text-sm transition-colors',
                    !finished && 'cursor-pointer hover:border-border-strong hover:bg-surface-2',
                    showCorrect && 'border-emerald-500/60 bg-emerald-500/10',
                    showWrong && 'border-rose-500/60 bg-rose-500/10',
                    !showCorrect && !showWrong && isSelected && 'border-primary bg-primary-soft',
                    !showCorrect && !showWrong && !isSelected && 'border-border',
                    finished && !showCorrect && !showWrong && 'opacity-70',
                  )}
                >
                  <input
                    type="radio"
                    name={choiceKey}
                    checked={isSelected}
                    disabled={finished}
                    onChange={() => choose(index)}
                    className="mt-0.5 size-4 shrink-0 accent-(--primary)"
                  />
                  <span className="min-w-0 flex-1">
                    <InlineMarkdown>{option}</InlineMarkdown>
                  </span>
                  {showCorrect && <CircleCheck className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-label={t.correctAnswer} />}
                  {showWrong && <CircleX className="size-4 shrink-0 text-rose-600 dark:text-rose-400" aria-label={t.wrongAnswer} />}
                </label>
              );
            })}
          </div>
        </fieldset>

        <div aria-live="polite" className="mt-4 space-y-3 text-sm">
          {outcome === 'correct' && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2">
              <p className="flex items-center gap-2 font-medium text-emerald-800 dark:text-emerald-300">
                <CircleCheck className="size-4" aria-hidden />
                {t.correct}
              </p>
              {onNext && (
                <Button size="sm" variant="success" onClick={onNext}>
                  {t.next}
                  <ChevronRight className="size-3.5" aria-hidden />
                </Button>
              )}
            </div>
          )}
          {outcome === 'wrong' && <p className="font-medium text-rose-700 dark:text-rose-400">{t.wrong}</p>}
          {outcome === 'revealed' && <p className="text-muted">{t.revealed}</p>}

          {finished && question.explanation && (
            <div className="rounded-lg bg-surface-2 px-4 py-3">
              <p className="text-xs font-semibold tracking-wide text-subtle uppercase">{t.explanation}</p>
              <Markdown size="sm" className="mt-1">
                {question.explanation}
              </Markdown>
            </div>
          )}
        </div>
      </div>

      {!finished && (
        <div className="flex flex-wrap items-center gap-2 border-t border-border px-3 py-2">
          <Button size="sm" onClick={check} disabled={selected === null}>
            <SquareCheckBig className="size-3.5" aria-hidden />
            {t.check}
          </Button>
          {selected === null && <span className="text-xs text-muted">{t.choose}</span>}
          <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setOutcome('revealed')}>
            <Eye className="size-3.5" aria-hidden />
            {t.showAnswer}
          </Button>
        </div>
      )}
    </section>
  );
}
