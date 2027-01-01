// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BRAND_VERSION, PRODUCT_ICONS, PRODUCT_IDS } from './productIcons.generated';
import { APP_ACCENTS } from '../theme/tokens';
import { PUBLIC_PRODUCT_IDS, render, resolveSource, validate } from '../../scripts/sync-brand-icons.mjs';

const GENERATED = fileURLToPath(new URL('./productIcons.generated.ts', import.meta.url));
const doc = () => ({ version: BRAND_VERSION, products: PRODUCT_IDS.map((id) => ({ id, ...PRODUCT_ICONS[id] })) });

describe('品牌产品图标（品牌 v1.1.0）', () => {
  it('只内置可公开的产品，id 与 PRODUCT_ICONS 的键一一对应', () => {
    expect(BRAND_VERSION).toBe('1.1.0');
    expect([...PRODUCT_IDS]).toEqual(['loca', 'lens', 'gate', 'desk']);
    expect([...PRODUCT_IDS].sort()).toEqual([...PUBLIC_PRODUCT_IDS].sort());
    expect(Object.keys(PRODUCT_ICONS)).toEqual([...PRODUCT_IDS]);
  });

  it.each(PRODUCT_IDS)('%s：有名称、图标与头像（64×64 的 svg 根元素），头像满铺无透明区', (id) => {
    const p = PRODUCT_ICONS[id];
    expect(p.name).toMatch(/^[A-Z][a-z]+$/);
    for (const svg of [p.iconSvg, p.avatarSvg]) {
      expect(svg).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 64 64" width="64" height="64">/);
      expect(svg.endsWith('</svg>')).toBe(true);
    }
    // 头像第一层是铺满画布的强调色方块（apple-touch-icon 依赖这一点，否则 iOS 把透明区填黑）
    expect(p.avatarSvg).toContain(`<rect width="64" height="64" fill="${p.accent}"/>`);
  });

  it.each(PRODUCT_IDS)('%s：SVG 不含脚本、事件属性、外链或嵌入内容', (id) => {
    for (const svg of [PRODUCT_ICONS[id].iconSvg, PRODUCT_ICONS[id].avatarSvg]) {
      expect(svg).not.toMatch(/<script|<foreignObject|<image|<use|<style|\son[a-z]+\s*=|href\s*=|url\(|javascript:|data:|https?:\/\/(?!www\.w3\.org\/2000\/svg")/i);
    }
  });

  it('强调色与 APP_ACCENTS 一致（每个内置产品都已登记）', () => {
    for (const id of PRODUCT_IDS) expect(APP_ACCENTS[id], id).toBe(PRODUCT_ICONS[id].accent);
    // APP_ACCENTS 只比品牌多出示例 App 的 demo
    expect(Object.keys(APP_ACCENTS).filter((k) => !(PRODUCT_IDS as readonly string[]).includes(k))).toEqual(['demo']);
  });

  it('生成文件未被手改：等于同步脚本对同一数据的输出，且带「勿手改」文件头', () => {
    const src = readFileSync(GENERATED, 'utf8');
    expect(src.startsWith(`// 由 scripts/sync-brand-icons.mjs 生成，勿手改：品牌版本 ${BRAND_VERSION}。`)).toBe(true);
    expect(render(validate(doc()))).toBe(src);
  });
});

describe('sync-brand-icons 脚本', () => {
  it('参数为版本时指向品牌目录里的对应版本（没设置目录则报错），否则视为文件路径', () => {
    expect(resolveSource('1.1.0', { GLINTAPEX_BRAND_DIR: '/brand' })).toBe(path.join('/brand', 'v1.1.0', 'products', 'product-icons.json'));
    expect(resolveSource('v2.0.0', { GLINTAPEX_BRAND_DIR: '/brand' })).toBe(path.join('/brand', 'v2.0.0', 'products', 'product-icons.json'));
    expect(() => resolveSource('1.1.0', {})).toThrow(/GLINTAPEX_BRAND_DIR/);
    expect(resolveSource('./x.json', {})).toBe(path.resolve('./x.json'));
  });

  it('只收录公开产品：清单里的其它产品被忽略，缺少公开产品则报错', () => {
    const ok = doc();
    const extra = { ...ok.products[0], id: 'acme', name: 'Acme' };
    const out = validate({ ...ok, products: [extra, ...ok.products] });
    expect(out.products.map((p) => p.id)).toEqual([...PRODUCT_IDS]);
    expect(render(out)).not.toMatch(/acme/i);
    expect(() => validate({ ...ok, products: ok.products.slice(1) })).toThrow(/缺少公开产品/);
  });

  it('拒绝格式不符或不安全的品牌数据', () => {
    const ok = doc();
    const withFirst = (patch: Record<string, unknown>) => ({ ...ok, products: [{ ...ok.products[0], ...patch }, ...ok.products.slice(1)] });
    expect(() => validate({ products: [] })).toThrow(/version/);
    expect(() => validate(withFirst({ id: ok.products[1].id }))).toThrow(/重复/);
    expect(() => validate(withFirst({ accent: 'green' }))).toThrow(/accent/);
    expect(() => validate(withFirst({ iconSvg: '<svg/>' }))).toThrow(/64×64/);
    const evil = ok.products[0].iconSvg.replace('</svg>', '<script>alert(1)</script></svg>');
    expect(() => validate(withFirst({ iconSvg: evil }))).toThrow(/脚本/);
    const onload = ok.products[0].avatarSvg.replace('<rect ', '<rect onload="x()" ');
    expect(() => validate(withFirst({ avatarSvg: onload }))).toThrow(/脚本/);
  });
});
