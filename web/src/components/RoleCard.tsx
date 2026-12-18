import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router';
import { TrackIcon } from '@/components/TrackIcon';
import { useLocale } from '@/i18n/locale';
import { defineMessages, useMessages } from '@/i18n/messages';
import { type Role, roleLessons } from '@/lib/roles';

const messages = defineMessages({
  tr: {
    lessons: (count: number) => `${count} ders`,
    stages: (count: number) => `${count} aşama`,
  },
  en: {
    lessons: (count: number) => (count === 1 ? '1 lesson' : `${count} lessons`),
    stages: (count: number) => (count === 1 ? '1 stage' : `${count} stages`),
  },
});

/** Ana sayfada ve /roles sayfasında bir rolün kartı. */
export function RoleCard({ role, headingLevel = 3 }: { role: Role; headingLevel?: 2 | 3 }) {
  const t = useMessages(messages);
  const text = role.text[useLocale()];
  const Heading = headingLevel === 2 ? 'h2' : 'h3';

  return (
    <Link
      to={`/roles/${role.slug}`}
      className="group flex h-full flex-col rounded-xl border border-border bg-surface p-5 transition-colors hover:border-primary/50 hover:bg-surface-2"
    >
      <TrackIcon icon={role.icon} accent={role.accent} />
      <Heading className="mt-4 font-semibold group-hover:text-primary-text">{text.title}</Heading>
      <p className="mt-1.5 flex-1 text-sm text-muted">{text.description}</p>
      <span className="mt-4 flex items-center justify-between text-xs text-muted">
        <span>
          {t.lessons(roleLessons(role).length)} · {t.stages(role.stages.length)}
        </span>
        <ArrowRight className="size-4 text-subtle transition-transform group-hover:translate-x-0.5" aria-hidden />
      </span>
    </Link>
  );
}
