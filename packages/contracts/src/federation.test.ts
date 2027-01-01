import { describe, it, expect } from 'vitest';
import { FEDERATION_PROVIDERS, FEDERATION_ISSUERS, normalizeGoogleIssuer, SCREEN_HINTS, isScreenHint } from './federation.js';

describe('联邦常量', () => {
  it('provider 与 issuer', () => {
    expect(FEDERATION_PROVIDERS).toEqual(['google', 'github', 'microsoft']);
    expect(FEDERATION_ISSUERS.google).toBe('https://accounts.google.com');
    expect(FEDERATION_ISSUERS.github).toBe('https://github.com');
  });
  it('Google iss 两种写法规范化为 https 形式', () => {
    expect(normalizeGoogleIssuer('accounts.google.com')).toBe('https://accounts.google.com');
    expect(normalizeGoogleIssuer('https://accounts.google.com')).toBe('https://accounts.google.com');
    expect(normalizeGoogleIssuer('https://evil.example.com')).toBeNull();
  });
  it('screen hint 只认 signup', () => {
    expect(SCREEN_HINTS).toEqual(['signup']);
    expect(isScreenHint('signup')).toBe(true);
    expect(isScreenHint('foo')).toBe(false);
    expect(isScreenHint(undefined)).toBe(false);
  });
});
