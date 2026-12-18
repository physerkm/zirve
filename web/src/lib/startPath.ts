/**
 * Ana sayfadaki "Buradan başlayın" yolu: siteye yeni gelen birine, 16 yol arasında seçim yaptırmak yerine önerilen
 * ilk dört adım. Her adım gerçek bir derse ya da probleme gider; bağlantıların içerikte var olduğu
 * web/tests/start-path.content.test.ts ile denetlenir.
 */
export type StartStep =
  | { kind: 'lesson'; key: StartStepKey; track: string; lesson: string }
  | { kind: 'problem'; key: StartStepKey; problem: string };

export type StartStepKey = 'process' | 'plan' | 'complexity' | 'firstProblem';

export const startPath: readonly StartStep[] = [
  { kind: 'lesson', key: 'process', track: 'mulakat', lesson: 'mulakat-sureci' },
  { kind: 'lesson', key: 'plan', track: 'mulakat', lesson: 'calisma-plani' },
  { kind: 'lesson', key: 'complexity', track: 'algoritmalar', lesson: 'karmasiklik-analizi' },
  { kind: 'problem', key: 'firstProblem', problem: 'iki-sayinin-toplami' },
];

export const startStepPath = (step: StartStep): string =>
  step.kind === 'lesson' ? `/tracks/${step.track}/${step.lesson}` : `/problems/${step.problem}`;
