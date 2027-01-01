import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { defineConfig, type Options } from 'tsup';

// 把本包版本注入为常量（AboutDialog 显示「界面组件库」版本）；dts 不受影响（只是 declare 的全局常量）
const { version: uiVersion } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };
const define = { __GLINT_UI_VERSION__: JSON.stringify(uiVersion) };

const external = ['react', 'react-dom', 'antd', 'lucide-react', 'next', 'next-intl', '@glintapex/auth-web', 'react-markdown', 'remark-gfm'];

// 主入口逐文件输出（等价于 preserveModules）：每个源文件一个产物，包内相对引用保持为外部引用（补 .js 扩展名），
// 不生成带哈希的共享 chunk。dist/index.js 因此只剩 re-export，配合 package.json 的 "sideEffects": false
// 与应用侧 optimizePackageImports，应用只打包实际用到的组件（及其用到的 antd 组件），而不是整个 @glintapex/ui。
// 文件名稳定（无哈希）：重建 ui 后应用的 Next 构建缓存不会指向已不存在的 chunk。
const keepRelativeImports: NonNullable<Options['esbuildPlugins']>[number] = {
  name: 'keep-relative-imports',
  setup(build) {
    build.onResolve({ filter: /^\.\.?\// }, (args) => {
      if (args.kind === 'entry-point') return undefined;
      const abs = path.resolve(args.resolveDir, args.path);
      if (!['.ts', '.tsx'].some((ext) => existsSync(abs + ext))) throw new Error(`无法解析包内引用：${args.path}（${args.importer}）`);
      return { path: `${args.path}.js`, external: true };
    });
  },
};
// 路由表纯函数（及其入口 routes.ts）不带 "use client"：服务端也能调用（见 src/routes.ts）
const serverSafeEntries = ['src/routes.ts', 'src/nav/core.ts', 'src/nav/defineRoutes.ts', 'src/nav/titles.ts'];
const clientEntries = ['src/**/*.{ts,tsx}', '!src/**/*.test.{ts,tsx}', '!src/rich-text/**', '!src/next/**', '!src/brand/index.ts', ...serverSafeEntries.map((f) => `!${f}`)];

// 客户端入口加 "use client"；next 入口给服务端/Edge 用，不能带 banner
export default defineConfig([
  {
    entry: clientEntries, format: ['esm'], dts: { entry: { index: 'src/index.ts', 'help/index': 'src/help/index.ts' } }, clean: false, external,
    banner: { js: '"use client";' }, target: 'es2022', splitting: false, esbuildPlugins: [keepRelativeImports], define,
  },
  {
    entry: serverSafeEntries, format: ['esm'], dts: { entry: { routes: 'src/routes.ts' } }, clean: false, external,
    target: 'es2022', splitting: false, esbuildPlugins: [keepRelativeImports], define,
  },
  // 富文本独立 chunk（Tiptap 只在这里）；同样是客户端入口
  { entry: { 'rich-text/index': 'src/rich-text/index.ts' }, format: ['esm'], dts: true, clean: false, external, banner: { js: '"use client";' }, target: 'es2022' },
  { entry: { 'next/index': 'src/next/index.ts' }, format: ['esm'], dts: true, clean: false, external, target: 'es2022' },
  // 产品图标的类型与内置数据：纯常量，供服务端、构建脚本与独立数据包引用
  { entry: { 'brand/index': 'src/brand/index.ts' }, format: ['esm'], dts: true, clean: false, external, target: 'es2022' },
  // CSP 与安全头：零依赖纯函数，next.config、middleware、route handler 都能导入
  { entry: { 'next/csp': 'src/next/csp.ts' }, format: ['esm'], dts: true, clean: false, external, target: 'es2022' },
  // 仅服务端 route handler 使用（依赖 next/og）；无 banner，且不得被 next 入口引用
  { entry: { 'next/icons': 'src/next/icons.ts' }, format: ['esm'], dts: true, clean: false, external, target: 'es2022' },
]);
