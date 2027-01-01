import { useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { Alert, Button, Modal, Progress, Slider, Space, Typography } from 'antd';
import Cropper from 'react-easy-crop';
import { useTranslations } from 'next-intl';
import { cropToWebp, type PixelArea } from './cropImage';
import type { UploadErrorFormatter, UploadFn } from './types';
import { validateFile } from './validate';

/** 头像 / Logo 的原图大小上限（MB） */
const MAX_SOURCE_MB = 10;

/**
 * 选图 → 裁剪弹窗 → 导出 512×512 WebP → upload。AvatarUpload / LogoUpload 共用，
 * 只在裁剪框形状与预览（preview 槽）上不同。
 */
export function ImageCropUpload(p: {
  upload: UploadFn; value?: string | null; shape: 'round' | 'rect'; preview: ReactNode;
  chooseLabel: string; changeLabel: string; onChange: (url: string | null) => void; disabled?: boolean;
  formatError?: UploadErrorFormatter;
}): ReactElement {
  const t = useTranslations('glint');
  const inputRef = useRef<HTMLInputElement>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [pickError, setPickError] = useState<string | null>(null);
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [area, setArea] = useState<PixelArea | null>(null);
  const [busy, setBusy] = useState(false);
  const [pct, setPct] = useState(0);
  const [fileName, setFileName] = useState('');
  const [failed, setFailed] = useState<'upload' | 'crop' | null>(null);
  // 上传失败的具体原因（formatError 提供；为空时显示通用文案）
  const [reason, setReason] = useState<string | null>(null);
  const ctrl = useRef<AbortController | null>(null);
  const srcRef = useRef<string | null>(null);

  // 关闭 / 卸载时中止进行中的上传并释放对象 URL
  const release = (): void => {
    ctrl.current?.abort();
    ctrl.current = null;
    if (srcRef.current) URL.revokeObjectURL(srcRef.current);
    srcRef.current = null;
  };
  useEffect(() => release, []);

  const close = (): void => {
    release();
    setSrc(null); setArea(null); setBusy(false); setFailed(null); setPct(0); setZoom(1); setCrop({ x: 0, y: 0 });
  };

  const onFile = (file: File | undefined): void => {
    if (!file) return;
    const bad = validateFile(file, { accept: 'image/*', maxSizeMB: MAX_SOURCE_MB });
    if (bad) {
      setPickError(bad === 'type' ? t('upload.typeNotAllowed', { name: file.name, accept: 'image/*' }) : t('upload.tooLarge', { name: file.name, max: MAX_SOURCE_MB }));
      return;
    }
    setPickError(null);
    setFileName(file.name);
    release();
    const url = URL.createObjectURL(file);
    srcRef.current = url;
    setSrc(url);
  };

  // 图片无法解码（如 HEIC、损坏文件）：关闭弹窗并提示，用户可直接重新选择
  const onDecodeError = (): void => {
    close();
    setPickError(t('upload.cropFailed'));
  };

  const confirm = async (): Promise<void> => {
    if (!src || !area) return;
    setBusy(true); setFailed(null); setReason(null); setPct(0);
    const c = new AbortController();
    ctrl.current = c;
    let blob: Blob;
    try {
      blob = await cropToWebp(src, area);
    } catch {
      if (!c.signal.aborted) { setFailed('crop'); setBusy(false); }
      return;
    }
    if (c.signal.aborted) return;
    try {
      const r = await p.upload(blob, (n) => { if (!c.signal.aborted) setPct(n); }, c.signal);
      if (c.signal.aborted) return;
      p.onChange(r.url);
      close();
    } catch (e) {
      if (!c.signal.aborted) { setReason(p.formatError?.(e) || null); setFailed('upload'); setBusy(false); }
    }
  };

  return (
    <div>
      <Space align="center" size="middle" wrap>
        {p.preview}
        <Button disabled={p.disabled} onClick={() => inputRef.current?.click()}>{p.value ? p.changeLabel : p.chooseLabel}</Button>
        {p.value && <Button danger type="text" disabled={p.disabled} onClick={() => p.onChange(null)}>{t('common.remove')}</Button>}
      </Space>
      {pickError && <div><Typography.Text type="danger" role="alert">{pickError}</Typography.Text></div>}
      <input ref={inputRef} type="file" hidden tabIndex={-1} accept="image/*" disabled={p.disabled} aria-label={p.value ? p.changeLabel : p.chooseLabel}
        onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ''; }} />
      <Modal open={src !== null} title={t('upload.cropTitle')} destroyOnHidden width={480} onCancel={close}
        mask={{ closable: false }}
        footer={[
          <Button key="c" onClick={close}>{t('common.cancel')}</Button>,
          <Button key="ok" type="primary" loading={busy} disabled={!area} onClick={() => { void confirm(); }}>
            {failed ? t('common.retry') : t('upload.useImage')}
          </Button>,
        ]}>
        {src && (
          <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
            <div style={{ position: 'relative', height: 320 }}>
              <Cropper image={src} crop={crop} zoom={zoom} aspect={1} cropShape={p.shape} showGrid={p.shape === 'rect'}
                mediaProps={{ onError: onDecodeError }} onCropChange={setCrop} onZoomChange={setZoom} onCropComplete={(_a, px) => setArea(px)} />
            </div>
            <Slider min={1} max={3} step={0.01} value={zoom} onChange={setZoom} ariaLabelForHandle={t('upload.zoom')} />
            {busy && failed === null && <Progress percent={pct} size="small" aria-label={t('upload.progressLabel', { name: fileName })} />}
            {failed && <Alert type="error" showIcon aria-live="polite" title={failed === 'crop' ? t('upload.cropFailed') : reason ?? t('upload.failed')} />}
          </Space>
        )}
      </Modal>
    </div>
  );
}
