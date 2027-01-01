import { describe, it, expect } from 'vitest';
import { ATTRIBUTION_CLICK_MAX_LEN, decodeGlintAttr, GLINT_ATTR_MAX_LEN, signupAttributionSchema, isGlintAttrParam, sanitizeSignupAttribution, withoutClickIds } from './attribution.js';

const enc = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const aid = 'Ab3'.repeat(7) + 'x'; // 22 位

describe('glint_attr 参数检查（SDK 侧）', () => {
  it('只接受 base64url 字符集且不超长', () => {
    expect(isGlintAttrParam(enc({ v: 1 }))).toBe(true);
    expect(isGlintAttrParam('a+b/c=')).toBe(false);
    expect(isGlintAttrParam('')).toBe(false);
    expect(isGlintAttrParam('a'.repeat(GLINT_ATTR_MAX_LEN + 1))).toBe(false);
    expect(isGlintAttrParam(undefined)).toBe(false);
  });
});

describe('解码与清洗', () => {
  it('合法载荷原样保留', () => {
    const a = { v: 1, aid, first: { ts: 1767600000000, page: '/product', ref: 'tok_1', utm_source: 'google', utm_medium: 'cpc', utm_campaign: 'spring-launch' }, last: { ts: 1767600001000, page: '/product/features', utm_source: 'reddit' } };
    expect(decodeGlintAttr(enc(a))).toEqual(a);
  });
  it('不合格的值与未知键丢弃，不报错', () => {
    const r = decodeGlintAttr(enc({ v: 1, aid: 'short', email: 'a@example.com', first: { utm_source: 'has space', utm_medium: 'cpc', page: 'https://x.example/a?b=1', ts: -1, ip: ['10', '0', '0', '1'].join('.') }, last: 'x' }));
    expect(r).toEqual({ v: 1, first: { utm_medium: 'cpc' } });
  });
  it('没有同意时丢弃点击 ID；同意后保留', () => {
    const click = { gclid: 'Cj0KCQ', rdt_cid: 'abc', evil: 'x' };
    expect(sanitizeSignupAttribution({ v: 1, aid, click })).toEqual({ v: 1, aid });
    expect(sanitizeSignupAttribution({ v: 1, aid, click, consent: { ads: 'denied' } })).toEqual({ v: 1, aid, consent: { ads: 'denied' } });
    expect(sanitizeSignupAttribution({ v: 1, aid, click, consent: { ads: 'granted' } })).toEqual({ v: 1, aid, consent: { ads: 'granted' }, click: { gclid: 'Cj0KCQ', rdt_cid: 'abc' } });
  });
  it('新增点击 ID（fbclid / msclkid / li_fat_id）：同意后与原有的一起保留，未同意 / 拒绝 / 无同意标记一律丢弃', () => {
    const click = { gclid: 'Cj0KCQ', gbraid: 'gb1', wbraid: 'wb1', fbclid: 'IwAR2xYz_-abc', msclkid: '3f2a9c0e1b7d4e5f8a6b2c1d0e9f8a7b', li_fat_id: 'a1b2c3d4-e5f6-7890-abcd-ef0123456789', rdt_cid: 'abc', ttclid: 'not-whitelisted' };
    const { ttclid: _t, ...kept } = click;
    expect(sanitizeSignupAttribution({ v: 1, aid, click, consent: { ads: 'granted' } })).toEqual({ v: 1, aid, consent: { ads: 'granted' }, click: kept });
    for (const consent of [undefined, { ads: 'denied' }, { ads: 'unset' }, { ads: true }, { ads: 'GRANTED' }, 'granted']) {
      expect(sanitizeSignupAttribution({ v: 1, aid, click, ...(consent === undefined ? {} : { consent }) })).not.toHaveProperty('click');
    }
    // 不合规的值单独丢弃（不影响其他点击 ID）
    expect(sanitizeSignupAttribution({ v: 1, aid, click: { fbclid: 'has space', msclkid: 'm1' }, consent: { ads: 'granted' } })!.click).toEqual({ msclkid: 'm1' });
  });
  it('只带已同意的点击 ID（无 aid / 触点）也保留；未同意时只剩同意标记 → null', () => {
    const click = { fbclid: 'IwAR2xYz' };
    expect(decodeGlintAttr(enc({ v: 1, click, consent: { ads: 'granted' } }))).toEqual({ v: 1, click, consent: { ads: 'granted' } });
    expect(decodeGlintAttr(enc({ v: 1, click, consent: { ads: 'denied' } }))).toBeNull();
    expect(decodeGlintAttr(enc({ v: 1, click: { evil: 'x' }, consent: { ads: 'granted' } }))).toBeNull();
  });
  it('点击 ID 单个值上限 512（超长 fbclid 保留，经 glint_attr 往返且过 schema）；超过 512 丢弃；aid / utm 仍限 100', () => {
    const fbclid = 'IwZXh0bgNhZW0CMTAAAR' + 'a1B2c3-_'.repeat(30) + '_aem_' + 'Zz9'.repeat(10); // ≈ 300 字符
    expect(fbclid.length).toBeGreaterThan(100);
    const payload = { v: 1, aid, click: { fbclid }, consent: { ads: 'granted' } };
    expect(enc(payload).length).toBeLessThanOrEqual(GLINT_ATTR_MAX_LEN);
    const r = decodeGlintAttr(enc(payload));
    expect(r!.click).toEqual({ fbclid });
    expect(signupAttributionSchema.parse(r)).toEqual(r);
    const edge = 'x'.repeat(ATTRIBUTION_CLICK_MAX_LEN);
    expect(sanitizeSignupAttribution({ v: 1, aid, click: { gclid: edge, fbclid: edge + 'y', msclkid: 'm1' }, consent: { ads: 'granted' } })!.click).toEqual({ gclid: edge, msclkid: 'm1' });
    expect(signupAttributionSchema.safeParse({ v: 1, click: { fbclid: edge + 'y' } }).success).toBe(false);
    // 非点击 ID 字段仍是 100 上限
    expect(sanitizeSignupAttribution({ v: 1, aid, first: { utm_source: 'u'.repeat(101), utm_medium: 'cpc' }, consent: { ads: 'granted' } })).toEqual({ v: 1, aid, first: { utm_medium: 'cpc' }, consent: { ads: 'granted' } });
    expect(sanitizeSignupAttribution({ v: 1, aid: 'A'.repeat(33), first: { ref: 'r'.repeat(100) } })).toEqual({ v: 1, first: { ref: 'r'.repeat(100) } });
  });
  it('版本不对、非 JSON、全空 → null', () => {
    expect(decodeGlintAttr(enc({ v: 2, aid }))).toBeNull();
    expect(decodeGlintAttr('bm90LWpzb24')).toBeNull();
    expect(decodeGlintAttr(enc({ v: 1, first: { bad: 1 } }))).toBeNull();
    expect(decodeGlintAttr(enc([1]))).toBeNull();
  });
  it('withoutClickIds 去掉点击 ID', () => {
    expect(withoutClickIds({ v: 1, aid, click: { gclid: 'x' }, consent: { ads: 'granted' } })).toEqual({ v: 1, aid, consent: { ads: 'granted' } });
    expect(withoutClickIds(null)).toBeNull();
  });
});
