import { CircleCheck, CircleDot } from 'lucide-react';
import { defineMessages, useMessages } from '@/i18n/messages';
import type { ProblemStatus } from '@/lib/types';

const messages = defineMessages({
  tr: { todo: 'Çözülmedi', attempted: 'Denendi', solved: 'Çözüldü' },
  en: { todo: 'Not solved', attempted: 'Attempted', solved: 'Solved' },
});

/** Problemin durumu: çözüldü (yeşil), denendi (sarı) ya da çözülmedi (boş, yalnızca ekran okuyucuya söylenir). */
export function ProblemStatusIcon({ status }: { status?: ProblemStatus }) {
  const t = useMessages(messages);
  if (status === 'solved') return <CircleCheck role="img" className="size-4.5 text-emerald-600 dark:text-emerald-400" aria-label={t.solved} />;
  if (status === 'attempted') return <CircleDot role="img" className="size-4.5 text-amber-600 dark:text-amber-400" aria-label={t.attempted} />;
  return <span role="img" className="block size-4.5" aria-label={t.todo} />;
}
