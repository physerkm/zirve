// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { areEqual } from './compare';

describe('areEqual', () => {
  it('compares exactly by default, with a tolerance only for fractions', () => {
    expect(areEqual([1, 2, 3], [1, 2, 3], 'exact')).toBe(true);
    expect(areEqual([1, 2, 3], [3, 2, 1], 'exact')).toBe(false);
    expect(areEqual(0.1 + 0.2, 0.3, 'exact')).toBe(true);
    expect(areEqual(2.5, 2.5000001, 'exact')).toBe(true);
    expect(areEqual(2.5, 2.51, 'exact')).toBe(false);
    // Tam sayılarda tolerans yok.
    expect(areEqual(1000000000, 1000000001, 'exact')).toBe(false);
    expect(areEqual('abc', 'abc', 'exact')).toBe(true);
    expect(areEqual(null, null, 'exact')).toBe(true);
    expect(areEqual(null, [], 'exact')).toBe(false);
    expect(areEqual({ a: 1, b: [2] }, { b: [2], a: 1 }, 'exact')).toBe(true);
  });

  it('treats a missing result as a failure', () => {
    expect(areEqual(null, undefined, 'exact')).toBe(false);
  });

  it('ignores the order of the outer array in unordered mode', () => {
    expect(areEqual([0, 1], [1, 0], 'unordered')).toBe(true);
    expect(areEqual([[1, 2], [3]], [[3], [1, 2]], 'unordered')).toBe(true);
    expect(areEqual([[1, 2], [3]], [[3], [2, 1]], 'unordered')).toBe(false);
    expect(areEqual([1, 1, 2], [1, 2, 2], 'unordered')).toBe(false);
  });

  it('ignores the order of nested arrays too in unordered-nested mode', () => {
    expect(areEqual([['eat', 'tea'], ['bat']], [['bat'], ['tea', 'eat']], 'unordered-nested')).toBe(true);
    expect(areEqual([['eat', 'tea'], ['bat']], [['bat'], ['tea']], 'unordered-nested')).toBe(false);
  });

  it('validates topological orders against the input', () => {
    const args = [4, [[1, 0], [2, 0], [3, 1], [3, 2]]];
    expect(areEqual([0, 1, 2, 3], [0, 2, 1, 3], 'topological-order', args)).toBe(true);
    expect(areEqual([0, 1, 2, 3], [0, 1, 2, 3], 'topological-order', args)).toBe(true);
    expect(areEqual([0, 1, 2, 3], [1, 0, 2, 3], 'topological-order', args)).toBe(false);
    expect(areEqual([0, 1, 2, 3], [0, 1, 2], 'topological-order', args)).toBe(false);
    expect(areEqual([0, 1, 2, 3], [0, 1, 1, 3], 'topological-order', args)).toBe(false);
    // Döngü varsa beklenen boş dizidir; sonuç da boş olmalı.
    const cycle = [2, [[0, 1], [1, 0]]];
    expect(areEqual([], [], 'topological-order', cycle)).toBe(true);
    expect(areEqual([], [0, 1], 'topological-order', cycle)).toBe(false);
  });
});
