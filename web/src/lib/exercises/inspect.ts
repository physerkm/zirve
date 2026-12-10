/**
 * console.log argümanlarını Node.js'e benzer biçimde metne çevirir: `[ 1, 2 ]`, `{ ad: 'Ada' }`,
 * `Map(1) { 'a' => 1 }`. Çıktı tek satırdır; alıştırmalardaki "output" denetimleri bu biçimle karşılaştırılır.
 */
export function formatLogArgs(args: unknown[]): string {
  return args.map((arg) => (typeof arg === 'string' ? arg : inspect(arg))).join(' ');
}

const MAX_DEPTH = 2;
const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;

export function inspect(value: unknown, depth = 0, seen: Set<object> = new Set()): string {
  switch (typeof value) {
    case 'string':
      return `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n')}'`;
    case 'number':
      return Object.is(value, -0) ? '-0' : String(value);
    case 'bigint':
      return `${value}n`;
    case 'symbol':
      return value.toString();
    case 'function':
      return formatFunction(value as { name: string });
    case 'undefined':
      return 'undefined';
    case 'boolean':
      return String(value);
  }

  if (value === null) return 'null';

  const object = value as object;
  if (seen.has(object)) return '[Circular]';

  if (object instanceof Error) return `${object.name}: ${object.message}`;
  if (object instanceof Date) return Number.isNaN(object.getTime()) ? 'Invalid Date' : object.toISOString();
  if (object instanceof RegExp) return String(object);
  if (object instanceof Promise) return 'Promise {}';

  seen.add(object);

  try {
    if (Array.isArray(object)) {
      if (object.length === 0) return '[]';
      if (depth > MAX_DEPTH) return '[Array]';
      return `[ ${object.map((item) => inspect(item, depth + 1, seen)).join(', ')} ]`;
    }

    if (object instanceof Map) {
      const entries = [...object].map(([key, item]) => `${inspect(key, depth + 1, seen)} => ${inspect(item, depth + 1, seen)}`);
      return entries.length === 0 ? `Map(0) {}` : `Map(${object.size}) { ${entries.join(', ')} }`;
    }

    if (object instanceof Set) {
      const items = [...object].map((item) => inspect(item, depth + 1, seen));
      return items.length === 0 ? `Set(0) {}` : `Set(${object.size}) { ${items.join(', ')} }`;
    }

    const prototype = Object.getPrototypeOf(object) as { constructor?: { name?: string } } | null;
    const name = prototype === null ? '[Object: null prototype]' : prototype.constructor?.name;
    const prefix = name && name !== 'Object' ? `${name} ` : '';
    const keys = Object.keys(object);

    if (keys.length === 0) return `${prefix}{}`;
    if (depth > MAX_DEPTH) return name && name !== 'Object' ? `[${name}]` : '[Object]';

    const record = object as Record<string, unknown>;
    const entries = keys.map((key) => `${IDENTIFIER.test(key) ? key : inspect(key)}: ${inspect(record[key], depth + 1, seen)}`);
    return `${prefix}{ ${entries.join(', ')} }`;
  } finally {
    seen.delete(object);
  }
}

function formatFunction(fn: { name: string }): string {
  const source = Function.prototype.toString.call(fn);
  if (source.startsWith('class')) return `[class ${fn.name || '(anonymous)'}]`;
  return fn.name ? `[Function: ${fn.name}]` : '[Function (anonymous)]';
}
