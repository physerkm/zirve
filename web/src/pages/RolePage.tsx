import { BookOpen, ChevronRight, Circle, CircleCheck, Code2, Hammer, ListChecks } from 'lucide-react';
import { Link, useParams } from 'react-router';
import { TrackIcon } from '@/components/TrackIcon';
import { ButtonLink, Card, PageError, PageLoading, ProgressBar } from '@/components/ui';
import { useLocale } from '@/i18n/locale';
import { defineMessages, useMessages } from '@/i18n/messages';
import { accentBarClass } from '@/lib/accents';
import { difficultyLabel, percent, tagLabel } from '@/lib/format';
import { useProblems, useQuizzes, useTrackDetails, useUser } from '@/lib/queries';
import { findRole, type RoleItem, roleItemPath, roleLessons, roleTracks } from '@/lib/roles';
import { isStaticSite } from '@/lib/staticSite';
import type { LessonSummary, ProblemListItem, QuizSummary, TrackDetail } from '@/lib/types';
import NotFoundPage from './NotFoundPage';

const messages = defineMessages({
  tr: {
    breadcrumb: 'Konum',
    roles: 'Roller',
    lessons: (count: number) => `${count} ders`,
    quizzes: (count: number) => `${count} test`,
    stages: (count: number) => `${count} aşama`,
    progress: 'İlerleme',
    progressLabel: (role: string) => `${role} ilerlemesi`,
    progressHint: 'Derslerin sonundaki "Tamamlandı olarak işaretle" düğmesine göre.',
    signInHint: 'Giriş yaparsanız tamamladığınız dersler burada işaretlenir.',
    staticHint: 'İlerleme takibi tam sürümde, hesapla birlikte gelir.',
    start: 'Baştan başla',
    resume: 'Devam et',
    review: 'Baştan gözden geçir',
    stage: (number: number) => `${number}. aşama`,
    kind: { lesson: 'Ders', quiz: 'Test', problems: 'Problemler', track: 'Proje' },
    completed: 'Tamamlandı',
    notCompleted: 'Tamamlanmadı',
    questions: (count: number) => `${count} soru`,
    bestScore: (score: number) => `En iyi: %${score}`,
    problemCount: (count: number, solved: number | undefined) => (solved === undefined ? `${count} problem` : `${count} problemden ${solved} tanesi çözüldü`),
    problemSet: (tags: string, difficulty?: string) => (difficulty ? `${tags} (${difficulty})` : tags),
    trackLessons: (count: number) => `${count} adımlık uygulama projesi`,
  },
  en: {
    breadcrumb: 'Breadcrumb',
    roles: 'Roles',
    lessons: (count: number) => (count === 1 ? '1 lesson' : `${count} lessons`),
    quizzes: (count: number) => (count === 1 ? '1 quiz' : `${count} quizzes`),
    stages: (count: number) => (count === 1 ? '1 stage' : `${count} stages`),
    progress: 'Progress',
    progressLabel: (role: string) => `${role} progress`,
    progressHint: 'Based on the "Mark as completed" button at the end of each lesson.',
    signInHint: 'If you sign in, the lessons you complete are checked off here.',
    staticHint: 'Progress tracking comes with an account in the full version.',
    start: 'Start from the beginning',
    resume: 'Continue',
    review: 'Review from the start',
    stage: (number: number) => `Stage ${number}`,
    kind: { lesson: 'Lesson', quiz: 'Quiz', problems: 'Problems', track: 'Project' },
    completed: 'Completed',
    notCompleted: 'Not completed',
    questions: (count: number) => (count === 1 ? '1 question' : `${count} questions`),
    bestScore: (score: number) => `Best: ${score}%`,
    problemCount: (count: number, solved: number | undefined) =>
      solved === undefined ? (count === 1 ? '1 problem' : `${count} problems`) : `${solved} of ${count} problems solved`,
    problemSet: (tags: string, difficulty?: string) => (difficulty ? `${tags} (${difficulty})` : tags),
    trackLessons: (count: number) => `A hands-on project in ${count} steps`,
  },
});

