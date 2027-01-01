import { describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderUI } from '../../test/render';
import { AboutDialog } from './AboutDialog';
import { VersionBadge } from './VersionBadge';
import { UI_VERSION, formatBuildTime, type AboutInfo } from './versionInfo';

const ABOUT: AboutInfo = {
  version: '9.9.9', gitSha: 'abc1234', buildTime: '2026-10-08T01:02:03Z', env: 'prod',
  repoUrl: 'https://example.com/org/repo', extra: [{ label: 'Gate 服务端版本', value: '0.2.0' }],
};
const APP = { name: 'GateGlint', logo: <span data-testid="app-logo">L</span> };

function dialog(over: Partial<AboutInfo> = {}, opts: Parameters<typeof renderUI>[1] = {}, onClose = vi.fn()) {
  renderUI(<AboutDialog open onClose={onClose} app={APP} about={{ ...ABOUT, ...over }} />, opts);
  return { onClose };
}

describe('AboutDialog', () => {
  it('显示 logo、应用名、版本、本地化的构建时间、环境标签、UI 版本与额外行', async () => {
    dialog();
    const d = await screen.findByRole('dialog');
    expect(within(d).getByTestId('app-logo')).toBeTruthy();
    expect(within(d).getByText('关于 GateGlint')).toBeTruthy();
    expect(within(d).getByText('v9.9.9')).toBeTruthy();
    expect(within(d).getByText(formatBuildTime(ABOUT.buildTime!, 'zh'))).toBeTruthy();
    expect(within(d).getByText('prod')).toBeTruthy();
    expect(within(d).getByText(`v${UI_VERSION}`)).toBeTruthy();
    expect(within(d).getByText('Gate 服务端版本')).toBeTruthy();
    expect(within(d).getByText('0.2.0')).toBeTruthy();
  });

  it('英文界面：标签与时间格式随语言', async () => {
    dialog({}, { locale: 'en' });
    const d = await screen.findByRole('dialog');
    expect(within(d).getByText('Build time')).toBeTruthy();
    expect(within(d).getByText(formatBuildTime(ABOUT.buildTime!, 'en'))).toBeTruthy();
  });

  it('提供 repoUrl 时 sha 是提交链接（新标签页、noopener）；否则是纯文本', async () => {
    dialog();
    const link = await screen.findByRole('link', { name: 'abc1234' });
    expect(link.getAttribute('href')).toBe('https://example.com/org/repo/commit/abc1234');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toContain('noopener');
  });

  it('没有 repoUrl，或 repoUrl 协议不安全：sha 不是链接', async () => {
    dialog({ repoUrl: 'javascript:alert(1)' });
    const d = await screen.findByRole('dialog');
    expect(within(d).getByText('abc1234')).toBeTruthy();
    expect(within(d).queryByRole('link')).toBeNull();
  });

  it('省略未提供的可选行', async () => {
    dialog({ gitSha: undefined, buildTime: undefined, env: undefined, extra: undefined });
    const d = await screen.findByRole('dialog');
    expect(within(d).queryByText('构建时间')).toBeNull();
    expect(within(d).queryByText('提交')).toBeNull();
    expect(within(d).queryByText('环境')).toBeNull();
    expect(within(d).getByText('版本')).toBeTruthy();
  });

  it('构建时间无法解析（unknown）时原样显示', async () => {
    dialog({ buildTime: 'unknown' });
    const d = await screen.findByRole('dialog');
    expect(within(d).getByText('unknown')).toBeTruthy();
  });

  it('「复制版本信息」把纯文本写入剪贴板并提示', async () => {
    const user = userEvent.setup();
    dialog();
    const spy = vi.spyOn(navigator.clipboard, 'writeText');
    await user.click(await screen.findByRole('button', { name: /复制版本信息/ }));
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(1));
    expect(spy.mock.calls[0]![0]).toBe([
      'GateGlint', '版本: v9.9.9', '提交: abc1234', '构建时间: 2026-10-08T01:02:03Z', '环境: prod', `界面组件库: ${UI_VERSION}`, 'Gate 服务端版本: 0.2.0',
    ].join('\n'));
    expect(await screen.findByText('已复制版本信息')).toBeTruthy();
  });

  it('剪贴板不可用：提示失败而不是静默', async () => {
    const user = userEvent.setup();
    dialog();
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValueOnce(new Error('denied'));
    await user.click(await screen.findByRole('button', { name: /复制版本信息/ }));
    expect(await screen.findByText(/复制失败/)).toBeTruthy();
  });

  it('关闭按钮与 Esc 都触发 onClose', async () => {
    const user = userEvent.setup();
    const { onClose } = dialog();
    const d = await screen.findByRole('dialog');
    await user.click(within(d).getAllByRole('button', { name: /关\s?闭/ }).at(-1)!);
    expect(onClose).toHaveBeenCalledTimes(1);
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('open=false 时不渲染内容', () => {
    renderUI(<AboutDialog open={false} onClose={() => {}} app={APP} about={ABOUT} />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('VersionBadge', () => {
  it('显示 v 前缀的版本号；dev 不加前缀', () => {
    const r = renderUI(<VersionBadge about={{ version: '0.3.0' }} onOpen={() => {}} />);
    expect(screen.getByText('v0.3.0')).toBeTruthy();
    r.unmount();
    renderUI(<VersionBadge about={{ version: 'dev' }} onOpen={() => {}} />);
    expect(screen.getByText('dev')).toBeTruthy();
  });

  it('是带可访问名称的按钮，点击与键盘回车都触发 onOpen', async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();
    renderUI(<VersionBadge about={{ version: '0.3.0' }} onOpen={onOpen} />);
    const b = screen.getByRole('button', { name: '版本 v0.3.0，查看关于信息' });
    await user.click(b);
    b.focus();
    await user.keyboard('{Enter}');
    expect(onOpen).toHaveBeenCalledTimes(2);
  });

  it('未提供 onOpen：自带 AboutDialog，点击后打开', async () => {
    const user = userEvent.setup();
    renderUI(<VersionBadge about={ABOUT} app={APP} />);
    expect(screen.queryByRole('dialog')).toBeNull();
    await user.click(screen.getByRole('button', { name: /查看关于信息/ }));
    expect(await screen.findByRole('dialog')).toBeTruthy();
    expect(screen.getByText('关于 GateGlint')).toBeTruthy();
  });
});
