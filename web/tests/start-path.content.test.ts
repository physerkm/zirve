// @vitest-environment node
import { existsSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { startPath } from '../src/lib/startPath';

const content = new URL('../../content/', import.meta.url);

/** content/lessons/{yol}/{bölüm}/NN-slug.md içinde dersi arar; bulursa yolunu (content'e göre) döndürür. */
function findLesson(root: URL, track: string, lesson: string): string | undefined {
  const trackDirectory = new URL(`${track}/`, root);
  if (!existsSync(trackDirectory)) return undefined;
  for (const module of readdirSync(trackDirectory)) {
    const file = readdirSync(new URL(`${module}/`, trackDirectory)).find((name) => name.replace(/^\d+-/, '') === `${lesson}.md`);
    if (file) return `${module}/${file}`;
  }
  return undefined;
}

describe('ana sayfadaki "Buradan başlayın" yolu', () => {
  it.each(startPath.map((step) => [step.key, step] as const))('%s adımı var olan içeriğe gider', (_, step) => {
    if (step.kind === 'lesson') {
      const turkish = findLesson(new URL('lessons/', content), step.track, step.lesson);
      expect(turkish, `${step.track}/${step.lesson} dersi yok`).toBeDefined();
      expect(existsSync(new URL(`en/lessons/${step.track}/${turkish}`, content)), 'İngilizce çevirisi yok').toBe(true);
    } else {
      const problem = readdirSync(new URL('problems/', content)).find((name) => name.replace(/^\d+-/, '') === `${step.problem}.md`);
      expect(problem, `${step.problem} problemi yok`).toBeDefined();
    }
  });
});
