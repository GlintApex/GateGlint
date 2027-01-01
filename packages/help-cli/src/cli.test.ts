import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeFixture, PNG, type Fixture } from './fixture.test-util.js';
import { runBuild, runBump, runCheck, runMarkTranslated, runStamp, runStatus } from './commands.js';
import { main, parseArgs } from './main.js';
import { parseFrontmatter, stringifyFrontmatter } from './frontmatter.js';
import { compareVersions, parseUnreleased } from './changelog.js';
import type { ChangelogBundle, HelpBundle, LatestInfo, Manifest, Problem } from './types.js';

let fx: Fixture;
let cwd: string;
beforeEach(() => { fx = makeFixture(); cwd = process.cwd(); process.chdir(fx.dir); });
afterEach(() => { process.chdir(cwd); fs.rmSync(fx.dir, { recursive: true, force: true }); });

const errors = (ps: Problem[]): string[] => ps.filter((p) => p.level === 'error').map((p) => p.message);
const warnings = (ps: Problem[]): string[] => ps.filter((p) => p.level === 'warning').map((p) => p.message);
const bundle = (lang: string): HelpBundle => JSON.parse(fx.read(`web/content/help/${lang}.json`));
const manifest = (): Manifest => JSON.parse(fx.read('docs/help/manifest.json'));
/** 首次 bump + 盖章 + mark-translated（zh-CN 已译、ja 缺译）后应能通过 check */
function settle(): void {
  expect(errors(runBump(fx.cfg(), { date: '2026-12-01', appVersion: '1.0.0' }).problems)).toEqual([]);
  expect(errors(runMarkTranslated(fx.cfg(), 'zh-CN', [], { by: 'agent', reviewed: true }).problems)).toEqual([]);
  expect(errors(runBuild(fx.cfg()).problems)).toEqual([]);
}

describe('front-matter 与版本工具', () => {
  it('解析小 YAML 子集并能写回', () => {
    const fm = parseFrontmatter('---\ntitle: "A: b"\norder: 3\naudience: [admin, owner]\nsourceSections: {_: ab, x: cd}\nreviewed: true\n---\nbody\n');
    expect(fm.data).toEqual({ title: 'A: b', order: 3, audience: ['admin', 'owner'], sourceSections: { _: 'ab', x: 'cd' }, reviewed: true });
    expect(fm.body).toBe('body\n');
    const back = parseFrontmatter(stringifyFrontmatter(Object.entries(fm.data), fm.body));
    expect(back.data).toEqual(fm.data);
    expect(() => parseFrontmatter('---\ntitle: x\n')).toThrow(/没有结束/);
  });
  it('版本比较与 unreleased 解析', () => {
    expect(compareVersions('1.10.0', '1.9.9')).toBeGreaterThan(0);
    expect(compareVersions('1.0.0-beta.1', '1.0.0')).toBeLessThan(0);
    const r = parseUnreleased('# U\n<!-- note\nmore -->\n- fix: a <!-- draft -->\n- feature: b\n- nope: c\nfree text\n');
    expect(r.items.map((i) => [i.kind, i.text, i.draft])).toEqual([['fix', 'a', true], ['feature', 'b', false]]);
    expect(r.problems.map((p) => p.line)).toEqual([6, 7]);
  });
});

