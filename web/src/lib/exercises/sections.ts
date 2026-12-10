/**
 * Ders Markdown'ını "## " başlıklarından böler. İlk parça ilk başlıktan önceki giriştir; `i + 1`. parça,
 * alıştırmaların `section: i` ile bağlandığı bölümdür. Kod blokları içindeki satırlar başlık sayılmaz;
 * sunucudaki ContentLoader.SectionHeadings aynı kuralı uygular.
 */
export function splitSections(markdown: string): string[] {
  const chunks: string[][] = [[]];
  let inFence = false;

  for (const line of markdown.split('\n')) {
    if (line.trimStart().startsWith('```')) {
      inFence = !inFence;
    } else if (!inFence && line.startsWith('## ')) {
      chunks.push([]);
    }

    chunks[chunks.length - 1].push(line);
  }

  return chunks.map((chunk) => chunk.join('\n').trim());
}

/** Dersin bir adımı: solda gösterilen ders parçaları (`splitSections` sıraları) ve sağdaki alıştırma. */
export interface LessonStep {
  chunks: number[];
  exercise: number;
}

/**
 * Dersi alıştırma başına bir adıma böler. Her adım, önceki adımın kaldığı yerden alıştırmanın bağlı olduğu
 * bölüme kadar olan metni taşır; ilk adım girişi de içerir. Aynı bölüme bağlı ikinci bir alıştırma o bölümü
 * yeniden gösterir. Son alıştırmadan sonra kalan bölümler son adıma eklenir; böylece metnin tamamı görünür.
 */
export function buildSteps(chunkCount: number, sections: readonly number[]): LessonStep[] {
  const steps: LessonStep[] = [];
  let shown = -1;

  sections.forEach((section, exercise) => {
    const target = Math.min(section + 1, chunkCount - 1);
    const chunks: number[] = [];
    if (target > shown) {
      for (let chunk = shown + 1; chunk <= target; chunk++) chunks.push(chunk);
      shown = target;
    } else {
      chunks.push(target);
    }
    steps.push({ chunks, exercise });
  });

  const last = steps.at(-1);
  if (last) for (let chunk = shown + 1; chunk < chunkCount; chunk++) last.chunks.push(chunk);

  return steps;
}
