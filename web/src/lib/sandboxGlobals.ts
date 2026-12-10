/**
 * Kodun çalıştığı ortamlarda (sunucudaki yalıtılmış çalıştırıcı ve ders alıştırmalarının worker'ı) DOM
 * yoktur. Editörün tip denetimi buna uysun diye DOM kitaplığı yerine yalnızca bu globaller tanıtılır.
 * Alıştırmaların içerik testleri de TypeScript kodunu aynı bildirimlerle denetler.
 */
export const SANDBOX_GLOBALS = `
declare class ListNode {
  val: number;
  next: ListNode | null;
  constructor(val?: number, next?: ListNode | null);
}

declare class TreeNode {
  val: number;
  left: TreeNode | null;
  right: TreeNode | null;
  constructor(val?: number, left?: TreeNode | null, right?: TreeNode | null);
}

declare const console: {
  log(...data: unknown[]): void;
  info(...data: unknown[]): void;
  warn(...data: unknown[]): void;
  error(...data: unknown[]): void;
  debug(...data: unknown[]): void;
  table(...data: unknown[]): void;
  dir(value: unknown): void;
  assert(condition?: unknown, ...data: unknown[]): void;
};

declare function setTimeout(callback: (...args: any[]) => void, delay?: number, ...args: any[]): number;
declare function setInterval(callback: (...args: any[]) => void, delay?: number, ...args: any[]): number;
declare function clearTimeout(id?: number): void;
declare function clearInterval(id?: number): void;
declare function queueMicrotask(callback: () => void): void;
`;
