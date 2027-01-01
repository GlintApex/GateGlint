// 校验整本手册（跨章、跨语言）并生成 @glintapex/ui/help 读取的 JSON 与截图副本。
// 生成物只依赖 docs/help 下的文件（含 manifest），不依赖当前时间：同样的输入永远得到同样的输出，check 才能核对。
import fs from 'node:fs';
import path from 'node:path';
import { allLangs, audienceKeys } from './config.js';
import { compareVersions } from './changelog.js';
import { chapterHash, classifyLink, renderBody, sectionHashes, type MarkerResolver, type ParsedChapter } from './markdown.js';
import { rel, type Project } from './project.js';
import type { ChangelogBundle, ChangelogEntry, ChapterStatus, HelpBundle, HelpChapter, LatestInfo, Problem } from './types.js';

const SOURCE_KEYS = new Set(['title', 'order', 'audience', 'slug', 'lang']);
const TRANSLATION_KEYS = new Set([...SOURCE_KEYS, 'sourceHash', 'sourceSections', 'translatedBy', 'reviewed']);
const TRANSLATED_BY = new Set(['agent', 'human', 'agent+review']);

export const sortedSource = (p: Project): ParsedChapter[] => [...p.chapters.get(p.cfg.config.sourceLang)!.values()]
  .sort((a, b) => orderOf(a) - orderOf(b) || (a.slug < b.slug ? -1 : 1));
const orderOf = (c: ParsedChapter): number => (typeof c.meta.order === 'number' ? c.meta.order : 0);
const audienceOf = (c: ParsedChapter): string[] => (Array.isArray(c.meta.audience) ? c.meta.audience : []);

/** 译文相对原文的状态：sourceHash 一致 → translated / machine；不一致、没写或写成空串（未标记）→ stale（并列出过期的小节） */
export function translationState(src: ParsedChapter, tr: ParsedChapter): { status: ChapterStatus; staleSections?: string[] } {
  // 空字符串（骨架译文里的 `sourceHash: ""`）与没写一样，都是「未标记」
  const marked = typeof tr.meta.sourceHash === 'string' && tr.meta.sourceHash.trim() !== '' ? tr.meta.sourceHash.trim() : undefined;
  if (marked !== undefined && marked === chapterHash(src.sections)) {
    return { status: tr.meta.translatedBy === 'agent' && tr.meta.reviewed !== true ? 'machine' : 'translated' };
  }
  const recorded = tr.meta.sourceSections;
  const cur = sectionHashes(src.sections);
  const stale = recorded && typeof recorded === 'object' && !Array.isArray(recorded)
    ? Object.keys(cur).filter((id) => recorded[id] !== cur[id])
    : Object.keys(cur);
  return { status: 'stale', staleSections: stale };
}

/** 路由模式（/o/[org]/billing）→ 匹配具体路径的正则 */
const routeRegex = (pattern: string): RegExp => new RegExp(`^${pattern
  .split('/').map((seg) => (/^\[\[\.\.\..+\]\]$/.test(seg) ? '(?:/.*)?' : /^\[\.\.\..+\]$/.test(seg) ? '/.+' : /^\[.+\]$/.test(seg) ? '/[^/]+' : seg ? `/${seg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}` : ''))
  .join('')
  .replace(/^$/, '/')}/?$`);
