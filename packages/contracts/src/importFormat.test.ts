import { describe, it, expect } from 'vitest';
import { identityExportSchema, orgMapSchema } from './importFormat.js';

describe('导入格式', () => {
  it('合法导出文件', () => {
    const ok = identityExportSchema.parse({
      version: 1, source: 'locaglint',
      users: [{ localId: 'u1', email: 'a@example.com', name: 'A', bcryptHash: null, totpSecret: null }],
      orgs: [{ localId: 'o1', name: 'Acme' }],
      memberships: [{ userLocalId: 'u1', orgLocalId: 'o1' }],
    });
    expect(ok.users).toHaveLength(1);
  });
  it('source 只允许小写字母数字与连字符', () => {
    expect(() => identityExportSchema.parse({ version: 1, source: 'Loca Glint', users: [], orgs: [], memberships: [] })).toThrow();
  });
  it('org map 的 owners 默认为空数组', () => {
    const m = orgMapSchema.parse({ orgs: [{ slug: 'acme', name: 'Acme', sources: [{ source: 'locaglint', localId: 'o1' }] }] });
    expect(m.orgs[0]!.owners).toEqual([]);
  });
});
