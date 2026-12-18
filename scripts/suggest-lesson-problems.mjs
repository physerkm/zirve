#!/usr/bin/env node
// Algoritma derslerine, problemlerin etiketlerinden pratik problemi önerir.
//
//   node scripts/suggest-lesson-problems.mjs
//
// Öneri yalnızca bir başlangıçtır: asıl liste dersin ön bilgisindeki `problems:` alanıdır ve elle gözden geçirilir.
// Betik dosyalara yazmaz; her ders için önerilen listeyi, dersteki mevcut listeyle karşılaştırarak yazdırır.
// Yeni problem eklendiğinde ya da bir ders genişlediğinde çalıştırıp farkları değerlendirin.
//
// Kurallar:
//   1. Bir problem, etiketlerinin gerektirdiği EN İLERİ dersin adayıdır (ön koşul sırası): "dizi + hash tablosu +
//      kayan pencere" isteyen problem, kayan pencerenin anlatıldığı dersin adayıdır; daha önceki dersinki değil.
//      Böylece bir problem tek bir derste önerilir ve öğrenci henüz görmediği bir tekniğe takılmaz.
//   2. Hiçbir derste anlatılmayan bir teknik (geri izleme, trie, birlik-bul) isteyen problem önerilmez.
//   3. Ders başına en fazla 5 problem; kolay bir problemle başlar, kolaydan zora sıralanır.
//   4. Dersin her alt konusundan (ör. ağaç, BST, heap, ızgarada DFS, topolojik sıralama) en az bir problem seçilir;
//      alt konuyu asıl konusu (ilk etiketi) olarak taşıyan problem önce gelir.
//   5. Ders metninde adı geçen problemler (ör. "Üç Sayının Toplamı") öne alınır.
//   6. Kalan yerler, dersin etiketleriyle en çok örtüşen problemlerle ve karışık zorlukla doldurulur.
import { readdirSync, readFileSync } from 'node:fs';

