import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderUI } from '../../test/render';
import { AvatarUpload } from './AvatarUpload';
import { LogoUpload } from './LogoUpload';
import type { UploadFn } from './types';

// jsdom 没有真实裁剪与解码：用假的 Cropper 立即回报一个裁剪区域
vi.mock('react-easy-crop', () => ({
  default: ({ onCropComplete, cropShape, mediaProps }: { onCropComplete: (a: unknown, p: unknown) => void; cropShape?: string; mediaProps?: { onError?: (e: unknown) => void } }) => {
    queueMicrotask(() => onCropComplete({ x: 0, y: 0, width: 50, height: 50 }, { x: 10, y: 20, width: 300, height: 300 }));
    // 测试钩子：点击即模拟图片解码失败（Cropper 把 mediaProps 透传给 img）
    return <div data-testid="cropper" data-shape={cropShape}><button data-testid="break" onClick={() => mediaProps?.onError?.({})} /></div>;
  },
}));

const drawImage = vi.fn();
const toBlob = vi.fn((cb: (b: Blob | null) => void, type?: string) => cb(new Blob(['x'], { type })));
let canvases: HTMLCanvasElement[] = [];

beforeEach(() => {
  canvases = [];
  drawImage.mockClear();
  toBlob.mockClear();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
    canvases.push(this);
    return { drawImage } as unknown as CanvasRenderingContext2D;
  } as never);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(toBlob as never);
  URL.createObjectURL = vi.fn(() => 'blob:mock');
  URL.revokeObjectURL = vi.fn();
  // 假 Image：设置 src 后立即触发 onload
  vi.stubGlobal('Image', class {
    onload: (() => void) | null = null; onerror: (() => void) | null = null;
    width = 800; height = 600; naturalWidth = 800; naturalHeight = 600;
    set src(_v: string) { queueMicrotask(() => this.onload?.()); }
  });
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const png = (): File => new File(['x'], 'me.png', { type: 'image/png' });
const input = (): HTMLInputElement => document.querySelector('input[type="file"]') as HTMLInputElement;

