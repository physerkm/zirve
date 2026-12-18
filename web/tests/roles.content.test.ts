// @vitest-environment node
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { roles, type RoleItem } from '../src/lib/roles';

const content = new URL('../../content/', import.meta.url);
const stripNumber = (name: string) => name.replace(/^\d+-/, '');

/** content/lessons/{yol}/{bölüm}/NN-slug.md içinde dersi arar; bulursa yolunu (yol klasörüne göre) döndürür. */
function findLesson(root: URL, track: string, lesson: string): string | undefined {
  const trackDirectory = new URL(`${track}/`, root);
  if (!existsSync(trackDirectory)) return undefined;
  for (const module of readdirSync(trackDirectory)) {
    const file = readdirSync(new URL(`${module}/`, trackDirectory)).find((name) => stripNumber(name) === `${lesson}.md`);
    if (file) return `${module}/${file}`;
  }
  return undefined;
}

const quizzes = new Set(
  readdirSync(new URL('quizzes/', content)).flatMap((track) =>
    readdirSync(new URL(`quizzes/${track}/`, content)).map((file) => stripNumber(file).replace(/\.yaml$/, '')),
  ),
);

/** Her problemin zorluğu ve etiketleri, Markdown ön bilgisinden. */
const problems = readdirSync(new URL('problems/', content)).map((file) => {
  const text = readFileSync(new URL(`problems/${file}`, content), 'utf8');
  const difficulty = /^difficulty:\s*(\w+)/m.exec(text)?.[1];
  const tags = (/^tags:\s*\[(.*)\]/m.exec(text)?.[1] ?? '').split(',').map((tag) => tag.trim()).filter(Boolean);
  return { difficulty, tags };
});

const describeItem = (item: RoleItem) =>
  item.kind === 'lesson' ? `${item.track}/${item.lesson}` : item.kind === 'quiz' ? `test ${item.quiz}` : item.kind === 'track' ? `yol ${item.track}` : `problemler ${item.tags.join(',')}`;

describe('rol yolları', () => {
  it('rol adresleri ve her roldeki aşama anahtarları tekil', () => {
    expect(new Set(roles.map((role) => role.slug)).size).toBe(roles.length);
    for (const role of roles) expect(new Set(role.stages.map((stage) => stage.key)).size, role.slug).toBe(role.stages.length);
  });

  it('bir aşamada aynı öğe iki kez geçmiyor', () => {
    for (const role of roles)
      for (const stage of role.stages) {
        const items = stage.items.map(describeItem);
        expect(new Set(items).size, `${role.slug} › ${stage.key}`).toBe(items.length);
      }
  });

  const items = roles.flatMap((role) => role.stages.flatMap((stage) => stage.items.map((item) => [`${role.slug} › ${stage.key} › ${describeItem(item)}`, item] as const)));

  it.each(items)('%s var olan içeriğe gidiyor', (_, item) => {
    switch (item.kind) {
      case 'lesson': {
        const turkish = findLesson(new URL('lessons/', content), item.track, item.lesson);
        expect(turkish, 'ders yok').toBeDefined();
        expect(existsSync(new URL(`en/lessons/${item.track}/${turkish}`, content)), 'İngilizce çevirisi yok').toBe(true);
        break;
      }
      case 'quiz':
        expect(quizzes.has(item.quiz), 'test yok').toBe(true);
        break;
      case 'track':
        expect(existsSync(new URL(`lessons/${item.track}/`, content)), 'yol yok').toBe(true);
        break;
      case 'problems': {
        const matching = problems.filter(
          (problem) =>
            problem.tags.some((tag) => item.tags.includes(tag)) &&
            (!item.difficulties?.length || item.difficulties.includes(problem.difficulty as never)),
        );
        for (const tag of item.tags) expect(problems.some((problem) => problem.tags.includes(tag)), `"${tag}" etiketli problem yok`).toBe(true);
        expect(matching.length, 'süzgece uyan problem yok').toBeGreaterThan(0);
        break;
      }
    }
  });
});
