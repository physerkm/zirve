import { defineMessages, useMessages } from '@/i18n/messages';
import type { TrackSummary } from './types';

// Yolların listelerde gruplandığı kategoriler. Her yolun kategorisi content/tracks.yaml'daki "category"
// alanından gelir; başlıklar ve gösterim sırası burada tanımlıdır.
const order = ['temeller', 'diller', 'altyapi', 'rehberler'] as const;

type CategoryKey = (typeof order)[number];

const messages = defineMessages<Record<CategoryKey | 'diger', { title: string; description: string }>>({
  tr: {
    temeller: { title: 'Mülakat ve Temeller', description: 'Mülakat süreci, algoritmalar, sistem tasarımı ve bilgisayar bilimi.' },
    diller: { title: 'Diller ve Çatılar', description: 'Bir dili ya da çatıyı mülakatta beklenen derinlikte öğrenin.' },
    altyapi: { title: 'Veri, Altyapı ve Ekip', description: 'Veritabanları, DevOps ve ekip içinde mühendislik pratikleri.' },
    rehberler: { title: 'Projeler ve Rehberler', description: 'Uçtan uca bir proje ve şirket bazında hazırlık rehberleri.' },
    diger: { title: 'Diğer', description: '' },
  },
  en: {
    temeller: { title: 'Interviews and Fundamentals', description: 'The interview process, algorithms, system design and computer science.' },
    diller: { title: 'Languages and Frameworks', description: 'Learn a language or framework to the depth interviewers expect.' },
    altyapi: { title: 'Data, Infrastructure and Teams', description: 'Databases, DevOps and engineering practices within a team.' },
    rehberler: { title: 'Projects and Guides', description: 'An end-to-end project and company-specific preparation guides.' },
    diger: { title: 'Other', description: '' },
  },
});

export interface TrackGroup {
  key: string;
  title: string;
  description: string;
  tracks: TrackSummary[];
}

const isKnown = (category: string): category is CategoryKey => (order as readonly string[]).includes(category);

/** Yolları kategori sırasına göre gruplar; tanınmayan kategoriler en sonda "Diğer" altında toplanır. */
export function useTrackGroups(tracks: TrackSummary[] | undefined): TrackGroup[] {
  const t = useMessages(messages);
  if (!tracks) return [];

  const keys = [...order, 'diger'] as const;
  return keys
    .map((key) => ({
      key,
      ...t[key],
      tracks: tracks.filter((track) => (isKnown(track.category) ? track.category : 'diger') === key),
    }))
    .filter((group) => group.tracks.length > 0);
}