describe('build', () => {
  it('生成各语言 bundle：标记按语言解析、缺译回退、截图改写、状态汇总', () => {
    const r = runBuild(fx.cfg());
    expect(errors(r.problems)).toEqual([]);
    const en = bundle('en');
    expect(en.chapters.map((c) => [c.slug, c.status, c.lang])).toEqual([['getting-started', 'source', 'en'], ['billing', 'source', 'en']]);
    expect(Object.keys(en.chapters[0]!).sort()).toEqual(['audience', 'headings', 'lang', 'md', 'order', 'slug', 'status', 'title', 'updatedAt', 'version']);
    expect(en.chapters[0]!.md).toContain('Open **Billing** at `/billing` as **Owner**. See Project.');
    expect(en.chapters[0]!.md).toContain('![The billing page](img/en/shot.png)');
    expect(en.chapters[0]!.md).toContain('`{{ui:not.processed}}`');
    expect(en.chapters[0]!.headings).toEqual([{ depth: 2, text: 'First steps', id: 'first-steps' }, { depth: 3, text: 'More', id: 'more' }]);
    expect(en.audienceLabels).toEqual({ admin: 'Admin' });
    const zh = bundle('zh-CN');
    expect(zh.chapters[0]).toMatchObject({ title: '快速上手', lang: 'zh-CN', status: 'stale' });
    expect(zh.chapters[0]!.md).toContain('打开 「账单」，身份 **所有者**。见 项目。');
    expect(zh.chapters[0]!.md).toContain('(img/en/shot.png)'); // zh-CN 没有自己的截图，用原文的
    expect(zh.chapters[1]).toMatchObject({ slug: 'billing', status: 'fallback', lang: 'en' });
    expect(zh.audienceLabels).toEqual({ admin: '管理员' });
    expect(bundle('ja').chapters.every((c) => c.status === 'fallback')).toBe(true);
    expect(fs.readFileSync(path.join(fx.dir, 'web/public/help-img/en/shot.png')).equals(PNG)).toBe(true);
    const status = JSON.parse(fx.read('web/content/help/status.json'));
    expect(status.langs['zh-CN']).toMatchObject({ stale: 1, fallback: 1, staleChapters: ['getting-started'] });
    const latest: LatestInfo = JSON.parse(fx.read('web/content/changelog/latest.json'));
    expect(latest).toEqual({ version: null, date: null, docVersion: '0.0.0', docUpdatedAt: '' });
  });

  it('结构与标记错误：一次列出全部问题，不生成', () => {
    fx.write('docs/help/en/bad.md', `---
title: Bad
version: 1.0.0
color: red
---
# Title

## No id

## Dup {#first-steps}

## Dup {#first-steps}

[x](missing.md) [y](billing.md#nope) [z](other.html) [w](/nowhere)

![](img/none.png)

{{ui:nav.greet}} {{ui:nav.nope}} {{route:/x}} {{role:king}} {{foo:bar}}

<b>html</b>
`);
    const r = runBuild(fx.cfg());
    const msgs = errors(r.problems).join('\n');
    for (const want of [
      '不要写 version', '不认识的键 color', '只能用二、三级标题', '标题要写锚点', '锚点重复', '链到不存在的章：missing.md', '链到不存在的锚点：billing.md#nope',
      '链接写法不对', '链到不存在的页面：/nowhere', '截图要写说明', '截图 img/none.png 不存在', 'ICU 占位符', '没有这个 key', '没有这个页面', 'roles 里没有这个角色',
      '不认识的标记', '不支持 HTML',
    ]) expect(msgs).toContain(want);
    expect(fs.existsSync(path.join(fx.dir, 'web/content/help/en.json'))).toBe(false);
  });

  it('译文结构必须与原文一致', () => {
    fx.write('docs/help/zh-CN/billing.md', '---\ntitle: 账单\norder: 99\n---\n## 发票 {#bills}\n');
    fx.write('docs/help/zh-CN/extra.md', '---\ntitle: 多余\n---\n');
    const msgs = errors(runBuild(fx.cfg()).problems).join('\n');
    expect(msgs).toContain('order 与原文不一致');
    expect(msgs).toContain('小节与原文不一致（第 1 个：原文 ## {#invoices}，这里 ## {#bills}）');
    expect(msgs).toContain('源语言里没有这一章');
  });
});

