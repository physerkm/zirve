import { describe, expect, it } from 'vitest';
import { filterAndSort, nextSort, parseList, parseSort, type ProblemFilters } from './problemFilters';
import type { ProblemListItem } from './types';

const problem = (number: number, title: string, difficulty: ProblemListItem['difficulty'], tags: string[], status?: ProblemListItem['status']): ProblemListItem => ({
  slug: `p${number}`,
  number,
  title,
  difficulty,
  tags,
  languages: ['csharp'],
  status,
});

const problems = [
  problem(1, 'İki Sayının Toplamı', 'easy', ['dizi', 'hash-tablosu'], 'solved'),
  problem(2, 'Ağaç Derinliği', 'medium', ['agac'], 'attempted'),
  problem(3, 'Çarpım Dizisi', 'hard', ['dizi']),
  problem(4, 'Bağlı Liste Ters Çevirme', 'easy', ['bagli-liste']),
  problem(5, 'Kelime Arama', 'medium', ['geri-izleme', 'dizi']),
];

const none: ProblemFilters = { query: '', difficulties: [], tags: [], statuses: [], sort: null, lang: 'tr-TR' };
const numbers = (items: ProblemListItem[]) => items.map((item) => item.number);

describe('problem süzgeçleri', () => {
  it('çoklu seçimi virgülle ayrılmış adres değerinden okur', () => {
    expect(parseList('easy,medium')).toEqual(['easy', 'medium']);
    expect(parseList('easy,,')).toEqual(['easy']);
    expect(parseList(null)).toEqual([]);
  });

  it('bir grubun içinde "veya", gruplar arasında "ve" uygular', () => {
    expect(numbers(filterAndSort(problems, { ...none, difficulties: ['easy', 'hard'] }))).toEqual([1, 3, 4]);
    expect(numbers(filterAndSort(problems, { ...none, tags: ['agac', 'bagli-liste'] }))).toEqual([2, 4]);
    expect(numbers(filterAndSort(problems, { ...none, difficulties: ['medium'], tags: ['dizi'] }))).toEqual([5]);
  });

  it('durumu olmayan problemi "çözülmedi" sayar', () => {
    expect(numbers(filterAndSort(problems, { ...none, statuses: ['todo'] }))).toEqual([3, 4, 5]);
  });

  it('ada ya da tam numaraya göre arar', () => {
    expect(numbers(filterAndSort(problems, { ...none, query: 'dizi' }))).toEqual([3]);
    expect(numbers(filterAndSort(problems, { ...none, query: '4' }))).toEqual([4]);
  });

  it('ada göre Türkçe alfabe sırasıyla sıralar', () => {
    const sorted = filterAndSort(problems, { ...none, sort: { key: 'title', direction: 'asc' } });
    expect(sorted.map((item) => item.title)).toEqual(['Ağaç Derinliği', 'Bağlı Liste Ters Çevirme', 'Çarpım Dizisi', 'İki Sayının Toplamı', 'Kelime Arama']);
  });

  it('zorluğa göre sıralar; eşitlikte numara sırasını korur', () => {
    expect(numbers(filterAndSort(problems, { ...none, sort: { key: 'difficulty', direction: 'asc' } }))).toEqual([1, 4, 2, 5, 3]);
    expect(numbers(filterAndSort(problems, { ...none, sort: { key: 'difficulty', direction: 'desc' } }))).toEqual([3, 2, 5, 1, 4]);
  });

  it('sıralama yokken girdi dizisini değiştirmeden numara sırasını korur', () => {
    const input = [...problems].reverse();
    filterAndSort(input, { ...none, sort: { key: 'title', direction: 'asc' } });
    expect(numbers(input)).toEqual([5, 4, 3, 2, 1]);
    expect(numbers(filterAndSort(problems, none))).toEqual([1, 2, 3, 4, 5]);
  });

  it('aynı sütuna tıklamak artan → azalan → varsayılan döngüsünü izler', () => {
    expect(nextSort(null, 'title')).toBe('title');
    expect(nextSort(parseSort('title'), 'title')).toBe('-title');
    expect(nextSort(parseSort('-title'), 'title')).toBe('');
    expect(nextSort(parseSort('-title'), 'difficulty')).toBe('difficulty');
  });

  it('tanınmayan sıralama değerini yok sayar', () => {
    expect(parseSort('bilinmeyen')).toBeNull();
    expect(parseSort('-difficulty')).toEqual({ key: 'difficulty', direction: 'desc' });
  });
});
