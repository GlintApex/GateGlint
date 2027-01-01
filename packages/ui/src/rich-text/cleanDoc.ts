import { getSchema } from '@tiptap/core';
import { createExtensions } from './extensions';

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);

let names: { nodes: Set<string>; marks: Set<string> } | null = null;
function schemaNames(): { nodes: Set<string>; marks: Set<string> } {
  if (!names) {
    const s = getSchema(createExtensions());
    names = { nodes: new Set(Object.keys(s.nodes)), marks: new Set(Object.keys(s.marks)) };
  }
  return names;
}

const warned = new Set<string>();
function warnOnce(dropped: string[]): void {
  if (typeof process !== 'undefined' && process.env?.NODE_ENV === 'production') return;
  const key = [...new Set(dropped)].sort().join(',');
  if (warned.has(key)) return;
  warned.add(key);
  console.warn(`[glint/rich-text] 已丢弃 schema 之外的节点 / 标记：${key}`);
}

/**
 * 按编辑器 schema 递归剔除未知节点与标记（连同其子树），其余内容保留；
 * 非对象的内容项也会被丢弃。dev 下对丢弃的类型 console.warn 一次。
 */
export function cleanDoc(doc: unknown): { type: 'doc'; content?: unknown[] } | null {
  if (!isObj(doc) || doc.type !== 'doc') return null;
  const { nodes, marks } = schemaNames();
  const dropped: string[] = [];
  const node = (n: unknown): Json | null => {
    if (!isObj(n) || typeof n.type !== 'string') { dropped.push(String(isObj(n) ? n.type : typeof n)); return null; }
    if (!nodes.has(n.type)) { dropped.push(n.type); return null; }
    const out: Json = { ...n };
    if (Array.isArray(n.marks)) {
      out.marks = n.marks.filter((m) => {
        const ok = isObj(m) && typeof m.type === 'string' && marks.has(m.type);
        if (!ok) dropped.push(isObj(m) ? String(m.type) : typeof m);
        return ok;
      });
    }
    if (Array.isArray(n.content)) out.content = n.content.map(node).filter((x): x is Json => x !== null);
    return out;
  };
  const content = Array.isArray(doc.content) ? doc.content.map(node).filter((x): x is Json => x !== null) : undefined;
  if (dropped.length) warnOnce(dropped);
  return { type: 'doc', ...(content ? { content } : {}) };
}
