import { describe, it, expect, expectTypeOf } from 'vitest';
import type { GlintMe } from './claims.js';

describe('GlintMe', () => {
  it('orgs 的 logo / role 为可选字段：旧响应（不含它们）仍满足契约', () => {
    const legacy: GlintMe = { user: { glintId: 'g', email: 'a@example.com', name: 'A', picture: null }, orgs: [{ id: 'o1', gateOrgId: 'x', name: 'Acme' }] };
    const rich: GlintMe = { ...legacy, orgs: [{ id: 'o1', gateOrgId: 'x', name: 'Acme', logo: null, role: 'owner' }] };
    expect(rich.orgs[0]!.role).toBe('owner');
    expectTypeOf<GlintMe['orgs'][number]['logo']>().toEqualTypeOf<string | null | undefined>();
    expectTypeOf<GlintMe['orgs'][number]['role']>().toEqualTypeOf<string | undefined>();
  });
});

describe('SCOPE_CLAIMS', () => {
  it('覆盖 GLINT_SCOPES 中的每个 scope，且 claim 不重复', async () => {
    const { GLINT_SCOPES, SCOPE_CLAIMS } = await import('./claims.js');
    expect(Object.keys(SCOPE_CLAIMS).sort()).toEqual(GLINT_SCOPES.split(' ').sort());
    const all = Object.values(SCOPE_CLAIMS).flat();
    expect(new Set(all).size).toBe(all.length);
    expect(SCOPE_CLAIMS.glint).toContain('glint_orgs');
    expect(SCOPE_CLAIMS.openid).toEqual(['sub', 'amr']);
  });
});
