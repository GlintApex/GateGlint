// 各子命令的实现（纯函数 + 少量写盘），cli.ts 只负责解析参数与打印。
import fs from 'node:fs';
import path from 'node:path';
import { allLangs, uiLocaleOf } from './config.js';
import { compareVersions, serializeReleases, UNRELEASED_TEMPLATE } from './changelog.js';
import { buildOutputs, contentHash, drift, sortedSource, translationState, validate, writeOutputs } from './build.js';
import { parseFrontmatter, stringifyFrontmatter, type FmValue } from './frontmatter.js';
import { chapterHash, sectionHashes } from './markdown.js';
import { loadProject, rel, type Project } from './project.js';
import { computeSurface, diffSurface, surfaceHash, type UiSurface } from './surface.js';
import type { LoadedConfig } from './config.js';
import type { Manifest, Problem } from './types.js';

export const hasErrors = (ps: readonly Problem[]): boolean => ps.some((p) => p.level === 'error');
const todayUtc = (): string => new Date().toISOString().slice(0, 10);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const VERSION_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

export interface Result { problems: Problem[]; notes: string[] }

/** build：校验通过后写出生成物 */
export function runBuild(cfg: LoadedConfig): Result {
  const p = loadProject(cfg);
  const problems = [...p.problems, ...validate(p)];
  if (hasErrors(problems)) return { problems, notes: ['有错误，未生成'] };
  const written = writeOutputs(buildOutputs(p));
  return { problems, notes: written.length ? written.map((f) => `已生成 ${f}`) : ['生成物已是最新'] };
}

export interface CheckOptions {
  /** 发版模式：UI 面漂移、草稿、过期译文（超过 staleDays）升级为错误 */
  release?: boolean;
  /** 发版的版本号：核对版本说明已盖章 */
  version?: string;
  /** 「今天」（测试用），默认当前 UTC 日期 */
  today?: string;
}

const daysBetween = (a: string, b: string): number => Math.floor((Date.parse(b) - Date.parse(a)) / 86_400_000);

