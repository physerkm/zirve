import { ArrowRight, BookOpen, CircleCheck, Code2, ListChecks, SquareTerminal, Target } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { RoleCard } from '@/components/RoleCard';
import { TrackIcon } from '@/components/TrackIcon';
import { ButtonLink, Card, ErrorNotice } from '@/components/ui';
import { defineMessages, useMessages } from '@/i18n/messages';
import { useProblems, useQuizzes, useTracks, useUser } from '@/lib/queries';
import { isStaticSite } from '@/lib/staticSite';
import { roles } from '@/lib/roles';
import { startPath, startStepPath } from '@/lib/startPath';
import { useTrackGroups } from '@/lib/trackCategories';

const messages = defineMessages({
  tr: {
    pageTitle: 'Zirve — Yazılım Mühendisliği Mülakat Hazırlığı',
    hero: {
      badge: 'Google, Meta, Amazon, Microsoft, Apple ve benzeri şirketler için',
      titleBefore: 'Yazılım mühendisliği mülakatlarına ',
      titleHighlight: 'uçtan uca',
      titleAfter: ' hazırlanın.',
      lead: 'Algoritmalar, sistem tasarımı, C#, .NET, JavaScript, TypeScript, React, HTML/CSS ve Flutter. Konuyu öğrenin, testle sınayın, gerçek kod yazarak pekiştirin.',
      staticLead:
        'Algoritmalar, sistem tasarımı, C#, .NET, JavaScript, TypeScript, React, HTML/CSS ve Flutter. Konuyu öğrenin, testle sınayın, JavaScript ya da TypeScript ile problem çözün; kodunuz tarayıcınızda çalışır.',
      continue: 'Kaldığım yerden devam et',
      start: 'Buradan başla',
      browseProblems: 'Problemlere göz at',
    },
    stats: {
      tracks: 'Öğrenme yolu',
      lessons: 'Ders',
      problems: 'Kodlama problemi',
      questions: 'Test sorusu',
    },
    tracks: {
      heading: 'Öğrenme yolları',
      description: 'Her yol, temelden ileri konulara doğru sıralanmış derslerden oluşur.',
      viewAll: 'Tüm yolları gör',
      lessons: (n: number) => `${n} ders`,
    },
    featuresHeading: 'Okumak yetmez; yaparak öğrenirsiniz',
    features: {
      lessons: {
        title: 'Mülakat odaklı konu anlatımları',
        text: 'Her ders, mülakatta sorulan "neden" ve "nasıl" sorularına odaklanır: kavram, örnek kod, sık yapılan hatalar ve özet.',
      },
      coding: {
        title: 'Tarayıcıda gerçek kodlama pratiği',
        text: 'Problemleri C#, JavaScript ya da TypeScript ile çözün. Kodunuz yalıtılmış bir ortamda derlenir ve gizli testlerle değerlendirilir.',
      },
      quizzes: {
        title: 'Açıklamalı testler',
        text: 'Her sorunun yanıtıyla birlikte neden doğru olduğu da anlatılır. Yanlışlarınız en hızlı öğrendiğiniz yerdir.',
      },
      playground: {
        title: 'Deneme alanı',
        text: 'Derslerdeki kod örneklerini tek tıkla açın, değiştirin ve çalıştırın. Bir dil özelliğini anlamanın en kısa yolu denemektir.',
      },
      browserCoding: {
        title: 'Tarayıcıda kodlama pratiği',
        text: 'Problemleri JavaScript ya da TypeScript ile çözün; kodunuz tarayıcınızda bütün testlerle değerlendirilir. Takılırsanız ipuçlarına, en son adım adım çözüme bakın.',
      },
    },
    start: {
      heading: 'Buradan başlayın',
      description: 'Nereden başlayacağınızı bilmiyorsanız bu dört adımı sırayla izleyin. Ardından aşağıdan hazırlandığınız rolü seçin.',
      lesson: 'Ders',
      problem: 'Problem',
      steps: {
        process: { title: 'Süreci tanıyın', text: 'Mülakatın aşamaları ve her aşamada neyin ölçüldüğü.' },
        plan: { title: 'Planınızı yapın', text: 'Hangi konuya ne kadar zaman ayıracağınızı gösteren 12 haftalık takvim.' },
        complexity: { title: 'Algoritmalara başlayın', text: 'Her kodlama sorusunda sorulan Big-O analizini öğrenin.' },
        firstProblem: { title: 'İlk probleminizi çözün', text: '"İki Sayının Toplamı" problemini çözün; kodunuz tarayıcıda çalışır.' },
      },
    },
    roles: {
      heading: 'Hangi role hazırlanıyorsunuz?',
      description: 'Rolünüzü seçin; o işin mülakatlarında sorulan dersler, testler ve problemler aşama aşama sıralansın.',
      viewAll: 'Bütün roller',
    },
    signup: {
      title: 'Ücretsiz hesap oluşturun',
      text: 'Dersleri (C# alıştırmaları dahil) ve JavaScript/TypeScript problemlerini hesap açmadan kullanabilirsiniz. İlerlemenizi kaydetmek ve C# problemleri çözmek için hesap gerekir.',
      button: 'Kayıt ol',
    },
  },
  en: {
    pageTitle: 'Zirve — Software Engineering Interview Prep',
    hero: {
      badge: 'For Google, Meta, Amazon, Microsoft, Apple and similar companies',
      titleBefore: 'Prepare for software engineering interviews ',
      titleHighlight: 'end to end',
      titleAfter: '.',
      lead: 'Algorithms, system design, C#, .NET, JavaScript, TypeScript, React, HTML/CSS and Flutter. Learn the topic, test yourself with quizzes, and reinforce it by writing real code.',
      staticLead:
        'Algorithms, system design, C#, .NET, JavaScript, TypeScript, React, HTML/CSS and Flutter. Learn the topic, test yourself with quizzes, and solve problems in JavaScript or TypeScript; your code runs in your browser.',
      continue: 'Continue where I left off',
      start: 'Start here',
      browseProblems: 'Browse problems',
    },
    stats: {
      tracks: 'Learning tracks',
      lessons: 'Lessons',
      problems: 'Coding problems',
      questions: 'Quiz questions',
    },
    tracks: {
      heading: 'Learning tracks',
      description: 'Each track is made up of lessons ordered from the fundamentals to advanced topics.',
      viewAll: 'View all tracks',
      lessons: (n: number) => (n === 1 ? '1 lesson' : `${n} lessons`),
    },
    featuresHeading: "Reading isn't enough; you learn by doing",
    features: {
      lessons: {
        title: 'Interview-focused lessons',
        text: 'Every lesson focuses on the "why" and "how" questions interviewers ask: the concept, sample code, common mistakes and a summary.',
      },
      coding: {
        title: 'Real coding practice in your browser',
        text: 'Solve problems in C#, JavaScript or TypeScript. Your code is compiled in an isolated environment and checked against hidden tests.',
      },
      quizzes: {
        title: 'Quizzes with explanations',
        text: 'Every answer comes with an explanation of why it is correct. Your mistakes are where you learn the fastest.',
      },
      playground: {
        title: 'Playground',
        text: 'Open the code samples from lessons in one click, change them and run them. Trying things out is the fastest way to understand a language feature.',
      },
      browserCoding: {
        title: 'Coding practice in your browser',
        text: 'Solve problems in JavaScript or TypeScript; your code is checked against every test right in your browser. If you get stuck, check the hints, and the step-by-step solution last.',
      },
    },
    start: {
      heading: 'Start here',
      description: "If you don't know where to begin, follow these four steps in order. Then choose the role you are preparing for below.",
      lesson: 'Lesson',
      problem: 'Problem',
      steps: {
        process: { title: 'Know the process', text: 'The stages of the interview and what each one measures.' },
        plan: { title: 'Make your plan', text: 'A 12-week schedule showing how much time to give each topic.' },
        complexity: { title: 'Start with algorithms', text: 'Learn the Big-O analysis every coding question asks for.' },
        firstProblem: { title: 'Solve your first problem', text: 'Solve "Two Sum"; your code runs in the browser.' },
      },
    },
    roles: {
      heading: 'Which role are you preparing for?',
      description: 'Choose your role, and the lessons, quizzes and problems asked in that job\'s interviews are laid out stage by stage.',
      viewAll: 'All roles',
    },
    signup: {
      title: 'Create a free account',
      text: 'You can use the lessons (C# exercises included) and the JavaScript/TypeScript problems without an account. You need one to save your progress and to solve C# problems.',
      button: 'Sign up',
    },
  },
});

