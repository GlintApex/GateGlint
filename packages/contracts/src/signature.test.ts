import { describe, it, expect } from 'vitest';
import { signPayload, verifySignature } from './signature.js';

describe('webhook 签名', () => {
  const secret = 'events-secret';
  const body = '{"id":"x"}';
  it('签名后可验证', () => {
    const h = signPayload(secret, body, 1_700_000_000);
    expect(verifySignature(h, body, secret, { nowSec: 1_700_000_010 })).toBe(true);
  });
  it('密钥、正文、时间窗任一不符即失败', () => {
    const h = signPayload(secret, body, 1_700_000_000);
    expect(verifySignature(h, body, 'other', { nowSec: 1_700_000_000 })).toBe(false);
    expect(verifySignature(h, body + ' ', secret, { nowSec: 1_700_000_000 })).toBe(false);
    expect(verifySignature(h, body, secret, { nowSec: 1_700_000_301 })).toBe(false);
  });
  it('缺失或畸形的头部返回 false 而不是抛错', () => {
    expect(verifySignature(undefined, body, secret)).toBe(false);
    expect(verifySignature('garbage', body, secret)).toBe(false);
    expect(verifySignature('t=1,v1=zz', body, secret)).toBe(false);
  });
});
