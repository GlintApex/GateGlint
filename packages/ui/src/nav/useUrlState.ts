import { useCallback, useMemo, useRef } from 'react';
import { editSearchParams, useLocationSearch } from './location';

/** 一个网址参数的声明：类型 + 默认值（enum 另需 values）；等于默认值的参数不写入网址 */
export type UrlParam =
  | { type: 'string'; default: string }
  | { type: 'number'; default: number }
  | { type: 'boolean'; default: boolean }
  | { type: 'enum'; values: readonly string[]; default: string };

export type UrlSchema = Record<string, UrlParam>;

type ValueOf<P> = P extends { type: 'number' } ? number
  : P extends { type: 'boolean' } ? boolean
    : P extends { type: 'enum'; values: readonly (infer V)[] } ? V
      : string;

/** schema 对应的取值类型 */
export type UrlValues<S extends UrlSchema> = { -readonly [K in keyof S]: ValueOf<S[K]> };

export interface UrlStateOptions {
  /**
   * SSR 与水合首帧使用的查询串（如 '?page=3'）。不传时首帧取默认值、挂载后才切到网址中的值（会多一次渲染与取数）。
   * Next：服务端组件 `'?' + new URLSearchParams(await searchParams)`，客户端组件 `'?' + useSearchParams()`。
   */
  initialSearch?: string;
}

export interface UrlStateSetOptions {
  /** true 时 replaceState（不新增历史记录，适合输入框逐字更新）；默认 pushState */
  replace?: boolean;
}

function parseOne(p: UrlParam, raw: string | null): unknown {
  if (raw === null) return p.default;
  switch (p.type) {
    case 'number': { const n = Number(raw); return raw.trim() !== '' && Number.isFinite(n) ? n : p.default; }
    case 'boolean': return raw === 'true' || raw === '1' ? true : raw === 'false' || raw === '0' ? false : p.default;
    case 'enum': return p.values.includes(raw) ? raw : p.default;
    default: return raw;
  }
}

/** 按 schema 解析查询串；缺失或类型不符（如 page=abc、enum 不在 values 中）回退默认值 */
export function parseUrlState<S extends UrlSchema>(schema: S, search: string): UrlValues<S> {
  const sp = new URLSearchParams(search);
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(schema)) out[k] = parseOne(schema[k]!, sp.get(k));
  return out as UrlValues<S>;
}

/** 把 patch 写进 sp：等于默认值（或 undefined）的删除，其余转字符串；网址中 schema 之外的参数原样保留 */
export function writeUrlState<S extends UrlSchema>(schema: S, patch: Partial<UrlValues<S>>, sp: URLSearchParams): void {
  for (const [k, v] of Object.entries(patch)) {
    if (!schema[k]) continue; // schema 之外的键忽略（类型层面已约束，这里是运行时兜底）
    if (v === undefined || v === schema[k]!.default) sp.delete(k);
    else sp.set(k, String(v));
  }
}

/**
 * 类型化网址状态：读写当前网址的查询参数（刷新、分享、前进后退均可还原）。
 * - 返回 [values, set]；values 在相关参数不变时保持同一引用；
 * - set(patch) 只改 patch 中的参数，不影响其它参数；默认 pushState，{ replace: true } 用 replaceState；
 * - SSR 与水合首帧取 opts.initialSearch（不传则为默认值）。
 * schema 可内联（按内容比较）；enum 的 values 用字面量即可推断出联合类型。
 */
export function useUrlState<const S extends UrlSchema>(schema: S, opts?: UrlStateOptions): [UrlValues<S>, (patch: Partial<UrlValues<S>>, opts?: UrlStateSetOptions) => void] {
  const search = useLocationSearch(opts?.initialSearch);
  const parsed = parseUrlState(schema, search);
  const sig = JSON.stringify(parsed);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const values = useMemo(() => parsed, [sig]);
  const ref = useRef(schema);
  ref.current = schema;
  const set = useCallback((patch: Partial<UrlValues<S>>, opts?: UrlStateSetOptions) => {
    editSearchParams((sp) => writeUrlState(ref.current, patch, sp), opts?.replace);
  }, []);
  return [values, set];
}
