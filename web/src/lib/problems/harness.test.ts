// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { ProblemSpec } from '@/lib/types';
import { runHarness, type HarnessEvent, type HarnessRequest } from './harness';
import { judge, type ProblemTest } from './judge';

const twoSum: ProblemSpec = {
  kind: 'function',
  name: 'twoSum',
  params: [
    { name: 'nums', type: 'int[]' },
    { name: 'target', type: 'int' },
  ],
  returns: 'int[]',
  methods: [],
  compare: 'unordered',
};

const twoSumTests: ProblemTest[] = [
  { id: 0, args: [[2, 7, 11, 15], 9], expected: [0, 1], sample: true },
  { id: 1, args: [[3, 2, 4], 6], expected: [1, 2], sample: false },
];

function run(code: string, spec: ProblemSpec, tests: ProblemTest[], reportLines = true) {
  const events: HarnessEvent[] = [];
  const request: HarnessRequest = { code, spec, tests, locale: 'tr', reportLines };
  runHarness(request, (event) => events.push(event));

  const compile = events.find((event) => event.type === 'compileError');
  const outcomes = events.flatMap((event) => (event.type === 'test' ? [event.outcome] : []));
  return judge({
    spec,
    tests,
    outcomes,
    compileErrors: compile && compile.type === 'compileError' ? [{ line: compile.line, column: compile.column, message: compile.message }] : [],
    end: { kind: 'completed' },
    durationMs: 0,
    locale: 'tr',
  });
}

describe('runHarness + judge', () => {
  it('accepts a correct solution and keeps console output per test', () => {
    const result = run(
      `function twoSum(nums, target) {
        const seen = new Map();
        for (let i = 0; i < nums.length; i++) {
          if (seen.has(target - nums[i])) { console.log('bulundu', i); return [i, seen.get(target - nums[i])]; }
          seen.set(nums[i], i);
        }
      }`,
      twoSum,
      twoSumTests,
    );

    expect(result.verdict).toBe('accepted');
    expect(result.passedCount).toBe(2);
    expect(result.tests[0].stdout).toBe('bulundu 1');
    expect(result.tests[1].sample).toBe(false);
  });

  it('reports a wrong answer with the actual value', () => {
    const result = run('function twoSum() { return [0, 1]; }', twoSum, twoSumTests);
    expect(result.verdict).toBe('wrongAnswer');
    expect(result.tests.map((test) => test.status)).toEqual(['passed', 'failed']);
    expect(result.tests[1].actual).toEqual([0, 1]);
  });

  it('reports runtime errors with the line in the user code', () => {
    const result = run('function twoSum(nums) {\n  return nums.missing.length;\n}', twoSum, twoSumTests);
    expect(result.verdict).toBe('runtimeError');
    expect(result.tests[0].error).toMatch(/^TypeError:/);
    expect(result.tests[0].errorLine).toBe(2);
  });

  it('turns syntax errors into a compile error', () => {
    const result = run('function twoSum(nums {', twoSum, twoSumTests);
    expect(result.verdict).toBe('compileError');
    expect(result.diagnostics[0].message).toMatch(/SyntaxError/);
    expect(result.tests).toEqual([]);
  });

  it('explains a renamed function and rejects async functions', () => {
    expect(run('function iki() { return []; }', twoSum, twoSumTests).tests[0].error).toMatch(/"twoSum" adında bir fonksiyon bulunamadı/);
    expect(run('async function twoSum() { return [0, 1]; }', twoSum, twoSumTests).tests[0].error).toMatch(/Promise/);
  });

  it('fails every test when the code throws while loading', () => {
    const result = run('throw new Error("yükleme");\nfunction twoSum() {}', twoSum, twoSumTests);
    expect(result.tests.every((test) => test.status === 'error' && test.error === 'Error: yükleme')).toBe(true);
  });

  it('converts linked lists both ways and lets user code shadow ListNode', () => {
    const spec: ProblemSpec = { kind: 'function', name: 'reverseList', params: [{ name: 'head', type: 'ListNode' }], returns: 'ListNode', methods: [], compare: 'exact' };
    const tests: ProblemTest[] = [
      { id: 0, args: [[1, 2, 3]], expected: [3, 2, 1], sample: true },
      { id: 1, args: [[]], expected: [], sample: false },
    ];
    const reverse = `function reverseList(head) {
      let previous = null;
      while (head) { const next = head.next; head.next = previous; previous = head; head = next; }
      return previous;
    }`;

    expect(run(reverse, spec, tests).verdict).toBe('accepted');
    expect(run(`class ListNode { constructor(val = 0, next = null) { this.val = val; this.next = next; } }\n${reverse}`, spec, tests).verdict).toBe('accepted');
  });

  it('builds binary trees from level-order arrays', () => {
    const spec: ProblemSpec = { kind: 'function', name: 'invertTree', params: [{ name: 'root', type: 'TreeNode' }], returns: 'TreeNode', methods: [], compare: 'exact' };
    const tests: ProblemTest[] = [{ id: 0, args: [[4, 2, 7, 1, 3, 6, 9]], expected: [4, 7, 2, 9, 6, 3, 1], sample: true }];
    const code = `function invertTree(root) {
      if (!root) return null;
      [root.left, root.right] = [invertTree(root.right), invertTree(root.left)];
      return root;
    }`;
    expect(run(code, spec, tests).verdict).toBe('accepted');
  });

  it('runs class problems as a sequence of operations', () => {
    const spec: ProblemSpec = {
      kind: 'class',
      name: 'MinStack',
      params: [],
      returns: 'void',
      methods: [
        { name: 'push', params: [{ name: 'value', type: 'int' }], returns: 'void' },
        { name: 'pop', params: [], returns: 'void' },
        { name: 'getMin', params: [], returns: 'int' },
      ],
      compare: 'exact',
    };
    const tests: ProblemTest[] = [
      { id: 0, args: [[], [5], [3], [], [], []], ops: ['MinStack', 'push', 'push', 'getMin', 'pop', 'getMin'], expected: [null, null, null, 3, null, 5], sample: true },
    ];
    const code = `class MinStack {
      constructor() { this.items = []; }
      push(value) { this.items.push([value, Math.min(value, this.items.length ? this.items[this.items.length - 1][1] : value)]); }
      pop() { this.items.pop(); }
      getMin() { return this.items[this.items.length - 1][1]; }
    }`;

    expect(run(code, spec, tests).verdict).toBe('accepted');
    expect(run(code.replace('getMin()', 'minimum()'), spec, tests).tests[0].error).toMatch(/"getMin" metodu bulunamadı/);
  });

  it('marks the test that was running as timed out and skips the rest', () => {
    const result = judge({
      spec: twoSum,
      tests: [...twoSumTests, { id: 2, args: [[1, 2], 3], expected: [0, 1], sample: false }],
      outcomes: [{ id: 0, actual: [0, 1], ms: 1 }],
      end: { kind: 'timeout' },
      durationMs: 3000,
      locale: 'tr',
    });

    expect(result.verdict).toBe('timeLimitExceeded');
    expect(result.tests.map((test) => test.status)).toEqual(['passed', 'timeout', 'skipped']);
  });
});
