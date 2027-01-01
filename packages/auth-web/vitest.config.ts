import { defineProject } from 'vitest/config';
export default defineProject({ test: { name: 'auth-web', environment: 'jsdom', include: ['src/**/*.test.{ts,tsx}'] } });
