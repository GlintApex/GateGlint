import { describe, it, expect } from 'vitest';
import { randomBytes } from 'node:crypto';
import { seal, open, sha256, randomToken } from './crypto.js';

describe('crypto', () => {
  const key = randomBytes(32);
  it('seal/open 往返，含空串', () => {
    expect(open(key, seal(key, 'hello'))).toBe('hello');
    expect(open(key, seal(key, ''))).toBe('');
  });
  it('同一明文两次加密结果不同', () => {
    expect(seal(key, 'x')).not.toBe(seal(key, 'x'));
  });
  it('错误密钥或被篡改的密文抛错', () => {
    const s = seal(key, 'secret');
    expect(() => open(randomBytes(32), s)).toThrow();
    const parts = s.split('.');
    parts[3] = Buffer.from('tampered').toString('base64url');
    expect(() => open(key, parts.join('.'))).toThrow();
  });
  it('截断的认证标签被拒绝（只接受 16 字节 tag）', () => {
    const parts = seal(key, 'secret').split('.');
    const tag = Buffer.from(parts[2]!, 'base64url');
    for (const n of [4, 8, 12, 15]) {
      parts[2] = tag.subarray(0, n).toString('base64url');
      expect(() => open(key, parts.join('.'))).toThrow(/auth tag/);
    }
  });
  it('密钥长度必须为 32 字节', () => {
    expect(() => seal(randomBytes(16), 'x')).toThrow();
  });
  it('sha256 与 randomToken', () => {
    expect(sha256('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(randomToken()).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });
});
