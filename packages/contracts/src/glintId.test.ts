import { describe, it, expect } from 'vitest';
import { formatGlintId, parseGlintId, isUuid } from './glintId.js';

describe('Glint ID', () => {
  it('全 0 与全 F 的边界值', () => {
    expect(formatGlintId('00000000-0000-0000-0000-000000000000')).toBe('gid_' + '0'.repeat(26));
    expect(formatGlintId('ffffffff-ffff-ffff-ffff-ffffffffffff')).toBe('gid_7' + 'z'.repeat(25));
  });
  it('往返一致，且解析不区分大小写', () => {
    const uuid = '0192f3a4-5b6c-7d8e-9f01-23456789abcd';
    const gid = formatGlintId(uuid);
    expect(gid).toMatch(/^gid_[0-9a-z]{26}$/);
    expect(parseGlintId(gid)).toBe(uuid);
    expect(parseGlintId(gid.toUpperCase().replace('GID_', 'gid_'))).toBe(uuid);
  });
  it('非法输入抛错', () => {
    expect(() => formatGlintId('not-a-uuid')).toThrow();
    expect(() => parseGlintId('gid_123')).toThrow();
    expect(() => parseGlintId('gid_8' + '0'.repeat(25))).toThrow(); // 超过 128 位
    expect(() => parseGlintId('gid_u' + '0'.repeat(25))).toThrow(); // Crockford 不含 u
  });
  it('isUuid', () => {
    expect(isUuid('0192f3a4-5b6c-7d8e-9f01-23456789abcd')).toBe(true);
    expect(isUuid('abc')).toBe(false);
    expect(isUuid(42)).toBe(false);
  });
});