describe('bump / check', () => {
  it('首次 bump 1.0.0；改字 patch；加小节 minor；手动 major；没变化不 bump', () => {
    settle();
    expect(manifest()).toMatchObject({ docVersion: '1.0.0', appVersion: '1.0.0', updatedAt: '2026-12-01' });
    expect(manifest().chapters.billing).toMatchObject({ version: '1.0.0', updatedAt: '2026-12-01', sections: ['invoices'] });
    expect(runBump(fx.cfg()).notes).toEqual(['没有变化，无需 bump']);

    fx.write('docs/help/en/billing.md', fx.read('docs/help/en/billing.md').replace('Download', 'Get'));
    runBump(fx.cfg(), { date: '2026-12-05' });
    expect(manifest()).toMatchObject({ docVersion: '1.0.1', updatedAt: '2026-12-05' });
    expect(manifest().chapters.billing).toMatchObject({ version: '', updatedAt: '2026-12-05' });
    expect(manifest().chapters['getting-started']!.updatedAt).toBe('2026-12-01');

    fx.write('docs/help/en/billing.md', `${fx.read('docs/help/en/billing.md')}\n## Refunds {#refunds}\n\nAsk.\n`);
    runBump(fx.cfg(), { date: '2026-12-06' });
    expect(manifest().docVersion).toBe('1.1.0');
    runBump(fx.cfg(), { level: 'major' });
    expect(manifest().docVersion).toBe('2.0.0');
    expect(bundle('en').manifest.docVersion).toBe('2.0.0');
  });

  it('check：通过；改了 md 没 build / 没 bump 报错', () => {
    settle();
    const ok = runCheck(fx.cfg(), { today: '2026-12-02' });
    expect(errors(ok.problems)).toEqual([]);
    expect(warnings(ok.problems).join('\n')).toContain('缺译 2 章');
    fx.write('docs/help/en/billing.md', fx.read('docs/help/en/billing.md').replace('Download', 'Fetch'));
    const msgs = errors(runCheck(fx.cfg()).problems).join('\n');
    expect(msgs).toContain('生成物与 docs/help 不一致');
    expect(msgs).toContain('手册内容改了但没有 bump');
  });

  it('译文过期：按小节列出；PR 警告，发版且超过 staleDays 阻断；mark-translated 后恢复', () => {
    settle();
    expect(bundle('zh-CN').chapters[0]).toMatchObject({ status: 'translated' });
    runMarkTranslated(fx.cfg(), 'zh-CN', ['getting-started'], { by: 'agent', reviewed: false });
    runBuild(fx.cfg());
    expect(bundle('zh-CN').chapters[0]).toMatchObject({ status: 'machine' });

    fx.write('docs/help/en/getting-started.md', fx.read('docs/help/en/getting-started.md').replace('stays.', 'stays here.'));
    runBump(fx.cfg(), { date: '2026-12-01' });
    expect(bundle('zh-CN').chapters[0]).toMatchObject({ status: 'stale', staleSections: ['more'] });
    const pr = runCheck(fx.cfg(), { today: '2026-12-20' });
    expect(errors(pr.problems)).toEqual([]);
    expect(warnings(pr.problems).join('\n')).toContain('过期小节：more');
    expect(errors(runCheck(fx.cfg(), { release: true, today: '2026-12-20' }).problems).join('\n')).toContain('译文过期');
    expect(errors(runCheck(fx.cfg(), { release: true, today: '2026-12-10' }).problems)).toEqual([]);
    runMarkTranslated(fx.cfg(), 'zh-CN', ['getting-started'], { reviewed: true });
    runBuild(fx.cfg());
    expect(bundle('zh-CN').chapters[0]!.status).toBe('translated');
    expect(fx.read('docs/help/zh-CN/getting-started.md')).toMatch(/^---\ntitle: 快速上手\nsourceHash: [0-9a-f]{8}\nsourceSections: \{_: [0-9a-f]{8}, first-steps: [0-9a-f]{8}, more: [0-9a-f]{8}\}\ntranslatedBy: agent\nreviewed: true\n---\n欢迎/);
  });

  it('UI 面漂移：PR 警告并列出明细，发版阻断，bump 后消失', () => {
    settle();
    fx.write('web/messages/en.json', JSON.stringify({ nav: { billing: 'Plans & billing', greet: 'Hi {name}' }, roles: { owner: 'Owner' }, extra: 'New' }));
    fx.write('web/app/settings/page.tsx', 'x');
    const pr = runCheck(fx.cfg());
    const w = warnings(pr.problems).join('\n');
    expect(w).toContain('+ 路由 /settings');
    expect(w).toContain('+ 文案 extra');
    expect(w).toContain('~ 文案 nav.billing：「Billing」→「Plans & billing」');
    expect(errors(runCheck(fx.cfg(), { release: true }).problems).join('\n')).toContain('界面（路由 / 文案 / 角色）');
    runBump(fx.cfg());
    expect(warnings(runCheck(fx.cfg()).problems).join('\n')).not.toContain('界面（路由');
  });

  it('应用语言不一致、HelpLink 死链', () => {
    fx.write('docs/help/help.config.json', JSON.stringify({ ...JSON.parse(fx.read('docs/help/help.config.json')), appLocales: ['en', 'zh'] }));
    fx.write('web/src/Other.tsx', 'const a = <HelpDrawer open slug="nope" />; const b = <HelpLink anchor="zzz" slug="billing">x</HelpLink>;');
    settle();
    const msgs = errors(runCheck(fx.cfg()).problems).join('\n');
    expect(msgs).toContain('appLocales 缺少手册语言：ja');
    expect(msgs).toContain('HelpLink 链到不存在的章：nope');
    expect(msgs).toContain('HelpLink 链到不存在的锚点：billing#zzz');
  });
});

