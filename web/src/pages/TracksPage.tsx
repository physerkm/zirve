import { useEffect } from 'react';
import { useLocation } from 'react-router';
import { TrackCard } from '@/components/TrackCard';
import { PageError, PageHeader, PageLoading } from '@/components/ui';
import { defineMessages, useMessages } from '@/i18n/messages';
import { useTracks } from '@/lib/queries';
import { useTrackGroups } from '@/lib/trackCategories';

const messages = defineMessages({
  tr: {
    pageTitle: 'Öğrenme Yolları — Zirve',
    title: 'Öğrenme Yolları',
    description: 'Bir alanı baştan sona çalışmak için sıralı dersler. Her yolun sonunda konuyu sınayan testler bulunur.',
  },
  en: {
    pageTitle: 'Learning Tracks — Zirve',
    title: 'Learning Tracks',
    description: 'Ordered lessons for studying a topic from start to finish. Each track ends with quizzes that test what you learned.',
  },
});

export default function TracksPage() {
  const t = useMessages(messages);
  const tracks = useTracks();
  const groups = useTrackGroups(tracks.data);
  const { hash } = useLocation();

  // Ana sayfadaki kategori bağlantıları (/tracks#diller) veri yüklendikten sonra ilgili gruba kaydırır.
  useEffect(() => {
    if (hash && tracks.isSuccess) document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView();
  }, [hash, tracks.isSuccess]);

  if (tracks.isPending) return <PageLoading />;
  if (tracks.isError) return <PageError error={tracks.error} onRetry={() => tracks.refetch()} />;

  return (
    <div className="container-page py-10">
      <title>{t.pageTitle}</title>
      <PageHeader title={t.title} description={t.description} />
      {groups.map((group) => (
        <section key={group.key} id={group.key} className="mt-12 scroll-mt-24" aria-labelledby={`category-${group.key}`}>
          <h2 id={`category-${group.key}`} className="text-xl font-bold tracking-tight">
            {group.title}
          </h2>
          {group.description && <p className="mt-1 text-sm text-muted">{group.description}</p>}
          <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {group.tracks.map((track) => (
              <TrackCard key={track.slug} track={track} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