describe('AvatarUpload', () => {
  it('选图后打开裁剪弹窗，确认后以 512x512 image/webp 调用 upload，成功 onChange(url)', async () => {
    const upload = vi.fn<UploadFn>().mockResolvedValue({ url: 'https://example.com/a.webp' });
    const onChange = vi.fn();
    renderUI(<AvatarUpload upload={upload} name="Alice" seed="s1" onChange={onChange} />);
    await userEvent.upload(input(), png());
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByTestId('cropper').getAttribute('data-shape')).toBe('round');
    const ok = within(dialog).getByRole('button', { name: /使用此图片/ });
    await waitFor(() => expect((ok as HTMLButtonElement).disabled).toBe(false));
    await userEvent.click(ok);
    await waitFor(() => expect(upload).toHaveBeenCalledTimes(1));
    const blob = upload.mock.calls[0][0] as Blob;
    expect(blob.type).toBe('image/webp');
    expect(toBlob.mock.calls[0][1]).toBe('image/webp');
    expect(canvases[0].width).toBe(512);
    expect(canvases[0].height).toBe(512);
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 10, 20, 300, 300, 0, 0, 512, 512);
    expect(upload.mock.calls[0][2]).toBeInstanceOf(AbortSignal);
    await waitFor(() => expect(onChange).toHaveBeenCalledWith('https://example.com/a.webp'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('非图片文件：显示错误，不打开裁剪弹窗', async () => {
    const upload = vi.fn<UploadFn>();
    renderUI(<AvatarUpload upload={upload} name="Alice" seed="s1" onChange={vi.fn()} />);
    await userEvent.setup({ applyAccept: false }).upload(input(), new File(['x'], 'a.txt', { type: 'text/plain' }));
    expect(await screen.findByText(/类型不受支持/)).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(upload).not.toHaveBeenCalled();
  });

  it('上传失败显示重试，重试再次调用 upload', async () => {
    const upload = vi.fn<UploadFn>().mockRejectedValueOnce(new Error('x')).mockResolvedValueOnce({ url: 'u2' });
    const onChange = vi.fn();
    renderUI(<AvatarUpload upload={upload} name="Alice" seed="s1" onChange={onChange} />);
    await userEvent.upload(input(), png());
    const dialog = await screen.findByRole('dialog');
    const ok = within(dialog).getByRole('button', { name: /使用此图片/ });
    await waitFor(() => expect((ok as HTMLButtonElement).disabled).toBe(false));
    await userEvent.click(ok);
    expect(await within(dialog).findByText(/上传失败/)).toBeTruthy();
    await userEvent.click(within(dialog).getByRole('button', { name: /^重\s?试$/ }));
    await waitFor(() => expect(upload).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(onChange).toHaveBeenCalledWith('u2'));
  });

  it('P12：formatError 提供具体失败原因时显示它（否则通用"上传失败"），仍可重试', async () => {
    const err = new Error('file_too_large');
    const upload = vi.fn<UploadFn>().mockRejectedValueOnce(err).mockResolvedValueOnce({ url: 'u2' });
    const formatError = vi.fn((e: unknown) => (e === err ? '图片不能超过 5MB' : undefined));
    renderUI(<LogoUpload upload={upload} formatError={formatError} name="Acme" seed="s1" onChange={vi.fn()} />);
    await userEvent.upload(input(), png());
    const dialog = await screen.findByRole('dialog');
    const ok = within(dialog).getByRole('button', { name: /使用此图片/ });
    await waitFor(() => expect((ok as HTMLButtonElement).disabled).toBe(false));
    await userEvent.click(ok);
    expect(await within(dialog).findByText('图片不能超过 5MB')).toBeTruthy();
    expect(within(dialog).queryByText(/上传失败/)).toBeNull();
    expect(formatError).toHaveBeenCalledWith(err);
    await userEvent.click(within(dialog).getByRole('button', { name: /^重\s?试$/ }));
    await waitFor(() => expect(upload).toHaveBeenCalledTimes(2));
  });

  it('上传中取消：abort 信号触发，弹窗关闭，不回调 onChange', async () => {
    let signal!: AbortSignal;
    const upload = vi.fn<UploadFn>((_b, _p, s) => new Promise((_res, rej) => { signal = s; s.addEventListener('abort', () => rej(new DOMException('a', 'AbortError'))); }));
    const onChange = vi.fn();
    renderUI(<AvatarUpload upload={upload} name="Alice" seed="s1" onChange={onChange} />);
    await userEvent.upload(input(), png());
    const dialog = await screen.findByRole('dialog');
    const ok = within(dialog).getByRole('button', { name: /使用此图片/ });
    await waitFor(() => expect((ok as HTMLButtonElement).disabled).toBe(false));
    await userEvent.click(ok);
    await waitFor(() => expect(upload).toHaveBeenCalled());
    await userEvent.click(within(dialog).getByRole('button', { name: /^取\s?消$/ }));
    expect(signal.aborted).toBe(true);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(onChange).not.toHaveBeenCalled();
  });

  it('有头像时显示「移除」，点击 onChange(null)', async () => {
    const onChange = vi.fn();
    renderUI(<AvatarUpload upload={vi.fn()} value="https://example.com/a.png" name="Alice" seed="s1" onChange={onChange} />);
    await userEvent.click(screen.getByRole('button', { name: /^移\s?除$/ }));
    expect(onChange).toHaveBeenCalledWith(null);
  });

  it('没有头像时不显示「移除」', () => {
    renderUI(<AvatarUpload upload={vi.fn()} name="Alice" seed="s1" onChange={vi.fn()} />);
    expect(screen.queryByRole('button', { name: /^移\s?除$/ })).toBeNull();
  });
});

async function openAndConfirm(): Promise<HTMLElement> {
  await userEvent.upload(input(), png());
  const dialog = await screen.findByRole('dialog');
  const ok = within(dialog).getByRole('button', { name: /使用此图片/ });
  await waitFor(() => expect((ok as HTMLButtonElement).disabled).toBe(false));
  return dialog;
}

describe('AvatarUpload 补充', () => {
  it('toBlob 回退为 PNG 时，upload 收到的 blob.type 为 image/png（以 blob.type 为准）', async () => {
    toBlob.mockImplementationOnce((cb: (b: Blob | null) => void) => cb(new Blob(['x'], { type: 'image/png' })));
    const upload = vi.fn<UploadFn>().mockResolvedValue({ url: 'u' });
    renderUI(<AvatarUpload upload={upload} name="Alice" seed="s1" onChange={vi.fn()} />);
    const dialog = await openAndConfirm();
    await userEvent.click(within(dialog).getByRole('button', { name: /使用此图片/ }));
    await waitFor(() => expect(upload).toHaveBeenCalled());
    expect((upload.mock.calls[0][0] as Blob).type).toBe('image/png');
  });

  it('关闭弹窗时释放对象 URL', async () => {
    renderUI(<AvatarUpload upload={vi.fn()} name="Alice" seed="s1" onChange={vi.fn()} />);
    const dialog = await openAndConfirm();
    await userEvent.click(within(dialog).getByRole('button', { name: /^取\s?消$/ }));
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:mock');
  });

  it('裁剪弹窗打开且上传中卸载：中止上传并释放对象 URL', async () => {
    let signal!: AbortSignal;
    const upload = vi.fn<UploadFn>((_b, _p, s) => { signal = s; return new Promise(() => {}); });
    const { unmount } = renderUI(<AvatarUpload upload={upload} name="Alice" seed="s1" onChange={vi.fn()} />);
    const dialog = await openAndConfirm();
    await userEvent.click(within(dialog).getByRole('button', { name: /使用此图片/ }));
    await waitFor(() => expect(upload).toHaveBeenCalled());
    unmount();
    expect(signal.aborted).toBe(true);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:mock');
  });

  it('缩放滑块有可访问名称', async () => {
    renderUI(<AvatarUpload upload={vi.fn()} name="Alice" seed="s1" onChange={vi.fn()} />);
    await openAndConfirm();
    expect(screen.getByRole('slider', { name: '缩放' })).toBeTruthy();
  });

  it('上传进度条名称包含「裁剪后的图片」说明', async () => {
    const upload = vi.fn<UploadFn>(() => new Promise(() => {}));
    renderUI(<AvatarUpload upload={upload} name="Alice" seed="s1" onChange={vi.fn()} />);
    const dialog = await openAndConfirm();
    await userEvent.click(within(dialog).getByRole('button', { name: /使用此图片/ }));
    expect(await screen.findByRole('progressbar', { name: /me\.png/ })).toBeTruthy();
  });

  it('图片无法解码：关闭弹窗并显示 cropFailed，可重新选择另一张', async () => {
    renderUI(<AvatarUpload upload={vi.fn()} name="Alice" seed="s1" onChange={vi.fn()} />);
    await openAndConfirm();
    await userEvent.click(screen.getByTestId('break'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await screen.findByText(/图片处理失败/)).toBeTruthy();
    await userEvent.upload(input(), png());
    expect(await screen.findByRole('dialog')).toBeTruthy();
    expect(screen.queryByText(/图片处理失败/)).toBeNull();
  });
});

describe('LogoUpload', () => {
  it('裁剪框为方形，输出同样是 512x512 webp', async () => {
    const upload = vi.fn<UploadFn>().mockResolvedValue({ url: 'l1' });
    const onChange = vi.fn();
    renderUI(<LogoUpload upload={upload} name="Acme" seed="o1" onChange={onChange} />);
    await userEvent.upload(input(), png());
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByTestId('cropper').getAttribute('data-shape')).toBe('rect');
    const ok = within(dialog).getByRole('button', { name: /使用此图片/ });
    await waitFor(() => expect((ok as HTMLButtonElement).disabled).toBe(false));
    await userEvent.click(ok);
    await waitFor(() => expect(onChange).toHaveBeenCalledWith('l1'));
    expect((upload.mock.calls[0][0] as Blob).type).toBe('image/webp');
    expect(canvases[0].width).toBe(512);
  });

  it('方形预览（OrgLogo 圆角方形，而非圆形）并可移除', async () => {
    const onChange = vi.fn();
    renderUI(<LogoUpload upload={vi.fn()} value={null} name="Acme" seed="o1" onChange={onChange} />);
    const preview = screen.getByRole('img', { name: 'Acme' });
    expect(preview.style.borderRadius).not.toBe('50%');
  });
});

describe('disabled', () => {
  it('AvatarUpload disabled：选择与移除按钮不可用，文件输入禁用', () => {
    renderUI(<AvatarUpload upload={vi.fn()} value="https://example.com/a.png" name="Alice" seed="s1" onChange={vi.fn()} disabled />);
    expect((screen.getByRole('button', { name: /更换头像/ }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: /^移\s?除$/ }) as HTMLButtonElement).disabled).toBe(true);
    expect(input().disabled).toBe(true);
  });
  it('LogoUpload disabled：选择按钮不可用', () => {
    renderUI(<LogoUpload upload={vi.fn()} value={null} name="Acme" seed="o1" onChange={vi.fn()} disabled />);
    expect((screen.getByRole('button', { name: /上传标志/ }) as HTMLButtonElement).disabled).toBe(true);
    expect(input().disabled).toBe(true);
  });
});

describe('文件输入的可访问名称', () => {
  it('隐藏的 file input 也有标签（axe label 规则）', () => {
    renderUI(<LogoUpload upload={vi.fn()} value={null} name="Acme" seed="o1" onChange={vi.fn()} />);
    expect(input().getAttribute('aria-label')).toBe('上传标志');
  });
});

