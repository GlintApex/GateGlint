// 版本更新说明：开发时写 changelog/unreleased.md（源语言），发版时 stamp 盖上版本号与日期、追加到 releases.<源语言>.json。
// unreleased.md 的写法：
//   # 标题行、空行、单独成行的 <!-- 注释 --> 都忽略
//   - <kind>: <说明>        kind ∈ feature | improve | fix | change | notice；说明里可以有 Markdown 链接（[账单](billing.md#invoices)）
//   在条目行里写 <!-- draft --> 表示草稿：发版时（stamp、check --release）拒绝，润色后删掉标记
import { CHANGE_KINDS, type ChangeKind, type ChangelogItem, type Problem, type ReleaseRecord } from './types.js';

export interface UnreleasedItem extends ChangelogItem { draft: boolean; line: number }

export const UNRELEASED_TEMPLATE = `# Unreleased

<!-- 面向用户写：对谁、能做什么、在哪里。一行一条：- feature|improve|fix|change|notice: 说明。
     纯 CI / 重构 / 测试改动不写。发版时由 glint-help stamp 盖上版本号并清空本文件。 -->
`;

const VERSION_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DRAFT_RE = /<!--\s*draft\s*-->/i;

export function parseUnreleased(src: string): { items: UnreleasedItem[]; problems: Problem[] } {
  const items: UnreleasedItem[] = [];
  const problems: Problem[] = [];
  let inComment = false;
  src.replace(/\r\n?/g, '\n').split('\n').forEach((line, i) => {
    const t = line.trim();
    if (inComment) { if (t.includes('-->')) inComment = false; return; }
    if (!t || t.startsWith('#')) return;
    if (t.startsWith('<!--') && !DRAFT_RE.test(t)) { if (!t.includes('-->')) inComment = true; return; }
    const m = /^[-*][ \t]+([a-z]+):[ \t]*(.*)$/.exec(t);
    if (!m) { problems.push({ level: 'error', line: i + 1, message: `条目要写成「- feature|improve|fix|change|notice: 说明」：${t}` }); return; }
    if (!(CHANGE_KINDS as readonly string[]).includes(m[1]!)) { problems.push({ level: 'error', line: i + 1, message: `不认识的类型 ${m[1]}（只有 ${CHANGE_KINDS.join(' / ')}）` }); return; }
    const draft = DRAFT_RE.test(m[2]!);
    const text = m[2]!.replace(DRAFT_RE, '').trim();
    if (!text) { problems.push({ level: 'error', line: i + 1, message: '条目没有说明' }); return; }
    items.push({ kind: m[1] as ChangeKind, text, draft, line: i + 1 });
  });
  return { items, problems };
}

/** 语义化版本比较（预发布段按字符串比较，排在正式版之前） */
export function compareVersions(a: string, b: string): number {
  const [ma, pa = ''] = a.replace(/^v/, '').split('-', 2) as [string, string?];
  const [mb, pb = ''] = b.replace(/^v/, '').split('-', 2) as [string, string?];
  const x = ma.split('.').map((n) => Number.parseInt(n, 10) || 0);
  const y = mb.split('.').map((n) => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d) return d;
  }
  if (pa === pb) return 0;
  if (!pa) return 1;
  if (!pb) return -1;
  return pa < pb ? -1 : 1;
}

/** 校验 releases.<lang>.json：{ releases: [{ version, date, summary?, items: [{ kind, text }] }] }，版本从新到旧、不重复 */
export function readReleases(raw: unknown, isSource: boolean): { releases: ReleaseRecord[]; problems: Problem[] } {
  const problems: Problem[] = [];
  const err = (message: string): void => { problems.push({ level: 'error', message }); };
  const list = (raw as { releases?: unknown } | null)?.releases;
  if (!Array.isArray(list)) { err('要写成 { "releases": [...] }'); return { releases: [], problems }; }
  const out: ReleaseRecord[] = [];
  for (const r of list as Partial<ReleaseRecord>[]) {
    if (typeof r?.version !== 'string' || !VERSION_RE.test(r.version)) { err(`版本号不合法：${JSON.stringify(r?.version)}`); continue; }
    if (typeof r.date !== 'string' || !DATE_RE.test(r.date)) err(`${r.version}：date 要写成 YYYY-MM-DD`);
    if (r.summary !== undefined && typeof r.summary !== 'string') err(`${r.version}：summary 要是字符串`);
    if (!Array.isArray(r.items) || (isSource && r.items.length === 0)) { err(`${r.version}：items 要是非空数组`); continue; }
    const items: ChangelogItem[] = [];
    for (const it of r.items as Partial<ChangelogItem>[]) {
      if (!(CHANGE_KINDS as readonly string[]).includes(it?.kind as string) || typeof it?.text !== 'string' || !it.text.trim()) err(`${r.version}：条目要是 { kind, text }：${JSON.stringify(it)}`);
      else if (DRAFT_RE.test(it.text)) err(`${r.version}：已发布的条目里不能有 <!-- draft -->`);
      else items.push({ kind: it.kind as ChangeKind, text: it.text });
    }
    out.push({ version: r.version, date: r.date ?? '', ...(r.summary ? { summary: r.summary } : {}), items });
  }
  for (let i = 1; i < out.length; i++) {
    if (compareVersions(out[i - 1]!.version, out[i]!.version) <= 0) err(`版本要从新到旧排列且不重复：${out[i - 1]!.version} 写在了 ${out[i]!.version} 前面`);
  }
  return { releases: out, problems };
}

export const serializeReleases = (releases: readonly ReleaseRecord[]): string => `${JSON.stringify({ releases }, null, 2)}\n`;
