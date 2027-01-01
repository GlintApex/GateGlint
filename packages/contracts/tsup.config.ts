import { copyFileSync } from 'node:fs';
import { defineConfig } from 'tsup';
// 同时产出 ESM（.js / .d.ts）与 CommonJS（.cjs / .d.cts）；zod 本身支持两种格式，保持外部依赖。
// disposable 为独立入口（名单约 2MB，不进主入口）；名单的第三方许可证随产物分发。
export default defineConfig({
  entry: ['src/index.ts', 'src/disposable.ts'],
  format: ['esm', 'cjs'], dts: true, clean: true, target: 'node20',
  onSuccess: async () => { copyFileSync('src/disposable/THIRD_PARTY_LICENSES.md', 'dist/THIRD_PARTY_LICENSES.md'); },
});
