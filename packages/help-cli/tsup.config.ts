import { defineConfig } from 'tsup';
// 零运行时依赖：cli.js 带 shebang（bin），index.js 是同一套实现的编程接口（供应用的测试直接调用）
export default defineConfig([
  { entry: { cli: 'src/cli.ts' }, format: ['esm'], clean: true, target: 'node22', banner: { js: '#!/usr/bin/env node' } },
  { entry: { index: 'src/index.ts' }, format: ['esm'], dts: true, clean: false, target: 'node22' },
]);
