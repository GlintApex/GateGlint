import { defineConfig } from 'tsup';
// 每个入口同时产出 ESM（.js / .d.ts）与 CommonJS（.cjs / .d.cts）；依赖与 peer 一律不打包
export default defineConfig({
  entry: ['src/index.ts', 'src/passwords.ts', 'src/fastify/index.ts', 'src/prisma/index.ts', 'src/testing/index.ts'],
  format: ['esm', 'cjs'], dts: true, clean: true, target: 'node20',
});