export const routeExists = (routes: readonly string[], href: string): boolean => {
  const p = href.split(/[?#]/)[0]!;
  return routes.some((r) => r === p || routeRegex(r).test(p));
};

function resolverFor(p: Project, lang: string): MarkerResolver {
  const c = p.cfg.config;
  const chain = [lang, c.fallbackLang, c.sourceLang].filter((x): x is string => !!x);
  const ui = (key: string): string | null => {
    for (const l of chain) { const v = p.messages.get(l)?.[key]; if (v !== undefined) return v; }
    return null;
  };
  return {
    ui,
    role: (key) => { const k = c.roles?.[key]; return k === undefined ? null : ui(k) ?? key; },
    term: (t) => p.glossary.get(lang)?.[t] ?? t,
  };
}

/** 跨章、跨语言的校验：front-matter 键、audience、译文结构、死链、截图、受控标记 */
export function validate(p: Project): Problem[] {
  const c = p.cfg.config;
  const out: Problem[] = [];
  const err = (ch: ParsedChapter, message: string, line?: number): void => { out.push({ level: 'error', file: ch.file, line, message }); };
  const source = p.chapters.get(c.sourceLang)!;
  const audiences = new Set(audienceKeys(c));
  if (!source.size) out.push({ level: 'error', file: rel(path.join(p.cfg.root, c.sourceLang)), message: '源语言目录里没有 .md' });

  for (const lang of allLangs(c)) {
    const isSource = lang === c.sourceLang;
    const chapters = p.chapters.get(lang)!;
    const resolve = resolverFor(p, lang);
    const used = new Set<string>();
    for (const ch of chapters.values()) {
      const allowed = isSource ? SOURCE_KEYS : TRANSLATION_KEYS;
      for (const k of Object.keys(ch.meta)) {
        if (k === 'version' || k === 'updatedAt') err(ch, `front-matter 不要写 ${k}：由 glint-help bump 记录在 manifest.json`);
        else if (!allowed.has(k)) err(ch, `front-matter 不认识的键 ${k}${isSource && TRANSLATION_KEYS.has(k) ? '（只有译文才写）' : ''}`);
      }
      if (ch.meta.slug !== undefined && ch.meta.slug !== ch.slug) err(ch, `slug 要与文件名一致（${ch.slug}）`);
      if (ch.meta.lang !== undefined && ch.meta.lang !== lang) err(ch, `lang 要与目录名一致（${lang}）`);
      if (ch.meta.order !== undefined && typeof ch.meta.order !== 'number') err(ch, 'order 要是整数');
      if (ch.meta.audience !== undefined) {
        if (!Array.isArray(ch.meta.audience)) err(ch, 'audience 要写成 [a, b]');
        else for (const a of ch.meta.audience) if (!audiences.has(a)) err(ch, `audience 里的 ${a} 没有在 help.config.json 的 audience 里定义`);
      }
      const src = source.get(ch.slug);
      if (!isSource) {
        if (!src) { err(ch, '源语言里没有这一章'); continue; }
        if (ch.meta.order !== undefined && ch.meta.order !== src.meta.order) err(ch, `order 与原文不一致（原文 ${String(src.meta.order)}）`);
        if (ch.meta.audience !== undefined && JSON.stringify(ch.meta.audience) !== JSON.stringify(src.meta.audience ?? [])) err(ch, 'audience 与原文不一致（译文可以不写，沿用原文）');
        if (ch.meta.translatedBy !== undefined && !TRANSLATED_BY.has(String(ch.meta.translatedBy))) err(ch, 'translatedBy 只能是 agent / human / agent+review');
        if (ch.meta.reviewed !== undefined && typeof ch.meta.reviewed !== 'boolean') err(ch, 'reviewed 要是 true / false');
        const shape = (x: ParsedChapter): string[] => x.headings.map((h) => `${'#'.repeat(h.depth)} {#${h.id}}`);
        const a = shape(src);
        const b = shape(ch);
        const i = a.findIndex((x, j) => x !== b[j]);
        if (i >= 0 || a.length !== b.length) {
          const at = i >= 0 ? i : Math.min(a.length, b.length);
          err(ch, `小节与原文不一致（第 ${at + 1} 个：原文 ${a[at] ?? '没有'}，这里 ${b[at] ?? '没有'}）`);
        }
        if ([...ch.images].sort().join() !== [...src.images].sort().join()) err(ch, `截图与原文不一致（原文 ${src.images.join('、') || '没有'}，这里 ${ch.images.join('、') || '没有'}）`);
      }
      // 链接与截图
      for (const l of ch.links) {
        const k = classifyLink(l.href);
        if (k.kind === 'image') {
          const f = l.href.slice(4);
          used.add(f);
          if (l.image && !p.images.get(lang)!.includes(f) && !p.images.get(c.sourceLang)!.includes(f)) err(ch, `截图 img/${f} 不存在`, l.line);
          continue;
        }
        if (l.image) continue;
        if (k.kind === 'bad') { err(ch, `链接写法不对（链到另一章写 slug.md#锚点，站内页面以 / 开头，外链 https://）：${l.href}`, l.line); continue; }
        if (k.kind === 'site') { if (p.routes && !routeExists(p.routes, l.href)) err(ch, `链到不存在的页面：${l.href}`, l.line); continue; }
        if (k.kind === 'external') continue;
        const target = k.kind === 'anchor' ? ch : chapters.get(k.slug) ?? source.get(k.slug);
        if (!target) { err(ch, `链到不存在的章：${l.href}`, l.line); continue; }
        if (k.id !== undefined && !target.headings.some((h) => h.id === k.id)) err(ch, `链到不存在的锚点：${l.href}`, l.line);
      }
      // 受控标记
      for (const m of ch.markers) {
        if (m.kind === 'ui') {
          if (!c.messages) { err(ch, 'help.config.json 没有配置 messages，不能用 {{ui:}}', m.line); continue; }
          const v = resolve.ui(m.value);
          if (v === null) err(ch, `{{ui:${m.value}}}：界面文案里没有这个 key`, m.line);
          else if (/[{}]/.test(v)) err(ch, `{{ui:${m.value}}}：这条文案带 ICU 占位符（${v}），不能直接引用`, m.line);
        } else if (m.kind === 'route') {
          if (!p.routes) err(ch, 'help.config.json 没有配置 routesDir，不能用 {{route:}}', m.line);
          else if (!routeExists(p.routes, m.value)) err(ch, `{{route:${m.value}}}：应用里没有这个页面`, m.line);
        } else if (m.kind === 'role') {
          if (!c.roles || !(m.value in c.roles)) err(ch, `{{role:${m.value}}}：help.config.json 的 roles 里没有这个角色`, m.line);
        }
      }
    }
    for (const f of p.images.get(lang)!) if (!used.has(f) && chapters.size) out.push({ level: 'warning', file: rel(path.join(p.cfg.root, lang, 'img', f)), message: '没有任何一章引用这张截图（不用了就删掉）' });
  }
  return out;
}

export interface Outputs {
  /** 绝对路径 → 内容 */
  files: Map<string, string>;
  /** 截图：目标目录 → (文件名 → 源文件绝对路径) */
  images: Map<string, Map<string, string>>;
}

const json = (v: unknown): string => `${JSON.stringify(v, null, 2)}\n`;

function audienceLabels(p: Project, lang: string): Record<string, string> {
  const c = p.cfg.config;
  if (!c.audience || Array.isArray(c.audience)) return Object.fromEntries(audienceKeys(c).map((k) => [k, k]));
  return Object.fromEntries(Object.entries(c.audience).map(([k, m]) => [k, m[lang] ?? (c.fallbackLang ? m[c.fallbackLang] : undefined) ?? m[c.sourceLang] ?? k]));
}

/** 由已加载的输入生成全部生成物（不写盘）。调用前应已通过 validate */
export function buildOutputs(p: Project): Outputs {
  const c = p.cfg.config;
  const files = new Map<string, string>();
  const outDir = p.cfg.resolve(c.outDir);
  const source = sortedSource(p);
  const m = p.manifest;
  const manifestInfo = { docVersion: m.docVersion, appVersion: m.appVersion, updatedAt: m.updatedAt, sourceLang: c.sourceLang };
  const status: Record<string, Record<ChapterStatus, number> & { staleChapters: string[] }> = {};
  const srcReleases = p.releases.get(c.sourceLang) ?? [];

  for (const lang of allLangs(c)) {
    const own = p.chapters.get(lang)!;
    const counts = { source: 0, translated: 0, machine: 0, stale: 0, fallback: 0, staleChapters: [] as string[] };
    const chapters: HelpChapter[] = source.map((src) => {
      let ch = src;
      let st: { status: ChapterStatus; staleSections?: string[] } = { status: 'source' };
      if (lang !== c.sourceLang) {
        const tr = own.get(src.slug);
        const fb = c.fallbackLang && c.fallbackLang !== lang && c.fallbackLang !== c.sourceLang ? p.chapters.get(c.fallbackLang)!.get(src.slug) : undefined;
        if (tr) { ch = tr; st = translationState(src, tr); } else { ch = fb ?? src; st = { status: 'fallback' }; }
      }
      counts[st.status]++;
      if (st.status === 'stale') counts.staleChapters.push(src.slug);
      const imgs = p.images.get(ch.lang)!;
      const md = renderBody(ch.body, resolverFor(p, ch.lang), /^(zh|ja)\b/.test(ch.lang) ? 'corner' : 'bold', (f) => (imgs.includes(f) ? ch.lang : c.sourceLang));
      const info = m.chapters[src.slug];
      return {
        slug: src.slug, title: ch.title, order: orderOf(src), audience: audienceOf(src),
        version: info?.version ?? '', updatedAt: info?.updatedAt ?? '', lang: ch.lang, status: st.status,
        ...(st.staleSections ? { staleSections: st.staleSections } : {}),
        headings: ch.headings, md,
      };
    });
    status[lang] = counts;
    const bundle: HelpBundle = { lang, manifest: manifestInfo, audienceLabels: audienceLabels(p, lang), chapters };
    files.set(path.join(outDir, 'help', `${lang}.json`), json(bundle));

    // 版本更新说明：以源语言的版本列表为准；该语言没有某一版时依次回退 fallbackLang、源语言
    const chain = [lang, c.fallbackLang, c.sourceLang].filter((x): x is string => !!x);
    const entries: ChangelogEntry[] = srcReleases.map((r) => {
      for (const l of chain) {
        const hit = l === c.sourceLang ? r : p.releases.get(l)?.find((x) => x.version === r.version);
        if (hit && hit.items.length) return { ...hit, date: r.date, lang: l };
      }
      return { ...r, lang: c.sourceLang };
    });
    entries.sort((a, b) => compareVersions(b.version, a.version));
    const log: ChangelogBundle = { lang, entries };
    files.set(path.join(outDir, 'changelog', `${lang}.json`), json(log));
  }
  const newest = [...srcReleases].sort((a, b) => compareVersions(b.version, a.version))[0];
  const latest: LatestInfo = { version: newest?.version ?? null, date: newest?.date ?? null, docVersion: m.docVersion, docUpdatedAt: m.updatedAt };
  files.set(path.join(outDir, 'changelog', 'latest.json'), json(latest));
  files.set(path.join(outDir, 'help', 'status.json'), json({ sourceLang: c.sourceLang, langs: status }));

  const images = new Map<string, Map<string, string>>();
  if (c.publicDir) {
    for (const lang of allLangs(c)) {
      const dst = path.join(p.cfg.resolve(c.publicDir), 'help-img', lang);
      images.set(dst, new Map(p.images.get(lang)!.map((f) => [f, path.join(p.cfg.root, lang, 'img', f)])));
    }
  }
  return { files, images };
}

/** 与磁盘上的生成物不一致的文件（相对路径）：多的、少的、内容不同的 */
export function drift(o: Outputs): string[] {
  const out: string[] = [];
  for (const [f, content] of o.files) if (!fs.existsSync(f) || fs.readFileSync(f, 'utf8') !== content) out.push(rel(f));
  for (const [dir, want] of o.images) {
    const have = fs.existsSync(dir) ? fs.readdirSync(dir) : [];
    for (const [name, src] of want) {
      const dst = path.join(dir, name);
      if (!fs.existsSync(dst) || !fs.readFileSync(dst).equals(fs.readFileSync(src))) out.push(rel(dst));
    }
    for (const name of have) if (!want.has(name)) out.push(rel(path.join(dir, name)));
  }
  return out;
}

/** 写出生成物（只写有变化的），返回写了哪些文件 */
export function writeOutputs(o: Outputs): string[] {
  const written: string[] = [];
  for (const [f, content] of o.files) {
    if (fs.existsSync(f) && fs.readFileSync(f, 'utf8') === content) continue;
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, content);
    written.push(rel(f));
  }
  for (const [dir, want] of o.images) {
    fs.mkdirSync(dir, { recursive: true });
    for (const [name, src] of want) {
      const dst = path.join(dir, name);
      if (fs.existsSync(dst) && fs.readFileSync(dst).equals(fs.readFileSync(src))) continue;
      fs.copyFileSync(src, dst);
      written.push(rel(dst));
    }
    for (const name of fs.readdirSync(dir)) if (!want.has(name)) { fs.rmSync(path.join(dir, name)); written.push(`${rel(path.join(dir, name))}（已删除）`); }
  }
  return written;
}

/** 手册内容的 hash（源语言的全部章 + 截图）：变了而 manifest 没 bump → check 报错 */
export function contentHash(p: Project): { hash: string; chapters: Record<string, { hash: string; sections: string[] }> } {
  const c = p.cfg.config;
  const chapters: Record<string, { hash: string; sections: string[] }> = {};
  const parts: string[] = [];
  for (const ch of sortedSource(p)) {
    const meta = JSON.stringify([ch.meta.order ?? 0, ch.meta.audience ?? []]);
    const h = chapterHash([...ch.sections, { id: '#meta', text: meta }]);
    chapters[ch.slug] = { hash: h, sections: ch.headings.map((x) => x.id) };
    parts.push(`${ch.slug}:${h}`);
  }
  for (const f of p.images.get(c.sourceLang)!) parts.push(`img/${f}:${shortFile(path.join(p.cfg.root, c.sourceLang, 'img', f))}`);
  return { hash: parts.length ? chapterHash([{ id: 'all', text: parts.join('\n') }]) : '', chapters };
}
const shortFile = (f: string): string => chapterHash([{ id: 'f', text: fs.readFileSync(f).toString('base64') }]);
