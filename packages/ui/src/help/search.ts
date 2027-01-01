// 手册的客户端全文搜索与章导航：纯函数（正文由调用方传入）。数据量在百 KB 以内，不需要服务端搜索。
import type { HelpChapter } from './types';

/** Markdown → 用于搜索与摘录的纯文字：去掉链接、图片、强调、行内代码、列表与表格标记 */
export function plainText(md: string): string {
  return md
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*`]+/g, '')
    .replace(/^\s*(?:[-+]|\d+\.)\s+/gm, '')
    .replace(/^\s*\|?[\s:-]*\|[\s|:-]*$/gm, '')
    .replace(/\|/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** 搜索用的归一化：小写、去重音（é → e）。逐字符处理，保证下标与原文一一对应（摘录要从原文截取） */
export function fold(s: string): string {
  let out = '';
  for (const ch of s) {
    const base = ch.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    // 归一化后长度变了的字符（如 ß、İ）保留原字符的小写，不破坏下标对应
    out += base.length === ch.length ? base : ch.toLowerCase().length === ch.length ? ch.toLowerCase() : ch;
  }
  return out;
}

export interface HelpHit {
  slug: string;
  chapterTitle: string;
  /** 命中所在的小节；章首（第一个小节之前）没有 */
  heading?: { id: string; text: string };
  /** 摘录：命中词前后各一段 */
  snippet: { before: string; match: string; after: string };
}

interface Section { slug: string; chapterTitle: string; heading?: { id: string; text: string }; text: string }

function sections(chapters: readonly HelpChapter[]): Section[] {
  const out: Section[] = [];
  for (const c of chapters) {
    const ids = new Map(c.headings.map((h) => [h.text, h.id]));
    let cur: Section = { slug: c.slug, chapterTitle: c.title, text: '' };
    const lines: string[] = [];
    const push = (): void => { out.push({ ...cur, text: plainText(lines.join('\n')) }); lines.length = 0; };
    let fence = false;
    for (const line of c.md.split('\n')) {
      if (/^ {0,3}(`{3,}|~{3,})/.test(line)) fence = !fence;
      const h = fence ? null : /^#{2,3} (.+)$/.exec(line);
      const id = h ? ids.get(h[1]!) : undefined;
      if (h && id) {
        push();
        cur = { slug: c.slug, chapterTitle: c.title, heading: { id, text: h[1]! }, text: '' };
      } else lines.push(line);
    }
    push();
  }
  return out;
}

const SNIPPET = 36;

/**
 * 站内搜索：按空白分词，每个词都要出现在同一小节（章名、小节标题或正文任一处）；不分大小写、忽略重音，
 * 中日韩文按子串匹配（不需要分词）。标题命中的排前面，其余按目录顺序；最多 limit 条。
 */
export function searchHelp(chapters: readonly HelpChapter[], query: string, limit = 30): HelpHit[] {
  const terms = fold(query).split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  const titled: HelpHit[] = [];
  const rest: HelpHit[] = [];
  for (const s of sections(chapters)) {
    const title = fold(s.heading?.text ?? s.chapterTitle);
    const where = fold(`${s.chapterTitle} ${s.heading?.text ?? ''}`);
    const body = fold(s.text);
    if (!terms.every((t) => where.includes(t) || body.includes(t))) continue;
    let at = -1;
    let len = 0;
    for (const t of terms) {
      const i = body.indexOf(t);
      if (i >= 0 && (at < 0 || i < at)) { at = i; len = t.length; }
    }
    const snippet = at < 0
      ? { before: '', match: '', after: s.text.slice(0, SNIPPET * 2) + (s.text.length > SNIPPET * 2 ? '…' : '') }
      : {
          before: (at > SNIPPET ? '…' : '') + s.text.slice(Math.max(0, at - SNIPPET), at),
          match: s.text.slice(at, at + len),
          after: s.text.slice(at + len, at + len + SNIPPET) + (at + len + SNIPPET < s.text.length ? '…' : ''),
        };
    const hit: HelpHit = { slug: s.slug, chapterTitle: s.chapterTitle, ...(s.heading ? { heading: s.heading } : {}), snippet };
    (terms.every((t) => title.includes(t)) ? titled : rest).push(hit);
  }
  return [...titled, ...rest].slice(0, limit);
}

/** 章标题搜索（⌘K 用）：章名或小节标题包含查询 */
export function searchTitles(chapters: readonly HelpChapter[], query: string, limit = 8): { slug: string; id?: string; label: string }[] {
  const q = fold(query.trim());
  if (!q) return [];
  const out: { slug: string; id?: string; label: string }[] = [];
  for (const c of chapters) {
    if (fold(c.title).includes(q)) out.push({ slug: c.slug, label: c.title });
    for (const h of c.headings) if (fold(h.text).includes(q)) out.push({ slug: c.slug, id: h.id, label: `${c.title} › ${h.text}` });
  }
  return out.slice(0, limit);
}

/** 上一章 / 下一章 */
export function neighbours<C extends { slug: string }>(list: readonly C[], slug: string): { prev?: C; next?: C } {
  const i = list.findIndex((c) => c.slug === slug);
  return i < 0 ? {} : { prev: list[i - 1], next: list[i + 1] };
}
