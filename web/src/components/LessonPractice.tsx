import { ArrowRight, Dumbbell } from 'lucide-react';
import { Link } from 'react-router';
import { ProblemStatusIcon } from '@/components/ProblemStatusIcon';
import { DifficultyBadge } from '@/components/ui';
import { defineMessages, useMessages } from '@/i18n/messages';
import type { LessonProblem } from '@/lib/types';

const messages = defineMessages({
  tr: {
    title: 'Bu dersle pratik yapın',
    intro: 'Dersteki teknikleri bu problemlerle deneyin. Kolaydan zora doğru sıralı.',
    solvedCount: (solved: number, total: number) => `${total} problemden ${solved} tanesini çözdünüz`,
  },
  en: {
    title: 'Practice this lesson',
    intro: 'Try the techniques from this lesson on these problems, ordered from easy to hard.',
    solvedCount: (solved: number, total: number) => `You have solved ${solved} of ${total}`,
  },
});

/**
 * Dersin sonunda, o derste anlatılan teknikleri isteyen problemler. Liste içerikte, dersin ön bilgisindeki
 * `problems` alanında tutulur. Durum simgeleri yalnızca giriş yapan kullanıcıya gösterilir.
 */
export function LessonPractice({ problems, signedIn }: { problems: LessonProblem[]; signedIn: boolean }) {
  const t = useMessages(messages);
  if (problems.length === 0) return null;

  const solved = problems.filter((problem) => problem.status === 'solved').length;

  return (
    <section aria-labelledby="lesson-practice" className="mb-8">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="lesson-practice" className="flex items-center gap-2 text-xl font-semibold tracking-tight">
          <Dumbbell className="size-5 text-primary-text" aria-hidden />
          {t.title}
        </h2>
        {signedIn && <p className="text-sm text-muted tabular-nums">{t.solvedCount(solved, problems.length)}</p>}
      </div>
      <p className="mt-1 text-sm text-muted">{t.intro}</p>

      <ul className="mt-4 divide-y divide-border overflow-hidden rounded-xl border border-border">
        {problems.map((problem) => (
          <li key={problem.slug}>
            <Link
              to={`/problems/${problem.slug}`}
              className="group flex items-center gap-3 px-4 py-3 transition-colors hover:bg-surface"
            >
              {signedIn && <ProblemStatusIcon status={problem.status} />}
              <span className="min-w-0 flex-1 font-medium group-hover:text-primary-text">
                <span className="text-muted tabular-nums">{problem.number}.</span> {problem.title}
              </span>
              <DifficultyBadge difficulty={problem.difficulty} />
              <ArrowRight className="size-4 shrink-0 text-subtle transition-transform group-hover:translate-x-0.5" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
