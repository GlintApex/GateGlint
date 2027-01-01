// StepTimeline 组件测试
import { describe, it, expect, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import { theme } from 'antd';
import userEvent from '@testing-library/user-event';
import { renderUI } from '../../test/render';
import { StepTimeline, type StepItem } from './StepTimeline';

const steps: StepItem[] = [
  { key: 'export', title: 'export', description: 'Export CSV', status: 'succeeded', duration: '3m 12s', summary: '6/6 files' },
  { key: 'narrative', title: 'narrative', status: 'running' },
  { key: 'render', title: 'render', status: 'pending' },
  { key: 'deliver:email', title: 'deliver:email', status: 'failed', group: 'Delivery', summary: 'SMTP 535' },
];

describe('StepTimeline', () => {
  it('按顺序渲染，状态有可读文本，摘要和耗时可见', () => {
    renderUI(<StepTimeline steps={steps} />);
    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(4);
    expect(within(items[0]).getByText('成功')).toBeTruthy();
    expect(within(items[1]).getByText('运行中')).toBeTruthy();
    expect(within(items[0]).getByText('6/6 files')).toBeTruthy();
    expect(within(items[0]).getByText('3m 12s')).toBeTruthy();
  });

  it('group 变化时插入分组标题', () => {
    renderUI(<StepTimeline steps={steps} />);
    expect(screen.getByRole('heading', { name: 'Delivery' })).toBeTruthy();
  });

  it('可选：点击触发 onSelect，选中项 aria-current=step', async () => {
    const onSelect = vi.fn();
    const user = userEvent.setup();
    renderUI(<StepTimeline steps={steps} selectedKey="narrative" onSelect={onSelect} />);
    expect(screen.getByRole('button', { name: /narrative/ }).getAttribute('aria-current')).toBe('step');
    await user.click(screen.getByRole('button', { name: /render/ }));
    expect(onSelect).toHaveBeenCalledWith('render');
  });

  it('没有 onSelect 时不渲染按钮', () => {
    renderUI(<StepTimeline steps={steps} />);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('行内操作独立于选择：点击操作不触发 onSelect', async () => {
    const onSelect = vi.fn();
    const act = vi.fn();
    const user = userEvent.setup();
    renderUI(<StepTimeline steps={[{ ...steps[0], actions: <button onClick={act}>重跑</button> }]} onSelect={onSelect} />);
    await user.click(screen.getByRole('button', { name: '重跑' }));
    expect(act).toHaveBeenCalled();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('选择按钮有 focus-visible 焦点环样式，并尊重减少动效', () => {
    const { container } = renderUI(<StepTimeline steps={steps} onSelect={() => {}} />);
    const btn = screen.getByRole('button', { name: /narrative/ });
    expect(btn.classList.contains('glint-step-select')).toBe(true);
    // 内联样式不得含 all / outline，否则会覆盖样式表里的 :focus-visible 规则
    expect(btn.getAttribute('style') ?? '').not.toMatch(/(^|;)\s*(all|outline)\s*:/);
    const css = Array.from(container.querySelectorAll('style')).map((n) => n.textContent).join('');
    expect(css).toContain('.glint-step-select:focus-visible');
    expect(css).toContain('prefers-reduced-motion');
  });

  it('状态文字使用文本级颜色 token，而不是图标填充色', () => {
    let tk: ReturnType<typeof theme.useToken>['token'] | undefined;
    const Probe = () => { tk = theme.useToken().token; return null; };
    renderUI(<><Probe /><StepTimeline steps={[
      { key: 'a', title: 'a', status: 'succeeded' }, { key: 'b', title: 'b', status: 'failed' }, { key: 'c', title: 'c', status: 'pending' },
    ]} /></>);
    const color = (txt: string) => (screen.getByText(txt) as HTMLElement).style.color;
    // jsdom 会把颜色规范化，用同一个元素赋值来对比
    const norm = (c: string) => { const e = document.createElement('span'); e.style.color = c; return e.style.color; };
    expect(color('成功')).toBe(norm(tk!.colorSuccessText));
    expect(color('成功')).not.toBe(norm(tk!.colorSuccess));
    expect(color('失败')).toBe(norm(tk!.colorErrorText));
    expect(color('失败')).not.toBe(norm(tk!.colorError));
    expect(color('未开始')).toBe(norm(tk!.colorTextSecondary));
  });
});
