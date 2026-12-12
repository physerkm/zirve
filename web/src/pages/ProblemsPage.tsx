import { ArrowDown, ArrowUp, ArrowUpDown, Check, CircleCheck, CircleDot, Search } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Card, DifficultyBadge, EmptyState, PageError, PageHeader, PageLoading, ProgressBar } from '@/components/ui';
import { intlLocale, useLocale } from '@/i18n/locale';
import { defineMessages, useMessages } from '@/i18n/messages';
import { cn, difficultyLabel, percent, tagLabel } from '@/lib/format';
import { filterAndSort, nextSort, parseList, parseSort, type Sort, type SortKey } from '@/lib/problemFilters';
import { useProblems, useUser } from '@/lib/queries';
import type { Difficulty, ProblemListItem } from '@/lib/types';

const messages = defineMessages({
  tr: {
    pageTitle: 'Problemler — Zirve',
    title: 'Problemler',
    description: 'Mülakatlarda en sık karşılaşılan kalıpları kapsayan kodlama problemleri. C#, JavaScript ya da TypeScript ile çözün.',
    solved: 'Çözülen',
    solvedRatio: 'Çözülen problem oranı',
    status: { todo: 'Çözülmedi', attempted: 'Denendi', solved: 'Çözüldü' },
    searchLabel: 'Problem ara',
    searchPlaceholder: 'Ada ya da numaraya göre ara',
    difficulty: 'Zorluk',
    topic: 'Konu',
    statusLabel: 'Durum',
    showAllTopics: (n: number) => `Tümünü göster (${n})`,
    showFewerTopics: 'Daha az göster',
    count: (n: number) => `${n} problem`,
    clearFilters: 'Süzgeçleri temizle',
    emptyTitle: 'Eşleşen problem yok',
    emptyDescription: 'Süzgeçleri değiştirerek tekrar deneyin.',
    columns: { problem: 'Problem', topics: 'Konular' },
    sortBy: (column: string) => `${column} sütununa göre sırala`,
  },
  en: {
    pageTitle: 'Problems — Zirve',
    title: 'Problems',
    description: 'Coding problems that cover the patterns you see most often in interviews. Solve them in C#, JavaScript or TypeScript.',
    solved: 'Solved',
    solvedRatio: 'Share of problems solved',
    status: { todo: 'Not solved', attempted: 'Attempted', solved: 'Solved' },
    searchLabel: 'Search problems',
    searchPlaceholder: 'Search by name or number',
    difficulty: 'Difficulty',
    topic: 'Topic',
    statusLabel: 'Status',
    showAllTopics: (n: number) => `Show all (${n})`,
    showFewerTopics: 'Show fewer',
    count: (n: number) => (n === 1 ? '1 problem' : `${n} problems`),
    clearFilters: 'Clear filters',
    emptyTitle: 'No matching problems',
    emptyDescription: 'Try changing the filters.',
    columns: { problem: 'Problem', topics: 'Topics' },
    sortBy: (column: string) => `Sort by ${column}`,
  },
});

const difficulties: Difficulty[] = ['easy', 'medium', 'hard'];
const statuses = ['todo', 'attempted', 'solved'] as const;

/** Konu süzgecinde kapalıyken gösterilen en sık konu sayısı; seçili konular her zaman görünür. */
const collapsedTopicCount = 10;

function StatusIcon({ status }: { status: ProblemListItem['status'] }) {
  const t = useMessages(messages);
  if (status === 'solved') return <CircleCheck role="img" className="size-4.5 text-emerald-600 dark:text-emerald-400" aria-label={t.status.solved} />;
  if (status === 'attempted') return <CircleDot role="img" className="size-4.5 text-amber-600 dark:text-amber-400" aria-label={t.status.attempted} />;
  return <span role="img" className="block size-4.5" aria-label={t.status.todo} />;
}

function Chip({ selected, onClick, children }: { selected: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        'inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors',
        selected
          ? 'border-primary bg-primary-soft text-primary-text'
          : 'border-border bg-surface text-muted hover:border-border-strong hover:text-fg',
      )}
    >
      {selected && <Check className="size-3.5" aria-hidden />}
      {children}
    </button>
  );
}

function FilterGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className="flex items-start gap-2">
      <span className="flex h-8 w-14 shrink-0 items-center text-xs font-medium text-muted">{label}</span>
      {/* Alt satıra kayan seçenekler etiketin altına değil, seçenek sütununa hizalanır. */}
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

