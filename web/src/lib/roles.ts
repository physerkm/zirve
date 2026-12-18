import type { Difficulty } from './types';

/** İki dildeki metin. (i18n/messages'ı içe aktarmıyoruz: bu dosya Node'da çalışan içerik testinde de kullanılıyor.) */
type Messages<T> = { tr: T; en: T };

/**
 * Rol yolları: "hangi işe hazırlanıyorum?" sorusuna göre, var olan ders, test ve problemleri aşamalara ayırıp
 * sıraya koyar. Yeni içerik değil, bir okuma sırasıdır. Ders ve problem başlıkları içerikten gelir; burada yalnızca
 * rol ve aşama metinleri durur. Bağlantıların içerikte var olduğu web/tests/roles.content.test.ts ile denetlenir.
 */
export type RoleItem =
  /** Bir ders. */
  | { kind: 'lesson'; track: string; lesson: string }
  /** Bir test (quiz). */
  | { kind: 'quiz'; quiz: string }
  /** Problemler sayfasına süzgeçli bağlantı. Etiketler kendi aralarında "veya" ile birleşir. */
  | { kind: 'problems'; tags: string[]; difficulties?: Difficulty[] }
  /** Bütün bir yol (ör. uygulama projesi). */
  | { kind: 'track'; track: string };

interface Text {
  title: string;
  description: string;
}

export interface RoleStage {
  key: string;
  text: Messages<Text>;
  items: RoleItem[];
}

export interface Role {
  slug: string;
  icon: string;
  accent: string;
  text: Messages<Text & { audience: string }>;
  stages: RoleStage[];
}

const lesson = (track: string, slug: string): RoleItem => ({ kind: 'lesson', track, lesson: slug });
const quiz = (slug: string): RoleItem => ({ kind: 'quiz', quiz: slug });
const problems = (tags: string[], difficulties?: Difficulty[]): RoleItem => ({ kind: 'problems', tags, difficulties });

// ---------------------------------------------------------------- ortak aşamalar

const preparation = (key: string, extra: RoleItem[] = []): RoleStage => ({
  key,
  text: {
    tr: { title: 'Hazırlık', description: 'Mülakatın nasıl işlediğini ve bir problemi nasıl ele alacağınızı öğrenin.' },
    en: { title: 'Preparation', description: 'Learn how the interview works and how to approach a problem.' },
  },
  items: [lesson('mulakat', 'mulakat-sureci'), lesson('mulakat', 'calisma-plani'), lesson('mulakat', 'problem-cozme-yontemi'), ...extra],
});

const behavioral: RoleStage = {
  key: 'behavioral',
  text: {
    tr: { title: 'Davranışsal mülakat', description: 'Teknik turlar kadar belirleyici olan "bir örnek anlatın" soruları.' },
    en: { title: 'Behavioral interview', description: 'The "tell me about a time" questions, as decisive as the technical rounds.' },
  },
  items: [lesson('mulakat', 'star-yontemi')],
};

// ---------------------------------------------------------------- roller

