// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createGlintMetadata, glintViewport, APP_ACCENTS, PRODUCT_ICONS, neutral, type ProductIconData } from './index';
import { glintIconRoutes, glintManifest } from './icons';

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect width="8" height="8"/></svg>';

const ACME: ProductIconData = {
  name: 'Acme', accent: '#123456',
  iconSvg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64"><circle cx="32" cy="32" r="30" fill="#123456"/></svg>',
  avatarSvg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64"><rect width="64" height="64" fill="#123456"/></svg>',
};

describe('product 传外部图标数据（ProductIconData）', () => {
  it('metadata、viewport、manifest、favicon 都取外部数据', async () => {
    expect(createGlintMetadata({ product: ACME }).applicationName).toBe('AcmeGlint');
    expect(glintViewport(ACME)).toEqual({ themeColor: '#123456' });
    expect(glintManifest({ product: ACME })).toMatchObject({ name: 'AcmeGlint', theme_color: '#123456' });
    expect(await glintIconRoutes({ product: ACME }).iconSvg().text()).toBe(ACME.iconSvg);
  });
  it('未内置的产品 id 一律报错', () => {
    const product = 'acme' as never;
    for (const f of [() => createGlintMetadata({ product }), () => glintManifest({ product }), () => glintManifest({ product, appName: 'A' }), () => glintIconRoutes({ product })]) {
      expect(f).toThrow(/unknown product id "acme"/);
    }
  });
});

describe('颜色校验：不把非颜色值输出成 theme color', () => {
  it.each(['acme', 'toString', '', '#12', '#12345', 'red', 'rgb(1,2,3', 'url(x)', undefined, null, 0])('glintViewport(%j) 抛错', (v) => {
    expect(() => glintViewport(v as never)).toThrow(/\[glint\] glintViewport/);
  });
  it.each(['#abc', '#abcd', '#AABBCC', '#aabbccdd', 'rgb(1, 2, 3)', 'hsl(120deg 50% 50% / 0.5)', 'oklch(60% 0.2 120)'])('glintViewport(%j) 原样输出', (v) => {
    expect(glintViewport(v)).toEqual({ themeColor: v });
  });
  it('glintManifest 与 glintIconRoutes 的 accent 同样校验', () => {
    expect(() => glintManifest({ appName: 'A', accent: 'acme', iconPath: '/i.svg' })).toThrow(/glintManifest accent/);
    expect(() => glintManifest({ appName: 'A', accent: undefined as never, iconPath: '/i.svg' })).toThrow(/glintManifest accent/);
    expect(() => glintIconRoutes({ svg: SVG, accent: 'acme' })).toThrow(/glintIconRoutes accent/);
  });
});

describe('createGlintMetadata', () => {
  const m = createGlintMetadata({ appName: 'Gate', description: 'd', iconSvgPath: '/icon.svg', accent: APP_ACCENTS.gate });
  it('title 模板与默认值', () => {
    expect(m.title).toEqual({ default: 'Gate', template: '%s · Gate' });
    expect(m.description).toBe('d');
  });
  it('icons 含 svg 与 apple-touch png', () => {
    expect(m.icons).toEqual({ icon: [{ url: '/icon.svg', type: 'image/svg+xml' }], apple: [{ url: '/apple-icon.png', sizes: '180x180', type: 'image/png' }] });
  });
  it('applicationName', () => {
    expect(m.applicationName).toBe('Gate');
  });
  it('manifest: true 时链接到 app/manifest.ts 生成的 /manifest.webmanifest；缺省不输出', () => {
    expect(m.manifest).toBeUndefined();
    expect(createGlintMetadata({ appName: 'Gate', iconSvgPath: '/icon.svg', accent: APP_ACCENTS.gate, manifest: true }).manifest).toBe('/manifest.webmanifest');
  });
});

