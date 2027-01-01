import { describe, it, expect } from 'vitest';
import { safeReturnTo, landingUrl } from './returnTo';

describe('safeReturnTo', () => {
  const ok: [string, string][] = [
    ['/', '/'],
    ['/p/demo/builds/42', '/p/demo/builds/42'],
    ['/members?tab=a&x=1#h', '/members?tab=a&x=1#h'],
    // 编码变体：仍是站内路径（第二位是 %），按原样保留；不做二次解码，因此不会变成 //
    ['/%2F%2Fevil.com', '/%2F%2Fevil.com'],
    ['/%5Cevil.com', '/%5Cevil.com'],
    ['/a//b', '/a//b'],
  ];
  it.each(ok)('合法 %s', (raw, want) => expect(safeReturnTo(raw)).toBe(want));

  const bad: [string, string | null | undefined][] = [
    ['空串', ''], ['null', null], ['undefined', undefined],
    ['无前导斜杠', 'members'], ['//evil.com', '//evil.com'], ['/\\evil.com', '/\\evil.com'],
    ['绝对 https', 'https://evil.com/x'], ['javascript:', 'javascript:alert(1)'],
    ['data:', 'data:text/html,x'], ['空白前缀', ' /ok'], ['双反斜杠', '\\\\evil.com'],
    ['NUL', '/a\u0000b'], ['换行', '/a\nb'], ['回车', '/a\rb'], ['制表', '/a\tb'], ['DEL', '/a\u007fb'], ['0x1f', '/a\u001fb'],
    ['斜杠后换行再斜杠', '/\n/evil.com'],
  ];
  it.each(bad)('拒绝 %s', (_n, raw) => expect(safeReturnTo(raw)).toBe('/'));
});

describe('landingUrl', () => {
  it('缺省或根路径不带参数', () => {
    expect(landingUrl()).toBe('/');
    expect(landingUrl('/')).toBe('/');
  });
  it('带编码后的 returnTo', () => {
    expect(landingUrl('/p/x/builds/1?a=b')).toBe(`/?returnTo=${encodeURIComponent('/p/x/builds/1?a=b')}`);
  });
  it('恶意 returnTo 回落为不带参数', () => {
    expect(landingUrl('//evil.com')).toBe('/');
    expect(landingUrl('https://evil.com')).toBe('/');
  });
});