const dotnetBackend: Role = {
  slug: 'dotnet-backend',
  icon: 'server',
  accent: 'indigo',
  text: {
    tr: {
      title: '.NET Backend Geliştirici',
      description: 'C#, ASP.NET Core, veritabanı, mimari ve üretim konuları; Türkiye\'de en çok ilan verilen backend rolü.',
      audience: 'C# ve .NET ile API ve servis geliştiren pozisyonlar için.',
    },
    en: {
      title: '.NET Backend Developer',
      description: 'C#, ASP.NET Core, databases, architecture and production topics for one of the most advertised backend roles.',
      audience: 'For positions building APIs and services with C# and .NET.',
    },
  },
  stages: [
    preparation('preparation', [lesson('mulakat', 'dotnet-backend-mulakat-sorulari')]),
    {
      key: 'csharp',
      text: {
        tr: { title: 'C# dili', description: 'Tip sistemi, nesne yönelimi, koleksiyonlar, async ve eşzamanlılık.' },
        en: { title: 'The C# language', description: 'The type system, object orientation, collections, async and concurrency.' },
      },
      items: [
        lesson('csharp', 'deger-ve-referans-tipleri'),
        lesson('csharp', 'nesne-yonelimli-programlama'),
        lesson('csharp', 'istisnalar-ve-kaynak-yonetimi'),
        lesson('csharp', 'koleksiyonlar-ve-generics'),
        lesson('csharp', 'async-await'),
        lesson('csharp', 'linq-ve-delegeler'),
        lesson('csharp', 'eszamanlilik'),
        quiz('csharp-temelleri'),
      ],
    },
    {
      key: 'aspnet',
      text: {
        tr: { title: 'ASP.NET Core', description: 'İstek hattından yayına almaya kadar bir web API\'nin bütün katmanları.' },
        en: { title: 'ASP.NET Core', description: 'Every layer of a web API, from the request pipeline to deployment.' },
      },
      items: [
        lesson('dotnet', 'istek-hatti-ve-dependency-injection'),
        lesson('dotnet', 'yapilandirma-ve-options-deseni'),
        lesson('dotnet', 'yonlendirme-ve-model-baglama'),
        lesson('dotnet', 'web-api-tasarimi'),
        lesson('dotnet', 'kimlik-dogrulama-yetkilendirme-ve-guvenlik'),
        lesson('dotnet', 'arka-plan-isleri-grpc-ve-signalr'),
        lesson('dotnet', 'barindirma-ve-yayina-alma'),
        quiz('aspnet-core-temelleri'),
        quiz('web-api-ve-guvenlik'),
      ],
    },
    {
      key: 'data',
      text: {
        tr: { title: 'Veri katmanı', description: 'SQL, indeksler, transaction\'lar, EF Core, önbellek ve test.' },
        en: { title: 'The data layer', description: 'SQL, indexes, transactions, EF Core, caching and testing.' },
      },
      items: [
        lesson('veritabanlari', 'sorgular-ve-joinler'),
        lesson('veritabanlari', 'indeksler-ve-sorgu-planlari'),
        lesson('veritabanlari', 'transactionlar-ve-izolasyon'),
        lesson('dotnet', 'ef-core-derinlemesine'),
        lesson('dotnet', 'onbellekleme-ve-redis'),
        lesson('dotnet', 'dotnette-test'),
        quiz('veri-test-ve-uretim'),
      ],
    },
    {
      key: 'architecture',
      text: {
        tr: { title: 'Mimari ve üretim', description: 'Kodu düzenlemek, servisleri konuşturmak ve üretimde ayakta tutmak.' },
        en: { title: 'Architecture and production', description: 'Organizing code, making services talk, and keeping them up in production.' },
      },
      items: [
        lesson('cs-temelleri', 'solid-ilkeleri'),
        lesson('dotnet', 'clean-architecture-vertical-slice-ve-cqrs'),
        lesson('dotnet', 'mesajlasma-rabbitmq-kafka-service-bus'),
        lesson('dotnet', 'gozlemlenebilirlik-ve-dayaniklilik'),
        lesson('devops-bulut', 'docker'),
        lesson('devops-bulut', 'ci-cd'),
        quiz('mimari-mesajlasma-ve-yapay-zeka'),
      ],
    },
    {
      key: 'algorithms',
      text: {
        tr: { title: 'Algoritmalar', description: 'Backend mülakatlarında da sorulan temel kodlama soruları.' },
        en: { title: 'Algorithms', description: 'The basic coding questions that backend interviews ask too.' },
      },
      items: [
        lesson('algoritmalar', 'karmasiklik-analizi'),
        lesson('algoritmalar', 'diziler-ve-hash-tablolari'),
        problems(['dizi', 'hash-tablosu'], ['easy']),
      ],
    },
    {
      key: 'systemDesign',
      text: {
        tr: { title: 'Sistem tasarımı', description: 'Orta ve kıdemli seviyede beklenen "bunu nasıl ölçeklersiniz?" turu.' },
        en: { title: 'System design', description: 'The "how would you scale this?" round expected at mid and senior level.' },
      },
      items: [
        lesson('sistem-tasarimi', 'mulakat-cercevesi'),
        lesson('sistem-tasarimi', 'olcekleme-temelleri'),
        lesson('sistem-tasarimi', 'onbellek-ve-mesaj-kuyruklari'),
        lesson('sistem-tasarimi', 'url-kisaltici'),
      ],
    },
    {
      key: 'rehearsal',
      text: {
        tr: { title: 'Prova', description: 'Karma bir mülakat provası ve öğrendiklerinizi birleştiren bir proje.' },
        en: { title: 'Rehearsal', description: 'A mixed interview rehearsal, and a project that brings together what you have learned.' },
      },
      items: [quiz('dotnet-backend-mulakati'), { kind: 'track', track: 'kutuphane-api' }, lesson('mulakat', 'star-yontemi')],
    },
  ],
};

