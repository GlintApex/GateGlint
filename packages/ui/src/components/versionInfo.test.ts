import { describe, expect, it } from 'vitest';
import pkg from '../../package.json';
import { UI_VERSION, aboutPlainText, commitUrl, displayVersion, formatBuildTime, resolveAbout } from './versionInfo';

describe('UI_VERSION', () => {
  it('等于 packages/ui/package.json 的版本（构建期经 tsup define 注入）', () => {
    expect(UI_VERSION).toBe(pkg.version);
  });
});

describe('formatBuildTime', () => {
  const iso = '2026-10-08T01:02:03.000Z';
  it('按当前语言用 Intl.DateTimeFormat 格式化', () => {
    const zh = formatBuildTime(iso, 'zh', 'UTC');
    const en = formatBuildTime(iso, 'en', 'UTC');
    expect(zh).toBe(new Intl.DateTimeFormat('zh', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }).format(new Date(iso)));
    expect(en).toBe(new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }).format(new Date(iso)));
    expect(zh).not.toBe(en);
  });
  it('无法解析的值（如 unknown）原样返回，不抛错', () => {
    expect(formatBuildTime('unknown', 'zh')).toBe('unknown');
    expect(formatBuildTime('', 'zh')).toBe('');
  });
  it('非法语言标签回退为原样 ISO', () => {
    expect(formatBuildTime(iso, 'not a locale!!', 'UTC')).toMatch(/2026/);
  });
});

describe('displayVersion', () => {
  it('数字开头的版本号加 v 前缀；dev 等非版本号与已带 v 的原样显示', () => {
    expect(['0.3.0', 'v0.3.0', 'dev', '1.0.0-rc.1'].map(displayVersion)).toEqual(['v0.3.0', 'v0.3.0', 'dev', 'v1.0.0-rc.1']);
  });
});

describe('commitUrl', () => {
  it('拼接仓库地址与提交，去掉末尾斜杠与 .git', () => {
    expect(commitUrl('https://example.com/org/repo', 'abc1234')).toBe('https://example.com/org/repo/commit/abc1234');
    expect(commitUrl('https://example.com/org/repo.git/', 'abc1234')).toBe('https://example.com/org/repo/commit/abc1234');
  });
  it('只接受 http(s)：javascript: 等协议、无法解析的地址、unknown 的 sha 都不生成链接', () => {
    expect(commitUrl('javascript:alert(1)', 'abc1234')).toBeNull();
    expect(commitUrl('not a url', 'abc1234')).toBeNull();
    expect(commitUrl('https://example.com/org/repo', 'unknown')).toBeNull();
    expect(commitUrl('https://example.com/org/repo', undefined)).toBeNull();
    expect(commitUrl(undefined, 'abc1234')).toBeNull();
  });
  it('sha 只允许十六进制字符，防止路径注入', () => {
    expect(commitUrl('https://example.com/org/repo', '../../x')).toBeNull();
  });
});

describe('resolveAbout', () => {
  it('about 优先；缺省时由旧的 version / buildTime 组成', () => {
    expect(resolveAbout({ about: { version: '2.0.0', gitSha: 'abc' }, version: '1.0.0' })).toEqual({ version: '2.0.0', gitSha: 'abc' });
    expect(resolveAbout({ version: '1.0.0', buildTime: '2026-10-08T00:00:00Z' })).toEqual({ version: '1.0.0', buildTime: '2026-10-08T00:00:00Z' });
    expect(resolveAbout({})).toBeNull();
  });
});

describe('aboutPlainText', () => {
  const labels = { version: '版本', commit: '提交', buildTime: '构建时间', env: '环境', uiVersion: '界面组件库' };
  it('生成多行纯文本：名称、版本、提交、构建时间（原始 ISO）、环境、UI 版本、字符串类 extra', () => {
    const text = aboutPlainText({
      name: 'GateGlint', labels,
      about: {
        version: '0.3.0', gitSha: 'abc1234', buildTime: '2026-10-08T01:02:03Z', env: 'prod',
        extra: [{ label: 'Gate 服务端版本', value: '0.3.0' }, { label: '组件', value: { not: 'text' } as never }],
      },
    });
    expect(text.split('\n')).toEqual([
      'GateGlint',
      '版本: v0.3.0',
      '提交: abc1234',
      '构建时间: 2026-10-08T01:02:03Z',
      '环境: prod',
      `界面组件库: ${UI_VERSION}`,
      'Gate 服务端版本: 0.3.0',
    ]);
  });
  it('省略未提供的可选项', () => {
    const text = aboutPlainText({ name: 'X', labels, about: { version: '1.0.0' } });
    expect(text).not.toMatch(/提交|构建时间|环境/);
    expect(text).toContain('版本: v1.0.0');
  });
  it('版本已带 v 前缀时不重复', () => {
    expect(aboutPlainText({ name: 'X', labels, about: { version: 'v1.0.0' } })).toContain('版本: v1.0.0');
  });
});
