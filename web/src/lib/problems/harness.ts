import { formatLogArgs } from '@/lib/exercises/inspect';
import type { Json, ProblemSpec } from '@/lib/types';

// Locale'in kendisi (i18n/locale.ts) DOM'a dayanır; bu modül Node'da da derlenir ve çalışır.
export type Locale = 'tr' | 'en';

/**
 * Problem çözümlerini tarayıcıda çalıştıran koşucu: sunucudaki src/Zirve.Runner/Node/harness.mjs'in "test modu".
 * Ortamdan bağımsızdır: tarayıcıda her çalıştırma için yeni bir Web Worker'da (judge.worker.ts), testlerde doğrudan
 * Node.js'te çağrılır. Argümanlar problem imzasına göre dönüştürülür (bağlı liste, ağaç), fonksiyon ya da sınıf
 * çağrılır ve her testin sonucu bildirilir. Sonucu beklenenle karşılaştırmak judge.ts'nin işidir.
 *
 * Süre sınırı burada değil, worker'ı çalıştıran tarafta uygulanır: zaman uyumlu bir sonsuz döngü ancak worker
 * sonlandırılarak durdurulabilir. Bu yüzden her test, biter bitmez ayrı bir olay olarak bildirilir.
 */

export interface HarnessTest {
  id: number;
  args: Json[];
  ops?: string[] | null;
}

export interface HarnessRequest {
  /** Çalıştırılacak JavaScript; TypeScript çözümlerinde derlenmiş hali. */
  code: string;
  spec: ProblemSpec;
  tests: HarnessTest[];
  locale: Locale;
  /** Hata satırları bildirilsin mi? Derlenmiş TypeScript'te satırlar kaynakla örtüşmeyebilir. */
  reportLines: boolean;
}

export interface HarnessOutcome {
  id: number;
  actual?: Json;
  error?: string;
  line?: number;
  stdout?: string;
  ms: number;
}

export type HarnessEvent =
  | { type: 'compileError'; message: string; line: number; column: number }
  | { type: 'test'; outcome: HarnessOutcome };

const IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*$/;
const MAX_NODES = 200000;
// Test başına 64 K, bütün testler için toplam 400 K karakter: sunucudaki sınırlarla aynı.
const LOG_LIMIT = 65536;
const LOG_BUDGET = 409600;

class HarnessError extends Error {}

// ---------------------------------------------------------------- bağlı liste ve ağaç

function ListNode(this: { val: unknown; next: unknown }, val?: unknown, next?: unknown) {
  this.val = val === undefined ? 0 : val;
  this.next = next === undefined ? null : next;
}

function TreeNode(this: { val: unknown; left: unknown; right: unknown }, val?: unknown, left?: unknown, right?: unknown) {
  this.val = val === undefined ? 0 : val;
  this.left = left === undefined ? null : left;
  this.right = right === undefined ? null : right;
}

type ListNodeShape = { val: unknown; next: ListNodeShape | null };
type TreeNodeShape = { val: unknown; left: TreeNodeShape | null; right: TreeNodeShape | null };
type NodeConstructor<T> = new (val?: unknown) => T;

const NewListNode = ListNode as unknown as NodeConstructor<ListNodeShape>;
const NewTreeNode = TreeNode as unknown as NodeConstructor<TreeNodeShape>;

/** Kullanıcı kodu, sunucudaki gibi ListNode ve TreeNode'u genel kapsamda bulur; kendi tanımı bunları gölgeler. */
function installNodeTypes() {
  const scope = globalThis as Record<string, unknown>;
  scope.ListNode ??= ListNode;
  scope.TreeNode ??= TreeNode;
}

