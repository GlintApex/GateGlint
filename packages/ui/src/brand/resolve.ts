import { PRODUCT_ICONS, type ProductId } from './productIcons.generated';
import type { ProductIconData } from './types';

const HEX = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const COLOR_FN = /^(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([^()]+\)$/i;

/** 校验颜色：接受十六进制与颜色函数（rgb、hsl、oklch 等）；其余（含颜色名）抛错，避免把产品 id 之类的字符串当成颜色输出 */
export function assertColor(value: unknown, where: string): string {
  if (typeof value === 'string' && (HEX.test(value) || COLOR_FN.test(value))) return value;
  throw new Error(`[glint] ${where}: expected a hex or functional CSS color, got ${JSON.stringify(value)}. For a product that is not built in, pass its ProductIconData object instead of an id.`);
}

/** 内置产品 id 或外部图标数据 → 图标数据；未知 id、数据不完整一律抛错 */
export function resolveProduct(product: ProductId | ProductIconData, where: string): ProductIconData {
  if (typeof product === 'string') {
    if (Object.hasOwn(PRODUCT_ICONS, product)) return PRODUCT_ICONS[product];
    throw new Error(`[glint] ${where}: unknown product id ${JSON.stringify(product)}. Built-in ids: ${Object.keys(PRODUCT_ICONS).join(', ')}. For any other product, pass its ProductIconData object.`);
  }
  if (!product?.name || !product.iconSvg || !product.avatarSvg) throw new Error(`[glint] ${where}: product must be a built-in id or a complete ProductIconData object (name, accent, iconSvg, avatarSvg).`);
  assertColor(product.accent, `${where} accent`);
  return product;
}