const kindIcons = { lesson: BookOpen, quiz: ListChecks, problems: Code2, track: Hammer } as const;

const lessonKey = (track: string, lesson: string) => `${track}/${lesson}`;

/** Bir problem setine (etiketler "veya", zorluklar "veya") uyan problemler. */
const matchingProblems = (item: Extract<RoleItem, { kind: 'problems' }>, problems: ProblemListItem[]) =>
  problems.filter(
    (problem) => problem.tags.some((tag) => item.tags.includes(tag)) && (!item.difficulties?.length || item.difficulties.includes(problem.difficulty)),
  );

export default function RolePage() {
  const { roleSlug = '' } = useParams();
  const role = findRole(roleSlug);
  return role ? <RoleView key={role.slug} roleSlug={role.slug} /> : <NotFoundPage />;
}

function RoleView({ roleSlug }: { roleSlug: string }) {
  const t = useMessages(messages);
  const locale = useLocale();
  const role = findRole(roleSlug)!;
  const text = role.text[locale];
  const { user } = useUser();
  const signedIn = !isStaticSite && Boolean(user);

  const trackSlugs = roleTracks(role);
  const tracks = useTrackDetails(trackSlugs);
  const quizzes = useQuizzes();
  const problems = useProblems();
  const queries = [...tracks, quizzes, problems];

  const failed = queries.find((query) => query.isError);
  if (failed) return <PageError error={failed.error} onRetry={() => queries.filter((query) => query.isError).forEach((query) => query.refetch())} />;
  if (queries.some((query) => query.isPending)) return <PageLoading />;

  const trackBySlug = new Map(tracks.map((query) => [query.data!.slug, query.data!]));
  const lessonByKey = new Map<string, LessonSummary>();
  for (const track of trackBySlug.values())
    for (const lesson of track.modules.flatMap((module) => module.lessons)) lessonByKey.set(lessonKey(track.slug, lesson.slug), lesson);
  const quizBySlug = new Map(quizzes.data!.map((quiz) => [quiz.slug, quiz]));

  const lessons = roleLessons(role);
  const completed = lessons.filter(({ track, lesson }) => lessonByKey.get(lessonKey(track, lesson))?.completed).length;
  const next = lessons.find(({ track, lesson }) => !lessonByKey.get(lessonKey(track, lesson))?.completed) ?? lessons[0];
  const quizCount = new Set(role.stages.flatMap((stage) => stage.items).flatMap((item) => (item.kind === 'quiz' ? [item.quiz] : []))).size;

  return (
    <div className="container-page py-10">
      <title>{`${text.title} — Zirve`}</title>

      <nav aria-label={t.breadcrumb} className="flex items-center gap-1 text-sm text-muted">
        <Link to="/roles" className="hover:text-fg">
          {t.roles}
        </Link>
        <ChevronRight className="size-3.5" aria-hidden />
        <span className="text-fg">{text.title}</span>
      </nav>

      <header className="mt-6 flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex gap-5">
          <TrackIcon icon={role.icon} accent={role.accent} size="lg" />
          <div>
            <h1 className="text-3xl font-bold tracking-tight">{text.title}</h1>
            <p className="mt-2 max-w-2xl text-muted text-pretty">{text.description}</p>
            <p className="mt-1 max-w-2xl text-sm text-subtle">{text.audience}</p>
            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">
              <span>{t.stages(role.stages.length)}</span>
              <span>{t.lessons(lessons.length)}</span>
              {quizCount > 0 && <span>{t.quizzes(quizCount)}</span>}
            </div>
          </div>
        </div>

        <Card className="w-full shrink-0 p-5 lg:w-72">
          {signedIn ? (
            <>
              <div className="flex items-baseline justify-between">
                <span className="text-sm text-muted">{t.progress}</span>
                <span className="text-sm font-medium tabular-nums">
                  {completed} / {lessons.length}
                </span>
              </div>
              <ProgressBar
                value={percent(completed, lessons.length)}
                className="mt-2"
                barClassName={accentBarClass(role.accent)}
                label={t.progressLabel(text.title)}
              />
              <p className="mt-2 text-xs text-subtle">{t.progressHint}</p>
            </>
          ) : (
            <p className="text-sm text-muted">{isStaticSite ? t.staticHint : t.signInHint}</p>
          )}
          {next && (
            <ButtonLink to={`/tracks/${next.track}/${next.lesson}`} className="mt-4 w-full">
              {!signedIn || completed === 0 ? t.start : completed === lessons.length ? t.review : t.resume}
            </ButtonLink>
          )}
        </Card>
      </header>

      <ol className="mt-10 space-y-10">
        {role.stages.map((stage, index) => {
          const stageText = stage.text[locale];
          return (
            <li key={stage.key} aria-labelledby={`stage-${stage.key}`}>
              <p className="font-mono text-xs font-semibold text-primary-text">{t.stage(index + 1)}</p>
              <h2 id={`stage-${stage.key}`} className="mt-1 text-lg font-semibold">
                {stageText.title}
              </h2>
              <p className="mt-1 text-sm text-muted">{stageText.description}</p>

              <ul className="mt-4 divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
                {stage.items.map((item) => (
                  <li key={roleItemPath(item)}>
                    <RoleItemRow
                      item={item}
                      signedIn={signedIn}
                      lesson={item.kind === 'lesson' ? lessonByKey.get(lessonKey(item.track, item.lesson)) : undefined}
                      quiz={item.kind === 'quiz' ? quizBySlug.get(item.quiz) : undefined}
                      track={item.kind === 'track' ? trackBySlug.get(item.track) : undefined}
                      problems={item.kind === 'problems' ? matchingProblems(item, problems.data!) : undefined}
                    />
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function RoleItemRow({
  item,
  signedIn,
  lesson,
  quiz,
  track,
  problems,
}: {
  item: RoleItem;
  signedIn: boolean;
  lesson?: LessonSummary;
  quiz?: QuizSummary;
  track?: TrackDetail;
  problems?: ProblemListItem[];
}) {
  const t = useMessages(messages);
  const Icon = kindIcons[item.kind];

  let title: string;
  let detail: string | undefined;
  switch (item.kind) {
    case 'lesson':
      title = lesson?.title ?? item.lesson;
      detail = lesson?.summary;
      break;
    case 'quiz':
      title = quiz?.title ?? item.quiz;
      detail = quiz && [t.questions(quiz.questionCount), quiz.bestScore !== undefined ? t.bestScore(quiz.bestScore) : undefined].filter(Boolean).join(' · ');
      break;
    case 'track':
      title = track?.title ?? item.track;
      detail = track && t.trackLessons(track.modules.flatMap((module) => module.lessons).length);
      break;
    case 'problems': {
      const difficulty = item.difficulties?.map(difficultyLabel).join(', ');
      title = t.problemSet(item.tags.map(tagLabel).join(', '), difficulty);
      const solved = signedIn ? problems?.filter((problem) => problem.status === 'solved').length : undefined;
      detail = t.problemCount(problems?.length ?? 0, solved);
      break;
    }
  }

  const done = item.kind === 'lesson' && signedIn && lesson?.completed;

  return (
    <Link to={roleItemPath(item)} className="group flex items-start gap-4 px-4 py-4 transition-colors hover:bg-surface-2 sm:px-5">
      {item.kind === 'lesson' && signedIn ? (
        done ? (
          <CircleCheck className="mt-0.5 size-5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-label={t.completed} />
        ) : (
          <Circle className="mt-0.5 size-5 shrink-0 text-border-strong" aria-label={t.notCompleted} />
        )
      ) : (
        <Icon className="mt-0.5 size-5 shrink-0 text-subtle" aria-hidden />
      )}
      <div className="min-w-0 flex-1">
        <p className="font-medium group-hover:text-primary-text">{title}</p>
        {detail && <p className="mt-0.5 line-clamp-2 text-sm text-muted">{detail}</p>}
      </div>
      <span className="hidden shrink-0 text-xs text-subtle sm:inline">{t.kind[item.kind]}</span>
    </Link>
  );
}
