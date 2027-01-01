/** 头像 / Logo 的统一输出边长（像素） */
export const OUTPUT_SIZE = 512;

export interface PixelArea { x: number; y: number; width: number; height: number }

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image_load_failed'));
    img.src = src;
  });
}

/**
 * 把裁剪区域缩放绘制到 512×512 画布并导出 WebP。
 * 不支持 WebP 编码的浏览器，toBlob 会回退为 PNG（而不是返回 null），所以返回 Blob 的 type 才是权威格式；
 * 只有真正编码失败（toBlob 回调 null）才抛错，由调用方提示。
 */
export async function cropToWebp(src: string, area: PixelArea): Promise<Blob> {
  const img = await loadImage(src);
  const canvas = document.createElement('canvas');
  canvas.width = OUTPUT_SIZE;
  canvas.height = OUTPUT_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas_unavailable');
  ctx.drawImage(img, area.x, area.y, area.width, area.height, 0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('encode_failed'))), 'image/webp', 0.9);
  });
}
