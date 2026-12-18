import { RoleCard } from '@/components/RoleCard';
import { PageHeader } from '@/components/ui';
import { defineMessages, useMessages } from '@/i18n/messages';
import { roles } from '@/lib/roles';

const messages = defineMessages({
  tr: {
    pageTitle: 'Roller — Zirve',
    title: 'Hangi role hazırlanıyorsunuz?',
    description:
      'Her rol, o işin mülakatlarında sorulan dersleri, testleri ve problemleri aşamalara bölüp sıraya koyar. Hangi konudan başlayacağınızı düşünmeden, sırayla ilerleyin.',
  },
  en: {
    pageTitle: 'Roles — Zirve',
    title: 'Which role are you preparing for?',
    description:
      'Each role breaks the lessons, quizzes and problems asked in that job\'s interviews into stages and puts them in order. Work through them in order, without having to decide where to start.',
  },
});

export default function RolesPage() {
  const t = useMessages(messages);

  return (
    <div className="container-page py-10">
      <title>{t.pageTitle}</title>
      <PageHeader title={t.title} description={t.description} />
      <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {roles.map((role) => (
          <li key={role.slug}>
            <RoleCard role={role} headingLevel={2} />
          </li>
        ))}
      </ul>
    </div>
  );
}