const frontend: Role = {
  slug: 'frontend-react',
  icon: 'react',
  accent: 'sky',
  text: {
    tr: {
      title: 'Frontend Geliştirici (React)',
      description: 'HTML/CSS, JavaScript, TypeScript ve React; tarayıcıda çalışan uygulamaların mülakat konuları.',
      audience: 'React ve TypeScript ile arayüz geliştiren pozisyonlar için.',
    },
    en: {
      title: 'Frontend Developer (React)',
      description: 'HTML/CSS, JavaScript, TypeScript and React: the interview topics for applications that run in the browser.',
      audience: 'For positions building user interfaces with React and TypeScript.',
    },
  },
  stages: [
    preparation('preparation'),
    {
      key: 'web',
      text: {
        tr: { title: 'Web temelleri', description: 'Semantik HTML, erişilebilirlik, CSS yerleşimi ve tarayıcı araçları.' },
        en: { title: 'Web fundamentals', description: 'Semantic HTML, accessibility, CSS layout and browser tools.' },
      },
      items: [
        lesson('web-temelleri', 'html5-semantik-ve-erisilebilirlik'),
        lesson('web-temelleri', 'css3-kutu-modeli-flexbox-ve-grid'),
        lesson('web-temelleri', 'responsive-tasarim-ve-cross-browser'),
        lesson('web-temelleri', 'chrome-devtools'),
      ],
    },
    {
      key: 'javascript',
      text: {
        tr: { title: 'JavaScript', description: 'Kapsam, closure, this, modüller ve event loop.' },
        en: { title: 'JavaScript', description: 'Scope, closures, this, modules and the event loop.' },
      },
      items: [
        lesson('javascript', 'kapsam-closure-ve-this'),
        lesson('javascript', 'moduller-ve-temiz-kod'),
        lesson('javascript', 'event-loop-ve-promise'),
        lesson('javascript', 'rest-istekleri'),
        quiz('javascript-cekirdegi'),
      ],
    },
    {
      key: 'typescript',
      text: {
        tr: { title: 'TypeScript', description: 'Tip sistemi, sistem sınırında doğrulama, proje ayarları ve ileri tipler.' },
        en: { title: 'TypeScript', description: 'The type system, validation at the boundary, project settings and advanced types.' },
      },
      items: [
        lesson('typescript', 'tip-sistemi'),
        lesson('typescript', 'sistem-sinirinda-tip-guvenligi'),
        lesson('typescript', 'tsconfig-derleme-ve-tip-tanimlari'),
        lesson('typescript', 'ileri-tipler'),
        quiz('typescript-tip-sistemi'),
        quiz('gercek-projede-typescript'),
        quiz('ileri-tipler'),
      ],
    },
    {
      key: 'react',
      text: {
        tr: { title: 'React', description: 'Render modeli, hook\'lar, formlar, durum yönetimi, test, performans ve sunucu bileşenleri.' },
        en: { title: 'React', description: 'The render model, hooks, forms, state management, testing, performance and server components.' },
      },
      items: [
        lesson('react', 'render-modeli-ve-hooklar'),
        lesson('react', 'formlar-ve-kullanici-girdisi'),
        lesson('react', 'durum-yonetimi-ve-veri-cekme'),
        lesson('react', 'test-ve-performans'),
        lesson('react', 'sunucu-bilesenleri-ve-render-stratejileri'),
        quiz('react-temelleri'),
        quiz('react-ileri'),
      ],
    },
    {
      key: 'algorithms',
      text: {
        tr: { title: 'Algoritmalar', description: 'Kodlama turu için temeller; problemleri JavaScript ya da TypeScript ile tarayıcıda çözebilirsiniz.' },
        en: { title: 'Algorithms', description: 'The basics for the coding round; you can solve the problems in the browser with JavaScript or TypeScript.' },
      },
      items: [
        lesson('algoritmalar', 'karmasiklik-analizi'),
        lesson('algoritmalar', 'diziler-ve-hash-tablolari'),
        lesson('algoritmalar', 'iki-isaretci-ve-kayan-pencere'),
        problems(['dizi', 'dizgi', 'hash-tablosu'], ['easy']),
      ],
    },
    {
      key: 'network',
      text: {
        tr: { title: 'Ağ ve sistem', description: 'Tarayıcının sunucuyla nasıl konuştuğu: HTTP, DNS, önbellek.' },
        en: { title: 'Networks and systems', description: 'How the browser talks to the server: HTTP, DNS, caching.' },
      },
      items: [lesson('cs-temelleri', 'ag-temelleri'), lesson('sistem-tasarimi', 'ag-ve-api-tasarimi')],
    },
    behavioral,
  ],
};

