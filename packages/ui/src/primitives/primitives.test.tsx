import { describe, it, expect, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Inbox } from 'lucide-react';
import { renderUI } from '../../test/render';
import { avatarPalette } from '../theme/tokens';
import { contrastRatio } from '../theme/contrast';
import { Avatar, OrgLogo, initialsOf, colorFromSeed } from './Avatar';
import { UserCell } from './UserCell';
import { RoleTag, StatusTag } from './Tags';
import { CopyField } from './CopyField';
import { ConfirmDialog } from './ConfirmDialog';
import { EmptyState } from './States';
import { ErrorState } from './ErrorState';
import { StatCard } from './StatCard';
import { ThemeToggle } from './ThemeToggle';

describe('initialsOf', () => {
  it('中文取末字，英文取前两词首字母大写', () => {
    expect(initialsOf('张三')).toBe('三');
    expect(initialsOf('Alice Chen')).toBe('AC');
    expect(initialsOf('alice')).toBe('A');
    expect(initialsOf('  alice   bob carol ')).toBe('AB');
  });
  it('空串 / 纯空白 / 纯符号返回 ?', () => {
    expect(initialsOf('')).toBe('?');
    expect(initialsOf('   ')).toBe('?');
    expect(initialsOf('()-')).toBe('?');
  });
  it('跳过符号，取第一个字母或数字', () => {
    expect(initialsOf('(Alice)')).toBe('A');
    expect(initialsOf('_bob 007')).toBe('B0');
  });
  it('单个汉字与多词中文取最后一词的末字', () => {
    expect(initialsOf('张')).toBe('张');
    expect(initialsOf('欧阳 娜娜')).toBe('娜');
  });
  it('中英混合：含汉字且末词以汉字结尾时取该汉字', () => {
    expect(initialsOf('Alice 张三')).toBe('三');
    expect(initialsOf('张三 Alice')).toBe('张A');
  });
  it('emoji 与字素簇保持完整', () => {
    expect(initialsOf('😀 Smile')).toBe('😀S');
    expect(initialsOf('👨‍👩‍👧 Family')).toBe('👨‍👩‍👧F');
  });
});

describe('colorFromSeed', () => {
  it('同 seed 同色，且取自色板', () => {
    expect(colorFromSeed('u1')).toBe(colorFromSeed('u1'));
    expect(avatarPalette).toContain(colorFromSeed('u1'));
  });
  it('不同 seed 分布于色板', () => {
    const used = new Set(Array.from({ length: 200 }, (_, i) => colorFromSeed(`0192f3a4-${i}`)));
    expect(used.size).toBeGreaterThanOrEqual(avatarPalette.length - 1);
  });
  it('色板每一项与白色首字母对比度 ≥ 4.5', () => {
    for (const c of avatarPalette) expect(contrastRatio('#ffffff', c), c).toBeGreaterThanOrEqual(4.5);
  });
});

describe('Avatar / OrgLogo', () => {
  it('无 src 显示首字母', () => {
    renderUI(<Avatar name="Alice Chen" seed="u1" />);
    expect(screen.getByText('AC')).toBeTruthy();
  });
  it('src 加载失败（error 事件）后回退首字母', () => {
    const { container } = renderUI(<Avatar src="https://example.com/a.png" name="张三" seed="u1" />);
    const img = container.querySelector('img')!;
    expect(img).toBeTruthy();
    fireEvent.error(img);
    expect(screen.getByText('三')).toBeTruthy();
    expect(container.querySelector('img')).toBeNull();
  });
  it('OrgLogo 是方形色块', () => {
    renderUI(<OrgLogo name="Acme" seed="o1" />);
    expect(screen.getByText('A')).toBeTruthy();
  });
});

