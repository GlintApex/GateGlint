// 一章 Markdown 的解析与校验（结构、锚点、截图、链接、受控标记）、按小节的 hash，以及构建时的标记解析。
// 规则（与 HELP-STYLE.md 一致）：
//   - 文件名（去掉 .md）是 slug：小写字母、数字、-；所有语言相同
//   - 标题只用 ## 与 ###，每个都写 {#id}（ASCII，小写字母、数字、-），所有语言一致；标题是纯文字
//   - 截图 ![说明](img/<文件名>)，说明不能为空；链接：章内 [..](#id)、跨章 [..](slug.md#id)、站内 /path、外链 http(s)
//   - 受控标记：{{ui:ns.key}}、{{route:/path}}、{{role:key}}、[[术语]]；代码块与行内代码里的不处理
//   - 不支持原始 HTML、::: 块与 Setext 标题
import { shortHash } from './hash.js';
import type { FmValue } from './frontmatter.js';
import type { HelpHeading, Problem } from './types.js';

export const SLUG_RE = /^[a-z0-9][a-z0-9-]*$/;
export const IMG_FILE_RE = /^[a-z0-9][a-z0-9-]*\.(?:png|jpg|jpeg|webp|gif)$/;
const FENCE_RE = /^ {0,3}(`{3,}|~{3,})/;
const HEADING_RE = /^ {0,3}(#{1,6})[ \t]+(.+?)[ \t]*$/;
export const MARKER_RE = /\{\{([a-z]+):([^}]*)\}\}|\[\[([^\]\n]+)\]\]/g;
const LINK_RE = /(!?)\[([^\]]*)\]\(([^)\s]*)\)/g;

/** 逐行遍历，告诉回调这一行是否在围栏代码块里（含围栏行）。返回没结束的围栏符号或 null */
export function eachLine(md: string, cb: (line: string, index: number, inCode: boolean) => void): string | null {
  let fence: string | null = null;
  md.split('\n').forEach((line, i) => {
    const f = FENCE_RE.exec(line);
    let code = fence !== null;
    if (f) {
      code = true;
      if (fence === null) fence = f[1]!;
      else if (f[1]![0] === fence[0] && f[1]!.length >= fence.length && line.trim() === f[1]) fence = null;
    }
    cb(line, i, code);
  });
  return fence;
}

/** 一行里的行内代码以外的片段改写（行内代码原样保留） */
export function mapProse(line: string, fn: (prose: string) => string): string {
  let out = '';
  let last = 0;
  for (const m of line.matchAll(/(`+)[\s\S]*?\1/g)) {
    out += fn(line.slice(last, m.index)) + m[0];
    last = m.index! + m[0].length;
  }
  return out + fn(line.slice(last));
}

