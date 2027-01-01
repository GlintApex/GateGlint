import { readFileSync } from 'node:fs';
import { renderToString } from 'react-dom/server';
import { hydrateRoot, type Root } from 'react-dom/client';
import { useState, type ReactElement } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderUI } from '../../test/render';
import zh from '../../messages/zh.json';
import en from '../../messages/en.json';
import { RichTextEditor, RichTextView, type RichTextDoc } from './index';
import type { UploadFn } from '../upload/types';

// jsdom 不做布局：ProseMirror 滚动到选区时需要这些几何 API，补空实现（仅本测试文件）
const emptyRects = (): DOMRectList => ({ length: 0, item: () => null, [Symbol.iterator]: function* () {} }) as unknown as DOMRectList;
Range.prototype.getClientRects ??= emptyRects;
Range.prototype.getBoundingClientRect ??= () => new DOMRect();
Element.prototype.getClientRects ??= emptyRects;

const LABELS = ['h2', 'h3', 'bold', 'italic', 'strike', 'bulletList', 'orderedList', 'blockquote', 'code', 'codeBlock', 'link', 'image', 'undo', 'redo'] as const;
const para = (text: string): RichTextDoc => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });
const last = (fn: ReturnType<typeof vi.fn>): RichTextDoc => fn.mock.calls.at(-1)![0] as RichTextDoc;
const json = (d: RichTextDoc): string => JSON.stringify(d);
const editable = (): HTMLElement => document.querySelector('.ProseMirror') as HTMLElement;

/** 全选编辑区文本 */
function selectAll(): void {
  const el = editable();
  el.focus();
  const range = document.createRange();
  range.selectNodeContents(el.querySelector('p, h2, h3, li, blockquote') ?? el);
  const sel = window.getSelection()!;
  sel.removeAllRanges();
  sel.addRange(range);
  document.dispatchEvent(new Event('selectionchange'));
}

