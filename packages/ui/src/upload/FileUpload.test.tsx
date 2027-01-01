import { useState, type ReactElement } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderUI } from '../../test/render';
import { FileUpload, type FileUploadProps, type UploadedFile } from './FileUpload';
import type { UploadFn } from './types';

function deferred<T>(): { promise: Promise<T>; resolve: (v: T) => void; reject: (e: unknown) => void } {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}
const file = (name = 'a.png', type = 'image/png', size = 4): File => new File([new Uint8Array(size)], name, { type });
/** 受控用法：父组件持有已上传列表；spy 记录每次 onChange 的新列表 */
function Harness({ initial = [], spy, ...rest }: Omit<FileUploadProps, 'value' | 'onChange'> & { initial?: UploadedFile[]; spy?: (next: UploadedFile[]) => void }): ReactElement {
  const [value, setValue] = useState<UploadedFile[]>(initial);
  return <FileUpload {...rest} value={value} onChange={(next) => { spy?.(next); setValue(next); }} />;
}
const input = (): HTMLInputElement => document.querySelector('input[type="file"]') as HTMLInputElement;

describe('FileUpload', () => {
  it('类型不符：显示 i18n 错误且不调用 upload', async () => {
    const upload = vi.fn<UploadFn>();
    renderUI(<Harness upload={upload} accept="image/*" />);
    await userEvent.setup({ applyAccept: false }).upload(input(), file('a.txt', 'text/plain'));
    expect(await screen.findByText(/类型不受支持/)).toBeTruthy();
    expect(upload).not.toHaveBeenCalled();
  });

  it('支持扩展名与精确 MIME 的 accept', async () => {
    const upload = vi.fn<UploadFn>().mockResolvedValue({ url: 'u' });
    renderUI(<Harness upload={upload} accept=".pdf,image/png" />);
    const u = userEvent.setup({ applyAccept: false });
    await u.upload(input(), file('x.PDF', 'application/pdf'));
    await u.upload(input(), file('b.jpg', 'image/jpeg'));
    await waitFor(() => expect(upload).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(/类型不受支持/)).toBeTruthy();
  });

  it('超过大小：显示 i18n 错误且不调用 upload', async () => {
    const upload = vi.fn<UploadFn>();
    renderUI(<Harness upload={upload} maxSizeMB={1} />);
    await userEvent.upload(input(), file('big.bin', 'application/octet-stream', 1024 * 1024 + 1));
    expect(await screen.findByText(/超过大小限制/)).toBeTruthy();
    expect(upload).not.toHaveBeenCalled();
  });

  it('进度更新，成功后回调 onUploaded', async () => {
    const d = deferred<{ url: string }>();
    let report!: (n: number) => void;
    const upload = vi.fn<UploadFn>((_f, onProgress) => { report = onProgress; return d.promise; });
    const onUploaded = vi.fn();
    renderUI(<Harness upload={upload} onUploaded={onUploaded} />);
    await userEvent.upload(input(), file('a.png'));
    await waitFor(() => expect(upload).toHaveBeenCalled());
    act(() => report(42));
    await waitFor(() => expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('42'));
    await act(async () => { d.resolve({ url: 'https://example.com/a.png' }); });
    await waitFor(() => expect(onUploaded).toHaveBeenCalledWith({ url: 'https://example.com/a.png', name: 'a.png' }));
    expect(await screen.findByText('上传完成')).toBeTruthy();
  });

  it('失败显示重试，重试再次调用 upload', async () => {
    const upload = vi.fn<UploadFn>().mockRejectedValueOnce(new Error('boom')).mockResolvedValueOnce({ url: 'u' });
    const onUploaded = vi.fn();
    renderUI(<Harness upload={upload} onUploaded={onUploaded} />);
    await userEvent.upload(input(), file('a.png'));
    expect(await screen.findByText(/上传失败/)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: /^重\s?试$/ }));
    await waitFor(() => expect(upload).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(onUploaded).toHaveBeenCalledTimes(1));
  });

  it('P12：formatError 提供具体失败原因时显示它；返回空则回退通用文案', async () => {
    const upload = vi.fn<UploadFn>().mockRejectedValueOnce(new Error('too_big')).mockRejectedValueOnce(new Error('other'));
    renderUI(<Harness upload={upload} multiple formatError={(e) => ((e as Error).message === 'too_big' ? '图片不能超过 5MB' : undefined)} />);
    await userEvent.upload(input(), file('a.png'));
    expect(await screen.findByText('图片不能超过 5MB')).toBeTruthy();
    await userEvent.upload(input(), file('b.png'));
    expect(await screen.findByText(/上传失败/)).toBeTruthy();
  });

  it('取消触发 signal.abort()，且被取消的上传不再回调', async () => {
    let signal!: AbortSignal;
    const upload = vi.fn<UploadFn>((_f, _p, s) => new Promise((_res, rej) => { signal = s; s.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError'))); }));
    const onUploaded = vi.fn();
    renderUI(<Harness upload={upload} onUploaded={onUploaded} />);
    await userEvent.upload(input(), file('a.png'));
    await waitFor(() => expect(upload).toHaveBeenCalled());
    await userEvent.click(screen.getByRole('button', { name: /^取\s?消$/ }));
    expect(signal.aborted).toBe(true);
    await waitFor(() => expect(screen.queryByRole('progressbar')).toBeNull());
    expect(screen.queryByText(/上传失败/)).toBeNull();
    expect(onUploaded).not.toHaveBeenCalled();
  });

  it('卸载时中止进行中的上传', async () => {
    let signal!: AbortSignal;
    const upload = vi.fn<UploadFn>((_f, _p, s) => { signal = s; return new Promise(() => {}); });
    const { unmount } = renderUI(<Harness upload={upload} />);
    await userEvent.upload(input(), file('a.png'));
    await waitFor(() => expect(upload).toHaveBeenCalled());
    unmount();
    expect(signal.aborted).toBe(true);
  });

  it('拖拽上传', async () => {
    const upload = vi.fn<UploadFn>().mockResolvedValue({ url: 'u' });
    renderUI(<Harness upload={upload} />);
    const zone = screen.getByRole('button', { name: /拖拽/ });
    fireEvent.dragOver(zone, { dataTransfer: { files: [] } });
    fireEvent.drop(zone, { dataTransfer: { files: [file('d.png')] } });
    await waitFor(() => expect(upload).toHaveBeenCalledTimes(1));
    expect((upload.mock.calls[0][0] as File).name).toBe('d.png');
  });

  it('multiple=false 时只取第一个文件；multiple 时全部上传', async () => {
    const upload = vi.fn<UploadFn>().mockResolvedValue({ url: 'u' });
    const { unmount } = renderUI(<Harness upload={upload} />);
    fireEvent.drop(screen.getByRole('button', { name: /拖拽/ }), { dataTransfer: { files: [file('1.png'), file('2.png')] } });
    await waitFor(() => expect(upload).toHaveBeenCalledTimes(1));
    unmount();
    upload.mockClear();
    renderUI(<Harness upload={upload} multiple />);
    fireEvent.drop(screen.getByRole('button', { name: /拖拽/ }), { dataTransfer: { files: [file('1.png'), file('2.png')] } });
    await waitFor(() => expect(upload).toHaveBeenCalledTimes(2));
  });

  it('accept="*/*" 放行任意类型；image/* 通配只放行图片', async () => {
    const upload = vi.fn<UploadFn>().mockResolvedValue({ url: 'u' });
    const { unmount } = renderUI(<Harness upload={upload} accept="*/*" />);
    await userEvent.setup({ applyAccept: false }).upload(input(), file('a.bin', 'application/octet-stream'));
    await waitFor(() => expect(upload).toHaveBeenCalledTimes(1));
    unmount();
    upload.mockClear();
    renderUI(<Harness upload={upload} accept="image/*" multiple />);
    const u = userEvent.setup({ applyAccept: false });
    await u.upload(input(), file('w.webp', 'image/webp'));
    await u.upload(input(), file('t.txt', 'text/plain'));
    await waitFor(() => expect(upload).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(/类型不受支持/)).toBeTruthy();
  });

  it('单文件模式：新文件校验失败时不中止进行中的上传', async () => {
    let signal!: AbortSignal;
    const upload = vi.fn<UploadFn>((_f, _p, s) => { signal = s; return new Promise(() => {}); });
    renderUI(<Harness upload={upload} accept="image/*" />);
    const u = userEvent.setup({ applyAccept: false });
    await u.upload(input(), file('a.png'));
    await waitFor(() => expect(upload).toHaveBeenCalled());
    await u.upload(input(), file('t.txt', 'text/plain'));
    expect(await screen.findByText(/类型不受支持/)).toBeTruthy();
    expect(signal.aborted).toBe(false);
    expect(screen.getByRole('progressbar')).toBeTruthy();
  });

  it('单文件模式：新文件通过校验才替换并中止旧上传', async () => {
    const signals: AbortSignal[] = [];
    const upload = vi.fn<UploadFn>((_f, _p, s) => { signals.push(s); return new Promise(() => {}); });
    renderUI(<Harness upload={upload} />);
    await userEvent.upload(input(), file('a.png'));
    await waitFor(() => expect(upload).toHaveBeenCalledTimes(1));
    await userEvent.upload(input(), file('b.png'));
    await waitFor(() => expect(upload).toHaveBeenCalledTimes(2));
    expect(signals[0].aborted).toBe(true);
  });

  it('进度条名称包含文件名；状态变化在 aria-live 区域内', async () => {
    const upload = vi.fn<UploadFn>(() => new Promise(() => {}));
    renderUI(<Harness upload={upload} />);
    await userEvent.upload(input(), file('report.png'));
    expect(await screen.findByRole('progressbar', { name: /report\.png/ })).toBeTruthy();
    expect(document.querySelector('[aria-live="polite"]')?.textContent).toContain('report.png');
  });

  it('受控：上传成功后 onChange 追加到 value；已有条目来自 value', async () => {
    const upload = vi.fn<UploadFn>().mockResolvedValue({ url: 'https://example.com/b.png' });
    const spy = vi.fn();
    renderUI(<Harness upload={upload} multiple spy={spy} initial={[{ url: 'https://example.com/a.png', name: 'a.png' }]} />);
    expect(screen.getByText('a.png')).toBeTruthy();
    await userEvent.upload(input(), file('b.png'));
    await waitFor(() => expect(spy).toHaveBeenLastCalledWith([
      { url: 'https://example.com/a.png', name: 'a.png' }, { url: 'https://example.com/b.png', name: 'b.png' },
    ]));
    expect(screen.getByText('b.png')).toBeTruthy();
  });

  it('受控：移除已上传条目时 onChange 去掉该条（表单不会再提交它）', async () => {
    const spy = vi.fn();
    renderUI(<Harness upload={vi.fn<UploadFn>()} multiple spy={spy}
      initial={[{ url: 'https://example.com/a.png', name: 'a.png' }, { url: 'https://example.com/b.png', name: 'b.png' }]} />);
    const row = screen.getByText('a.png').closest('li') as HTMLElement;
    await userEvent.click(within(row).getByRole('button', { name: /^移\s?除$/ }));
    expect(spy).toHaveBeenLastCalledWith([{ url: 'https://example.com/b.png', name: 'b.png' }]);
    expect(screen.queryByText('a.png')).toBeNull();
  });

  it('受控：两个上传几乎同时完成时都保留（不因 value 尚未回流而丢失）', async () => {
    const a = deferred<{ url: string }>();
    const b = deferred<{ url: string }>();
    const upload = vi.fn<UploadFn>().mockReturnValueOnce(a.promise).mockReturnValueOnce(b.promise);
    const onChange = vi.fn();
    renderUI(<Harness upload={upload} multiple spy={onChange} />);
    fireEvent.drop(screen.getByRole('button', { name: /拖拽/ }), { dataTransfer: { files: [file('1.png'), file('2.png')] } });
    await waitFor(() => expect(upload).toHaveBeenCalledTimes(2));
    await act(async () => { a.resolve({ url: 'u1' }); b.resolve({ url: 'u2' }); });
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith([{ url: 'u1', name: '1.png' }, { url: 'u2', name: '2.png' }]));
  });

  it('受控：单文件模式上传成功后替换原有文件', async () => {
    const spy = vi.fn();
    const upload = vi.fn<UploadFn>().mockResolvedValue({ url: 'u2' });
    renderUI(<Harness upload={upload} spy={spy} initial={[{ url: 'u1', name: 'old.png' }]} />);
    await userEvent.upload(input(), file('new.png'));
    await waitFor(() => expect(spy).toHaveBeenLastCalledWith([{ url: 'u2', name: 'new.png' }]));
    expect(screen.queryByText('old.png')).toBeNull();
  });

  it('disabled：不能选择 / 拖入文件，移除按钮不可用', async () => {
    const upload = vi.fn<UploadFn>().mockResolvedValue({ url: 'u' });
    renderUI(<Harness upload={upload} disabled initial={[{ url: 'u0', name: 'a.png' }]} />);
    const zone = screen.getByRole('button', { name: /拖拽/ });
    expect(zone.getAttribute('aria-disabled')).toBe('true');
    expect(zone.getAttribute('tabindex')).toBe('-1');
    expect(input().disabled).toBe(true);
    fireEvent.drop(zone, { dataTransfer: { files: [file('d.png')] } });
    expect(upload).not.toHaveBeenCalled();
    expect((screen.getByRole('button', { name: /^移\s?除$/ }) as HTMLButtonElement).disabled).toBe(true);
  });
});
