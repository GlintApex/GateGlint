// localStorage 在隐私模式/禁用存储时会抛错：读写一律静默降级为"不持久化"
export function readStorage(key: string): string | null {
  try { return window.localStorage.getItem(key); } catch { return null; }
}

export function writeStorage(key: string, value: string): void {
  try { window.localStorage.setItem(key, value); } catch { /* 忽略：只是不持久化 */ }
}
