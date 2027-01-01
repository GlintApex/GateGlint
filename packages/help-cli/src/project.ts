// 读入一棵手册树的全部输入：各语言的章、截图、manifest、术语表、界面文案、路由、版本说明。
// 只读不写；解析问题收集进 problems（不抛错），由 build / check 决定怎么处理。
import fs from 'node:fs';
import path from 'node:path';
import { allLangs, uiLocaleOf, type LoadedConfig } from './config.js';
import { parseFrontmatter } from './frontmatter.js';
import { IMG_FILE_RE, parseChapterBody, type ParsedChapter } from './markdown.js';
import { parseUnreleased, readReleases, type UnreleasedItem } from './changelog.js';
import type { Manifest, Problem, ReleaseRecord } from './types.js';

export interface Project {
  cfg: LoadedConfig;
  /** 语言 → (slug → 章)；源语言一定存在（可能为空 Map） */
  chapters: Map<string, Map<string, ParsedChapter>>;
  /** 语言 → 该语言 img/ 下的文件名 */
  images: Map<string, string[]>;
  manifest: Manifest;
  manifestExists: boolean;
  glossary: Map<string, Record<string, string>>;
  /** 语言 → 扁平化的界面文案（key → 值），应用 + extraDirs 合并 */
  messages: Map<string, Record<string, string>>;
  /** 应用自己的源语言文案（UI 面快照只看应用的，不含 extraDirs） */
  appMessages: Record<string, string> | null;
  /** 路由（去掉路由组的 URL 模式，如 /o/[org]/billing）；没配 routesDir 为 null */
  routes: string[] | null;
  unreleased: { items: UnreleasedItem[]; raw: string | null };
  releases: Map<string, ReleaseRecord[]>;
  problems: Problem[];
}

export const EMPTY_MANIFEST: Manifest = { docVersion: '0.0.0', appVersion: '', updatedAt: '', contentHash: '', uiSurfaceHash: '', chapters: {} };

export const rel = (p: string): string => path.relative(process.cwd(), p).split(path.sep).join('/') || '.';

/** 扁平化 JSON 文案：{a:{b:'x'}} → {'a.b':'x'} */
export function flatten(o: unknown, prefix = '', out: Record<string, string> = {}): Record<string, string> {
  if (o && typeof o === 'object' && !Array.isArray(o)) for (const [k, v] of Object.entries(o)) flatten(v, prefix ? `${prefix}.${k}` : k, out);
  else if (typeof o === 'string') out[prefix] = o;
  return out;
}

const readJson = (file: string, problems: Problem[]): unknown => {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { problems.push({ level: 'error', file: rel(file), message: `不是合法的 JSON：${(e as Error).message}` }); return null; }
};

/** Next app 目录下的页面路由（page.tsx/.ts/.jsx/.js 所在目录），去掉 (group) 段与 @slot 段 */
export function scanRoutes(dir: string): string[] {
  const out = new Set<string>();
  const walk = (d: string, segs: string[]): void => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.isDirectory()) {
        if (e.name === 'node_modules' || e.name.startsWith('_')) continue;
        walk(path.join(d, e.name), /^\(.*\)$/.test(e.name) || e.name.startsWith('@') ? segs : [...segs, e.name]);
      } else if (/^page\.(tsx|ts|jsx|js)$/.test(e.name)) out.add(`/${segs.join('/')}`);
    }
  };
  if (fs.existsSync(dir)) walk(dir, []);
  return [...out].sort();
}

function readLangDir(dir: string, lang: string, problems: Problem[]): Map<string, ParsedChapter> {
  const map = new Map<string, ParsedChapter>();
  if (!fs.existsSync(dir)) return map;
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.md')).sort()) {
    const file = path.join(dir, f);
    let fm;
    try { fm = parseFrontmatter(fs.readFileSync(file, 'utf8')); } catch (e) { problems.push({ level: 'error', file: rel(file), message: (e as Error).message }); continue; }
    const r = parseChapterBody({ slug: f.slice(0, -3), lang, file: rel(file), meta: fm.data, body: fm.body, bodyLine: fm.bodyLine });
    problems.push(...r.problems);
    map.set(r.chapter.slug, r.chapter);
  }
  return map;
}

