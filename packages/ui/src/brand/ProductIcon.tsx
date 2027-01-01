import type { CSSProperties, ReactElement } from 'react';
import type { ProductId } from './productIcons.generated';
import { resolveProduct } from './resolve';
import type { ProductIconData } from './types';

/** 品牌 SVG 的根元素固定为 64×64（由同步脚本与单测保证）；按需改成目标尺寸 */
const ROOT_SIZE = /^(<svg[^>]*?) width="64" height="64"/;

/** 取某产品（内置 id，或外部图标数据）的品牌 SVG 并设定渲染尺寸（px） */
export function productIconSvg(product: ProductId | ProductIconData, size: number, variant: 'icon' | 'avatar' = 'icon'): string {
  const p = resolveProduct(product, 'productIconSvg');
  const svg = variant === 'avatar' ? p.avatarSvg : p.iconSvg;
  // 根元素不符时替换会静默失效、尺寸不对，所以直接报错
  if (!ROOT_SIZE.test(svg)) throw new Error('[glint] productIconSvg: the root <svg> element must declare width="64" height="64".');
  return svg.replace(ROOT_SIZE, `$1 width="${size}" height="${size}"`);
}

/** 二选一：id 用内置产品；icon 传外部图标数据 */
export type ProductIconSource = { id: ProductId; icon?: undefined } | { icon: ProductIconData; id?: undefined };

export type ProductIconProps = ProductIconSource & {
  /** 边长（px），默认 32 */
  size?: number;
  /** icon（默认）：圆角方形、四角透明，用于侧栏 logo、登录页；avatar：满铺方形，用于头像位 */
  variant?: 'icon' | 'avatar';
  /** 无障碍名称，默认产品名 + Glint；与相邻文字重复时传 decorative */
  label?: string;
  /** 纯装饰（旁边已有产品名文字）：对读屏隐藏 */
  decorative?: boolean;
  className?: string;
  style?: CSSProperties;
};

/**
 * 产品图标：内联 SVG，不依赖 next/og，服务端与客户端均可渲染。
 * 内置产品传 id；其它产品传 icon（ProductIconData）。
 */
export function ProductIcon({ id, icon, size = 32, variant = 'icon', label, decorative, className, style }: ProductIconProps): ReactElement {
  const product = resolveProduct((icon ?? id)!, 'ProductIcon');
  return (
    <span
      {...(decorative ? { 'aria-hidden': true } : { role: 'img', 'aria-label': label ?? `${product.name}Glint` })}
      className={className}
      style={{ display: 'inline-flex', width: size, height: size, flex: 'none', lineHeight: 0, ...style }}
      // 受信任常量：图标数据随代码发布，不得来自用户输入；内置数据由同步脚本与单测保证不含脚本、事件属性与外链
      dangerouslySetInnerHTML={{ __html: productIconSvg(product, size, variant) }}
    />
  );
}
