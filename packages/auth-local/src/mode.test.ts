import { describe, expect, it, vi } from 'vitest';
import Fastify from 'fastify';
import { createGlintAuth } from '@glintapex/auth-server';
import { createMemoryPorts } from '@glintapex/auth-server/testing';
import { createLocalAuth, resolveLoginMode, type LoginMode } from './index.js';
import { glintLoginFastify } from './fastify/index.js';
import { createMemoryLocalAuth } from './testing/index.js';
import { sourceOf } from './throttle.js';

const OIDC = { issuer: 'http://127.0.0.1:9', clientId: 'c', clientSecret: 's' };

describe('resolveLoginMode', () => {
  it('写明的方式照用；没写但 OIDC 配置齐全 = 现有部署，按 gate', () => {
    expect(resolveLoginMode({ mode: 'local' })).toBe('local');
    expect(resolveLoginMode({ mode: 'local', ...OIDC })).toBe('local');
    expect(resolveLoginMode({ mode: 'oidc', ...OIDC })).toBe('oidc');
    expect(resolveLoginMode({ mode: ' ', ...OIDC })).toBe('gate');
  });
  it('缺配置、写错都拒绝启动，不会退到 local', () => {
    expect(() => resolveLoginMode({})).toThrow(/No login mode configured/);
    expect(() => resolveLoginMode({ mode: 'Local' })).toThrow(/Unknown login mode/);
    expect(() => resolveLoginMode({ mode: 'gate' })).toThrow(/issuer, clientId, clientSecret/);
    expect(() => resolveLoginMode({ mode: 'oidc', ...OIDC, clientSecret: '' })).toThrow(/clientSecret/);
    expect(() => resolveLoginMode({ issuer: OIDC.issuer })).toThrow(/missing configuration/);
  });
});

describe('不自动降级', () => {
  const LOCAL_ROUTES = ['login', 'setup', 'password', 'reset', 'invites', 'invites/inspect', 'invites/accept', 'invites/x/revoke', 'accounts/x/disable', 'accounts/x/enable', 'accounts/x/role', 'accounts/x/reset-link'];

  it.each(['gate', 'oidc'] as const)('%s：本地接口一个都不注册，登录服务连不上时登录失败（503）', async (mode) => {
    const local = vi.fn();
    const app = Fastify();
    await app.register(glintLoginFastify, { mode, local, external: () => createGlintAuth({ ...OIDC, baseUrl: 'http://127.0.0.1:3000', allowInsecureIssuer: true, ports: createMemoryPorts().ports }) });
    for (const p of LOCAL_ROUTES) expect((await app.inject({ method: 'POST', url: `/auth/local/${p}`, payload: {} })).statusCode, p).toBe(404);
    for (const p of ['status', 'accounts', 'invites']) expect((await app.inject({ method: 'GET', url: `/auth/local/${p}` })).statusCode, p).toBe(404);
    expect((await app.inject({ method: 'GET', url: '/auth/login' })).statusCode).toBe(503);
    expect(local).not.toHaveBeenCalled();
    await app.close();
  });

  it('local：没有 OIDC 回调与事件接口', async () => {
    const mem = createMemoryLocalAuth();
    const app = Fastify();
    await app.register(glintLoginFastify, { mode: 'local', external: () => { throw new Error('x'); }, local: () => createLocalAuth({ mode: 'local', baseUrl: 'http://127.0.0.1:3000', webBaseUrl: 'http://127.0.0.1:3000', org: { slug: 'o', name: 'O' }, ...mem }) });
    expect((await app.inject({ method: 'GET', url: '/auth/callback?state=x' })).statusCode).toBe(404);
    for (const p of ['events', 'backchannel-logout']) expect((await app.inject({ method: 'POST', url: `/auth/${p}` })).statusCode).toBe(404);
    await app.close();
  });

  it('其他登录方式下 createLocalAuth 直接抛错；未知方式插件拒绝注册', async () => {
    const mem = createMemoryLocalAuth();
    expect(() => createLocalAuth({ mode: 'gate', baseUrl: 'http://127.0.0.1:3000', webBaseUrl: 'http://127.0.0.1:3000', org: { slug: 'o', name: 'O' }, ...mem })).toThrow(/must stay disabled/);
    const app = Fastify();
    await expect(async () => { await app.register(glintLoginFastify, { mode: 'x' as LoginMode, local: vi.fn(), external: vi.fn() }); await app.ready(); }).rejects.toThrow(/unknown login mode/);
  });
});

it('sourceOf：IPv6 取 /64，IPv4 映射地址按 IPv4', () => {
  expect(sourceOf('192.0.2.1')).toBe('192.0.2.1');
  expect(sourceOf('::ffff:192.0.2.1')).toBe('192.0.2.1');
  expect(sourceOf('2001:db8::1')).toBe('2001:db8:0:0::/64');
  expect(sourceOf('2001:DB8:0:0:1:2:3:4')).toBe('2001:db8:0:0::/64');
  expect(sourceOf('fe80::1%en0')).toBe('fe80:0:0:0::/64');
  expect(sourceOf('::1')).toBe('0:0:0:0::/64');
});
