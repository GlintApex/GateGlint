import { createHash } from 'node:crypto';

/** sha256 前 n 位十六进制 */
export const shortHash = (text: string | Buffer, n = 8): string => createHash('sha256').update(text).digest('hex').slice(0, n);

/** 键排序后的 JSON（hash 用，与对象键顺序无关） */
export function canonicalJson(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(',')}]`;
  if (v && typeof v === 'object') {
    return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonicalJson((v as Record<string, unknown>)[k])}`).join(',')}}`;
  }
  return JSON.stringify(v);
}
