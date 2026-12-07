import type { Difficulty, ProblemListItem } from './types';

// Problemler sayfasının süzme ve sıralama mantığı. Durum adres çubuğunda tutulur; buradaki fonksiyonlar saftır.

const difficultyRank: Record<Difficulty, number> = { easy: 0, medium: 1, hard: 2 };

export type SortKey = 'title' | 'difficulty';
export type Sort = { key: SortKey; direction: 'asc' | 'desc' } | null;

/** Adres çubuğundaki "sort" değeri: "title", "-title", "difficulty", "-difficulty"; yoksa numara sırası. */
export function parseSort(value: string | null): Sort {
  if (!value) return null;
  const descending = value.startsWith('-');
  const key = descending ? value.slice(1) : value;
  return key === 'title' || key === 'difficulty' ? { key, direction: descending ? 'desc' : 'asc' } : null;
}

/** Aynı sütuna tekrar tıklamak artan → azalan → varsayılan sıra döngüsünü izler. */
export function nextSort(current: Sort, key: SortKey): string {
  if (current?.key !== key) return key;
  return current.direction === 'asc' ? `-${key}` : '';
}

/** Çoklu seçim adres çubuğunda virgülle ayrılmış tutulur: ?difficulty=easy,medium */
export const parseList = (value: string | null) => (value ? value.split(',').filter(Boolean) : []);

export interface ProblemFilters {
  query: string;
  difficulties: string[];
  tags: string[];
  statuses: string[];
  sort: Sort;
  lang: string;
}

/** Bir grubun içindeki seçimler "veya", gruplar arası "ve" ile birleşir; sıralama yoksa numara sırası korunur. */
export function filterAndSort(problems: ProblemListItem[], filters: ProblemFilters): ProblemListItem[] {
  const { difficulties: wantedDifficulties, tags: wantedTags, statuses: wantedStatuses, sort, lang } = filters;
  const needle = filters.query.trim().toLocaleLowerCase(lang);

  const result = problems.filter((problem) => {
    if (wantedDifficulties.length && !wantedDifficulties.includes(problem.difficulty)) return false;
    if (wantedTags.length && !problem.tags.some((item) => wantedTags.includes(item))) return false;
    if (wantedStatuses.length && !wantedStatuses.includes(problem.status ?? 'todo')) return false;
    if (needle && !problem.title.toLocaleLowerCase(lang).includes(needle) && String(problem.number) !== needle) return false;
    return true;
  });

  if (!sort) return result;

  const sign = sort.direction === 'asc' ? 1 : -1;
  const collator = new Intl.Collator(lang, { sensitivity: 'base', numeric: true });
  return result.sort((a, b) => {
    const primary = sort.key === 'title' ? collator.compare(a.title, b.title) : difficultyRank[a.difficulty] - difficultyRank[b.difficulty];
    // Eşitlikte numara sırası korunur; böylece sıralama kararlı ve öngörülebilir kalır.
    return primary * sign || a.number - b.number;
  });
}
