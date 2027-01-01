import { describe, it, expect } from 'vitest';
import { serviceOrgAdminsResponseSchema, SERVICE_ORG_ADMINS_PATH } from './serviceApi.js';

describe('service 只读接口类型', () => {
  it('合法响应可解析，未知字段 strip；role 只允许 owner/admin', () => {
    const ok = { orgId: '0192f3a4-5b6c-7d8e-9f01-000000000002', admins: [{ userId: '0192f3a4-5b6c-7d8e-9f01-000000000001', email: 'a@example.com', name: 'A', role: 'owner', emailVerified: true, locale: null, extra: 1 }] };
    expect(serviceOrgAdminsResponseSchema.parse(ok).admins[0]).not.toHaveProperty('extra');
    expect(() => serviceOrgAdminsResponseSchema.parse({ ...ok, admins: [{ ...ok.admins[0], role: 'member' }] })).toThrow();
    expect(SERVICE_ORG_ADMINS_PATH).toBe('/api/v1/service/orgs/:orgId/admins');
  });
});

describe('service 停用/启用与平台管理员 claim（0.7.5）', () => {
  it('响应与请求体 schema', async () => {
    const { serviceOrgStateResponseSchema, serviceOrgStateBodySchema, SERVICE_ORG_DISABLE_PATH } = await import('./serviceApi.js');
    expect(serviceOrgStateResponseSchema.parse({ orgId: '0192f3a4-5b6c-7d8e-9f01-000000000002', disabled: true }).disabled).toBe(true);
    expect(() => serviceOrgStateBodySchema.parse({ reason: 'x'.repeat(201) })).toThrow();
    expect(SERVICE_ORG_DISABLE_PATH).toMatch(/disable$/);
  });
  it('org.created.signupIpHash 只接受 64 位 hex', async () => {
    const { serviceEventSchema } = await import('./events.js');
    const env = { id: '0192f3a4-5b6c-7d8e-9f01-23456789abcd', occurredAt: '2026-10-06T00:00:00.000Z', issuer: 'https://id.example.com', type: 'org.created',
      data: { org: { id: '0192f3a4-5b6c-7d8e-9f01-000000000002', slug: 's', name: 'n' }, owner: { sub: '0192f3a4-5b6c-7d8e-9f01-000000000001', email: 'a@example.com', emailVerified: true, locale: null }, via: 'signup', signupMethod: 'password', apps: [] } };
    expect((serviceEventSchema.parse({ ...env, data: { ...env.data, signupIpHash: 'a'.repeat(64) } }).data as { signupIpHash?: string }).signupIpHash).toBe('a'.repeat(64));
    expect(() => serviceEventSchema.parse({ ...env, data: { ...env.data, signupIpHash: ['10', '0', '0', '0'].join('.') + '/24' } })).toThrow();
  });
});

describe('service 组织修改（0.7.6）', () => {
  it('name 或 logo 至少一个；logo 可为 null', async () => {
    const { serviceOrgUpdateBodySchema } = await import('./serviceApi.js');
    expect(serviceOrgUpdateBodySchema.parse({ name: ' Acme ' }).name).toBe('Acme');
    expect(serviceOrgUpdateBodySchema.parse({ logo: null }).logo).toBeNull();
    expect(() => serviceOrgUpdateBodySchema.parse({})).toThrow();
    expect(() => serviceOrgUpdateBodySchema.parse({ name: '' })).toThrow();
  });
});
