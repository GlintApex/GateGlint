#!/usr/bin/env node
// 把 GlintApex 品牌包的 products/product-icons.json 原样落成 src/brand/productIcons.generated.ts。
// 本包公开发布，只收录 PUBLIC_PRODUCT_IDS 里的产品；清单里的其它产品会被忽略，由使用方以 ProductIconData 传入。
// 图形和色值只来自品牌包（每个版本一个 v<版本>/ 目录，不在本仓库里），代码里不手写；品牌发版后由维护者重跑本脚本。
//
// 用法（在 packages/ui 下）：
//   node scripts/sync-brand-icons.mjs 1.1.0                         # 读 $GLINTAPEX_BRAND_DIR/v1.1.0/products/product-icons.json
//   node scripts/sync-brand-icons.mjs path/to/product-icons.json    # 直接读指定文件
// 按版本读取时必须设置 GLINTAPEX_BRAND_DIR。
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = fileURLToPath(new URL('../src/brand/productIcons.generated.ts', import.meta.url));
const VERSION_ARG = /^v?(\d+\.\d+\.\d+)$/;

/** 参数为品牌版本时解析成品牌目录里的 json 路径，否则视为 json 文件路径 */
export function resolveSource(arg, env = process.env) {
  const m = VERSION_ARG.exec(arg);
  if (!m) return path.resolve(arg);
  const dir = env.GLINTAPEX_BRAND_DIR;
  if (!dir) throw new Error('按版本读取需要设置 GLINTAPEX_BRAND_DIR（品牌包所在目录）；也可以直接传 product-icons.json 的路径');
  return path.join(dir, `v${m[1]}`, 'products', 'product-icons.json');
}

/** 随公开包发布的产品；增减须先确认该产品可以公开 */
export const PUBLIC_PRODUCT_IDS = ['loca', 'lens', 'gate', 'desk'];

const ID = /^[a-z][a-z0-9-]*$/;
const HEX = /^#[0-9a-f]{6}$/i;
const ROOT = /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 64 64" width="64" height="64">[\s\S]*<\/svg>$/;
// 图标作为受信任常量内联进页面：不得带脚本、事件属性、外链或嵌入内容
const UNSAFE = /<script|<style|<foreignObject|<image|<use|\son[a-z]+\s*=|href\s*=|url\(|javascript:|data:/i;

/** 校验品牌 json 并返回规范化数据；格式不符直接抛错，不生成半成品 */
export function validate(doc) {
  if (!doc || typeof doc !== 'object' || !VERSION_ARG.test(String(doc.version)) || !Array.isArray(doc.products)) {
    throw new Error('product-icons.json 须为 { version: "x.y.z", products: [...] }');
  }
  const seen = new Set();
  const products = doc.products.map((p, i) => {
    const where = `products[${i}]${p && p.id ? `（${p.id}）` : ''}`;
    if (!p || !ID.test(p.id) || seen.has(p.id)) throw new Error(`${where}：id 缺失、非法或重复`);
    seen.add(p.id);
    if (typeof p.name !== 'string' || !p.name) throw new Error(`${where}：name 缺失`);
    if (!HEX.test(p.accent)) throw new Error(`${where}：accent 须为 #rrggbb`);
    for (const k of ['iconSvg', 'avatarSvg']) {
      if (typeof p[k] !== 'string' || !ROOT.test(p[k])) throw new Error(`${where}：${k} 须为 64×64 的 <svg> 根元素`);
      if (UNSAFE.test(p[k])) throw new Error(`${where}：${k} 含脚本、事件属性、外链或嵌入内容`);
    }
    return { id: p.id, name: p.name, accent: p.accent.toLowerCase(), iconSvg: p.iconSvg, avatarSvg: p.avatarSvg };
  });
  const missing = PUBLIC_PRODUCT_IDS.filter((id) => !seen.has(id));
  if (missing.length) throw new Error(`product-icons.json 缺少公开产品：${missing.join(', ')}`);
  return { version: String(doc.version), products: products.filter((p) => PUBLIC_PRODUCT_IDS.includes(p.id)) };
}

export function render({ version, products }) {
  const q = (s) => JSON.stringify(s);
  const entries = products.map((p) => [
    `  ${p.id}: {`,
    `    name: ${q(p.name)},`,
    `    accent: ${q(p.accent)},`,
    `    iconSvg: ${q(p.iconSvg)},`,
    `    avatarSvg: ${q(p.avatarSvg)},`,
    '  },',
  ].join('\n'));
  return `// 由 scripts/sync-brand-icons.mjs 生成，勿手改：品牌版本 ${version}。
import type { ProductIconData } from './types';

/** 品牌包版本 */
export const BRAND_VERSION = ${q(version)};

/** 内置产品 id（按品牌包顺序） */
export const PRODUCT_IDS = [${products.map((p) => q(p.id).replace(/"/g, "'")).join(', ')}] as const;

export type ProductId = (typeof PRODUCT_IDS)[number];

/** 产品 id → 品牌图标数据 */
export const PRODUCT_ICONS: Readonly<Record<ProductId, ProductIconData>> = {
${entries.join('\n')}
};
`;
}

function main() {
  const arg = process.argv[2];
  if (!arg) {
    console.error('用法：node scripts/sync-brand-icons.mjs <品牌版本，如 1.1.0 | product-icons.json 路径>');
    process.exit(2);
  }
  const src = resolveSource(arg);
  const data = validate(JSON.parse(readFileSync(src, 'utf8')));
  writeFileSync(OUT, render(data));
  console.log(`已从 ${src} 生成 ${path.relative(process.cwd(), OUT)}（品牌 ${data.version}，${data.products.length} 个产品）`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
