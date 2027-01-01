import { defineProject } from 'vitest/config';
export default defineProject({
  // Nest 适配器及其测试使用旧式装饰器
  esbuild: { tsconfigRaw: { compilerOptions: { experimentalDecorators: true } } },
  test: { name: 'auth-server', environment: 'node', include: ['src/**/*.test.ts'], testTimeout: 20_000 },
});