const fullStack: Role = {
  slug: 'full-stack',
  icon: 'layers',
  accent: 'emerald',
  text: {
    tr: {
      title: 'Full-stack Geliştirici (.NET + React)',
      description: 'Backend ve frontend rollerinin özü: her katmandan en sık sorulan konular, daha kısa bir sırada.',
      audience: 'API\'yi de arayüzü de yazan pozisyonlar için.',
    },
    en: {
      title: 'Full-stack Developer (.NET + React)',
      description: 'The essence of the backend and frontend roles: the most frequently asked topics from every layer, in a shorter order.',
      audience: 'For positions that write both the API and the user interface.',
    },
  },
  stages: [
    preparation('preparation'),
    {
      key: 'backend',
      text: {
        tr: { title: 'Backend', description: 'C# ve ASP.NET Core\'un mülakatlarda en çok sorulan konuları.' },
        en: { title: 'Backend', description: 'The most frequently asked topics in C# and ASP.NET Core.' },
      },
      items: [
        lesson('csharp', 'deger-ve-referans-tipleri'),
        lesson('csharp', 'async-await'),
        lesson('csharp', 'linq-ve-delegeler'),
        lesson('dotnet', 'istek-hatti-ve-dependency-injection'),
        lesson('dotnet', 'web-api-tasarimi'),
        lesson('dotnet', 'kimlik-dogrulama-yetkilendirme-ve-guvenlik'),
        quiz('csharp-temelleri'),
      ],
    },
    {
      key: 'data',
      text: {
        tr: { title: 'Veri', description: 'SQL ve EF Core.' },
        en: { title: 'Data', description: 'SQL and EF Core.' },
      },
      items: [lesson('veritabanlari', 'sorgular-ve-joinler'), lesson('veritabanlari', 'indeksler-ve-sorgu-planlari'), lesson('dotnet', 'ef-core-derinlemesine')],
    },
    {
      key: 'frontend',
      text: {
        tr: { title: 'Frontend', description: 'JavaScript, TypeScript ve React\'in çekirdeği.' },
        en: { title: 'Frontend', description: 'The core of JavaScript, TypeScript and React.' },
      },
      items: [
        lesson('javascript', 'kapsam-closure-ve-this'),
        lesson('javascript', 'event-loop-ve-promise'),
        lesson('typescript', 'tip-sistemi'),
        lesson('typescript', 'sistem-sinirinda-tip-guvenligi'),
        lesson('react', 'render-modeli-ve-hooklar'),
        lesson('react', 'formlar-ve-kullanici-girdisi'),
        lesson('react', 'durum-yonetimi-ve-veri-cekme'),
        quiz('react-temelleri'),
      ],
    },
    {
      key: 'delivery',
      text: {
        tr: { title: 'Yayına alma', description: 'Uygulamayı paketleyip üretime çıkarmak.' },
        en: { title: 'Delivery', description: 'Packaging the application and taking it to production.' },
      },
      items: [lesson('devops-bulut', 'docker'), lesson('devops-bulut', 'ci-cd')],
    },
    {
      key: 'algorithms',
      text: {
        tr: { title: 'Algoritmalar ve sistem tasarımı', description: 'Kodlama turu ve tasarım turu için temeller.' },
        en: { title: 'Algorithms and system design', description: 'The basics for the coding round and the design round.' },
      },
      items: [
        lesson('algoritmalar', 'karmasiklik-analizi'),
        lesson('algoritmalar', 'diziler-ve-hash-tablolari'),
        problems(['dizi', 'hash-tablosu'], ['easy']),
        lesson('sistem-tasarimi', 'mulakat-cercevesi'),
        lesson('sistem-tasarimi', 'olcekleme-temelleri'),
      ],
    },
    behavioral,
  ],
};

