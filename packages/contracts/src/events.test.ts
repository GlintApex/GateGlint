import { describe, it, expect } from 'vitest';
import type { OrgCreatedData } from './events.js';
import { eventEnvelopeSchema, GLINT_EVENT_TYPES } from './events.js';

const base = { id: '0192f3a4-5b6c-7d8e-9f01-23456789abcd', occurredAt: '2026-10-06T00:00:00.000Z', issuer: 'https://id.example.com' };
const sub = '0192f3a4-5b6c-7d8e-9f01-000000000001';

describe('事件信封', () => {
  it('全部事件类型都能解析', () => {
    const org = { id: '0192f3a4-5b6c-7d8e-9f01-000000000002', slug: 'acme', name: 'Acme' };
    const samples = [
      { type: 'user.updated', data: { sub, email: 'a@example.com', name: 'A', picture: null } },
      { type: 'user.disabled', data: { sub } },
      { type: 'user.enabled', data: { sub } },
      { type: 'app_access.granted', data: { sub, org } },
      { type: 'app_access.revoked', data: { sub, orgId: org.id } },
      { type: 'org.updated', data: { org } },
      { type: 'org.deleted', data: { orgId: org.id } },
      { type: 'user.credentials_changed', data: { sub, reason: 'password_reset' } },
      { type: 'org_member.role_changed', data: { orgId: org.id, sub, oldRole: 'admin', newRole: null } },
    ];
    expect(samples.map((s) => s.type).sort()).toEqual([...GLINT_EVENT_TYPES].sort());
    for (const s of samples) expect(eventEnvelopeSchema.parse({ ...base, ...s }).type).toBe(s.type);
  });
  it('未知类型或缺字段被拒绝', () => {
    expect(() => eventEnvelopeSchema.parse({ ...base, type: 'user.deleted', data: { sub } })).toThrow();
    expect(() => eventEnvelopeSchema.parse({ ...base, type: 'user.disabled', data: {} })).toThrow();
  });
});

import { serviceEventSchema, SERVICE_EVENT_TYPES } from './events.js';

describe('service 事件（org.created）', () => {
  const org = { id: '0192f3a4-5b6c-7d8e-9f01-000000000002', slug: 'acme-x1y2', name: 'Acme' };
  const owner = { sub, email: 'a@example.com', emailVerified: true, locale: 'zh' };
  const ok = { ...base, type: 'org.created', data: { org, owner, via: 'signup', signupMethod: 'password', apps: ['loca'] } };
  it('合法 signup 载荷可解析', () => {
    expect(serviceEventSchema.parse(ok).type).toBe('org.created');
    expect(SERVICE_EVENT_TYPES).toEqual(['org.created', 'signup.progress']);
  });
  it("via='console' 时 signupMethod=null，emailVerified 可为 false", () => {
    const e = { ...ok, data: { ...ok.data, via: 'console', signupMethod: null, apps: [], owner: { ...owner, emailVerified: false, locale: null } } };
    const parsed = serviceEventSchema.parse(e);
    expect((parsed.data as OrgCreatedData).owner.emailVerified).toBe(false);
  });
  it("via='signup' 而 signupMethod=null → 失败；via='import' 带 signupMethod → 失败", () => {
    expect(() => serviceEventSchema.parse({ ...ok, data: { ...ok.data, signupMethod: null } })).toThrow();
    expect(() => serviceEventSchema.parse({ ...ok, data: { ...ok.data, via: 'import' } })).toThrow();
  });
  it('未知字段被 strip，而不是报错', () => {
    const parsed = serviceEventSchema.parse({ ...ok, extra: 1, data: { ...ok.data, future: 'x', owner: { ...owner, picture: 'p' } } });
    expect(parsed).not.toHaveProperty('extra');
    expect(parsed.data).not.toHaveProperty('future');
    expect((parsed.data as OrgCreatedData).owner).not.toHaveProperty('picture');
  });
  it('eventEnvelopeSchema 不接受 org.created（存量 glint App 收不到）', () => {
    expect(() => eventEnvelopeSchema.parse(ok)).toThrow();
  });
});

describe('org.created 可选字段（0.7.2）', () => {
  it('survey 与 owner.marketingOptIn 可选；缺省仍合法', async () => {
    const { serviceEventSchema, signupSurveySchema } = await import('./events.js');
    const base0 = { id: '0192f3a4-5b6c-7d8e-9f01-23456789abcd', occurredAt: '2026-10-06T00:00:00.000Z', issuer: 'https://id.example.com' };
    const data = { org: { id: '0192f3a4-5b6c-7d8e-9f01-000000000002', slug: 's', name: 'n' }, owner: { sub: '0192f3a4-5b6c-7d8e-9f01-000000000001', email: 'a@example.com', emailVerified: true, locale: null }, via: 'signup', signupMethod: 'password', apps: ['loca'] };
    expect((serviceEventSchema.parse({ ...base0, type: 'org.created', data }).data as OrgCreatedData).survey).toBeUndefined();
    const withExtra = serviceEventSchema.parse({ ...base0, type: 'org.created', data: { ...data, owner: { ...data.owner, marketingOptIn: true }, survey: { engine: ['Unity'], ai: ['Claude Code'] } } });
    expect((withExtra.data as OrgCreatedData).survey).toEqual({ engine: ['Unity'], ai: ['Claude Code'] });
    expect((withExtra.data as OrgCreatedData).owner.marketingOptIn).toBe(true);
    expect(() => signupSurveySchema.parse({ engine: Array(13).fill('x') })).toThrow();
  });
});

describe('service 事件（signup.progress / org.created.attribution，F2）', () => {
  const attribution = { v: 1, aid: 'a'.repeat(22), last: { utm_source: 'google', utm_medium: 'cpc', page: '/loca' } };
  it('started 无 sub、verified 必须有 sub', () => {
    expect(serviceEventSchema.parse({ ...base, type: 'signup.progress', data: { step: 'started', clientId: 'loca', method: 'password', attribution } }).type).toBe('signup.progress');
    expect(serviceEventSchema.parse({ ...base, type: 'signup.progress', data: { step: 'verified', clientId: 'loca', method: 'google', sub } }).type).toBe('signup.progress');
    expect(() => serviceEventSchema.parse({ ...base, type: 'signup.progress', data: { step: 'verified', clientId: 'loca', method: 'password' } })).toThrow();
    expect(() => serviceEventSchema.parse({ ...base, type: 'signup.progress', data: { step: 'started', clientId: 'loca', method: 'password', sub } })).toThrow();
  });
  it('org.created 可带 attribution（可选，旧载荷照常解析）', () => {
    const org = { id: '0192f3a4-5b6c-7d8e-9f01-000000000002', slug: 'acme', name: 'Acme' };
    const owner = { sub, email: 'a@example.com', emailVerified: true, locale: 'zh' };
    const ev = serviceEventSchema.parse({ ...base, type: 'org.created', data: { org, owner, via: 'signup', signupMethod: 'password', apps: ['loca'], attribution } });
    expect(ev.type === 'org.created' && ev.data.attribution?.last?.utm_source).toBe('google');
  });
});