describe('Avatar 隐私', () => {
  it('外部头像 / Logo 图片不发送 Referer（referrerPolicy=no-referrer）', () => {
    const { container } = renderUI(<><Avatar src="https://example.com/a.png" name="A" seed="s" /><OrgLogo src="https://example.com/o.png" name="O" seed="o" /></>);
    const imgs = container.querySelectorAll('img');
    expect(imgs.length).toBe(2);
    imgs.forEach((img) => expect(img.getAttribute('referrerpolicy')).toBe('no-referrer'));
  });
});

describe('Avatar decorative', () => {
  it('decorative 时图片 alt 为空且 aria-hidden；回退块也隐藏', () => {
    const { container } = renderUI(<Avatar src="https://example.com/a.png" name="张三" seed="u1" decorative />);
    const img = container.querySelector('img')!;
    expect(img.getAttribute('alt')).toBe('');
    expect(img.getAttribute('aria-hidden')).toBe('true');
    fireEvent.error(img);
    expect(screen.queryByRole('img')).toBeNull();
    expect(container.querySelector('[aria-hidden="true"]')).toBeTruthy();
  });
  it('src 变化后重新尝试加载（key 重置失败态）', () => {
    const ui = (src: string) => <Avatar src={src} name="张三" seed="u1" />;
    const { container, rerender } = render(ui('https://example.com/a.png'));
    fireEvent.error(container.querySelector('img')!);
    expect(container.querySelector('img')).toBeNull();
    rerender(ui('https://example.com/b.png'));
    expect(container.querySelector('img')).toBeTruthy();
  });
});

describe('UserCell', () => {
  it('显示姓名、邮箱与 extra', () => {
    renderUI(<UserCell name="Alice" email="alice@example.com" seed="u1" extra={<span>额外</span>} />);
    expect(screen.getByText('Alice')).toBeTruthy();
    expect(screen.getByText('alice@example.com')).toBeTruthy();
    expect(screen.getByText('额外')).toBeTruthy();
  });
  it('头像是装饰性的：不重复朗读姓名', () => {
    renderUI(<UserCell name="Alice" email="alice@example.com" seed="u1" />);
    expect(screen.queryByRole('img')).toBeNull();
  });
});

describe('RoleTag / StatusTag', () => {
  it('已知角色本地化，未知角色原样显示', () => {
    renderUI(<><RoleTag role="owner" /><RoleTag role="custom-x" /></>);
    expect(screen.getByText('所有者')).toBeTruthy();
    expect(screen.getByText('custom-x')).toBeTruthy();
  });
  it('原型链上的名字不当作已知角色', () => {
    renderUI(<RoleTag role="toString" />);
    expect(screen.getByText('toString')).toBeTruthy();
  });
  it('StatusTag 默认文案与自定义 children', () => {
    renderUI(<><StatusTag status="active" /><StatusTag status="error">炸了</StatusTag></>);
    expect(screen.getByText('正常')).toBeTruthy();
    expect(screen.getByText('炸了')).toBeTruthy();
  });
});

describe('CopyField', () => {
  it('点击复制写入剪贴板', async () => {
    const user = userEvent.setup();
    renderUI(<CopyField value="abc-123" />);
    await user.click(screen.getByRole('button', { name: /^复\s?制$/ }));
    expect(await navigator.clipboard.readText()).toBe('abc-123');
    expect(await screen.findByText('已复制')).toBeTruthy();
  });
  it('secret 默认遮罩，可切换显示，复制仍是真实值', async () => {
    const user = userEvent.setup();
    renderUI(<CopyField value="s3cret-value" secret />);
    expect(screen.queryByText('s3cret-value')).toBeNull();
    await user.click(screen.getByRole('button', { name: /^显\s?示$/ }));
    expect(screen.getByText('s3cret-value')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /^隐\s?藏$/ }));
    expect(screen.queryByText('s3cret-value')).toBeNull();
    await user.click(screen.getByRole('button', { name: /^复\s?制$/ }));
    expect(await navigator.clipboard.readText()).toBe('s3cret-value');
  });
});