function messages(locale: Locale) {
  const t = (turkish: string, english: string) => (locale === 'en' ? english : turkish);
  return {
    listCycle: t('Döndürülen bağlı listede döngü var ya da liste çok uzun.', 'The returned linked list has a cycle or is too long.'),
    treeCycle: t('Döndürülen ağaçta döngü var ya da ağaç çok büyük.', 'The returned tree has a cycle or is too large.'),
    thrown: t('Fırlatılan değer: ', 'Thrown value: '),
    noFunction: (name: string) =>
      t(`"${name}" adında bir fonksiyon bulunamadı. Fonksiyon adını değiştirmeyin.`, `No function named "${name}" was found. Do not rename the function.`),
    noAsync: t('Bu problemde Promise döndüren (async) fonksiyonlar desteklenmiyor.', 'Functions that return a Promise (async) are not supported in this problem.'),
    noClass: (name: string) =>
      t(`"${name}" adında bir sınıf bulunamadı. Sınıf adını değiştirmeyin.`, `No class named "${name}" was found. Do not rename the class.`),
    noMethod: (name: string) =>
      t(`"${name}" metodu bulunamadı. Metot adlarını değiştirmeyin.`, `No method "${name}" was found. Do not rename the methods.`),
    invalidName: t('Geçersiz fonksiyon/sınıf adı.', 'Invalid function/class name.'),
    truncated: t('\n… (çıktı kesildi)', '\n… (output truncated)'),
  };
}

type Text = ReturnType<typeof messages>;

function createCodec(text: Text) {
  const toList = (values: unknown[], pos = -1) => {
    let head: ListNodeShape | null = null;
    let tail: ListNodeShape | null = null;
    let cycleTarget: ListNodeShape | null = null;
    for (let i = 0; i < values.length; i++) {
      const node = new NewListNode(values[i]);
      if (head === null) head = node;
      else tail!.next = node;
      if (i === pos) cycleTarget = node;
      tail = node;
    }
    if (tail !== null && cycleTarget !== null) tail.next = cycleTarget;
    return head;
  };

  const fromList = (head: ListNodeShape | null | undefined) => {
    const values: unknown[] = [];
    for (let node = head; node !== null && node !== undefined; node = node.next) {
      values.push(node.val);
      if (values.length > MAX_NODES) throw new HarnessError(text.listCycle);
    }
    return values;
  };

  const toTree = (values: unknown[]) => {
    if (values.length === 0 || values[0] === null) return null;
    const root = new NewTreeNode(values[0]);
    const queue = [root];
    let head = 0;
    let index = 1;
    while (head < queue.length && index < values.length) {
      const node = queue[head++];
      if (index < values.length && values[index] !== null) {
        node.left = new NewTreeNode(values[index]);
        queue.push(node.left);
      }
      index++;
      if (index < values.length && values[index] !== null) {
        node.right = new NewTreeNode(values[index]);
        queue.push(node.right);
      }
      index++;
    }
    return root;
  };

  const fromTree = (root: TreeNodeShape | null) => {
    const values: unknown[] = [];
    const queue: (TreeNodeShape | null | undefined)[] = [root];
    let head = 0;
    let visited = 0;
    while (head < queue.length) {
      const node = queue[head++];
      if (node === null || node === undefined) {
        values.push(null);
        continue;
      }
      if (++visited > MAX_NODES) throw new HarnessError(text.treeCycle);
      values.push(node.val);
      queue.push(node.left, node.right);
    }
    while (values.length > 0 && values[values.length - 1] === null) values.pop();
    return values;
  };

  const elementOf = (type: string) => {
    if (type.endsWith('[]')) return type.slice(0, -2);
    if (type.startsWith('List<') && type.endsWith('>')) return type.slice(5, -1);
    return null;
  };

  const hasNodes = (type: string) => type.includes('ListNode') || type.includes('TreeNode');

  const decode = (value: unknown, type: string): unknown => {
    if (type === 'ListNode') {
      if (Array.isArray(value)) return toList(value);
      if (value !== null && typeof value === 'object' && Array.isArray((value as { values?: unknown }).values)) {
        const { values, pos } = value as { values: unknown[]; pos?: unknown };
        return toList(values, typeof pos === 'number' ? pos : -1);
      }
      return null;
    }
    if (type === 'TreeNode') return Array.isArray(value) ? toTree(value) : null;
    const element = elementOf(type);
    if (element !== null && hasNodes(element) && Array.isArray(value)) return value.map((item) => decode(item, element));
    return value;
  };

  const encode = (value: unknown, type: string): unknown => {
    if (value === undefined) return null;
    if (type === 'ListNode') return value === null ? [] : fromList(value as ListNodeShape);
    if (type === 'TreeNode') return value === null ? [] : fromTree(value as TreeNodeShape);
    const element = elementOf(type);
    if (element !== null && hasNodes(element) && Array.isArray(value)) return value.map((item) => encode(item, element));
    return value;
  };

  return { decode, encode };
}

