import type { Json } from '@/lib/types';

/**
 * Beklenen ve gerçek sonucu karşılaştırır. Sunucudaki ResultComparer.cs ve TopologicalOrder.cs ile aynı kurallar:
 * tarayıcıda ve sunucuda değerlendirilen bir çözüm aynı hükmü almalı (bkz. compare.test.ts ve parity.test.ts).
 */

const Tolerance = 1e-6;

export function areEqual(expected: Json, actual: Json | undefined, mode: string, args?: Json): boolean {
  if (actual === undefined) return false;
  if (mode === 'topological-order') return topologicalOrderMatches(expected, actual, args);

  const sortTop = mode === 'unordered' || mode === 'unordered-nested';
  const sortNested = mode === 'unordered-nested';
  return treeEquals(normalize(expected, sortTop, sortNested), normalize(actual, sortTop, sortNested));
}

/** Sırası önemsiz dizileri, karşılaştırmadan önce kararlı bir sıraya sokar. */
function normalize(node: Json, sortThis: boolean, sortChildren: boolean): Json {
  if (!Array.isArray(node)) return node;
  const items = node.map((item) => normalize(item, sortChildren, sortChildren));
  if (sortThis) items.sort(order);
  return items;
}

function rank(node: Json): number {
  if (node === null) return 0;
  if (typeof node === 'boolean') return 1;
  if (typeof node === 'number') return 2;
  if (typeof node === 'string') return 3;
  if (Array.isArray(node)) return 4;
  return 5;
}

/** Herhangi iki JSON değeri arasında tutarlı (tam) bir sıralama tanımlar. */
function order(left: Json, right: Json): number {
  const byRank = rank(left) - rank(right);
  if (byRank !== 0) return Math.sign(byRank);

  if (typeof left === 'boolean' && typeof right === 'boolean') return Number(left) - Number(right);
  if (typeof left === 'number' && typeof right === 'number') return left < right ? -1 : left > right ? 1 : 0;
  // Sıralı (ordinal) karşılaştırma: C#'taki string.CompareOrdinal gibi UTF-16 kod birimlerine göre.
  if (typeof left === 'string' && typeof right === 'string') return left < right ? -1 : left > right ? 1 : 0;

  if (Array.isArray(left) && Array.isArray(right)) {
    for (let i = 0; i < Math.min(left.length, right.length); i++) {
      const result = order(left[i], right[i]);
      if (result !== 0) return result;
    }
    return Math.sign(left.length - right.length);
  }

  if (isObject(left) && isObject(right)) {
    const a = sortedEntries(left);
    const b = sortedEntries(right);
    for (let i = 0; i < Math.min(a.length, b.length); i++) {
      if (a[i][0] !== b[i][0]) return a[i][0] < b[i][0] ? -1 : 1;
      const result = order(a[i][1], b[i][1]);
      if (result !== 0) return result;
    }
    return Math.sign(a.length - b.length);
  }

  return 0;
}

function treeEquals(left: Json, right: Json): boolean {
  if (left === null || right === null) return left === right;
  if (typeof left === 'number' && typeof right === 'number') return numbersEqual(left, right);
  if (typeof left !== 'object' || typeof right !== 'object') return left === right;

  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return false;
    return left.every((item, index) => treeEquals(item, right[index]));
  }

  const keys = Object.keys(left);
  return (
    keys.length === Object.keys(right).length &&
    keys.every((key) => Object.prototype.hasOwnProperty.call(right, key) && treeEquals(left[key], right[key]))
  );
}

function numbersEqual(a: number, b: number): boolean {
  if (Number.isNaN(a) || Number.isNaN(b)) return Number.isNaN(a) && Number.isNaN(b);
  // Tam sayılar birebir karşılaştırılır; tolerans yalnızca ondalıklı sonuçlar içindir.
  if (Number.isInteger(a) && Number.isInteger(b)) return a === b;
  return Math.abs(a - b) <= Tolerance * Math.max(1, Math.abs(a), Math.abs(b));
}

type JsonObject = { [key: string]: Json };

const isObject = (value: Json): value is JsonObject => typeof value === 'object' && value !== null && !Array.isArray(value);

const sortedEntries = (value: JsonObject) => Object.entries(value).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

// ---------------------------------------------------------------- topolojik sıralama

/**
 * Fonksiyon (n, edges) alır; [a, b] kenarı b'nin a'dan önce gelmesi gerektiğini söyler. Beklenen değer boş diziyse
 * (döngü var) sonuç da boş olmalı; değilse sonuç 0..n-1'in bütün kenarlara uyan bir sıralaması olmalı.
 */
function topologicalOrderMatches(expected: Json, actual: Json, args: Json | undefined): boolean {
  if (!Array.isArray(expected) || !Array.isArray(actual)) return false;
  return expected.length === 0 ? actual.length === 0 : isValidOrder(actual, args);
}

const isInt32 = (value: Json): value is number => typeof value === 'number' && Number.isInteger(value) && Math.abs(value) <= 2 ** 31 - 1;

function isValidOrder(orderValues: Json[], args: Json | undefined): boolean {
  if (!Array.isArray(args) || args.length !== 2) return false;
  const [count, edges] = args;
  if (!isInt32(count) || count < 0 || !Array.isArray(edges) || orderValues.length !== count) return false;

  const pairs: [number, number][] = [];
  for (const edge of edges) {
    if (!Array.isArray(edge) || edge.length !== 2 || !isInt32(edge[0]) || !isInt32(edge[1])) return false;
    pairs.push([edge[0], edge[1]]);
  }

  const position = new Array<number>(count).fill(-1);
  for (let index = 0; index < orderValues.length; index++) {
    const node = orderValues[index];
    if (!isInt32(node) || node < 0 || node >= count || position[node] >= 0) return false;
    position[node] = index;
  }

  return pairs.every(([after, before]) => after >= 0 && after < count && before >= 0 && before < count && position[before] < position[after]);
}
