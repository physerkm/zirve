import type { Locale } from '@/i18n/locale';
import { currentMessages, defineMessages } from '@/i18n/messages';
import { ApiError } from './api';
import type { QuizAttemptResult, SearchResults } from './types';

/**
 * Okuma sürümü (ör. zirve.web.app): sunucusuz, statik bir derleme. API yanıtları derleme sırasında gerçek API'den
 * `/data/{dil}/…json` dosyalarına dökülür (scripts/export-static.mjs); istemci bunları okur. Testler tarayıcıda
 * puanlanır. JavaScript/TypeScript kodu, C# ders alıştırmaları ve deneme alanı (C# için WebAssembly,
 * src/Zirve.BrowserRunner) da tarayıcıda çalışır; hesap, ilerleme, C# problem çözümleri ve Dart yoktur.
 *
 * `VITE_STATIC_SITE=true` ile derlenir; normal derlemede bu modül hiçbir isteği değiştirmez.
 */
export const isStaticSite = import.meta.env.VITE_STATIC_SITE === 'true';

const messages = defineMessages({
  tr: { unavailable: 'Bu özellik okuma sürümünde yok. Hesap açmak, ilerlemenizi kaydetmek ve C# problem çözümlerini çalıştırmak için tam sürümü kullanın.' },
  en: { unavailable: 'This feature is not available in the reading version. Use the full version to create an account, save your progress and run C# problem solutions.' },
});

interface SearchEntry {
  type: 'lesson' | 'problem' | 'quiz';
  slug: string;
  title: string;
  text: string;
  trackSlug?: string;
  trackTitle?: string;
  summary?: string;
  number?: number;
  difficulty?: string;
}

interface QuizAnswers {
  questions: { id: number; correctOptionIds: number[]; explanation: string }[];
}

const MaxSearchResults = 8;

async function loadJson<T>(path: string): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, { headers: { Accept: 'application/json' } });
  } catch {
    throw new ApiError(0, currentMessages(messages).unavailable);
  }

  // Bilinmeyen yollar barındırmada index.html'e düşer; JSON olmayan yanıt "bulunamadı" demektir.
  const isJson = response.headers.get('content-type')?.includes('json') ?? false;
  if (!response.ok || !isJson) {
    throw new ApiError(404, response.statusText || 'Not Found');
  }

  return (await response.json()) as T;
}

const dataPath = (locale: Locale, path: string) => `/data/${locale}${path}.json`;

async function search(locale: Locale, query: string): Promise<SearchResults> {
  const needle = query.trim().toLocaleLowerCase(locale);
  if (needle.length < 2) return { lessons: [], problems: [], quizzes: [] };

  const index = await loadJson<SearchEntry[]>(dataPath(locale, '/search'));
  const matches = (type: SearchEntry['type']) =>
    index
      .filter((entry) => entry.type === type && entry.text.includes(needle))
      // Başlıkta geçenler önce, sunucudaki aramayla aynı.
      .sort((a, b) => Number(b.title.toLocaleLowerCase(locale).includes(needle)) - Number(a.title.toLocaleLowerCase(locale).includes(needle)))
      .slice(0, MaxSearchResults);

  return {
    lessons: matches('lesson').map((entry) => ({
      trackSlug: entry.trackSlug!,
      trackTitle: entry.trackTitle!,
      slug: entry.slug,
      title: entry.title,
      summary: entry.summary ?? '',
    })),
    problems: matches('problem').map((entry) => ({
      slug: entry.slug,
      number: entry.number!,
      title: entry.title,
      difficulty: entry.difficulty as SearchResults['problems'][number]['difficulty'],
    })),
    quizzes: matches('quiz').map((entry) => ({ slug: entry.slug, title: entry.title, trackTitle: entry.trackTitle! })),
  } as SearchResults;
}

/** Testi tarayıcıda puanlar; kurallar sunucudakiyle aynıdır (seçilenler doğru şıklarla birebir aynı olmalı). */
async function gradeQuiz(locale: Locale, slug: string, body: unknown): Promise<QuizAttemptResult> {
  const answers = await loadJson<QuizAnswers>(dataPath(locale, `/quizzes/${slug}.answers`));
  const selected = ((body as { answers?: Record<string, number[]> })?.answers ?? {}) as Record<string, number[]>;

  const questions = answers.questions.map((question) => {
    const chosen = [...new Set(selected[question.id] ?? [])].sort((a, b) => a - b);
    const correct = chosen.length === question.correctOptionIds.length && chosen.every((id) => question.correctOptionIds.includes(id));
    return {
      id: question.id,
      correct,
      correctOptionIds: question.correctOptionIds,
      selectedOptionIds: chosen,
      explanation: question.explanation,
    };
  });

  const correctCount = questions.filter((question) => question.correct).length;
  const total = questions.length;

  return {
    correctCount,
    totalCount: total,
    // Yarım yukarı yuvarlama: sunucudaki puanla aynı.
    scorePercent: total === 0 ? 0 : Math.floor((correctCount * 200 + total) / (2 * total)),
    saved: false,
    questions,
  } as QuizAttemptResult;
}

/** API isteğini statik dosyalardan karşılar. */
export async function staticRequest<T>(method: string, path: string, body: unknown, locale: Locale): Promise<T> {
  const [route, queryString = ''] = path.split('?');

  if (method === 'GET') {
    if (route === '/auth/session') return { csrfToken: '' } as T;
    if (route === '/search') return (await search(locale, new URLSearchParams(queryString).get('q') ?? '')) as T;
    return loadJson<T>(dataPath(locale, route));
  }

  const quizAttempt = /^\/quizzes\/([a-z0-9-]+)\/attempts$/.exec(route);
  if (method === 'POST' && quizAttempt) return (await gradeQuiz(locale, quizAttempt[1], body)) as T;

  throw new ApiError(0, currentMessages(messages).unavailable);
}
