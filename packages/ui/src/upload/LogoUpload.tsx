import type { ReactElement } from 'react';
import { useTranslations } from 'next-intl';
import { OrgLogo } from '../primitives/Avatar';
import { ImageCropUpload } from './ImageCropUpload';
import type { UploadErrorFormatter, UploadFn } from './types';

/**
 * Logo 上传：方形裁剪与方形预览，输出 512×512 WebP。
 * 交给 upload 的 Blob 以 `blob.type` 为准（`image/webp`，不支持 WebP 编码的浏览器回退为 `image/png`），服务端据此选扩展名。
 */
export function LogoUpload(p: {
  upload: UploadFn; value?: string | null; name: string; seed: string; onChange: (url: string | null) => void;
  /** 禁用：不可选择、更换或移除 */
  disabled?: boolean;
  /** 可选：上传失败时显示的具体原因（见 UploadErrorFormatter） */
  formatError?: UploadErrorFormatter;
}): ReactElement {
  const t = useTranslations('glint.upload');
  return (
    <ImageCropUpload upload={p.upload} value={p.value} shape="rect" onChange={p.onChange} disabled={p.disabled} formatError={p.formatError}
      chooseLabel={t('chooseLogo')} changeLabel={t('changeLogo')}
      preview={<OrgLogo src={p.value} name={p.name} seed={p.seed} size={40} />} />
  );
}
