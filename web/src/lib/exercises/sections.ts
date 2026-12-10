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