function Stat({ value, label }: { value: ReactNode; label: string }) {
  return (
    <div>
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="mt-1 text-3xl font-bold tracking-tight tabular-nums">{value}</dd>
    </div>
  );
}

// Okuma sürümünde sunucu yoktur; problemler yalnızca JavaScript/TypeScript ile, deneme alanındaki kod da tarayıcıda çalışır.
const features = isStaticSite
  ? ([
      { icon: BookOpen, key: 'lessons' },
      { icon: Code2, key: 'browserCoding' },
      { icon: ListChecks, key: 'quizzes' },
      { icon: SquareTerminal, key: 'playground' },
    ] as const)
  : ([
      { icon: BookOpen, key: 'lessons' },
      { icon: Code2, key: 'coding' },
      { icon: ListChecks, key: 'quizzes' },
      { icon: SquareTerminal, key: 'playground' },
    ] as const);

export default function HomePage() {
  const t = useMessages(messages);
  const tracks = useTracks();
  const problems = useProblems();
  const quizzes = useQuizzes();
  const { user } = useUser();
  const groups = useTrackGroups(tracks.data);

  const lessonCount = tracks.data?.reduce((total, track) => total + track.lessonCount, 0);
  const questionCount = quizzes.data?.reduce((total, quiz) => total + quiz.questionCount, 0);
  // Giriş yapan kullanıcı paneline (kaldığı yere), yeni gelen "Buradan başlayın" yolunun ilk adımına gider.
  const signedIn = !isStaticSite && Boolean(user);

  return (
    <>
      <title>{t.pageTitle}</title>

      {/* ---------------------------------------------------------- kahraman bölümü */}
      <section className="relative overflow-hidden border-b border-border">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(60rem_30rem_at_50%_-10%,color-mix(in_oklab,var(--primary)_18%,transparent),transparent)]"
        />
        <div className="container-page relative flex flex-col items-center py-16 text-center sm:py-24">
          <p className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1 text-xs font-medium text-muted">
            <Target className="size-3.5 shrink-0 text-primary-text" aria-hidden />
            {t.hero.badge}
          </p>

          <h1 className="mt-6 max-w-3xl text-4xl font-bold tracking-tight text-balance sm:text-6xl">
            {t.hero.titleBefore}
            <span className="text-primary-text">{t.hero.titleHighlight}</span>
            {t.hero.titleAfter}
          </h1>

          <p className="mt-6 max-w-2xl text-lg text-muted text-pretty">{isStaticSite ? t.hero.staticLead : t.hero.lead}</p>

          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <ButtonLink to={signedIn ? '/dashboard' : startStepPath(startPath[0])} size="lg">
              {signedIn ? t.hero.continue : t.hero.start}
              <ArrowRight className="size-4" aria-hidden />
            </ButtonLink>
            <ButtonLink to="/problems" variant="secondary" size="lg">
              {t.hero.browseProblems}
            </ButtonLink>
          </div>

          <dl className="mt-14 grid w-full max-w-2xl grid-cols-2 gap-8 sm:grid-cols-4">
            <Stat value={tracks.data?.length ?? '—'} label={t.stats.tracks} />
            <Stat value={lessonCount ?? '—'} label={t.stats.lessons} />
            <Stat value={problems.data?.length ?? '—'} label={t.stats.problems} />
            <Stat value={questionCount ?? '—'} label={t.stats.questions} />
          </dl>
        </div>
      </section>

      {/* ---------------------------------------------------------- buradan başlayın: önerilen ilk dört adım */}
      <section id="buradan-basla" className="container-page scroll-mt-20 pt-16" aria-labelledby="start-heading">
        <h2 id="start-heading" className="text-2xl font-bold tracking-tight">
          {t.start.heading}
        </h2>
        <p className="mt-1 text-muted">{t.start.description}</p>
        <ol className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {startPath.map((step, index) => (
            <li key={step.key}>
              <Link
                to={startStepPath(step)}
                className="group flex h-full flex-col rounded-xl border border-border bg-surface p-5 transition-colors hover:border-primary/50 hover:bg-surface-2"
              >
                <span className="flex items-center justify-between text-xs text-muted">
                  <span className="font-mono text-sm font-semibold text-primary-text">{String(index + 1).padStart(2, '0')}</span>
                  <span className="inline-flex items-center gap-1">
                    {step.kind === 'lesson' ? <BookOpen className="size-3.5" aria-hidden /> : <Code2 className="size-3.5" aria-hidden />}
                    {step.kind === 'lesson' ? t.start.lesson : t.start.problem}
                  </span>
                </span>
                <span className="mt-3 font-semibold group-hover:text-primary-text">{t.start.steps[step.key].title}</span>
                <span className="mt-1.5 flex-1 text-sm text-muted">{t.start.steps[step.key].text}</span>
                <ArrowRight className="mt-4 size-4 text-subtle transition-transform group-hover:translate-x-0.5" aria-hidden />
              </Link>
            </li>
          ))}
        </ol>
      </section>

      {/* ---------------------------------------------------------- roller: işe göre sıralanmış yollar */}
      <section id="roller" className="container-page scroll-mt-20 pt-16" aria-labelledby="roles-heading">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 id="roles-heading" className="text-2xl font-bold tracking-tight">
              {t.roles.heading}
            </h2>
            <p className="mt-1 text-muted">{t.roles.description}</p>
          </div>
          <ButtonLink to="/roles" variant="ghost" size="sm" className="hidden sm:inline-flex">
            {t.roles.viewAll}
            <ArrowRight className="size-4" aria-hidden />
          </ButtonLink>
        </div>
        <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {roles.map((role) => (
            <li key={role.slug}>
              <RoleCard role={role} />
            </li>
          ))}
        </ul>
      </section>

      {/* ---------------------------------------------------------- yollar: kategorilere göre kısa özet */}
      <section className="container-page py-16" aria-labelledby="tracks-heading">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 id="tracks-heading" className="text-2xl font-bold tracking-tight">
              {t.tracks.heading}
            </h2>
            <p className="mt-1 text-muted">{t.tracks.description}</p>
          </div>
          <ButtonLink to="/tracks" variant="ghost" size="sm" className="hidden sm:inline-flex">
            {t.tracks.viewAll}
            <ArrowRight className="size-4" aria-hidden />
          </ButtonLink>
        </div>

        {tracks.isError && <ErrorNotice error={tracks.error} onRetry={() => tracks.refetch()} className="mt-6" />}

        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {tracks.isPending
            ? Array.from({ length: 4 }, (_, index) => <div key={index} className="h-64 animate-pulse rounded-xl bg-surface-2" />)
            : groups.map((group) => (
                <Card key={group.key} className="p-5">
                  <h3 className="font-semibold">
                    <Link to={`/tracks#${group.key}`} className="hover:text-primary-text">
                      {group.title}
                    </Link>
                  </h3>
                  <ul className="mt-4 space-y-1">
                    {group.tracks.map((track) => (
                      <li key={track.slug}>
                        <Link
                          to={`/tracks/${track.slug}`}
                          className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-1.5 transition-colors hover:bg-surface-2"
                        >
                          <TrackIcon icon={track.icon} accent={track.accent} size="sm" />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium">{track.title}</span>
                            <span className="block text-xs text-muted">{t.tracks.lessons(track.lessonCount)}</span>
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </Card>
              ))}
        </div>

        <ButtonLink to="/tracks" variant="secondary" className="mt-6 w-full sm:hidden">
          {t.tracks.viewAll}
          <ArrowRight className="size-4" aria-hidden />
        </ButtonLink>
      </section>

      {/* ---------------------------------------------------------- özellikler */}
      <section className="border-y border-border bg-surface/50" aria-labelledby="features-heading">
        <div className="container-page py-16">
          <h2 id="features-heading" className="text-2xl font-bold tracking-tight">
            {t.featuresHeading}
          </h2>
          <div className="mt-8 grid gap-4 sm:grid-cols-2">
            {features.map(({ icon: Icon, key }) => (
              <Card key={key} className="p-6">
                <span className="inline-flex size-10 items-center justify-center rounded-lg bg-primary-soft text-primary-text">
                  <Icon className="size-5" aria-hidden />
                </span>
                <h3 className="mt-4 font-semibold">{t.features[key].title}</h3>
                <p className="mt-1.5 text-sm text-muted">{t.features[key].text}</p>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* ---------------------------------------------------------- kayıt çağrısı */}
      {!user && !isStaticSite && (
        <section className="container-page py-16">
          <Card className="flex flex-col items-start gap-4 p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
            <div>
              <h3 className="flex items-center gap-2 text-lg font-semibold">
                <CircleCheck className="size-5 text-emerald-600 dark:text-emerald-400" aria-hidden />
                {t.signup.title}
              </h3>
              <p className="mt-1 text-sm text-muted">{t.signup.text}</p>
            </div>
            <ButtonLink to="/register" className="shrink-0">
              {t.signup.button}
            </ButtonLink>
          </Card>
        </section>
      )}
    </>
  );
}