describe('标题字符、appLocales 写法、空 sourceHash', () => {
  it('小节标题可以含 * ` _ & \\，按字面渲染（正文里转义）；[ ] < > { } # 仍拒绝', () => {
    fx.write('docs/help/en/commands.md', '---\ntitle: Commands `/loca-*`\norder: 40\n---\nIntro.\n\n## The /loca-* family {#family}\n\nText.\n\n### snake_case & `code` {#snake}\n\nMore.\n');
    const r = runBuild(fx.cfg());
    expect(errors(r.problems)).toEqual([]);
    const ch = bundle('en').chapters.find((c) => c.slug === 'commands')!;
    expect(ch.title).toBe('Commands `/loca-*`');
    expect(ch.headings).toEqual([{ depth: 2, text: 'The /loca-* family', id: 'family' }, { depth: 3, text: 'snake_case & `code`', id: 'snake' }]);
    expect(ch.md).toContain('## The /loca-\\* family');
    expect(ch.md).toContain('### snake\\_case \\& \\`code\\`');
    fx.write('docs/help/en/commands.md', '---\ntitle: x\n---\n## Bad [x] {#bad}\n\nText.\n');
    expect(errors(runBuild(fx.cfg()).problems).join('\n')).toContain('标题要是纯文字');
  });

  it('appLocales 写手册语言（zh-CN）或界面语言（zh）都行；缺的与多的分别指出', () => {
    const setLocales = (l: string[]): void => fx.write('docs/help/help.config.json', JSON.stringify({ ...JSON.parse(fx.read('docs/help/help.config.json')), appLocales: l }));
    setLocales(['en', 'zh-CN', 'ja']);
    expect(errors(runCheck(fx.cfg()).problems).filter((m) => m.includes('appLocales'))).toEqual([]);
    setLocales(['en', 'zh', 'ja']);
    expect(errors(runCheck(fx.cfg()).problems).filter((m) => m.includes('appLocales'))).toEqual([]);
    setLocales(['en', 'zh', 'fr']);
    const m = errors(runCheck(fx.cfg()).problems).filter((x) => x.includes('appLocales')).join('\n');
    expect(m).toContain('appLocales 缺少手册语言：ja');
    expect(m).toContain('手册没有这些界面语言：fr');
  });

  it('空的 sourceHash 当作未标记：过期（全部小节），mark-translated 后恢复', () => {
    settle();
    const f = 'docs/help/zh-CN/getting-started.md';
    const fm = parseFrontmatter(fx.read(f));
    fx.write(f, stringifyFrontmatter(['slug', 'title', 'order', 'audience', 'lang', 'sourceHash', 'sourceSections', 'translatedBy', 'reviewed'].filter((k) => k in fm.data).map((k) => [k, k === 'sourceHash' ? '' : fm.data[k]!] as [string, never]), fm.body));
    expect(fx.read(f)).toMatch(/sourceHash: ""/);
    runBuild(fx.cfg());
    expect(bundle('zh-CN').chapters.find((c) => c.slug === 'getting-started')!.status).toBe('stale');
    runMarkTranslated(fx.cfg(), 'zh-CN', ['getting-started'], { by: 'human' });
    runBuild(fx.cfg());
    expect(bundle('zh-CN').chapters.find((c) => c.slug === 'getting-started')!.status).toBe('translated');
  });
});

