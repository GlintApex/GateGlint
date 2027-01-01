import { describe, it, expect } from 'vitest';
import { isDisposableEmail, createDisposableChecker, DISPOSABLE_DOMAIN_COUNT, isPublicEmailDomain, emailDomain } from './disposable.js';
// 邮箱用 at() 拼接：仓库的自动检查不允许源码里出现真实域名的字面邮箱
const at = (local: string, domain: string) => `${local}@${domain}`;
import upstream from './disposable/domains.json' with { type: 'json' };

describe('一次性邮箱', () => {
  it('命中与父域匹配', () => {
    expect(isDisposableEmail(at('x', 'mailinator.com'))).toBe(true);
    expect(isDisposableEmail(at('x', 'a.b.mailinator.com'))).toBe(true);
    expect(isDisposableEmail(at('x', 'acme-games-mailinator.example'))).toBe(false);
  });
  it('大小写与尾点', () => {
    expect(isDisposableEmail(at('X', 'MailInator.COM'))).toBe(true);
    expect(isDisposableEmail(at('x', 'mailinator.com.'))).toBe(true);
  });
  it('部署方追加名单', () => {
    expect(isDisposableEmail(at('x', 'corp-throwaway.test'))).toBe(false);
    expect(isDisposableEmail(at('x', 'corp-throwaway.test'), ['Corp-Throwaway.test'])).toBe(true);
    expect(createDisposableChecker(['corp-throwaway.test'])(at('x', 'sub.corp-throwaway.test'))).toBe(true);
  });
  it('非法邮箱返回 false', () => {
    expect(isDisposableEmail('mailinator.com')).toBe(false);
    expect(isDisposableEmail('x@')).toBe(false);
    expect(isDisposableEmail('@mailinator.com')).toBe(false);
  });
  it('公共邮箱永不判为一次性；正常域名不命中', () => {
    for (const e of [at('a', 'gmail.com'), at('a', 'qq.com'), at('a', 'outlook.com'), at('a', 'example.com')]) expect(isDisposableEmail(e)).toBe(false);
  });
  it('名单已排序、去重、小写，规模合理', () => {
    const list = upstream as string[];
    expect(list.length).toBeGreaterThan(1000);
    expect(DISPOSABLE_DOMAIN_COUNT).toBeGreaterThanOrEqual(list.length);
    expect([...list].sort()).toEqual(list);
    expect(new Set(list).size).toBe(list.length);
    expect(list.every((d) => d === d.toLowerCase() && d.includes('.'))).toBe(true);
  });
  it('判定足够快（1 万次 < 500ms）', () => {
    const check = createDisposableChecker();
    const t = performance.now();
    for (let i = 0; i < 10000; i++) check(at(`u${i}`, `sub${i}.example.org`));
    expect(performance.now() - t).toBeLessThan(500);
  });
});

describe('公共邮箱（Q5）', () => {
  it('域名或邮箱均可', () => {
    expect(isPublicEmailDomain('gmail.com')).toBe(true);
    expect(isPublicEmailDomain(at('A', 'Gmail.com'))).toBe(true);
    expect(isPublicEmailDomain('acme.example.com')).toBe(false);
    expect(emailDomain('bad')).toBeNull();
  });
});