/** HelpLink / HelpDrawer 的静态 slug / anchor 引用（应用代码里的手册深链） */
export function scanHelpLinks(dirs: readonly string[]): { slug: string; anchor?: string; file: string; line: number }[] {
  const out: { slug: string; anchor?: string; file: string; line: number }[] = [];
  const walk = (d: string): void => {
    if (!fs.existsSync(d)) return;
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const f = path.join(d, e.name);
      if (e.isDirectory()) { if (!['node_modules', '.next', 'dist'].includes(e.name)) walk(f); continue; }
      if (!/\.(tsx|jsx|ts|js)$/.test(e.name)) continue;
      const src = fs.readFileSync(f, 'utf8');
      for (const m of src.matchAll(/<(?:HelpLink|HelpDrawer)\b([^>]*)>/g)) {
        const attrs = m[1]!;
        const slug = /\bslug=(["'])([^"']+)\1/.exec(attrs)?.[2];
        if (!slug) continue;
        const anchor = /\banchor=(["'])([^"']+)\1/.exec(attrs)?.[2];
        out.push({ slug, ...(anchor ? { anchor } : {}), file: rel(f), line: src.slice(0, m.index).split('\n').length });
      }
    }
  };
  for (const d of dirs) walk(d);
  return out;
}

function readSnapshot(p: Project): UiSurface | null {
  const f = path.join(p.cfg.root, 'ui-surface.snapshot.json');
  if (!fs.existsSync(f)) return null;
  try { return JSON.parse(fs.readFileSync(f, 'utf8')) as UiSurface; } catch { return null; }
}

/** check：全部校验（不写盘） */
export function runCheck(cfg: LoadedConfig, opts: CheckOptions = {}): Result {
  const p = loadProject(cfg);
  const c = cfg.config;
  const problems: Problem[] = [...p.problems, ...validate(p)];
  const notes: string[] = [];
  const manifestFile = rel(path.join(cfg.root, 'manifest.json'));
  const release = opts.release === true;
  const today = opts.today ?? todayUtc();

  // 生成物一致
  if (!hasErrors(problems)) {
    const stale = drift(buildOutputs(p));
    for (const f of stale) problems.push({ level: 'error', file: f, message: '生成物与 docs/help 不一致：运行 glint-help build 并提交' });
  }
  // 内容 hash 与 manifest
  const ch = contentHash(p);
  if (ch.hash && ch.hash !== p.manifest.contentHash) problems.push({ level: 'error', file: manifestFile, message: '手册内容改了但没有 bump：运行 glint-help bump（会更新手册版本号与更新时间）并提交' });
  // 应用语言
  const appLocales = c.appLocales;
  if (appLocales) {
    // appLocales 既可以写手册语言（zh-CN），也可以写界面语言（zh）：两种写法都认
    const langs = allLangs(c);
    const matches = (l: string, loc: string): boolean => l === loc || uiLocaleOf(c, l) === loc;
    const noDoc = appLocales.filter((loc) => !langs.some((l) => matches(l, loc)));
    const noApp = langs.filter((l) => !appLocales.some((loc) => matches(l, loc)));
    if (noDoc.length || noApp.length) {
      const parts = [noApp.length ? `应用界面语言 appLocales 缺少手册语言：${noApp.join('、')}` : '', noDoc.length ? `手册没有这些界面语言：${noDoc.join('、')}` : ''].filter(Boolean);
      problems.push({ level: 'error', file: rel(cfg.file), message: `手册语言（${langs.join(',')}）与 appLocales（${appLocales.join(',')}）不一致：${parts.join('；')}` });
    }
  }
  // UI 面漂移
  const surface = computeSurface(p);
  const sh = surfaceHash(surface);
  if (sh && sh !== p.manifest.uiSurfaceHash) {
    const detail = diffSurface(readSnapshot(p), surface);
    problems.push({
      level: release ? 'error' : 'warning', file: manifestFile,
      message: `界面（路由 / 文案 / 角色）相对上次 bump 有变化，请核对手册后运行 glint-help bump：\n  ${detail.slice(0, 40).join('\n  ')}${detail.length > 40 ? `\n  …共 ${detail.length} 处` : ''}`,
    });
  }
  // 译文：缺译与过期
  const source = sortedSource(p);
  for (const lang of c.targetLangs) {
    const own = p.chapters.get(lang)!;
    const missing = source.filter((s) => !own.has(s.slug)).map((s) => s.slug);
    if (missing.length) problems.push({ level: c.requireTranslations ? 'error' : 'warning', file: rel(path.join(cfg.root, lang)), message: `缺译 ${missing.length} 章（页面回退显示其它语言）：${missing.join('、')}` });
    for (const s of source) {
      const tr = own.get(s.slug);
      if (!tr) continue;
      const st = translationState(s, tr);
      if (st.status !== 'stale') continue;
      const since = p.manifest.chapters[s.slug]?.updatedAt;
      const old = since && DATE_RE.test(since) ? daysBetween(since, today) : 0;
      const block = release && old > (c.staleDays ?? 14);
      problems.push({ level: block ? 'error' : 'warning', file: tr.file, message: `译文过期（原文已更新${since ? `，原文更新于 ${since}` : ''}），过期小节：${st.staleSections!.join('、')}。重译后运行 glint-help mark-translated ${lang} ${s.slug}` });
    }
  }
  // 版本说明
  const drafts = p.unreleased.items.filter((i) => i.draft);
  const unreleasedFile = rel(path.join(cfg.root, 'changelog', 'unreleased.md'));
  for (const d of drafts) problems.push({ level: release ? 'error' : 'warning', file: unreleasedFile, line: d.line, message: `草稿条目（<!-- draft -->）：发版前润色并去掉标记：${d.text}` });
  if (opts.version) {
    const v = opts.version.replace(/^v/, '');
    const stamped = (p.releases.get(c.sourceLang) ?? []).some((r) => r.version === v);
    if (!stamped) {
      const pending = p.unreleased.items.length;
      problems.push({
        level: c.changelog?.requireStamp ? 'error' : 'warning', file: unreleasedFile,
        message: pending ? `版本 ${v} 还没有盖章（unreleased.md 有 ${pending} 条）：运行 glint-help stamp ${v}` : `版本 ${v} 没有版本说明（没有用户能感知的变化时可以忽略）`,
      });
    }
  }
  // 应用代码里的 HelpLink / HelpDrawer 深链
  if (c.linkScan?.length) {
    const src = p.chapters.get(c.sourceLang)!;
    for (const l of scanHelpLinks(c.linkScan.map(cfg.resolve))) {
      const target = src.get(l.slug);
      if (!target) problems.push({ level: 'error', file: l.file, line: l.line, message: `HelpLink 链到不存在的章：${l.slug}` });
      else if (l.anchor && !target.headings.some((h) => h.id === l.anchor)) problems.push({ level: 'error', file: l.file, line: l.line, message: `HelpLink 链到不存在的锚点：${l.slug}#${l.anchor}` });
    }
  }
  if (!hasErrors(problems)) notes.push(`检查通过（${source.length} 章 × ${allLangs(c).length} 种语言）`);
  return { problems, notes };
}

export type BumpLevel = 'major' | 'minor' | 'patch';
export interface BumpOptions { level?: BumpLevel; appVersion?: string; date?: string }

const bumpVersion = (v: string, level: BumpLevel): string => {
  const [a = 0, b = 0, c = 0] = v.split('-')[0]!.split('.').map((n) => Number.parseInt(n, 10) || 0);
  return level === 'major' ? `${a + 1}.0.0` : level === 'minor' ? `${a}.${b + 1}.0` : `${a}.${b}.${c + 1}`;
};

/** bump：内容变了 → 升手册版本（只改措辞 patch；增删章节或小节 minor；major 只能手动指定），记录各章更新时间；同时记录 UI 面快照 */
export function runBump(cfg: LoadedConfig, opts: BumpOptions = {}): Result {
  const p = loadProject(cfg);
  const problems = [...p.problems, ...validate(p)];
  if (hasErrors(problems)) return { problems, notes: ['有错误，未 bump'] };
  if (opts.date !== undefined && !DATE_RE.test(opts.date)) return { problems: [{ level: 'error', message: '--date 要写成 YYYY-MM-DD' }], notes: [] };
  if (opts.appVersion !== undefined && !VERSION_RE.test(opts.appVersion.replace(/^v/, ''))) return { problems: [{ level: 'error', message: '--app-version 要是 x.y.z' }], notes: [] };
  const date = opts.date ?? todayUtc();
  const appVersion = opts.appVersion?.replace(/^v/, '');
  const prev = p.manifest;
  const ch = contentHash(p);
  const surface = computeSurface(p);
  const sh = surfaceHash(surface);
  const contentChanged = ch.hash !== prev.contentHash;
  const notes: string[] = [];

  const next: Manifest = { ...prev, chapters: {} };
  let structural = Object.keys(prev.chapters).sort().join() !== Object.keys(ch.chapters).sort().join();
  for (const [slug, cur] of Object.entries(ch.chapters)) {
    const old = prev.chapters[slug];
    if (old && old.sections.join() !== cur.sections.join()) structural = true;
    next.chapters[slug] = old && old.hash === cur.hash
      ? old
      : { hash: cur.hash, sections: cur.sections, version: appVersion ?? '', updatedAt: date };
  }
  if (contentChanged || opts.level) {
    const level: BumpLevel = opts.level ?? (structural ? 'minor' : 'patch');
    next.docVersion = p.manifestExists && prev.contentHash ? bumpVersion(prev.docVersion, level) : (opts.level ? bumpVersion(prev.docVersion, level) : '1.0.0');
    next.updatedAt = date;
    next.contentHash = ch.hash;
    notes.push(`手册版本 ${prev.docVersion} → ${next.docVersion}（${p.manifestExists && prev.contentHash ? (opts.level ?? (structural ? 'minor' : 'patch')) : '首次'}）`);
  }
  if (appVersion) next.appVersion = appVersion;
  if (sh !== prev.uiSurfaceHash) {
    next.uiSurfaceHash = sh;
    fs.writeFileSync(path.join(cfg.root, 'ui-surface.snapshot.json'), `${JSON.stringify(surface, null, 2)}\n`);
    notes.push(sh ? '已记录 UI 面快照（ui-surface.snapshot.json）' : '');
  }
  if (JSON.stringify(next) === JSON.stringify(prev) && p.manifestExists) return { problems, notes: ['没有变化，无需 bump'] };
  fs.writeFileSync(path.join(cfg.root, 'manifest.json'), `${JSON.stringify(next, null, 2)}\n`);
  notes.push(`已写 ${rel(path.join(cfg.root, 'manifest.json'))}`);
  const r = runBuild(cfg);
  return { problems: [...problems, ...r.problems.filter((x) => !problems.includes(x))], notes: [...notes.filter(Boolean), ...r.notes] };
}

export interface StampOptions { date?: string; check?: boolean }

/**
 * stamp <version>：把 unreleased.md 的条目盖上版本号与日期，追加到 releases.<源语言>.json，清空 unreleased.md；
 * 同时把还没有版本号的章节（bump 时没给 --app-version）与 manifest.appVersion 记为该版本，并重新生成。
 * 有草稿条目时拒绝；没有条目时只提示（照常发版）。--check：只核对该版本已盖章（缺失为警告，requireStamp 时为错误）。
 */
export function runStamp(cfg: LoadedConfig, version: string, opts: StampOptions = {}): Result {
  const v = version.replace(/^v/, '');
  if (!VERSION_RE.test(v)) return { problems: [{ level: 'error', message: `版本号要是 x.y.z：${version}` }], notes: [] };
  if (opts.check) return runCheck(cfg, { version: v });
  const date = opts.date ?? todayUtc();
  if (!DATE_RE.test(date)) return { problems: [{ level: 'error', message: '--date 要写成 YYYY-MM-DD' }], notes: [] };
  const p = loadProject(cfg);
  const c = cfg.config;
  const problems = [...p.problems, ...validate(p)];
  if (hasErrors(problems)) return { problems, notes: ['有错误，未盖章'] };
  const drafts = p.unreleased.items.filter((i) => i.draft);
  if (drafts.length) return { problems: drafts.map((d) => ({ level: 'error' as const, file: rel(path.join(cfg.root, 'changelog', 'unreleased.md')), line: d.line, message: `草稿条目不能发版：${d.text}` })), notes: [] };
  const notes: string[] = [];
  const list = [...(p.releases.get(c.sourceLang) ?? [])];
  const exists = list.some((r) => r.version === v);
  const items = p.unreleased.items.map(({ kind, text }) => ({ kind, text }));
  if (exists && items.length) return { problems: [{ level: 'error', message: `版本 ${v} 已经盖过章，unreleased.md 里还有 ${items.length} 条：换一个版本号，或把条目并入下一版` }], notes: [] };
  if (!exists && items.length) {
    if (list[0] && compareVersions(v, list[0].version) <= 0) return { problems: [{ level: 'error', message: `版本 ${v} 不比已发布的 ${list[0].version} 新` }], notes: [] };
    list.unshift({ version: v, date, items });
    fs.mkdirSync(path.join(cfg.root, 'changelog'), { recursive: true });
    fs.writeFileSync(path.join(cfg.root, 'changelog', `releases.${c.sourceLang}.json`), serializeReleases(list));
    fs.writeFileSync(path.join(cfg.root, 'changelog', 'unreleased.md'), UNRELEASED_TEMPLATE);
    notes.push(`已盖章 ${v}（${date}，${items.length} 条）`);
  } else if (!items.length && !exists) {
    problems.push({ level: 'warning', message: `unreleased.md 没有条目：版本 ${v} 没有版本说明（没有用户能感知的变化时可以这样）` });
  }
  // 章节版本与手册对应的应用版本
  const m = p.manifest;
  if (p.manifestExists && (m.appVersion !== v || Object.values(m.chapters).some((x) => !x.version))) {
    const next: Manifest = { ...m, appVersion: v, chapters: Object.fromEntries(Object.entries(m.chapters).map(([k, x]) => [k, x.version ? x : { ...x, version: v }])) };
    fs.writeFileSync(path.join(cfg.root, 'manifest.json'), `${JSON.stringify(next, null, 2)}\n`);
    notes.push(`manifest：appVersion = ${v}`);
  }
  const r = runBuild(cfg);
  return { problems: [...problems, ...r.problems.filter((x) => !problems.includes(x))], notes: [...notes, ...r.notes] };
}

export interface MarkOptions { by?: 'agent' | 'human' | 'agent+review'; reviewed?: boolean }
const KEY_ORDER = ['slug', 'title', 'order', 'audience', 'lang', 'sourceHash', 'sourceSections', 'translatedBy', 'reviewed'];

/** mark-translated <lang> [slug…]：翻译（或重译过期小节）完成后，把原文当前的 hash 记进译文 front-matter */
export function runMarkTranslated(cfg: LoadedConfig, lang: string, slugs: readonly string[], opts: MarkOptions = {}): Result {
  const c = cfg.config;
  if (!c.targetLangs.includes(lang)) return { problems: [{ level: 'error', message: `${lang} 不在 targetLangs 里` }], notes: [] };
  const p = loadProject(cfg);
  const src = p.chapters.get(c.sourceLang)!;
  const own = p.chapters.get(lang)!;
  const targets = slugs.length ? slugs : [...own.keys()];
  const problems: Problem[] = [];
  const notes: string[] = [];
  for (const slug of targets) {
    const s = src.get(slug);
    const t = own.get(slug);
    if (!s || !t) { problems.push({ level: 'error', message: `${lang}/${slug}.md 或其原文不存在` }); continue; }
    const file = path.join(cfg.root, lang, `${slug}.md`);
    const fm = parseFrontmatter(fs.readFileSync(file, 'utf8'));
    const data: Record<string, FmValue> = { ...fm.data, sourceHash: chapterHash(s.sections), sourceSections: sectionHashes(s.sections) };
    if (opts.by) data.translatedBy = opts.by;
    if (opts.reviewed !== undefined) data.reviewed = opts.reviewed;
    const keys = [...KEY_ORDER.filter((k) => k in data), ...Object.keys(data).filter((k) => !KEY_ORDER.includes(k))];
    fs.writeFileSync(file, stringifyFrontmatter(keys.map((k) => [k, data[k]!]), fm.body));
    notes.push(`已标记 ${rel(file)}`);
  }
  return { problems, notes };
}

/** status：各语言的翻译完成度 */
export function runStatus(cfg: LoadedConfig): Result {
  const p = loadProject(cfg);
  const source = sortedSource(p);
  const notes = [`源语言 ${cfg.config.sourceLang}：${source.length} 章`];
  for (const lang of cfg.config.targetLangs) {
    const own = p.chapters.get(lang)!;
    const n = { translated: 0, machine: 0, stale: 0, missing: 0 };
    for (const s of source) {
      const t = own.get(s.slug);
      if (!t) n.missing++;
      else n[translationState(s, t).status as 'translated' | 'machine' | 'stale']++;
    }
    notes.push(`${lang}：已译 ${n.translated}，机翻未审 ${n.machine}，过期 ${n.stale}，缺译 ${n.missing}`);
  }
  return { problems: p.problems, notes };
}