describe('RichTextEditor 工具栏', () => {
  it('每个按钮都存在且带 i18n aria-label（zh / en）', async () => {
    for (const [locale, msgs] of [['zh', zh], ['en', en]] as const) {
      const { unmount } = renderUI(<RichTextEditor value={null} onChange={() => {}} upload={vi.fn()} />, { locale });
      for (const k of LABELS) expect(await screen.findByRole('button', { name: msgs.glint.richText[k] })).toBeTruthy();
      expect(screen.getByRole('toolbar', { name: msgs.glint.richText.toolbar })).toBeTruthy();
      unmount();
    }
  });

  it('zh / en 的 richText key 一致', () => {
    expect(Object.keys(zh.glint.richText).sort()).toEqual(Object.keys(en.glint.richText).sort());
  });

  it('粗体改变输出 JSON', async () => {
    const onChange = vi.fn();
    renderUI(<RichTextEditor value={para('hello')} onChange={onChange} />);
    await screen.findByRole('button', { name: '粗体' });
    await waitFor(() => expect(editable().textContent).toBe('hello'));
    act(() => selectAll());
    fireEvent.click(screen.getByRole('button', { name: '粗体' }));
    await waitFor(() => expect(json(last(onChange))).toContain('"type":"bold"'));
  });

  it('无序列表改变输出 JSON', async () => {
    const onChange = vi.fn();
    renderUI(<RichTextEditor value={para('hello')} onChange={onChange} />);
    await waitFor(() => expect(editable().textContent).toBe('hello'));
    act(() => selectAll());
    fireEvent.click(screen.getByRole('button', { name: '无序列表' }));
    await waitFor(() => expect(json(last(onChange))).toContain('"type":"bulletList"'));
  });

  it('链接：弹窗输入地址后写入 link 标记；非法协议被拒绝', async () => {
    const onChange = vi.fn();
    renderUI(<RichTextEditor value={para('hello')} onChange={onChange} />);
    await waitFor(() => expect(editable().textContent).toBe('hello'));
    act(() => selectAll());
    fireEvent.click(screen.getByRole('button', { name: '链接' }));
    const input = await screen.findByLabelText('链接地址');
    const u = userEvent.setup();
    await u.type(input, 'javascript:alert(1)');
    await u.click(screen.getByRole('button', { name: /^确\s?认$/ }));
    expect(await screen.findByText(/有效地址/)).toBeTruthy();
    expect(onChange).not.toHaveBeenCalled();
    await u.clear(input);
    await u.type(input, 'https://example.com/a');
    await u.click(screen.getByRole('button', { name: /^确\s?认$/ }));
    await waitFor(() => expect(json(last(onChange))).toContain('"href":"https://example.com/a"'));
  });

  it('图片按钮调用 upload 并插入图片节点', async () => {
    const onChange = vi.fn();
    const upload = vi.fn<UploadFn>().mockResolvedValue({ url: 'https://example.com/i.png' });
    renderUI(<RichTextEditor value={null} onChange={onChange} upload={upload} />);
    await screen.findByRole('button', { name: '插入图片' });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const f = new File([new Uint8Array(4)], 'a.png', { type: 'image/png' });
    await userEvent.setup().upload(input, f);
    expect(upload).toHaveBeenCalledTimes(1);
    expect(upload.mock.calls[0][0]).toBe(f);
    await waitFor(() => expect(json(last(onChange))).toContain('"src":"https://example.com/i.png"'));
  });

  it('上传失败：提示且不插入', async () => {
    const onChange = vi.fn();
    const upload = vi.fn<UploadFn>().mockRejectedValue(new Error('x'));
    renderUI(<RichTextEditor value={null} onChange={onChange} upload={upload} />);
    await screen.findByRole('button', { name: '插入图片' });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    await userEvent.setup().upload(input, new File([new Uint8Array(4)], 'a.png', { type: 'image/png' }));
    expect(await screen.findByText('图片上传失败，请重试')).toBeTruthy();
    expect(onChange).not.toHaveBeenCalled();
  });

  it.each(['javascript:alert(1)', 'data:image/png;base64,AAAA', 'vbscript:x'])('上传返回不安全 URL（%s）：提示且不插入', async (url) => {
    const onChange = vi.fn();
    const upload = vi.fn<UploadFn>().mockResolvedValue({ url });
    renderUI(<RichTextEditor value={null} onChange={onChange} upload={upload} />);
    await screen.findByRole('button', { name: '插入图片' });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    await userEvent.setup().upload(input, new File([new Uint8Array(4)], 'a.png', { type: 'image/png' }));
    expect(await screen.findByText('图片上传失败，请重试')).toBeTruthy();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('上传返回相对路径可插入', async () => {
    const onChange = vi.fn();
    const upload = vi.fn<UploadFn>().mockResolvedValue({ url: '/uploads/a.png' });
    renderUI(<RichTextEditor value={null} onChange={onChange} upload={upload} />);
    await screen.findByRole('button', { name: '插入图片' });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    await userEvent.setup().upload(input, new File([new Uint8Array(4)], 'a.png', { type: 'image/png' }));
    await waitFor(() => expect(json(last(onChange))).toContain('"src":"/uploads/a.png"'));
  });

  it('链接地址允许 mailto:', async () => {
    const onChange = vi.fn();
    renderUI(<RichTextEditor value={para('hello')} onChange={onChange} />);
    await waitFor(() => expect(editable().textContent).toBe('hello'));
    act(() => selectAll());
    fireEvent.click(screen.getByRole('button', { name: '链接' }));
    const u = userEvent.setup();
    await u.type(await screen.findByLabelText('链接地址'), 'mailto:a@example.com');
    await u.click(screen.getByRole('button', { name: /^确\s?认$/ }));
    await waitFor(() => expect(json(last(onChange))).toContain('"href":"mailto:a@example.com"'));
  });

  it('工具栏 roving tabindex：仅一个 tab 停靠点，方向键 / Home / End 移动焦点', async () => {
    const upload = vi.fn<UploadFn>();
    renderUI(<RichTextEditor value={null} onChange={() => {}} upload={upload} />);
    const tb = await screen.findByRole('toolbar');
    const enabled = (): HTMLButtonElement[] => Array.from(tb.querySelectorAll<HTMLButtonElement>('button:not([disabled])'));
    await waitFor(() => expect(enabled().length).toBeGreaterThan(5));
    const stops = (): HTMLButtonElement[] => enabled().filter((b) => b.tabIndex === 0);
    expect(stops()).toHaveLength(1);
    expect(stops()[0]).toBe(enabled()[0]);
    const u = userEvent.setup();
    enabled()[0].focus();
    await u.keyboard('{ArrowRight}');
    expect(document.activeElement).toBe(enabled()[1]);
    expect(stops()).toEqual([enabled()[1]]);
    await u.keyboard('{End}');
    expect(document.activeElement).toBe(enabled().at(-1));
    await u.keyboard('{Home}');
    expect(document.activeElement).toBe(enabled()[0]);
    await u.keyboard('{ArrowLeft}');
    expect(document.activeElement).toBe(enabled().at(-1));
    expect(stops()).toHaveLength(1);
  });

  it('未提供 upload 时图片按钮禁用', async () => {
    renderUI(<RichTextEditor value={null} onChange={() => {}} />);
    expect((await screen.findByRole('button', { name: '插入图片' })).hasAttribute('disabled')).toBe(true);
  });

  it('readOnly：不可编辑且无工具栏', async () => {
    renderUI(<RichTextEditor value={para('hi')} onChange={() => {}} readOnly />);
    await waitFor(() => expect(editable().getAttribute('contenteditable')).toBe('false'));
    expect(screen.queryByRole('toolbar')).toBeNull();
  });

  it('value 外部变化会同步到编辑区', async () => {
    function Harness(): ReactElement {
      const [v, setV] = useState<RichTextDoc>(para('a'));
      return (<><button onClick={() => setV(para('b'))}>swap</button><RichTextEditor value={v} onChange={() => {}} /></>);
    }
    renderUI(<Harness />);
    await waitFor(() => expect(editable().textContent).toBe('a'));
    fireEvent.click(screen.getByText('swap'));
    await waitFor(() => expect(editable().textContent).toBe('b'));
  });
});

describe('RichTextView XSS', () => {
  const evil: RichTextDoc = {
    type: 'doc',
    content: [
      { type: 'paragraph', content: [{ type: 'text', text: '<script>window.__xss=1</script>' }] },
      { type: 'paragraph', content: [{ type: 'text', text: 'bad', marks: [{ type: 'link', attrs: { href: 'javascript:window.__xss=2' } }] }] },
      { type: 'paragraph', content: [{ type: 'text', text: 'ext', marks: [{ type: 'link', attrs: { href: 'https://example.com/x', target: '_self', rel: 'opener', class: 'x" onmouseover="window.__xss=3' } }] }] },
      { type: 'image', attrs: { src: 'x" onerror="window.__xss=4', alt: '"><img src=x onerror=window.__xss=5>' } },
      { type: 'image', attrs: { src: 'javascript:window.__xss=6' } },
      { type: 'image', attrs: { src: 'data:image/svg+xml,<svg onload=window.__xss=7>' } },
    ],
  };

  it('渲染后 DOM 无脚本、无 on* 属性、无危险协议；外链带 rel', () => {
    const { container } = renderUI(<RichTextView value={evil} />);
    expect(container.querySelector('script')).toBeNull();
    for (const n of Array.from(container.querySelectorAll('*'))) {
      expect(n.getAttributeNames().filter((a) => a.startsWith('on'))).toEqual([]);
      for (const a of ['href', 'src']) expect(n.getAttribute(a) ?? '').not.toMatch(/^\s*(javascript|vbscript|data):/i);
    }
    // 脚本文本只作为纯文本显示
    expect(container.textContent).toContain('<script>window.__xss=1</script>');
    const ext = Array.from(container.querySelectorAll('a')).find((a) => a.textContent === 'ext')!;
    expect(ext.getAttribute('rel')).toBe('noopener noreferrer');
    expect(ext.getAttribute('target')).toBe('_blank');
    expect((window as unknown as { __xss?: number }).__xss).toBeUndefined();
  });

  it('null / 非法文档渲染为空而不抛错', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { container } = renderUI(<RichTextView value={null} />);
    expect(container.querySelector('.glint-rich-text')?.textContent).toBe('');
    const bad = renderUI(<RichTextView value={{ type: 'doc', content: [42, null, { type: 'nope' }] }} />);
    expect(bad.container.querySelectorAll('.glint-rich-text')[0].textContent).toBe('');
    warn.mockRestore();
  });

  it('未知节点 / 标记被递归丢弃，其余内容保留；dev 下只 warn 一次并列出类型', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const doc: RichTextDoc = {
      type: 'doc',
      content: [
        para('前').content![0],
        { type: 'script', content: [{ type: 'text', text: 'window.__xss=8' }] },
        { type: 'blockquote', content: [{ type: 'weird', content: [{ type: 'text', text: 'deep' }] }, para('内').content![0]] },
        { type: 'paragraph', content: [{ type: 'text', text: 'm', marks: [{ type: 'bold' }, { type: 'sparkle' }] }] },
        42,
        null,
        para('后').content![0],
      ],
    };
    const { container, rerender } = renderUI(<RichTextView value={doc} />);
    const ps = Array.from(container.querySelectorAll('p')).map((x) => x.textContent);
    expect(ps).toEqual(['前', '内', 'm', '后']);
    expect(container.querySelector('strong')?.textContent).toBe('m');
    expect(container.textContent).not.toContain('deep');
    expect(container.querySelector('script')).toBeNull();
    expect((window as unknown as { __xss?: number }).__xss).toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(1);
    const msg = String(warn.mock.calls[0].join(' '));
    for (const t of ['script', 'weird', 'sparkle']) expect(msg).toContain(t);
    rerender(<RichTextView value={{ ...doc }} />);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it('link 标记的 class 属性被剥离；code 上只保留 language-* class', () => {
    const { container } = renderUI(<RichTextView value={{
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'l', marks: [{ type: 'link', attrs: { href: 'https://example.com', class: 'big-red' } }] }] },
        { type: 'codeBlock', attrs: { language: 'ts' }, content: [{ type: 'text', text: 'x' }] },
        { type: 'codeBlock', attrs: { language: 'ts" onclick="1 evil' }, content: [{ type: 'text', text: 'y' }] },
      ],
    }} />);
    expect(container.querySelector('a')?.hasAttribute('class')).toBe(false);
    const codes = Array.from(container.querySelectorAll('pre code'));
    expect(codes[0].getAttribute('class')).toBe('language-ts');
    expect(codes[1].hasAttribute('class')).toBe(false);
    for (const n of Array.from(container.querySelectorAll('*'))) expect(n.getAttributeNames().filter((a) => a.startsWith('on'))).toEqual([]);
  });

  it('正常内容保留结构', () => {
    const { container } = renderUI(<RichTextView value={{ type: 'doc', content: [{ type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: '标题' }] }, ...para('x').content!] }} />);
    expect(container.querySelector('h2')?.textContent).toBe('标题');
    expect(container.querySelector('p')?.textContent).toBe('x');
  });
});

describe('RichTextView SSR 水合', () => {
  it('服务端输出空容器；水合后填充内容，且无水合警告', async () => {
    const value = para('你好');
    const html = renderToString(<RichTextView value={value} />);
    expect(html).toContain('glint-rich-text');
    expect(html).not.toContain('你好');
    const host = document.createElement('div');
    host.innerHTML = html;
    document.body.appendChild(host);
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    let root!: Root;
    await act(async () => { root = hydrateRoot(host, <RichTextView value={value} />); });
    expect(host.querySelector('.glint-rich-text p')?.textContent).toBe('你好');
    expect(err).not.toHaveBeenCalled();
    err.mockRestore();
    act(() => root.unmount());
    host.remove();
  });
});

describe('入口隔离', () => {
  it('主入口源码不引用 rich-text / tiptap', () => {
    const src = readFileSync(`${import.meta.dirname}/../index.ts`, 'utf8');
    expect(src).not.toMatch(/tiptap|rich-text|dompurify/i);
  });
});
