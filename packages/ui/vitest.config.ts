import { readFileSync } from 'node:fs';
import { defineProject } from 'vitest/config';

// 与 tsup.config.ts 一致：UI_VERSION 取自本包 package.json
const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

export default defineProject({
  define: { __GLINT_UI_VERSION__: JSON.stringify(version) },
  test: {
    name: 'ui',
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
    setupFiles: ['./test/setup.ts'],
    // CI 机器与其他任务共用，高负载下 jsdom 用例明显变慢：仅 CI 放宽单测超时
    testTimeout: process.env.CI ? 60_000 : 20_000,
  },
});