describe('glintManifest', () => {
  it('名称、主题色取强调色、背景取亮色页面底、图标含 svg 与 180 png', () => {
    const mf = glintManifest({ appName: 'LocaGlint', accent: APP_ACCENTS.loca, iconPath: '/icon.svg', description: 'd' });
    expect(mf).toEqual({
      name: 'LocaGlint', short_name: 'LocaGlint', description: 'd', start_url: '/', display: 'standalone',
      theme_color: APP_ACCENTS.loca, background_color: neutral.light.bg,
      icons: [
        { src: '/icon.svg', type: 'image/svg+xml', sizes: 'any' },
        { src: '/apple-icon.png', type: 'image/png', sizes: '180x180' },
      ],
    });
  });
});

describe('glintIconRoutes', () => {
  it('iconSvg 返回 image/svg+xml 且带缓存头', async () => {
    const r = glintIconRoutes({ svg: SVG, accent: APP_ACCENTS.gate }).iconSvg();
    expect(r.headers.get('content-type')).toContain('image/svg+xml');
    expect(r.headers.get('cache-control')).toContain('max-age');
    expect(r.headers.get('x-content-type-options')).toBe('nosniff');
    expect(r.headers.get('content-security-policy')).toBe("default-src 'none'; style-src 'unsafe-inline'; sandbox");
    expect(await r.text()).toBe(SVG);
  });
  it('appleIcon 以 180x180 调用 ImageResponse，返回 image/png', async () => {
    const ctor = vi.fn(function (this: unknown) { return new Response('x', { headers: { 'content-type': 'image/png' } }); });
    vi.doMock('next/og', () => ({ ImageResponse: ctor }));
    const { glintIconRoutes: fresh } = await import('./icons');
    const r = await fresh({ svg: SVG, accent: APP_ACCENTS.gate }).appleIcon();
    expect(ctor).toHaveBeenCalledTimes(1);
    expect((ctor.mock.calls[0] as unknown[])[1]).toEqual({ width: 180, height: 180 });
    expect(r.headers.get('content-type')).toBe('image/png');
    vi.doUnmock('next/og');
  });
  it('appleIcon 真实渲染得到 PNG', async () => {
    const r = await glintIconRoutes({ svg: SVG, accent: APP_ACCENTS.gate }).appleIcon();
    expect(r.headers.get('content-type')).toBe('image/png');
    expect(r.headers.get('cache-control')).toContain('max-age');
    const buf = new Uint8Array(await r.arrayBuffer());
    expect(Array.from(buf.slice(1, 4))).toEqual([0x50, 0x4e, 0x47]);
  });
});

describe('只传 product（品牌产品图标）', () => {
  it('createGlintMetadata：appName 缺省为产品名 + Glint，图标路径缺省 /icon.svg', () => {
    const m = createGlintMetadata({ product: 'desk', manifest: true });
    expect(m.applicationName).toBe('DeskGlint');
    expect(m.title).toEqual({ default: 'DeskGlint', template: '%s · DeskGlint' });
    expect(m.manifest).toBe('/manifest.webmanifest');
    expect(m.icons).toEqual({ icon: [{ url: '/icon.svg', type: 'image/svg+xml' }], apple: [{ url: '/apple-icon.png', sizes: '180x180', type: 'image/png' }] });
    expect(createGlintMetadata({ product: 'loca', appName: 'LocaGlint Beta' }).applicationName).toBe('LocaGlint Beta');
  });
  it('glintViewport：产品 id 取品牌强调色，字符串强调色原样（旧用法）', () => {
    expect(glintViewport('desk')).toEqual({ themeColor: PRODUCT_ICONS.desk.accent });
    expect(glintViewport(APP_ACCENTS.gate)).toEqual({ themeColor: APP_ACCENTS.gate });
  });
  it('glintManifest：名称、theme_color 取品牌', () => {
    expect(glintManifest({ product: 'desk' })).toEqual({
      name: 'DeskGlint', short_name: 'DeskGlint', start_url: '/', display: 'standalone',
      theme_color: PRODUCT_ICONS.desk.accent, background_color: neutral.light.bg,
      icons: [
        { src: '/icon.svg', type: 'image/svg+xml', sizes: 'any' },
        { src: '/apple-icon.png', type: 'image/png', sizes: '180x180' },
      ],
    });
  });
  it('glintIconRoutes：favicon 为品牌 iconSvg', async () => {
    const r = glintIconRoutes({ product: 'desk' }).iconSvg();
    expect(r.headers.get('content-type')).toContain('image/svg+xml');
    expect(r.headers.get('content-security-policy')).toBe("default-src 'none'; style-src 'unsafe-inline'; sandbox");
    expect(await r.text()).toBe(PRODUCT_ICONS.desk.iconSvg);
  });
  it('glintIconRoutes：apple-icon 用满铺的 avatarSvg 撑满 180×180（iOS 会把透明区填黑）', async () => {
    const ctor = vi.fn(function (this: unknown) { return new Response('x', { headers: { 'content-type': 'image/png' } }); });
    vi.doMock('next/og', () => ({ ImageResponse: ctor }));
    const { glintIconRoutes: fresh } = await import('./icons');
    await fresh({ product: 'desk' }).appleIcon();
    const tree = (ctor.mock.calls[0] as unknown[])[0] as { props: { style: { background: string }; children: { props: { src: string; width: number; height: number } } } };
    expect(tree.props.style.background).toBe(PRODUCT_ICONS.desk.accent);
    const img = tree.props.children.props;
    expect([img.width, img.height]).toEqual([180, 180]);
    const b64 = img.src.replace('data:image/svg+xml;base64,', '');
    expect(new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)))).toBe(PRODUCT_ICONS.desk.avatarSvg);
    vi.doUnmock('next/og');
  });
  it('glintIconRoutes：apple-icon 真实渲染得到 PNG', async () => {
    const r = await glintIconRoutes({ product: ACME }).appleIcon();
    const buf = new Uint8Array(await r.arrayBuffer());
    expect(Array.from(buf.slice(1, 4))).toEqual([0x50, 0x4e, 0x47]);
  });
});

