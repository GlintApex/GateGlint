import { describe, it, expect } from 'vitest';
import { parseCookies, serializeCookie, clearCookie, safeReturnTo, htmlPage, normalizeQuery } from './http.js';

describe('http helpers', () => {
  it('parseCookies：容忍空格、空值与非法编码', () => {
    expect(parseCookies('a=1; b = 2;c=%E4%B8%AD;bad=%E4')).toEqual({ a: '1', b: '2', c: '中', bad: '%E4' });
    expect(parseCookies(undefined)).toEqual({});
  });
  it('serializeCookie / clearCookie', () => {
    expect(serializeCookie('s', 'v', { maxAgeSec: 60, secure: true })).toBe('s=v; Path=/; Max-Age=60; HttpOnly; SameSite=Lax; Secure');
    expect(serializeCookie('t', 'v', { maxAgeSec: 600, path: '/auth', secure: false })).toBe('t=v; Path=/auth; Max-Age=600; HttpOnly; SameSite=Lax');
    expect(clearCookie('s', { secure: false })).toBe('s=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax');
  });
  it('serializeCookie 拒绝不安全输入', () => {
    const o = { maxAgeSec: 1, secure: false };
    expect(() => serializeCookie('a b', 'v', o)).toThrow('invalid cookie name');
    expect(() => serializeCookie('a', 'v;x', o)).toThrow('invalid cookie value');
    expect(() => serializeCookie('a', 'v\r\nSet-Cookie: x=1', o)).toThrow('invalid cookie value');
    expect(() => serializeCookie('a', 'v', { ...o, path: '/;x' })).toThrow('invalid cookie path');
    expect(() => serializeCookie('a', 'Ab-_09xYz', o)).not.toThrow();
    expect(() => serializeCookie('a', 'v1.a.b.c', o)).not.toThrow();
  });
  it('safeReturnTo 只接受站内相对路径', () => {
    expect(safeReturnTo('/projects/1?tab=a#x')).toBe('/projects/1?tab=a#x');
    for (const bad of ['//evil.example.com', '/\\evil.example.com', 'https://evil.example.com', 'javascript:alert(1)', '', 42, undefined, '/a\nb', '/a\u007fb']) {
      expect(safeReturnTo(bad)).toBe('/');
    }
  });
  it('htmlPage 转义内容', () => {
    const html = htmlPage('<t>', 'a & b', '/auth/login?x=1&y=2');
    expect(html).toContain('&lt;t&gt;');
    expect(html).toContain('a &amp; b');
    expect(html).toContain('href="/auth/login?x=1&amp;y=2"');
    expect(htmlPage('t', 'm', 'javascript:alert(1)')).toContain('href="/"');
  });
});

describe('normalizeQuery', () => {
  it('数组取第一个字符串，丢弃非字符串', () => {
    expect(normalizeQuery({ a: 'x', b: ['y', 'z'], c: [{}, 'w'], d: { k: 1 }, e: 3 })).toEqual({ a: 'x', b: 'y', c: 'w' });
    expect(normalizeQuery(undefined)).toEqual({});
  });
});