/** Sonucu JSON'a çevirir; sunucudaki gibi BigInt sayıya, Set diziye, Map nesneye dönüşür. */
function toJson(value: unknown): Json {
  const text = JSON.stringify(value, (_key, item: unknown) => {
    if (typeof item === 'bigint') return Number(item);
    if (item instanceof Set) return [...item];
    if (item instanceof Map) return Object.fromEntries(item);
    return item;
  });
  return text === undefined ? null : (JSON.parse(text) as Json);
}

// ---------------------------------------------------------------- hata satırı

// Function kurucusunun gövdesi, hata yığınında kaçıncı satırdan başlıyor (motora göre değişir).
let bodyFirstLine: number | null | undefined;

function stackLine(error: unknown): number | null {
  const stack = error instanceof Error ? (error.stack ?? '') : '';
  const match = /(?:<anonymous>|> Function|> AsyncFunction):(\d+):\d+/.exec(stack);
  return match ? Number(match[1]) : null;
}

function getBodyFirstLine(): number | null {
  if (bodyFirstLine === undefined) {
    try {
      new Function('throw new Error("probe")')();
    } catch (probe) {
      bodyFirstLine = stackLine(probe);
    }
  }
  return bodyFirstLine ?? null;
}

// ---------------------------------------------------------------- çalıştırma