describe('CopyField 失败与卸载', () => {
  it('剪贴板写入失败时提示复制失败', async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValueOnce(new Error('denied'));
    renderUI(<CopyField value="abc" />);
    await user.click(screen.getByRole('button', { name: /^复\s?制$/ }));
    expect(await screen.findByText('复制失败')).toBeTruthy();
  });
  it('复制后立即卸载会清掉复位定时器', async () => {
    const user = userEvent.setup();
    const ids: unknown[] = [];
    const realSet = globalThis.setTimeout;
    const setSpy = vi.spyOn(globalThis, 'setTimeout').mockImplementation(((fn: () => void, ms?: number, ...a: unknown[]) => {
      const id = realSet(fn, ms, ...a);
      if (ms === 1500) ids.push(id);
      return id;
    }) as typeof setTimeout);
    const clearSpy = vi.spyOn(globalThis, 'clearTimeout');
    const { unmount } = renderUI(<CopyField value="abc" />);
    await user.click(screen.getByRole('button', { name: /^复\s?制$/ }));
    await screen.findByText('已复制');
    expect(ids).toHaveLength(1);
    clearSpy.mockClear();
    unmount();
    expect(clearSpy).toHaveBeenCalledWith(ids[0]);
    setSpy.mockRestore();
    clearSpy.mockRestore();
  });
});

describe('ConfirmDialog', () => {
  it('requireTyping：输入正确文本前确认按钮禁用', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn(async () => {});
    renderUI(<ConfirmDialog open title="删除项目" danger requireTyping="acme" onConfirm={onConfirm} onCancel={() => {}} />);
    const ok = screen.getByRole('button', { name: /^确\s?认$/ });
    expect((ok as HTMLButtonElement).disabled).toBe(true);
    await user.type(screen.getByPlaceholderText('输入 acme'), 'acm');
    expect((ok as HTMLButtonElement).disabled).toBe(true);
    await user.type(screen.getByPlaceholderText('输入 acme'), 'e');
    expect((ok as HTMLButtonElement).disabled).toBe(false);
    await user.click(ok);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
  it('onConfirm reject 时显示错误且不关闭（不调用 onCancel）', async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    renderUI(<ConfirmDialog open title="删除" onConfirm={async () => { throw new Error('后端拒绝'); }} onCancel={onCancel} />);
    await user.click(screen.getByRole('button', { name: /^确\s?认$/ }));
    expect(await screen.findByText('后端拒绝')).toBeTruthy();
    expect(onCancel).not.toHaveBeenCalled();
    expect(screen.getByText('删除')).toBeTruthy();
  });
  it('onConfirm 返回 false：视为取消，不显示错误（保持打开由调用方决定）', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn(async (): Promise<false> => false);
    renderUI(<ConfirmDialog open title="删除" onConfirm={onConfirm} onCancel={() => {}} />);
    await user.click(screen.getByRole('button', { name: /^确\s?认$/ }));
    await waitFor(() => expect(onConfirm).toHaveBeenCalledTimes(1));
    expect(document.querySelector('.ant-alert-error')).toBeNull();
    expect((screen.getByRole('button', { name: /^确\s?认$/ }) as HTMLButtonElement).disabled).toBe(false);
  });
  it('requireTyping 匹配后在输入框按 Enter 即提交；不匹配时 Enter 无效', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn(async () => {});
    renderUI(<ConfirmDialog open title="删除" requireTyping="acme" onConfirm={onConfirm} onCancel={() => {}} />);
    const input = screen.getByPlaceholderText('输入 acme');
    await user.type(input, 'ac{Enter}');
    expect(onConfirm).not.toHaveBeenCalled();
    await user.type(input, 'me{Enter}');
    await waitFor(() => expect(onConfirm).toHaveBeenCalledTimes(1));
  });
  it('提交中不能重复提交，且禁用关闭', async () => {
    const user = userEvent.setup();
    let release!: () => void;
    const onConfirm = vi.fn(() => new Promise<void>((r) => { release = r; }));
    const onCancel = vi.fn();
    renderUI(<ConfirmDialog open title="删除" onConfirm={onConfirm} onCancel={onCancel} />);
    const ok = screen.getByRole('button', { name: /^确\s?认$/ });
    await user.click(ok);
    await user.click(ok);
    await user.keyboard('{Escape}');
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
    await act(async () => { release(); });
  });
  it('取消调用 onCancel；自定义 confirmText', async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    renderUI(<ConfirmDialog open title="t" confirmText="移除成员" onConfirm={() => {}} onCancel={onCancel} />);
    expect(screen.getByRole('button', { name: '移除成员' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /^取\s?消$/ }));
    expect(onCancel).toHaveBeenCalled();
  });
});

