import { defineProject } from 'vitest/config';
export default defineProject({ test: { name: 'auth-local', environment: 'node', include: ['src/**/*.test.ts'], testTimeout: 20_000 } });