describe('stamp', () => {
  it('盖章：追加 releases、清空 unreleased、章节版本补齐、生成 changelog 与 latest', () => {
    fx.write('docs/help/en/billing.md', fx.read('docs/help/en/billing.md'));
    runBump(fx.cfg(), { date: '2026-12-01' });
    expect(manifest().chapters.billing!.version).toBe('');
    const r = runStamp(fx.cfg(), 'v1.2.0', { date: '2026-12-08' });
    expect(errors(r.problems)).toEqual([]);
    const rel = JSON.parse(fx.read('docs/help/changelog/releases.en.json'));
    expect(rel.releases).toEqual([{ version: '1.2.0', date: '2026-12-08', items: [{ kind: 'feature', text: 'Download invoices ([billing](billing.md#invoices))' }, { kind: 'fix', text: 'Clearer invite errors' }] }]);
    expect(parseUnreleased(fx.read('docs/help/changelog/unreleased.md')).items).toEqual([]);
    expect(manifest()).toMatchObject({ appVersion: '1.2.0' });
    expect(manifest().chapters.billing!.version).toBe('1.2.0');
    const log: ChangelogBundle = JSON.parse(fx.read('web/content/changelog/zh-CN.json'));
    expect(log.entries[0]).toMatchObject({ version: '1.2.0', lang: 'en' });
    expect(JSON.parse(fx.read('web/content/changelog/latest.json'))).toMatchObject({ version: '1.2.0', date: '2026-12-08', docVersion: '1.0.0' });
    // 译文版本说明
    fx.write('docs/help/changelog/releases.zh-CN.json', JSON.stringify({ releases: [{ version: '1.2.0', date: '2026-12-08', items: [{ kind: 'feature', text: '可以下载发票' }] }] }));
    runBuild(fx.cfg());
    expect(JSON.parse(fx.read('web/content/changelog/zh-CN.json')).entries[0]).toMatchObject({ lang: 'zh-CN', items: [{ kind: 'feature', text: '可以下载发票' }] });
    // 同一版本再盖章：没有新条目时是空操作；有条目则报错；旧版本号报错
    expect(errors(runStamp(fx.cfg(), '1.2.0').problems)).toEqual([]);
    fx.write('docs/help/changelog/unreleased.md', '- fix: more\n');
    expect(errors(runStamp(fx.cfg(), '1.2.0').problems).join()).toContain('已经盖过章');
    expect(errors(runStamp(fx.cfg(), '1.1.0').problems).join()).toContain('不比已发布的 1.2.0 新');
  });

  it('草稿拒绝；没有条目只警告；--check 缺失警告，requireStamp 时阻断', () => {
    fx.write('docs/help/changelog/unreleased.md', '- fix: a <!-- draft -->\n');
    expect(errors(runStamp(fx.cfg(), '1.0.0').problems).join()).toContain('草稿条目不能发版');
    settle();
    expect(errors(runCheck(fx.cfg(), { release: true }).problems).join()).toContain('草稿条目');
    fx.write('docs/help/changelog/unreleased.md', '# Unreleased\n');
    const empty = runStamp(fx.cfg(), '1.0.0');
    expect(errors(empty.problems)).toEqual([]);
    expect(warnings(empty.problems).join()).toContain('没有版本说明');
    expect(warnings(runStamp(fx.cfg(), '1.0.0', { check: true }).problems).join()).toContain('版本 1.0.0 没有版本说明');
    fx.write('docs/help/help.config.json', JSON.stringify({ ...JSON.parse(fx.read('docs/help/help.config.json')), changelog: { requireStamp: true } }));
    expect(errors(runCheck(fx.cfg(), { version: '1.0.0' }).problems).join()).toContain('没有版本说明');
  });
});

describe('CLI', () => {
  it('参数解析与退出码；GitHub Actions 下输出注解', () => {
    expect(parseArgs(['check', '--release', '--version', '1.0.0', '--config=x.json'])).toEqual({ cmd: 'check', pos: [], flags: new Map<string, string | true>([['release', true], ['version', '1.0.0'], ['config', 'x.json']]) });
    const out: string[] = [];
    const err: string[] = [];
    expect(main(['build'], (s) => out.push(s), (s) => err.push(s))).toBe(0);
    expect(out.join('\n')).toContain('已生成 web/content/help/en.json');
    vi.stubEnv('GITHUB_ACTIONS', 'true');
    try {
      fx.write('docs/help/en/billing.md', '---\ntitle: B\n---\n## X\n');
      expect(main(['check'], () => {}, (s) => err.push(s))).toBe(1);
      expect(err.join('\n')).toMatch(/::error file=docs\/help\/en\/billing\.md,line=4::标题要写锚点/);
    } finally { vi.unstubAllEnvs(); }
    expect(main(['nope'], () => {}, () => {})).toBe(2);
    expect(main(['check', '--config', 'missing.json'], () => {}, () => {})).toBe(1);
    expect(runStatus(fx.cfg()).notes.join('\n')).toContain('ja：已译 0，机翻未审 0，过期 0，缺译 2');
  });
});
