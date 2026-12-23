import { ExternalLink } from 'lucide-react';
import { Link } from 'react-router';
import { PageHeader } from '@/components/ui';
import { defineMessages, useMessages } from '@/i18n/messages';
import { repositoryUrl } from '@/lib/site';
import { isStaticSite } from '@/lib/staticSite';

const messages = defineMessages({
  tr: {
    pageTitle: 'Hakkında — Zirve',
    title: 'Zirve Hakkında',
    description: 'Yazılım mühendisliği mülakatlarına hazırlanmak için açık kaynaklı, ücretsiz bir çalışma platformu.',
    whatHeading: 'Zirve nedir?',
    what: 'Zirve, büyük teknoloji şirketlerinin yazılım mühendisliği mülakatlarında beklenen konuları tek yerde toplar. Her konu, mülakatta sorulan "neden" ve "nasıl" sorularına odaklanan bir dersle anlatılır; ardından açıklamalı testlerle sınanır ve kodlama problemleriyle pekiştirilir.',
    insideHeading: 'İçinde neler var?',
    inside: [
      { label: 'Öğrenme yolları', text: 'Algoritmalardan sistem tasarımına, C# ve .NET\'ten web önyüzüne ve Flutter\'a kadar sıralı dersler.', to: '/tracks' },
      { label: 'Kodlama problemleri', text: 'Mülakatlarda en sık karşılaşılan kalıplar; ipuçları ve adım adım çözüm anlatımlarıyla.', to: '/problems' },
      { label: 'Testler', text: 'Her sorunun yanıtıyla birlikte neden doğru olduğunu anlatan açıklamalı testler.', to: '/quizzes' },
    ],
    readingHeading: 'Okuma sürümü',
    reading: 'Bu site Zirve\'nin okuma sürümüdür: dersler, problemler ve testler burada; problem çözümleri, ders alıştırmaları ve deneme alanı da tarayıcınızda çalışır (C# için sunucudakiyle aynı derleyici). Hesap, ilerleme ve gönderim kaydı, sunucuyla çalışan tam sürümdedir.',
    techHeading: 'Nasıl yapıldı?',
    tech: [
      'Arayüz: React 19, TypeScript, Vite ve Tailwind CSS.',
      'Sunucu: ASP.NET Core 10, Entity Framework Core ve PostgreSQL (Türkçe ve İngilizce tam metin arama).',
      'Kod çalıştırma: C# için Roslyn, JavaScript ve TypeScript için Node.js; her çalıştırma ayrı bir kullanıcı, bellek ve süre sınırıyla yalıtılır.',
      'İçerik: Markdown ve YAML dosyaları; her içerik Türkçe ve İngilizce olarak yazılır ve her değişiklikte otomatik testlerle doğrulanır.',
    ],
    contactHeading: 'Katkı ve iletişim',
    contact: 'Zirve açık kaynaklıdır. Bir hata bulursanız, bir dersi geliştirmek ya da öneride bulunmak isterseniz GitHub deposunda bir konu (issue) açabilirsiniz.',
    repository: 'GitHub deposu',
  },
  en: {
    pageTitle: 'About — Zirve',
    title: 'About Zirve',
    description: 'A free, open-source study platform for preparing for software engineering interviews.',
    whatHeading: 'What is Zirve?',
    what: 'Zirve brings together the topics expected in software engineering interviews at big tech companies. Each topic is taught in a lesson that focuses on the "why" and "how" questions interviewers ask, then tested with explained quizzes and reinforced with coding problems.',
    insideHeading: "What's inside?",
    inside: [
      { label: 'Learning tracks', text: 'Ordered lessons, from algorithms to system design, and from C# and .NET to web frontend and Flutter.', to: '/tracks' },
      { label: 'Coding problems', text: 'The patterns you meet most often in interviews, with hints and step-by-step solution walkthroughs.', to: '/problems' },
      { label: 'Quizzes', text: 'Quizzes where every answer comes with an explanation of why it is correct.', to: '/quizzes' },
    ],
    readingHeading: 'Reading version',
    reading: 'This site is the reading version of Zirve: lessons, problems and quizzes are here, and problem solutions, lesson exercises and the playground run in your browser (C# with the same compiler as on the server). Accounts, progress tracking and saved submissions are in the full, server-backed version.',
    techHeading: 'How is it built?',
    tech: [
      'Frontend: React 19, TypeScript, Vite and Tailwind CSS.',
      'Backend: ASP.NET Core 10, Entity Framework Core and PostgreSQL (full-text search in Turkish and English).',
      'Code execution: Roslyn for C#, Node.js for JavaScript and TypeScript; every run is isolated with its own user, memory and time limits.',
      'Content: Markdown and YAML files; everything is written in Turkish and English and validated by automated tests on every change.',
    ],
    contactHeading: 'Contributing and contact',
    contact: 'Zirve is open source. If you find a bug, want to improve a lesson or have a suggestion, you can open an issue in the GitHub repository.',
    repository: 'GitHub repository',
  },
});

export default function AboutPage() {
  const t = useMessages(messages);

  return (
    <div className="container-page max-w-3xl py-10">
      <title>{t.pageTitle}</title>
      <PageHeader title={t.title} description={t.description} />

      <div className="prose prose-zirve mt-10">
        <h2>{t.whatHeading}</h2>
        <p>{t.what}</p>

        <h2>{t.insideHeading}</h2>
        <ul>
          {t.inside.map((item) => (
            <li key={item.to}>
              <Link to={item.to}>{item.label}</Link>: {item.text}
            </li>
          ))}
        </ul>

        {isStaticSite && (
          <>
            <h2>{t.readingHeading}</h2>
            <p>{t.reading}</p>
          </>
        )}

        <h2>{t.techHeading}</h2>
        <ul>
          {t.tech.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>

        <h2>{t.contactHeading}</h2>
        <p>{t.contact}</p>
        <p>
          <a href={repositoryUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5">
            {t.repository}
            <ExternalLink className="size-4" aria-hidden />
          </a>
        </p>
      </div>
    </div>
  );
}