const stripInlineCode = (line: string): string => mapProse(line, (s) => s).replace(/(`+)[\s\S]*?\1/g, '');

export interface Marker { kind: 'ui' | 'route' | 'role' | 'term'; value: string; line: number }
export interface LinkRef { href: string; line: number; image: boolean; alt: string }
export interface Section { id: string; text: string }

export interface ParsedChapter {
  slug: string;
  lang: string;
  /** 文件路径（用于报错） */
  file: string;
  meta: Record<string, FmValue>;
  title: string;
  headings: HelpHeading[];
  /** 正文（去掉 front-matter；标题里的 {#id} 已去掉） */
  body: string;
  /** body 第一行在文件里的行号 */
  bodyLine: number;
  images: string[];
  links: LinkRef[];
  markers: Marker[];
  /** 按小节切分的原文（章首为 '_'，含 front-matter 的 title） */
  sections: Section[];
}

/** 解析一章（结构层面；不查死链、标记是否存在——那些要看整本手册与配置）。front-matter 由调用方解析好传入 */
export function parseChapterBody(
  input: { slug: string; lang: string; file: string; meta: Record<string, FmValue>; body: string; bodyLine: number },
): { chapter: ParsedChapter; problems: Problem[] } {
  const problems: Problem[] = [];
  const { file, bodyLine } = input;
  const err = (message: string, line?: number): void => { problems.push({ level: 'error', file, line: line === undefined ? undefined : bodyLine + line, message }); };
  if (!SLUG_RE.test(input.slug)) err('文件名只能用小写字母、数字和 -');
  const title = typeof input.meta.title === 'string' ? input.meta.title.trim() : '';
  if (!title) err('front-matter 缺少 title');

  const headings: HelpHeading[] = [];
  const images: string[] = [];
  const links: LinkRef[] = [];
  const markers: Marker[] = [];
  const out: string[] = [];
  const sections: Section[] = [];
  let cur: { id: string; lines: string[] } = { id: '_', lines: [`title: ${title}`] };
  const flush = (): void => { sections.push({ id: cur.id, text: cur.lines.map((l) => l.trimEnd()).join('\n').trim() }); };

  const open = eachLine(input.body, (line, i, code) => {
    if (code) { out.push(line); cur.lines.push(line); return; }
    const prose = stripInlineCode(line);
    if (/^\s*:::/.test(line)) err(`不支持 ::: 块：${line.trim()}`, i);
    if (/<\/?[A-Za-z][^>]*>|<!--/.test(prose)) err(`不支持 HTML（会原样显示成文字）：${line.trim()}`, i);
    for (const m of prose.matchAll(LINK_RE)) links.push({ href: m[3]!, line: bodyLine + i, image: m[1] === '!', alt: m[2]! });
    for (const m of prose.matchAll(MARKER_RE)) {
      if (m[3] !== undefined) markers.push({ kind: 'term', value: m[3].trim(), line: bodyLine + i });
      else if (m[1] === 'ui' || m[1] === 'route' || m[1] === 'role') markers.push({ kind: m[1], value: m[2]!.trim(), line: bodyLine + i });
      else err(`不认识的标记 {{${m[1]}:…}}（只有 ui、route、role）：${m[0]}`, i);
    }
    if (/\{\{(?![a-z]+:[^}]*\}\})/.test(prose)) err(`标记的写法不对（要写成 {{ui:key}} / {{route:/path}} / {{role:key}}）：${line.trim()}`, i);
    const h = HEADING_RE.exec(line);
    if (!h) {
      const prev = out[out.length - 1];
      if (/^ {0,3}(=+|-+)[ \t]*$/.test(line) && prev !== undefined && prev.trim() && !/^ {0,3}([-*+]|\d+\.)\s/.test(prev) && !/^\s*\|/.test(prev)) {
        err(`不支持 Setext 标题（下一行写 === 或 ---）：改用 ## 开头的标题：${prev.trim()}`, i);
      }
      out.push(line);
      cur.lines.push(line);
      return;
    }
    const depth = h[1]!.length;
    const withId = /^(.*?)[ \t]*\{#([^}]*)\}$/.exec(h[2]!);
    const text = (withId ? withId[1]! : h[2]!).trim();
    if (depth !== 2 && depth !== 3) { err(`只能用二、三级标题（## / ###）；章标题写在 front-matter 的 title：${line.trim()}`, i); out.push(line); return; }
    if (!text || /[[\]<>{}#]/.test(text)) err(`标题要是纯文字（不含 [ ] < > { } #；\` * _ & \\ 可以写，按字面显示）：${line.trim()}`, i);
    if (!withId) { err(`标题要写锚点 {#id}（所有语言相同）：${line.trim()}`, i); out.push(line); return; }
    const id = withId[2]!;
    if (!SLUG_RE.test(id)) err(`锚点只能用小写字母、数字和 -：${line.trim()}`, i);
    if (headings.some((x) => x.id === id)) err(`锚点重复：${id}`, i);
    if (headings.some((x) => x.text === text)) err(`标题重复：${text}`, i);
    headings.push({ depth: depth as 2 | 3, text, id });
    flush();
    cur = { id, lines: [`${h[1]} ${text}`] };
    // 输出的正文里转义 Markdown 标记字符，标题按字面渲染（如 /loca-*），渲染出的文字与 headings.text 一致
    out.push(`${h[1]} ${text.replace(/[`*_&\\]/g, '\\$&')}`);
  });
  flush();
  if (open !== null) err('有没结束的代码块');

  for (const l of links) {
    if (!l.image) continue;
    const f = /^img\/(.+)$/.exec(l.href)?.[1];
    if (!f || !IMG_FILE_RE.test(f)) problems.push({ level: 'error', file, line: l.line, message: `截图要写成 ![说明](img/<文件名>)，文件名用小写字母、数字、-：${l.href}` });
    else if (!images.includes(f)) images.push(f);
    if (!l.alt.trim()) problems.push({ level: 'error', file, line: l.line, message: `截图要写说明（方括号里）：${l.href}` });
  }
  return {
    chapter: { slug: input.slug, lang: input.lang, file, meta: input.meta, title, headings, body: `${out.join('\n').trim()}\n`, bodyLine, images, links, markers, sections },
    problems,
  };
}

/** 各小节的 hash：{ id → 8 位 }；章的 sourceHash 是它们的汇总 */
export function sectionHashes(sections: readonly Section[]): Record<string, string> {
  return Object.fromEntries(sections.map((s) => [s.id, shortHash(s.text)]));
}
export function chapterHash(sections: readonly Section[]): string {
  return shortHash(sections.map((s) => `${s.id}:${shortHash(s.text)}`).join('\n'));
}

/** 链接的种类：章内锚点、跨章、站内页面、外链；其它（如写错的 xxx.md）为 bad */
export function classifyLink(href: string): { kind: 'anchor'; id: string } | { kind: 'chapter'; slug: string; id?: string } | { kind: 'site' } | { kind: 'external' } | { kind: 'image' } | { kind: 'bad' } {
  if (href.startsWith('img/')) return { kind: 'image' };
  const own = /^#(.+)$/.exec(href);
  if (own) return { kind: 'anchor', id: own[1]! };
  const other = /^(?:\.\/)?([a-z0-9][a-z0-9-]*)\.md(?:#(.+))?$/.exec(href);
  if (other) return other[2] === undefined ? { kind: 'chapter', slug: other[1]! } : { kind: 'chapter', slug: other[1]!, id: other[2] };
  if (/^\/(?![/\\])/.test(href)) return { kind: 'site' };
  if (/^(https?:|mailto:)/i.test(href)) return { kind: 'external' };
  return { kind: 'bad' };
}

export interface MarkerResolver {
  ui(key: string): string | null;
  role(key: string): string | null;
  term(term: string): string;
}

/** 构建：正文里的受控标记按语言解析；截图地址改写为 img/<imgLang(file)>/<file> */
export function renderBody(body: string, resolve: MarkerResolver, uiStyle: 'corner' | 'bold', imgLang: (file: string) => string): string {
  const mark = (s: string): string => (uiStyle === 'corner' ? `「${s}」` : `**${s}**`);
  const lines: string[] = [];
  eachLine(body, (line, _i, code) => {
    if (code) { lines.push(line); return; }
    lines.push(mapProse(line, (prose) => prose
      .replace(MARKER_RE, (all, kind: string | undefined, value: string | undefined, term: string | undefined) => {
        if (term !== undefined) return resolve.term(term.trim());
        const v = (value ?? '').trim();
        if (kind === 'ui') return mark(resolve.ui(v) ?? v);
        if (kind === 'role') return `**${resolve.role(v) ?? v}**`;
        if (kind === 'route') return `\`${v}\``;
        return all;
      })
      .replace(/(!\[[^\]]*\]\()img\/([^)\s]+)\)/g, (_all, head: string, f: string) => `${head}img/${imgLang(f)}/${f})`)));
  });
  return lines.join('\n');
}