export function loadProject(cfg: LoadedConfig): Project {
  const { config: c, root, resolve } = cfg;
  const problems: Problem[] = [];
  const chapters = new Map<string, Map<string, ParsedChapter>>();
  const images = new Map<string, string[]>();
  const glossary = new Map<string, Record<string, string>>();
  const messages = new Map<string, Record<string, string>>();
  for (const lang of allLangs(c)) {
    const dir = path.join(root, lang);
    if (lang === c.sourceLang && !fs.existsSync(dir)) problems.push({ level: 'error', file: rel(dir), message: '源语言目录不存在' });
    chapters.set(lang, readLangDir(dir, lang, problems));
    const img = path.join(dir, 'img');
    const files = fs.existsSync(img) ? fs.readdirSync(img).sort() : [];
    const bad = files.filter((f) => !IMG_FILE_RE.test(f));
    if (bad.length) problems.push({ level: 'error', file: rel(img), message: `不合规的截图文件名（小写字母、数字、-，.png / .jpg / .webp / .gif）：${bad.join('、')}` });
    images.set(lang, files.filter((f) => IMG_FILE_RE.test(f)));
    const g = path.join(root, `glossary.${lang}.json`);
    if (fs.existsSync(g)) glossary.set(lang, (readJson(g, problems) as Record<string, string> | null) ?? {});
    if (c.messages) {
      const locale = uiLocaleOf(c, lang);
      const merged: Record<string, string> = {};
      for (const d of [...(c.messages.extraDirs ?? []), c.messages.dir]) {
        const f = [locale, lang].map((n) => path.join(resolve(d), `${n}.json`)).find((x) => fs.existsSync(x));
        if (f) Object.assign(merged, flatten(readJson(f, problems)));
      }
      messages.set(lang, merged);
    }
  }
  let appMessages: Record<string, string> | null = null;
  if (c.messages) {
    const locale = uiLocaleOf(c, c.sourceLang);
    const f = [locale, c.sourceLang].map((n) => path.join(resolve(c.messages!.dir), `${n}.json`)).find((x) => fs.existsSync(x));
    if (f) appMessages = flatten(readJson(f, problems));
    else problems.push({ level: 'error', file: rel(resolve(c.messages.dir)), message: `找不到源语言的界面文案 ${locale}.json` });
  }

  const manifestFile = path.join(root, 'manifest.json');
  const manifestExists = fs.existsSync(manifestFile);
  const manifest = manifestExists ? { ...EMPTY_MANIFEST, ...(readJson(manifestFile, problems) as Partial<Manifest> | null) } : { ...EMPTY_MANIFEST };

  const unreleasedFile = path.join(root, 'changelog', 'unreleased.md');
  let unreleased: Project['unreleased'] = { items: [], raw: null };
  if (fs.existsSync(unreleasedFile)) {
    const raw = fs.readFileSync(unreleasedFile, 'utf8');
    const r = parseUnreleased(raw);
    problems.push(...r.problems.map((p) => ({ ...p, file: rel(unreleasedFile) })));
    unreleased = { items: r.items, raw };
  }
  const releases = new Map<string, ReleaseRecord[]>();
  for (const lang of allLangs(c)) {
    const f = path.join(root, 'changelog', `releases.${lang}.json`);
    if (!fs.existsSync(f)) continue;
    const r = readReleases(readJson(f, problems), lang === c.sourceLang);
    problems.push(...r.problems.map((p) => ({ ...p, file: rel(f) })));
    releases.set(lang, r.releases);
  }

  return {
    cfg, chapters, images, manifest, manifestExists, glossary, messages, appMessages,
    routes: c.routesDir ? scanRoutes(resolve(c.routesDir)) : null,
    unreleased, releases, problems,
  };
}
