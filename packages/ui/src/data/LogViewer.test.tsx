// packages/ui/src/data/LogViewer.test.tsx
import { useState, type ReactElement } from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderUI } from '../../test/render';
import { LogViewer, type LogLine } from './LogViewer';
import { stripAnsi } from './logText';

const L = (text: string, extra: Partial<LogLine> = {}): LogLine => ({ text, ...extra });

/** jsdom 没有布局：手动给日志容器设定滚动尺寸 */
function setScroll(el: HTMLElement, { top, height, client }: { top: number; height: number; client: number }): void {
  Object.defineProperty(el, 'scrollHeight', { configurable: true, value: height });
  Object.defineProperty(el, 'clientHeight', { configurable: true, value: client });
  el.scrollTop = top;
}

afterEach(() => vi.restoreAllMocks());

describe('stripAnsi', () => {
  it('去掉颜色与光标控制序列', () => {
    expect(stripAnsi('\u001b[31mred\u001b[0m ok \u001b[2K\u001b[1G')).toBe('red ok ');
  });
});

describe('LogViewer', () => {
  it('按行渲染，带时间戳；HTML 当作文本，ANSI 被去掉', () => {
    renderUI(<LogViewer lines={[L('<script>x</script>', { ts: '08:00:01' }), L('\u001b[32mgreen\u001b[0m')]} />);
    const log = screen.getByRole('log');
    expect(log.textContent).toContain('08:00:01');
    expect(log.textContent).toContain('<script>x</script>');
    expect(log.querySelector('script')).toBeNull();
    expect(log.textContent).toContain('green');
    expect(log.textContent).not.toContain('\u001b');
  });

  it('空日志显示占位文案', () => {
    renderUI(<LogViewer lines={[]} />);
    expect(screen.getByText('暂无日志')).toBeTruthy();
  });

  it('超过 maxLines 只渲染最后 N 行并提示', () => {
    const lines = Array.from({ length: 100_000 }, (_, i) => L(`line ${i}`));
    renderUI(<LogViewer lines={lines} maxLines={1000} />);
    const log = screen.getByRole('log');
    expect(log.querySelectorAll('[data-log-line]')).toHaveLength(1000);
    expect(log.textContent).toContain('line 99999');
    expect(log.textContent).not.toContain('line 98999 ');
    expect(screen.getByText('仅显示最后 1000 行')).toBeTruthy();
  });

  it('筛选：只显示匹配的行（不区分大小写），匹配部分用 mark 高亮；无匹配时提示', async () => {
    const user = userEvent.setup();
    renderUI(<LogViewer lines={[L('ok us_today'), L('fail cmp_us'), L('OK done')]} />);
    await user.type(screen.getByRole('searchbox', { name: '筛选日志' }), 'ok');
    const log = screen.getByRole('log');
    expect(log.querySelectorAll('[data-log-line]')).toHaveLength(2);
    expect(log.querySelectorAll('mark')).toHaveLength(2);
    await user.clear(screen.getByRole('searchbox', { name: '筛选日志' }));
    await user.type(screen.getByRole('searchbox', { name: '筛选日志' }), 'zzz');
    expect(screen.getByText('没有匹配的行')).toBeTruthy();
  });

  it('error / warn 行带 data-level，便于着色', () => {
    renderUI(<LogViewer lines={[L('boom', { level: 'error' }), L('hmm', { level: 'warn' })]} />);
    const rows = screen.getByRole('log').querySelectorAll('[data-log-line]');
    expect(rows[0].getAttribute('data-level')).toBe('error');
    expect(rows[1].getAttribute('data-level')).toBe('warn');
  });

  it('复制：写入剪贴板的是当前显示的行（去 ANSI，带时间戳）', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    // userEvent.setup() 会安装自己的 clipboard 桩，必须在其之后再覆盖
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    renderUI(<LogViewer lines={[L('a', { ts: '1' }), L('\u001b[31mb\u001b[0m')]} />);
    await user.click(screen.getByRole('button', { name: '复制' }));
    expect(writeText).toHaveBeenCalledWith('1 a\nb');
  });

  it('自动滚动：在底部时新行到来滚到底；用户上翻后不跳，并出现"跳到最新"', () => {
    // renderUI 的 rerender 不带 Provider，用内部状态追加行
    function Feed(): ReactElement {
      const [n, setN] = useState(2);
      return <><button onClick={() => setN((x) => x + 1)}>more</button><LogViewer lines={Array.from({ length: n }, (_, i) => L(String(i + 1)))} /></>;
    }
    renderUI(<Feed />);
    const log = screen.getByRole('log');
    const more = screen.getByRole('button', { name: 'more' });
    setScroll(log, { top: 0, height: 1000, client: 300 });
    act(() => { fireEvent.click(more); });
    expect(log.scrollTop).toBe(1000);
    setScroll(log, { top: 100, height: 1000, client: 300 });
    fireEvent.scroll(log);
    act(() => { fireEvent.click(more); });
    expect(log.scrollTop).toBe(100);
    fireEvent.click(screen.getByRole('button', { name: '跳到最新' }));
    expect(log.scrollTop).toBe(1000);
  });

  it('已达 maxLines 后继续追加，仍跟随滚到底（行数恒定不应使跟随失效）', () => {
    function Feed(): ReactElement {
      const [n, setN] = useState(3);
      return <><button onClick={() => setN((x) => x + 1)}>more</button><LogViewer maxLines={3} lines={Array.from({ length: n }, (_, i) => L(String(i + 1)))} /></>;
    }
    renderUI(<Feed />);
    const log = screen.getByRole('log');
    setScroll(log, { top: 0, height: 1000, client: 300 });
    act(() => { fireEvent.click(screen.getByRole('button', { name: 'more' })); });
    expect(log.querySelectorAll('[data-log-line]')).toHaveLength(3);
    expect(log.scrollTop).toBe(1000);
  });
});
