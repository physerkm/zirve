import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from './api';
import { staticRequest } from './staticSite';
import type { QuizAttemptResult, SearchResults } from './types';

const files: Record<string, unknown> = {
  '/data/tr/quizzes/ornek.answers.json': {
    questions: [
      { id: 1, correctOptionIds: [11], explanation: 'Bir' },
      { id: 2, correctOptionIds: [21, 23], explanation: 'İki' },
      { id: 3, correctOptionIds: [31], explanation: 'Üç' },
    ],
  },
  '/data/tr/search.json': [
    { type: 'lesson', slug: 'ikili-arama', trackSlug: 'algoritmalar', trackTitle: 'Algoritmalar', title: 'İkili Arama', summary: 'Yarıya bölerek arama', text: 'i̇kili arama yarıya bölerek arama' },
    { type: 'problem', slug: 'iki-sayinin-toplami', number: 1, title: 'İki Sayının Toplamı', difficulty: 'easy', text: '1 iki sayının toplamı' },
  ],
};

describe('okuma sürümü (statik veri)', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn((path: string) =>
      Promise.resolve(path in files
        ? new Response(JSON.stringify(files[path]), { headers: { 'content-type': 'application/json' } })
        // Barındırma bilinmeyen yolları index.html'e düşürür: JSON olmayan yanıt "bulunamadı" sayılmalı.
        : new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } }))));
  });

  afterEach(() => vi.unstubAllGlobals());

  it('testi sunucuyla aynı kurallarla puanlar (birebir eşleşme, yarım yukarı yuvarlama)', async () => {
    const result = await staticRequest<QuizAttemptResult>('POST', '/quizzes/ornek/attempts', { answers: { 1: [11], 2: [21], 3: [31, 31] } }, 'tr');

    expect(result.questions.map((question) => question.correct)).toEqual([true, false, true]);
    expect(result.correctCount).toBe(2);
    expect(result.scorePercent).toBe(67);
    expect(result.saved).toBe(false);
    expect(result.questions[1].explanation).toBe('İki');
  });

  it('arama dizininde başlık ve özette arar', async () => {
    const result = await staticRequest<SearchResults>('GET', '/search?q=arama', undefined, 'tr');

    expect(result.lessons.map((hit) => hit.slug)).toEqual(['ikili-arama']);
    expect(result.problems).toHaveLength(0);
  });

  it('olmayan veri 404, desteklenmeyen işlem açıklayıcı bir hata verir', async () => {
    await expect(staticRequest('GET', '/tracks/olmayan', undefined, 'tr')).rejects.toMatchObject({ status: 404 });
    await expect(staticRequest('POST', '/problems/x/run', {}, 'tr')).rejects.toBeInstanceOf(ApiError);
  });
});