const root = new URL('../content/', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8').replace(/\r\n/g, '\n');

// Okuma sırasıyla algoritma dersleri ve her birinin anlattığı problem etiketleri.
const lessons = [
  { file: 'lessons/algoritmalar/temeller/01-karmasiklik-analizi.md', tags: [] },
  { file: 'lessons/algoritmalar/temeller/02-diziler-ve-hash-tablolari.md', tags: ['hash-tablosu'] },
  { file: 'lessons/algoritmalar/kaliplar/01-iki-isaretci-ve-kayan-pencere.md', tags: ['iki-isaretci', 'kayan-pencere'], subtopics: [['iki-isaretci'], ['kayan-pencere']] },
  { file: 'lessons/algoritmalar/kaliplar/02-ikili-arama.md', tags: ['ikili-arama'] },
  { file: 'lessons/algoritmalar/veri-yapilari/01-bagli-liste-yigin-kuyruk.md', tags: ['bagli-liste', 'yigin', 'kuyruk'], subtopics: [['bagli-liste'], ['yigin'], ['kuyruk']] },
  {
    file: 'lessons/algoritmalar/veri-yapilari/02-agaclar-ve-graflar.md',
    tags: ['agac', 'ikili-arama-agaci', 'heap', 'graf', 'dfs', 'bfs', 'topolojik-siralama'],
    subtopics: [['agac'], ['ikili-arama-agaci'], ['heap'], ['graf', 'matris'], ['topolojik-siralama']],
  },
  { file: 'lessons/algoritmalar/ileri/01-dinamik-programlama.md', tags: ['dinamik-programlama'] },
];

const untaught = new Set(['geri-izleme', 'trie', 'birlik-bul']);
const maxPerLesson = 5;
const quota = { easy: 2, medium: 2, hard: 1 };
const difficultyRank = { easy: 0, medium: 1, hard: 2 };

const frontMatter = (text) => /^---\n([\s\S]*?)\n---/.exec(text)?.[1] ?? '';
const field = (front, name) => new RegExp(`^${name}:\\s*(.*)$`, 'm').exec(front)?.[1]?.trim() ?? '';
const list = (value) => value.replace(/[[\]]/g, '').split(',').map((item) => item.trim()).filter(Boolean);

const problems = readdirSync(new URL('problems/', root))
  .filter((file) => /^\d+-.+\.md$/.test(file))
  .map((file) => {
    const front = frontMatter(read(`problems/${file}`));
    const [, number, slug] = /^(\d+)-(.+)\.md$/.exec(file);
    return { number: Number(number), slug, title: field(front, 'title'), difficulty: field(front, 'difficulty'), tags: list(field(front, 'tags')) };
  });

const lessonOfTag = new Map();
lessons.forEach((lesson, index) => lesson.tags.forEach((tag) => lessonOfTag.set(tag, index)));

const texts = lessons.map((lesson) => read(lesson.file));
const bodies = texts.map((text) => text.toLocaleLowerCase('tr'));

// Kural 1 ve 2: her problemi tek bir dersin aday havuzuna koy.
const pools = lessons.map(() => []);
for (const problem of problems) {
  if (problem.tags.some((tag) => untaught.has(tag))) continue;
  const indexes = problem.tags.filter((tag) => lessonOfTag.has(tag)).map((tag) => lessonOfTag.get(tag));
  if (indexes.length === 0) continue;

  const target = Math.max(...indexes);
  const lessonTags = new Set(lessons[target].tags);
  const mentioned = bodies[target].includes(problem.title.toLocaleLowerCase('tr'));
  const score = (mentioned ? 10 : 0) + (lessonTags.has(problem.tags[0]) ? 2 : 0) + problem.tags.filter((tag) => lessonTags.has(tag)).length;
  pools[target].push({ ...problem, mentioned, score });
}

function suggest(lesson, pool) {
  pool.sort((a, b) => b.score - a.score || difficultyRank[a.difficulty] - difficultyRank[b.difficulty] || a.number - b.number);
  const picked = [];
  const left = { ...quota };
  const take = (problem) => {
    if (!problem || picked.includes(problem) || picked.length >= maxPerLesson) return;
    picked.push(problem);
    left[problem.difficulty]--;
  };

  take(pool.find((problem) => problem.difficulty === 'easy'));
  for (const group of lesson.subtopics ?? []) {
    const covers = (problem) => group.every((tag) => problem.tags.includes(tag));
    if (picked.some(covers)) continue;
    const primary = (problem) => (group.includes(problem.tags[0]) ? 1 : 0);
    take(pool.filter((problem) => covers(problem) && !picked.includes(problem)).sort((a, b) => primary(b) - primary(a))[0]);
  }
  for (const problem of pool) if (problem.mentioned) take(problem);
  for (const problem of pool) if (left[problem.difficulty] > 0) take(problem);
  for (const problem of pool) take(problem);

  return picked.sort((a, b) => difficultyRank[a.difficulty] - difficultyRank[b.difficulty] || a.number - b.number);
}

let differences = 0;
lessons.forEach((lesson, index) => {
  const front = frontMatter(texts[index]);
  const current = list(field(front, 'problems'));
  const picked = suggest(lesson, pools[index]);
  const same = picked.length === current.length && picked.every((problem, i) => problem.slug === current[i]);
  if (!same) differences++;

  console.log(`\n${field(front, 'title')} (${lesson.file})`);
  console.log(`  aday: ${pools[index].length}, ${same ? 'dersteki listeyle aynı' : 'DERSTEKİ LİSTEDEN FARKLI'}`);
  for (const problem of picked) {
    console.log(`  - ${problem.number}. ${problem.title} [${problem.difficulty}] (${problem.tags.join(', ')})${problem.mentioned ? ' — derste adı geçiyor' : ''}`);
  }
  if (picked.length > 0) console.log(`  problems: [${picked.map((problem) => problem.slug).join(', ')}]`);
  if (!same && current.length > 0) console.log(`  dersteki: [${current.join(', ')}]`);
});

console.log(`\n${differences === 0 ? 'Bütün öneriler derslerdeki listelerle aynı.' : `${differences} derste öneri farklı; gözden geçirin.`}`);
