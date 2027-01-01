import { describe, it, expect } from 'vitest';
import { createMemoryPorts } from './memoryPorts.js';

describe('memory ports', () => {
  it('upsertUser 按 (issuer, sub) 幂等并清除禁用标记', async () => {
    const m = createMemoryPorts();
    const a = await m.ports.users.upsertUser({ issuer: 'i', sub: 's', email: 'a@example.com', name: 'A', picture: null });
    await m.ports.users.setDisabled(a, true);
    const b = await m.ports.users.upsertUser({ issuer: 'i', sub: 's', email: 'a2@example.com', name: 'A2', picture: null });
    expect(b).toBe(a);
    expect(await m.ports.users.getUser(a)).toMatchObject({ email: 'a2@example.com', disabled: false });
    expect(await m.ports.users.findUserId('other', 's')).toBeNull();
  });
  it('orgs、access、sessions', async () => {
    const m = createMemoryPorts();
    const o = await m.ports.users.upsertOrg({ issuer: 'i', gateOrgId: 'g1', slug: 'acme', name: 'Acme' });
    expect(await m.ports.users.upsertOrg({ issuer: 'i', gateOrgId: 'g1', slug: 'acme', name: 'Acme 2' })).toBe(o);
    expect(await m.ports.users.getOrgs([o])).toEqual([{ id: o, gateOrgId: 'g1', name: 'Acme 2' }]);
    await m.ports.access.replace('u', [o]);
    await m.ports.access.add('u', 'x');
    await m.ports.access.remove('u', o);
    expect(await m.ports.access.list('u')).toEqual(['x']);
    const exp = new Date(Date.now() + 1000);
    await m.ports.sessions.create({ id: 'h1', userId: 'u', issuer: 'i', gateSid: 'sid', expiresAt: exp });
    await m.ports.sessions.create({ id: 'h2', userId: 'u', issuer: 'i', gateSid: null, expiresAt: exp });
    expect(await m.ports.sessions.deleteByGateSid('i', 'sid')).toBe(1);
    expect(await m.ports.sessions.deleteByUser('u')).toBe(1);
  });
  it('sessions.deleteExpired 只删除早于给定时间的会话', async () => {
    const m = createMemoryPorts();
    const t = new Date('2026-10-06T00:00:00Z');
    await m.ports.sessions.create({ id: 'old', userId: 'u', issuer: 'i', gateSid: null, expiresAt: new Date(t.getTime() - 1) });
    await m.ports.sessions.create({ id: 'edge', userId: 'u', issuer: 'i', gateSid: null, expiresAt: t });
    await m.ports.sessions.create({ id: 'new', userId: 'u', issuer: 'i', gateSid: null, expiresAt: new Date(t.getTime() + 1) });
    expect(await m.ports.sessions.deleteExpired(t)).toBe(1);
    expect([...m.sessions.keys()].sort()).toEqual(['edge', 'new']);
  });
  it('pats', async () => {
    const m = createMemoryPorts();
    m.pats.set('tok', 'u1');
    expect(await m.ports.pats!.resolve('tok')).toBe('u1');
    expect(await m.ports.pats!.resolve('nope')).toBeNull();
  });
});
