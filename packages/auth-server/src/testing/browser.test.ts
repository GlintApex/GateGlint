import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, it, expect, afterEach } from 'vitest';
import { Browser } from './browser.js';

describe('Browser cookie Path', () => {
  let server: http.Server;
  afterEach(() => new Promise<void>((r) => server.close(() => r())));

  it('只在请求路径匹配 cookie Path 时发送；未指定 Path 默认为 /', async () => {
    const seen: Record<string, string> = {};
    server = http.createServer((req, res) => {
      seen[req.url!] = req.headers.cookie ?? '';
      if (req.url === '/set') res.setHeader('set-cookie', ['a=1; Path=/api/auth; HttpOnly', 'b=2', 'c=3; Path=/']);
      if (req.url === '/clear') res.setHeader('set-cookie', ['a=; Path=/api/auth; Max-Age=0']);
      res.end('ok');
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const b = new Browser();
    await b.get(`${base}/set`);
    await b.get(`${base}/api/auth/callback`);
    await b.get(`${base}/api/authx`);
    await b.get(`${base}/auth/callback`);
    expect(seen['/api/auth/callback']).toBe('a=1; b=2; c=3');
    expect(seen['/api/authx']).toBe('b=2; c=3');
    expect(seen['/auth/callback']).toBe('b=2; c=3');
    expect(b.cookieHeader(base)).toBe('b=2; c=3');
    expect(b.cookieHeader(base, '/api/auth')).toBe('a=1; b=2; c=3');
    await b.get(`${base}/clear`);
    expect(b.cookieHeader(base, '/api/auth')).toBe('b=2; c=3');
  });
});