// 构建产物守卫：dist/next 下所有 js（含代码分割出的 chunk）不得 import antd / lucide / tiptap
function listJs(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const f = join(dir, e.name);
    return e.isDirectory() ? listJs(f) : e.name.endsWith('.js') ? [f] : [];
  });
}
describe('next 入口客户端可安全引用', () => {
  it('源码层：index.ts 与 brand.ts 不引用 next/og / node:* / fs / Buffer，也不再导出 glintIconRoutes', async () => {
    const src = ['./index.ts', './brand.ts'].map((f) => readFileSync(fileURLToPath(new URL(f, import.meta.url)), 'utf8')).join('\n');
    expect(src).not.toMatch(/next\/og|node:|from ['"]fs['"]|Buffer/);
    expect(Object.keys(await import('./index'))).not.toContain('glintIconRoutes');
  });
});

describe('dist/next 服务端安全', () => {
  const dir = fileURLToPath(new URL('../../dist/next', import.meta.url));
  // CI 中必须存在产物（缺失即失败）；本地缺失才允许跳过
  const must = !!process.env.CI;
  it.skipIf(!must && !existsSync(dir))('不含 antd / lucide-react / @tiptap 引用', () => {
    expect(existsSync(dir), 'CI 需先 build：dist/next 缺失').toBe(true);
    const files = listJs(dir);
    expect(files.length).toBeGreaterThan(0);
    const bad = files.flatMap((f) => {
      const src = readFileSync(f, 'utf8');
      return [...src.matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)].map((x) => x[1]).filter((x) => /^(antd|@ant-design|lucide-react|@tiptap)/.test(x));
    });
    expect(bad).toEqual([]);
  });
  // 入口（含其引用的 chunk）不得带 next/og 或 Node 内置模块：它们只允许出现在 next/icons
  it.skipIf(!must && !existsSync(dir))('dist/next/index.js 不含 next/og / fs', () => {
    const idx = join(dir, 'index.js');
    expect(existsSync(idx)).toBe(true);
    expect(readFileSync(idx, 'utf8')).not.toMatch(/next\/og|node:|["']fs["']/);
  });
  it.skipIf(!must && !existsSync(dir))('dist/next/icons.js 存在且为独立入口（无 "use client"）', () => {
    const f = join(dir, 'icons.js');
    expect(existsSync(f)).toBe(true);
    expect(readFileSync(f, 'utf8')).not.toContain('use client');
  });
});