const bigTech: Role = {
  slug: 'buyuk-teknoloji-sirketleri',
  icon: 'target',
  accent: 'amber',
  text: {
    tr: {
      title: 'Büyük Teknoloji Şirketleri',
      description: 'Google, Meta, Amazon, Microsoft gibi şirketlerin ağırlığı algoritma ve sistem tasarımında olan süreci.',
      audience: 'Dilden bağımsız, kodlama ve tasarım turlarına hazırlananlar için.',
    },
    en: {
      title: 'Big Tech Companies',
      description: 'The process at companies such as Google, Meta, Amazon and Microsoft, where the weight is on algorithms and system design.',
      audience: 'For those preparing for language-independent coding and design rounds.',
    },
  },
  stages: [
    preparation('preparation', [lesson('sirketler', 'sirket-bazinda-hazirlik')]),
    {
      key: 'foundations',
      text: {
        tr: { title: 'Temeller', description: 'Karmaşıklık analizi, diziler ve hash tabloları.' },
        en: { title: 'Foundations', description: 'Complexity analysis, arrays and hash tables.' },
      },
      items: [
        lesson('algoritmalar', 'karmasiklik-analizi'),
        lesson('algoritmalar', 'diziler-ve-hash-tablolari'),
        problems(['dizi', 'hash-tablosu']),
        quiz('karmasiklik-ve-veri-yapilari'),
      ],
    },
    {
      key: 'patterns',
      text: {
        tr: { title: 'Kalıplar', description: 'Çok sayıda soruyu çözen iki işaretçi, kayan pencere ve ikili arama.' },
        en: { title: 'Patterns', description: 'Two pointers, sliding window and binary search, which solve a great many questions.' },
      },
      items: [
        lesson('algoritmalar', 'iki-isaretci-ve-kayan-pencere'),
        problems(['iki-isaretci', 'kayan-pencere']),
        lesson('algoritmalar', 'ikili-arama'),
        problems(['ikili-arama']),
      ],
    },
    {
      key: 'dataStructures',
      text: {
        tr: { title: 'Veri yapıları', description: 'Bağlı liste, yığın, kuyruk, ağaçlar ve graflar.' },
        en: { title: 'Data structures', description: 'Linked lists, stacks, queues, trees and graphs.' },
      },
      items: [
        lesson('algoritmalar', 'bagli-liste-yigin-kuyruk'),
        problems(['bagli-liste', 'yigin', 'kuyruk']),
        lesson('algoritmalar', 'agaclar-ve-graflar'),
        problems(['agac', 'graf', 'dfs', 'bfs']),
      ],
    },
    {
      key: 'advanced',
      text: {
        tr: { title: 'İleri konular', description: 'Dinamik programlama, geri izleme ve heap.' },
        en: { title: 'Advanced topics', description: 'Dynamic programming, backtracking and heaps.' },
      },
      items: [lesson('algoritmalar', 'dinamik-programlama'), problems(['dinamik-programlama']), problems(['geri-izleme', 'heap'])],
    },
    {
      key: 'systemDesign',
      text: {
        tr: { title: 'Sistem tasarımı', description: 'Çerçeve, yapı taşları ve sık sorulan örnek tasarımlar.' },
        en: { title: 'System design', description: 'The framework, the building blocks and frequently asked example designs.' },
      },
      items: [
        lesson('sistem-tasarimi', 'mulakat-cercevesi'),
        lesson('sistem-tasarimi', 'olcekleme-temelleri'),
        lesson('sistem-tasarimi', 'kapasite-tahmini'),
        lesson('sistem-tasarimi', 'onbellek-ve-mesaj-kuyruklari'),
        lesson('sistem-tasarimi', 'veri-depolama-ve-veritabani-secimi'),
        lesson('sistem-tasarimi', 'url-kisaltici'),
        lesson('sistem-tasarimi', 'haber-akisi'),
        lesson('sistem-tasarimi', 'sohbet-uygulamasi'),
        quiz('sistem-tasarimi-temelleri'),
      ],
    },
    behavioral,
  ],
};

export const roles: readonly Role[] = [dotnetBackend, frontend, fullStack, bigTech];

export const findRole = (slug: string) => roles.find((role) => role.slug === slug);

/** Bir rolün dersleri (tekrarlar tek sayılır). */
export const roleLessons = (role: Role) => {
  const seen = new Map<string, { track: string; lesson: string }>();
  for (const item of role.stages.flatMap((stage) => stage.items))
    if (item.kind === 'lesson') seen.set(`${item.track}/${item.lesson}`, { track: item.track, lesson: item.lesson });
  return [...seen.values()];
};

/** Rolde geçen bütün yollar: ders başlıkları ve tamamlanma durumu bu yolların verisinden okunur. */
export const roleTracks = (role: Role) =>
  [...new Set(role.stages.flatMap((stage) => stage.items).flatMap((item) => (item.kind === 'lesson' || item.kind === 'track' ? [item.track] : [])))];

export const roleItemPath = (item: RoleItem): string => {
  switch (item.kind) {
    case 'lesson':
      return `/tracks/${item.track}/${item.lesson}`;
    case 'quiz':
      return `/quizzes/${item.quiz}`;
    case 'track':
      return `/tracks/${item.track}`;
    case 'problems': {
      const params = new URLSearchParams({ tag: item.tags.join(',') });
      if (item.difficulties?.length) params.set('difficulty', item.difficulties.join(','));
      return `/problems?${params.toString().replace(/%2C/g, ',')}`;
    }
  }
};
