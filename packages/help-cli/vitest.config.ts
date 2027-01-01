import { defineProject } from 'vitest/config';
export default defineProject({ test: { name: 'help-cli', environment: 'node', include: ['src/**/*.test.ts'] } });