function SortableHeader({ label, sortKey, sort, onSort, className }: {
  label: string;
  sortKey: SortKey;
  sort: Sort;
  onSort: (key: SortKey) => void;
  className?: string;
}) {
  const t = useMessages(messages);
  const active = sort?.key === sortKey ? sort.direction : null;
  const Icon = active === 'asc' ? ArrowUp : active === 'desc' ? ArrowDown : ArrowUpDown;

  return (
    <th scope="col" aria-sort={active === 'asc' ? 'ascending' : active === 'desc' ? 'descending' : 'none'} className={className}>
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        title={t.sortBy(label)}
        className={cn('-mx-1 inline-flex items-center gap-1 rounded px-1 font-medium hover:text-fg', active && 'text-fg')}
      >
        {label}
        <Icon className={cn('size-3.5', !active && 'opacity-50')} aria-hidden />
      </button>
    </th>
  );
}

export default function ProblemsPage() {
  const t = useMessages(messages);
  const locale = useLocale();
  const problems = useProblems();
  const { user } = useUser();
  const [showAllTopics, setShowAllTopics] = useState(false);
  // Süzgeçler ve sıralama adres çubuğunda tutulur: bağlantı paylaşılabilir, geri tuşu beklendiği gibi çalışır.
  const [params, setParams] = useSearchParams();

  const query = params.get('q') ?? '';
  const difficultyParam = params.get('difficulty');
  const tagParam = params.get('tag');
  const statusParam = params.get('status');
  const selectedDifficulties = parseList(difficultyParam);
  const selectedTags = parseList(tagParam);
  const selectedStatuses = parseList(statusParam);
  const sortParam = params.get('sort');
  const sort = parseSort(sortParam);

  const setParam = (key: string, value: string) => {
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true },
    );
  };

  const toggle = (key: string, selected: string[], value: string) =>
    setParam(key, (selected.includes(value) ? selected.filter((item) => item !== value) : [...selected, value]).join(','));

  const all = problems.data;

  // Konular kullanım sıklığına göre sıralanır; kapalı görünümde en sık olanlar gösterilir.
  const tags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const problem of all ?? []) {
      for (const item of problem.tags) counts.set(item, (counts.get(item) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || tagLabel(a[0]).localeCompare(tagLabel(b[0]), intlLocale(locale)));
  }, [all, locale]);

  const visibleTags = showAllTopics
    ? tags
    : tags.filter(([value], index) => index < collapsedTopicCount || selectedTags.includes(value));

  // Liste birkaç yüz öğeden küçüktür; süzme ve sıralama her çizimde yeniden hesaplanabilir.
  const filtered = filterAndSort(all ?? [], {
    query,
    difficulties: selectedDifficulties,
    tags: selectedTags,
    statuses: selectedStatuses,
    sort,
    lang: intlLocale(locale),
  });

  if (problems.isPending) return <PageLoading />;
  if (problems.isError) return <PageError error={problems.error} onRetry={() => problems.refetch()} />;

  const solved = problems.data.filter((problem) => problem.status === 'solved').length;
  const hasFilters = Boolean(query || selectedDifficulties.length || selectedTags.length || selectedStatuses.length);

  const clearFilters = () =>
    setParams(
      (current) => {
        const next = new URLSearchParams();
        const currentSort = current.get('sort');
        if (currentSort) next.set('sort', currentSort);
        return next;
      },
      { replace: true },
    );

  return (
    <div className="container-page py-10">
      <title>{t.pageTitle}</title>
      <PageHeader
        title={t.title}
        description={t.description}
        actions={
          user && (
            <Card className="w-56 px-4 py-3">
              <div className="flex justify-between text-sm">
                <span className="text-muted">{t.solved}</span>
                <span className="font-medium tabular-nums">
                  {solved} / {problems.data.length}
                </span>
              </div>
              <ProgressBar value={percent(solved, problems.data.length)} className="mt-2" barClassName="bg-emerald-500" label={t.solvedRatio} />
            </Card>
          )
        }
      />

      <form role="search" className="mt-8 space-y-3" onSubmit={(event) => event.preventDefault()}>
        <label className="relative block">
          <span className="sr-only">{t.searchLabel}</span>
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-subtle" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(event) => setParam('q', event.target.value)}
            placeholder={t.searchPlaceholder}
            className="h-10 w-full rounded-lg border border-border bg-surface px-3 pl-9 text-sm outline-none transition-colors focus:border-primary focus:ring-2 focus:ring-primary/25"
          />
        </label>

        <FilterGroup label={t.difficulty}>
          {difficulties.map((value) => (
            <Chip key={value} selected={selectedDifficulties.includes(value)} onClick={() => toggle('difficulty', selectedDifficulties, value)}>
              {difficultyLabel(value)}
            </Chip>
          ))}
        </FilterGroup>

        {user && (
          <FilterGroup label={t.statusLabel}>
            {statuses.map((value) => (
              <Chip key={value} selected={selectedStatuses.includes(value)} onClick={() => toggle('status', selectedStatuses, value)}>
                {t.status[value]}
              </Chip>
            ))}
          </FilterGroup>
        )}

        <FilterGroup label={t.topic}>
          {visibleTags.map(([value, count]) => (
            <Chip key={value} selected={selectedTags.includes(value)} onClick={() => toggle('tag', selectedTags, value)}>
              {tagLabel(value)}
              <span className="font-normal tabular-nums">{count}</span>
            </Chip>
          ))}
          {tags.length > collapsedTopicCount && (
            <button
              type="button"
              onClick={() => setShowAllTopics((value) => !value)}
              aria-expanded={showAllTopics}
              className="h-8 px-2 text-xs font-medium text-primary-text hover:underline"
            >
              {showAllTopics ? t.showFewerTopics : t.showAllTopics(tags.length)}
            </button>
          )}
        </FilterGroup>
      </form>

      <p className="mt-4 text-sm text-muted" aria-live="polite">
        {t.count(filtered.length)}
        {hasFilters && (
          <>
            {' · '}
            <button type="button" onClick={clearFilters} className="font-medium text-primary-text hover:underline">
              {t.clearFilters}
            </button>
          </>
        )}
      </p>

      {filtered.length === 0 ? (
        <EmptyState title={t.emptyTitle} description={t.emptyDescription} />
      ) : (
        <div className="mt-3 overflow-hidden rounded-xl border border-border bg-surface">
          <table className="w-full text-sm">
            <thead className="border-b border-border bg-surface-2 text-left text-xs text-muted">
              <tr>
                {/* Durum yalnızca giriş yapmış kullanıcıda anlamlıdır; yoksa her satırda boş kalan sütun gösterilmez. */}
                {user && (
                  <th scope="col" className="w-12 px-4 py-3">
                    <span className="sr-only">{t.statusLabel}</span>
                  </th>
                )}
                <SortableHeader
                  label={t.columns.problem}
                  sortKey="title"
                  sort={sort}
                  onSort={(key) => setParam('sort', nextSort(sort, key))}
                  className={user ? 'px-2 py-3' : 'px-4 py-3'}
                />
                <th scope="col" className="hidden px-4 py-3 font-medium md:table-cell">
                  {t.columns.topics}
                </th>
                <SortableHeader
                  label={t.difficulty}
                  sortKey="difficulty"
                  sort={sort}
                  onSort={(key) => setParam('sort', nextSort(sort, key))}
                  className="w-28 px-4 py-3"
                />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.map((problem) => (
                <tr key={problem.slug} className="transition-colors hover:bg-surface-2">
                  {user && (
                    <td className="px-4 py-3">
                      <StatusIcon status={problem.status} />
                    </td>
                  )}
                  <td className={user ? 'px-2 py-3' : 'px-4 py-3'}>
                    <Link to={`/problems/${problem.slug}`} className="font-medium hover:text-primary-text">
                      <span className="mr-2 font-mono text-xs text-subtle tabular-nums">{problem.number}.</span>
                      {problem.title}
                    </Link>
                  </td>
                  <td className="hidden px-4 py-3 md:table-cell">
                    <div className="flex flex-wrap gap-1.5">
                      {problem.tags.map((item) => (
                        <button
                          key={item}
                          type="button"
                          onClick={() => !selectedTags.includes(item) && toggle('tag', selectedTags, item)}
                          className="rounded-md bg-surface-2 px-2 py-0.5 text-xs text-muted hover:text-fg"
                        >
                          {tagLabel(item)}
                        </button>
                      ))}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <DifficultyBadge difficulty={problem.difficulty} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
