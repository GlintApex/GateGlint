import { describe, it, expect } from 'vitest';
import zh from '../messages/zh.json';
import en from '../messages/en.json';

function keys(o: unknown, prefix = ''): string[] {
  if (typeof o !== 'object' || o === null) return [prefix];
  return Object.entries(o as Record<string, unknown>).flatMap(([k, v]) => keys(v, prefix ? `${prefix}.${k}` : k));
}

describe('messages', () => {
  it('zh 与 en 的 key 完全一致，且全部在 glint 命名空间下', () => {
    expect(keys(en).sort()).toEqual(keys(zh).sort());
    expect(Object.keys(zh)).toEqual(['glint']);
  });
  it('没有空文案', () => {
    for (const m of [zh, en]) for (const k of keys(m)) {
      const v = k.split('.').reduce<unknown>((o, p) => (o as Record<string, unknown>)[p], m);
      expect(typeof v === 'string' && v.length > 0, k).toBe(true);
    }
  });
});