export function runHarness(request: HarnessRequest, emit: (event: HarnessEvent) => void): void {
  const { spec, tests, locale } = request;
  const text = messages(locale);
  const codec = createCodec(text);
  const codeLines = request.code.split('\n').length;

  // ---- konsol: her testin çıktısı ayrı toplanır
  let logs: string[] = [];
  let size = 0;
  let budget = LOG_BUDGET;
  let truncated = false;

  const write = (args: unknown[]) => {
    if (truncated) return;
    const line = formatLogArgs(args);
    const limit = Math.min(LOG_LIMIT, budget);
    if (size + line.length > limit) {
      logs.push(line.slice(0, Math.max(0, limit - size)) + text.truncated);
      truncated = true;
      return;
    }
    size += line.length + 1;
    logs.push(line);
  };

  const drain = () => {
    const output = logs.join('\n');
    logs = [];
    budget = Math.max(0, budget - size);
    size = 0;
    truncated = false;
    return output;
  };

  const noop = () => {};
  const sandboxConsole = Object.freeze({
    log: (...args: unknown[]) => write(args),
    info: (...args: unknown[]) => write(args),
    warn: (...args: unknown[]) => write(args),
    error: (...args: unknown[]) => write(args),
    debug: (...args: unknown[]) => write(args),
    trace: (...args: unknown[]) => write(args),
    table: (...args: unknown[]) => write(args),
    dir: (value: unknown) => write([value]),
    assert: (condition: unknown, ...args: unknown[]) => {
      if (!condition) write(['Assertion failed' + (args.length ? ':' : ''), ...args]);
    },
    group: noop, groupCollapsed: noop, groupEnd: noop, time: noop, timeEnd: noop, timeLog: noop, count: noop, clear: noop,
  });

  const describe = (error: unknown): { error: string; line?: number } => {
    if (error instanceof HarnessError) return { error: error.message };
    if (error instanceof Error) {
      const line = stackLine(error);
      const first = getBodyFirstLine();
      // Gövdenin ilk satırı kullanıcının kodudur (önünde hazırlık satırı yok).
      const userLine = request.reportLines && line !== null && first !== null ? line - first + 1 : undefined;
      return {
        error: `${error.name || 'Error'}: ${error.message}`,
        line: userLine !== undefined && userLine >= 1 && userLine <= codeLines ? userLine : undefined,
      };
    }
    return { error: text.thrown + formatLogArgs([error]) };
  };

  if (!IDENTIFIER.test(spec.name)) {
    emit({ type: 'compileError', message: text.invalidName, line: 0, column: 0 });
    return;
  }

  installNodeTypes();

  // ---- derleme: kullanıcının kodu bir fonksiyonun gövdesi olur; sonunda istenen ada erişen bir kapanış döner.
  // Sunucudaki gibi katı kip (strict) dayatılmaz.
  let load: (console: unknown) => () => unknown;
  try {
    load = new Function('console', `${request.code}\n;return () => (typeof ${spec.name} === 'function' ? ${spec.name} : null);`) as typeof load;
  } catch (error) {
    const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    emit({ type: 'compileError', message, line: 0, column: 0 });
    return;
  }

  // ---- yükleme: kodun en üst düzeyi çalışır
  let lookup: () => unknown;
  try {
    lookup = load(sandboxConsole);
  } catch (error) {
    // Kod daha yüklenirken hata verdi: bütün testler aynı hatayla başarısız sayılır.
    const info = describe(error);
    const stdout = drain();
    tests.forEach((test, index) => {
      emit({ type: 'test', outcome: { id: test.id, error: info.error, line: info.line, ms: 0, stdout: index === 0 && stdout ? stdout : undefined } });
    });
    return;
  }

  const decodeAll = (values: unknown, params: { type: string }[]) =>
    (Array.isArray(values) ? values : []).map((value, index) => codec.decode(value, params[index] ? params[index].type : ''));

  const invokeFunction = (test: HarnessTest): Json => {
    const fn = lookup() as ((...args: unknown[]) => unknown) | null;
    if (fn === null) throw new HarnessError(text.noFunction(spec.name));
    const output = fn(...decodeAll(test.args, spec.params));
    if (output !== null && typeof output === 'object' && typeof (output as { then?: unknown }).then === 'function') {
      throw new HarnessError(text.noAsync);
    }
    return toJson(codec.encode(output, spec.returns));
  };

  const invokeClass = (test: HarnessTest): Json => {
    const Target = lookup() as (new (...args: unknown[]) => Record<string, unknown>) | null;
    if (Target === null) throw new HarnessError(text.noClass(spec.name));
    const ops = test.ops ?? [];
    const instance = new Target(...decodeAll(test.args[0], spec.params));
    const results: unknown[] = [null];
    for (let i = 1; i < ops.length; i++) {
      const operation = ops[i];
      const method = spec.methods.find((candidate) => candidate.name === operation);
      const member = instance[operation];
      if (typeof member !== 'function') throw new HarnessError(text.noMethod(operation));
      const output = (member as (...args: unknown[]) => unknown).apply(instance, decodeAll(test.args[i], method ? method.params : []));
      results.push(method && method.returns !== 'void' ? codec.encode(output, method.returns) : null);
    }
    return toJson(results);
  };

  const invoke = spec.kind === 'class' ? invokeClass : invokeFunction;

  for (const test of tests) {
    const started = performance.now();
    const outcome: HarnessOutcome = { id: test.id, ms: 0 };

    try {
      outcome.actual = invoke(test);
    } catch (error) {
      const info = describe(error);
      outcome.error = info.error;
      if (info.line) outcome.line = info.line;
    }

    outcome.ms = Math.round((performance.now() - started) * 1000) / 1000;
    const stdout = drain();
    if (stdout) outcome.stdout = stdout;
    emit({ type: 'test', outcome });
  }
}
