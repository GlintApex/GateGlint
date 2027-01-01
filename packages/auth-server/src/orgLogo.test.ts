import { describe, it, expect } from 'vitest';
import { logoField, orgLogoInput } from './orgLogo.js';

describe('orgLogoInput', () => {
  it('缺失/类型不符 → undefined；null/空串 → null；字符串原样', () => {
    expect(orgLogoInput({})).toBeUndefined();
    expect(orgLogoInput({ logo: undefined })).toBeUndefined();
    expect(orgLogoInput({ logo: { x: 1 } })).toBeUndefined();
    expect(orgLogoInput({ logo: 5 })).toBeUndefined();
    expect(orgLogoInput({ logo: null })).toBeNull();
    expect(orgLogoInput({ logo: '' })).toBeNull();
    expect(orgLogoInput({ logo: 'https://gate.example.com/l.webp' })).toBe('https://gate.example.com/l.webp');
  });
  it('logoField：undefined 时不带字段', () => {
    expect(logoField({})).toEqual({});
    expect(logoField({ logo: null })).toEqual({ logo: null });
  });
});