describe('EmptyState / ErrorState', () => {
  it('EmptyState 默认标题、图标、操作', () => {
    renderUI(<EmptyState icon={Inbox} description="这里空空如也" action={<button>新建</button>} />);
    expect(screen.getByText('暂无数据')).toBeTruthy();
    expect(screen.getByText('这里空空如也')).toBeTruthy();
    expect(screen.getByRole('button', { name: '新建' })).toBeTruthy();
  });
  it.each([['error', '出错了'], ['403', '无权访问'], ['404', '页面不存在'], ['500', '服务器开小差了']] as const)('ErrorState %s 标题', (kind, title) => {
    renderUI(<ErrorState kind={kind} />);
    expect(screen.getByText(title)).toBeTruthy();
  });
  it('ErrorState 有 onRetry 才显示重试并可点击', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    const { unmount } = renderUI(<ErrorState />);
    expect(screen.queryByRole('button', { name: /^重\s?试$/ })).toBeNull();
    unmount();
    renderUI(<ErrorState onRetry={onRetry} description="自定义描述" />);
    expect(screen.getByText('自定义描述')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /^重\s?试$/ }));
    expect(onRetry).toHaveBeenCalled();
  });
});

describe('StatCard', () => {
  it('显示标签、数值、涨跌', () => {
    renderUI(<StatCard label="活跃用户" value="1,024" icon={Inbox} delta={{ value: '+12%', trend: 'up' }} />);
    expect(screen.getByText('活跃用户')).toBeTruthy();
    expect(screen.getByText('1,024')).toBeTruthy();
    expect(screen.getByText('+12%')).toBeTruthy();
  });
  it('数值与涨跌使用等宽数字（tabular-nums）', () => {
    renderUI(<StatCard label="活跃用户" value="1,024" delta={{ value: '+12%', trend: 'up' }} />);
    expect(screen.getByText('1,024').style.fontVariantNumeric).toBe('tabular-nums');
    expect(screen.getByText('+12%').closest('div')!.style.fontVariantNumeric).toBe('tabular-nums');
  });
  it('invert 翻转涨跌配色语义', () => {
    const color = (invert?: boolean) => {
      const { unmount } = renderUI(<StatCard label="错误率" value="3%" delta={{ value: '+1%', trend: 'up' }} invert={invert} />);
      const c = screen.getByText('+1%').closest('div')!.style.color;
      unmount();
      return c;
    };
    expect(color(true)).not.toBe(color(false));
  });
  it('loading 时不显示数值', () => {
    renderUI(<StatCard label="活跃用户" value="1,024" loading />);
    expect(screen.queryByText('1,024')).toBeNull();
  });
});

describe('ThemeToggle', () => {
  it('切换亮 / 暗 / 跟随系统并写入根元素 data-theme', async () => {
    const user = userEvent.setup();
    renderUI(<ThemeToggle />);
    await user.click(screen.getByText('深色'));
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe('dark'));
    await user.click(screen.getByText('浅色'));
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe('light'));
    await act(async () => { screen.getByText('跟随系统').click(); });
    expect(window.localStorage.getItem('glint.themeMode')).toBe('auto');
  });
});
