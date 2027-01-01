import { describe, it, expect } from 'vitest';
import { prismaSessionStore, prismaAccessStore, type AppSessionDelegate, type GlintOrgAccessDelegate } from './index.js';

function fakeSessions(): AppSessionDelegate & { rows: any[] } {
  const rows: any[] = [];
  const match = (r: any, w: any) => Object.entries(w).every(([k, v]) => (v && typeof v === 'object' && 'lt' in v ? r[k] < (v as any).lt : r[k] === v));
  return {
    rows,
    async create({ data }) { rows.push({ ...data }); return data; },
    async findUnique({ where }) { return rows.find((r) => r.id === where.id) ?? null; },
    async deleteMany({ where }) { const before = rows.length; for (let i = rows.length - 1; i >= 0; i--) if (match(rows[i], where)) rows.splice(i, 1); return { count: before - rows.length }; },
  };
}

function fakeAccess(): GlintOrgAccessDelegate & { rows: { userId: string; orgId: string; role?: string | null }[] } {
  const rows: { userId: string; orgId: string; role?: string | null }[] = [];
  return {
    rows,
    async findMany({ where }) { return rows.filter((r) => r.userId === where.userId).map((r) => ({ orgId: r.orgId, role: r.role })); },
    async deleteMany({ where }) {
      const before = rows.length;
      for (let i = rows.length - 1; i >= 0; i--) {
        const r = rows[i]!;
        const orgOk = where.orgId === undefined ? true : typeof where.orgId === 'string' ? r.orgId === where.orgId : !where.orgId.notIn.includes(r.orgId);
        if (r.userId === where.userId && orgOk) rows.splice(i, 1);
      }
      return { count: before - rows.length };
    },
    async upsert({ where, create, update }) { const { userId, orgId } = where.userId_orgId; const ex = rows.find((r) => r.userId === userId && r.orgId === orgId); if (ex) Object.assign(ex, update); else rows.push({ ...create }); return {}; },
  };
}

describe('prisma stores', () => {
  it('session store', async () => {
    const d = fakeSessions();
    const s = prismaSessionStore(d);
    const exp = new Date();
    await s.create({ id: 'h1', userId: 'u', issuer: 'i', gateSid: 'sid', expiresAt: exp });
    await s.create({ id: 'h2', userId: 'u', issuer: 'i', gateSid: null, expiresAt: exp });
    expect(await s.find('h1')).toEqual({ id: 'h1', userId: 'u', issuer: 'i', gateSid: 'sid', expiresAt: exp });
    expect(await s.find('nope')).toBeNull();
    expect(await s.deleteByGateSid('i', 'sid')).toBe(1);
    expect(await s.deleteByUser('u')).toBe(1);
    await s.delete('missing'); // 不存在也不抛错
  });
  it('session store：默认不写 idToken（未迁移的表不受影响）；idToken:true 时持久化并可读回', async () => {
    const exp = new Date();
    const d0 = fakeSessions();
    const s0 = prismaSessionStore(d0);
    await s0.create({ id: 'h1', userId: 'u', issuer: 'i', gateSid: null, expiresAt: exp, idToken: 'a.b.c' });
    expect(d0.rows[0]).not.toHaveProperty('idToken');
    expect(await s0.find('h1')).not.toHaveProperty('idToken');
    const d1 = fakeSessions();
    const s1 = prismaSessionStore(d1, { idToken: true });
    await s1.create({ id: 'h1', userId: 'u', issuer: 'i', gateSid: null, expiresAt: exp, idToken: 'a.b.c' });
    await s1.create({ id: 'h2', userId: 'u', issuer: 'i', gateSid: null, expiresAt: exp });
    expect((await s1.find('h1'))?.idToken).toBe('a.b.c');
    expect((await s1.find('h2'))?.idToken).toBeNull();
  });
  it('session store：deleteExpired 使用 expiresAt < before', async () => {
    const d = fakeSessions();
    const s = prismaSessionStore(d);
    const t = new Date('2026-10-06T00:00:00Z');
    await s.create({ id: 'old', userId: 'u', issuer: 'i', gateSid: null, expiresAt: new Date(t.getTime() - 1) });
    await s.create({ id: 'edge', userId: 'u', issuer: 'i', gateSid: null, expiresAt: t });
    expect(await s.deleteExpired(t)).toBe(1);
    expect(d.rows.map((r) => r.id)).toEqual(['edge']);
  });
  it('access store：默认不写 role、无 roles()；roles:true 时持久化并可读回', async () => {
    const d0 = fakeAccess();
    const a0 = prismaAccessStore(d0);
    await a0.replace('u', ['o1'], { o1: 'admin' });
    expect(d0.rows).toEqual([{ userId: 'u', orgId: 'o1' }]);
    expect(a0.roles).toBeUndefined();
    const d = fakeAccess();
    const a = prismaAccessStore(d, { roles: true });
    await a.replace('u', ['o1', 'o2'], { o1: 'admin' });
    await a.replace('u', ['o1', 'o2'], { o1: 'owner', o2: 'member' });
    expect(await a.roles!('u')).toEqual({ o1: 'owner', o2: 'member' });
    await a.replace('u', ['o1']); // 旧调用方式：不带 roles，保留已有角色
    expect(await a.roles!('u')).toEqual({ o1: 'owner' });
  });
  it('access store：add 缺 role 时保留既有 role', async () => {
    const d = fakeAccess();
    const a = prismaAccessStore(d, { roles: true });
    await a.add('u', 'o1', 'admin');
    await a.add('u', 'o1');
    expect(await a.roles!('u')).toEqual({ o1: 'admin' });
  });
  it('access store：replace 删除多余、补齐缺失', async () => {
    const d = fakeAccess();
    const a = prismaAccessStore(d);
    await a.replace('u', ['o1', 'o2']);
    await a.replace('u', ['o2', 'o3']);
    expect((await a.list('u')).sort()).toEqual(['o2', 'o3']);
    await a.add('u', 'o3');
    await a.remove('u', 'o2');
    expect(await a.list('u')).toEqual(['o3']);
  });
});
