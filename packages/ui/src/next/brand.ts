import type { Metadata } from 'next';
import { PRODUCT_ICONS, type ProductId } from '../brand/productIcons.generated';
import { assertColor, resolveProduct } from '../brand/resolve';
import type { ProductIconData } from '../brand/types';

/** 应用名：显式传入优先，否则取品牌产品名 + Glint（如 desk → DeskGlint） */
export function productAppName(product: ProductId | ProductIconData): string {
  return `${resolveProduct(product, 'product').name}Glint`;
}

/** 两种用法：只传 product（内置产品 id 或外部图标数据，推荐），或沿用旧参数自带 logo 与强调色 */
export type GlintMetadataOptions =
  | { product: ProductId | ProductIconData; appName?: string; description?: string; iconSvgPath?: string; accent?: string; manifest?: boolean }
  | { product?: undefined; appName: string; description?: string; iconSvgPath: string; accent: string; manifest?: boolean };

/**
 * 生成 App 的 Next metadata：title 模板、图标（svg + apple-touch png）、可选 manifest 链接。
 * 图标路径约定与 glintIconRoutes 配套：app/icon.svg/route.ts、app/apple-icon.png/route.ts。
 * manifest: true 时链接 /manifest.webmanifest（由 app/manifest.ts 返回 glintManifest(...) 生成，见 `@glintapex/ui/next/icons`）。
 * 传 product 时 appName 缺省为「产品名 + Glint」、iconSvgPath 缺省为 /icon.svg。
 * accent：Next 15 的 themeColor 必须走 viewport 导出（见 glintViewport），manifest 的 theme_color 由 glintManifest 输出；
 * metadata 本身不直接用它，保留是为了与规格接口一致。
 */
export function createGlintMetadata(opts: GlintMetadataOptions): Metadata {
  const appName = opts.appName ?? productAppName(opts.product!);
  return {
    ...(opts.manifest ? { manifest: '/manifest.webmanifest' } : {}),
    applicationName: appName,
    title: { default: appName, template: `%s · ${appName}` },
    description: opts.description,
    icons: {
      icon: [{ url: opts.iconSvgPath ?? '/icon.svg', type: 'image/svg+xml' }],
      apple: [{ url: '/apple-icon.png', sizes: '180x180', type: 'image/png' }],
    },
  };
}

/**
 * Next 15 的 themeColor 属于 viewport 导出：App 在 layout 里 `export const viewport = glintViewport('desk')`
 * （传产品 id 或图标数据取品牌强调色），或传强调色字符串。
 * 字符串既不是内置产品 id 也不是颜色时抛错（不会把它原样输出成 themeColor）。
 */
export function glintViewport(productOrAccent: ProductId | ProductIconData | (string & {})): { themeColor: string } {
  const isProduct = typeof productOrAccent === 'object' || Object.hasOwn(PRODUCT_ICONS, productOrAccent ?? '');
  return { themeColor: isProduct ? resolveProduct(productOrAccent as ProductId | ProductIconData, 'glintViewport').accent : assertColor(productOrAccent, 'glintViewport') };
}
