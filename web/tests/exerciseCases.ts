import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { parse } from 'yaml';
import type { ExerciseCheck, ExerciseLanguage } from '@/lib/types';

/**
 * Depodaki alıştırma dosyalarını (Türkçe ve İngilizce) okur. İngilizce dosya yalnızca metin ve isteğe bağlı
 * kod taşır; denetimler ve hazırlık kodu Türkçe dosyadan gelir. Biçim doğrulaması sunucudaki ContentLoader'dadır.
 */

export const contentRoot = join(import.meta.dirname, '../../content');

interface CheckYaml {
  name: string;
  test?: string;
  output?: string;
  pattern?: string;
  result?: string;
  fails?: string;
}

export interface ExerciseCase {
  label: string;
  language: ExerciseLanguage;
  starter: string;
  solution: string;
  setup: string | null;
  checks: ExerciseCheck[];
}

interface ExerciseYaml {
  title: string;
  type?: 'code' | 'choice';
  language?: ExerciseLanguage;
  starter?: string;
  solution: string;
  setup?: string;
  checks: CheckYaml[];
}

function yamlFiles(directory: string): string[] {
  try {
    return readdirSync(directory).flatMap((name) => {
      const path = join(directory, name);
      return statSync(path).isDirectory() ? yamlFiles(path) : name.endsWith('.yaml') ? [path] : [];
    });
  } catch {
    return [];
  }
}

function toCheck(check: CheckYaml): ExerciseCheck {
  const kinds = ['test', 'output', 'pattern', 'result', 'fails'] as const;
  const kind = kinds.find((name) => check[name] !== undefined) ?? 'pattern';
  return { name: check.name, kind, value: (check[kind] ?? '').trim() };
}

// Sunucudaki ContentLoader.TrimCode ile aynı: baştaki ve sondaki boş satırlar atılır, girinti korunur.
const trimCode = (code: string | undefined) => (code ?? '').replace(/\r\n/g, '\n').replace(/^\n+/, '').trimEnd();

export function exerciseCases(): ExerciseCase[] {
  return ['exercises', 'en/exercises'].flatMap((folder) =>
    yamlFiles(join(contentRoot, folder)).flatMap((file) => {
      const turkish = folder === 'exercises' ? null : join(contentRoot, 'exercises', relative(join(contentRoot, folder), file));
      const exercises = (parse(readFileSync(file, 'utf8')) as { exercises: Partial<ExerciseYaml>[] }).exercises;
      const base = turkish ? (parse(readFileSync(turkish, 'utf8')) as { exercises: ExerciseYaml[] }).exercises : null;

      // Çoktan seçmeli sorularda çalıştırılacak kod yok; onları sunucudaki ContentLoader doğrular.
      return exercises.flatMap((exercise, index): ExerciseCase[] => {
        const source = (base ? base[index] : exercise) as ExerciseYaml;
        if (source.type === 'choice') return [];
        return [{
          label: `${relative(contentRoot, file).replace(/\\/g, '/')} › ${index + 1}. ${exercise.title}`,
          language: source.language ?? 'javascript',
          starter: trimCode(exercise.starter ?? source.starter),
          solution: trimCode(exercise.solution ?? source.solution),
          setup: source.setup?.trim() ? trimCode(source.setup) : null,
          checks: source.checks.map(toCheck),
        }];
      });
    }),
  );
}
