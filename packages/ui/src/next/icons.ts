// 仅限服务端 route handler：依赖 next/og（其内部会引入 fs），禁止从客户端可达的模块 import。
// 对应入口 `@glintapex/ui/next/icons`，与 `@glintapex/ui/next`（客户端安全）分开。
import type { MetadataRoute } from 'next';
import { neutral } from '../theme/tokens';
import type { ProductId } from '../brand/productIcons.generated';
import { assertColor, resolveProduct } from '../brand/resolve';
import type { ProductIconData } from '../brand/types';
import { productAppName } from './brand';

/** UTF-8 -> base64（不用 Buffer，Edge 安全） */
function toBase64(text: string): string {
  let bin = '';
  for (const b of new TextEncoder().encode(text)) bin += String.fromCharCode(b);
  return btoa(bin);
}

const CACHE = 'public, max-age=86400, stale-while-revalidate=604800';

const SVG_CSP = "default-src 'none'; style-src 'unsafe-inline'; sandbox";

/** 两种用法：只传 product（内置产品 id 或外部图标数据，推荐），或沿用旧参数自带 svg 与强调色 */
export type GlintIconRoutesOptions = { product: ProductId | ProductIconData } | { svg: string; accent: string };

/**
 * 供 app/icon.svg/route.ts 与 app/apple-icon.png/route.ts 使用。
 * 传 product：favicon 用品牌 iconSvg；apple-icon 用满铺的 avatarSvg 撑满 180×180（iOS 会把透明区域填黑，
 * 而 iconSvg 的切角是透明的），系统自己再裁圆角。
 * 传 svg / accent（旧用法）：svg 缩放到 120 居中、四周铺强调色。
 * 安全：svg 必须是受信任的常量（随代码发布的 logo），不得来自用户输入；
 * 响应带 nosniff 与限制性 CSP 作为纵深防御，但不能替代这一前提。
 * appleIcon 不依赖 Buffer（base64 用 btoa），Node 与 Edge 运行时均可用。
 */
export function glintIconRoutes(opts: GlintIconRoutesOptions): { iconSvg: () => Response; appleIcon: () => Promise<Response> } {
  const brand = 'product' in opts ? resolveProduct(opts.product, 'glintIconRoutes') : undefined;
  const svg = brand ? brand.iconSvg : (opts as { svg: string }).svg;
  const accent = brand ? brand.accent : assertColor((opts as { accent: string }).accent, 'glintIconRoutes accent');
  // 品牌头像满铺整张图；旧用法留出 30px 边距
  const [pngSrc, pngSize] = brand ? [brand.avatarSvg, 180] : [svg, 120];
  return {
    iconSvg: () => new Response(svg, {
      headers: {
        'content-type': 'image/svg+xml; charset=utf-8', 'cache-control': CACHE,
        'x-content-type-options': 'nosniff', 'content-security-policy': SVG_CSP,
      },
    }),
    appleIcon: async () => {
      // 动态引入：避免 next 入口在不需要 PNG 的场景加载 og 运行时
      const { ImageResponse } = await import('next/og');
      const src = `data:image/svg+xml;base64,${toBase64(pngSrc)}`;
      const tree = {
        type: 'div',
        props: {
          style: { width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: accent },
          children: { type: 'img', props: { src, width: pngSize, height: pngSize } },
        },
      };
      // ImageResponse 的类型要求 ReactElement；这里是手写的等价结构
      const res = new ImageResponse(tree as never, { width: 180, height: 180 });
      res.headers.set('cache-control', CACHE);
      return res;
    },
  };
}

/** 两种用法：只传 product（内置产品 id 或外部图标数据，推荐），或沿用旧参数 */
export type GlintManifestOptions =
  | { product: ProductId | ProductIconData; appName?: string; accent?: string; iconPath?: string; description?: string; startUrl?: string }
  | { product?: undefined; appName: string; accent: string; iconPath: string; description?: string; startUrl?: string };

/**
 * Web App Manifest：App 在 app/manifest.ts 中 `export default () => glintManifest({ product: 'desk' })`，
 * Next 会生成 /manifest.webmanifest；layout 的 createGlintMetadata 传 manifest: true 链接它。
 * theme_color 取强调色（与 glintViewport 一致），背景取亮色页面底；图标与 glintIconRoutes 的两条路由配套。
 * 传 product 时 appName 缺省为「产品名 + Glint」、accent 取品牌强调色、iconPath 缺省为 /icon.svg。
 */
export function glintManifest(opts: GlintManifestOptions): MetadataRoute.Manifest {
  const appName = opts.appName ?? productAppName(opts.product!);
  const accent = opts.accent === undefined && opts.product ? resolveProduct(opts.product, 'glintManifest').accent : assertColor(opts.accent, 'glintManifest accent');
  return {
    name: appName,
    short_name: appName,
    ...(opts.description !== undefined ? { description: opts.description } : {}),
    start_url: opts.startUrl ?? '/',
    display: 'standalone',
    theme_color: accent,
    background_color: neutral.light.bg,
    icons: [
      { src: opts.iconPath ?? '/icon.svg', type: 'image/svg+xml', sizes: 'any' },
      { src: '/apple-icon.png', type: 'image/png', sizes: '180x180' },
    ],
  };
}
