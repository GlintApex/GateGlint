import { describe, it, expect } from 'vitest';
import { AUDIT_ACTIONS, auditMessageKey } from './auditActions.js';

describe('AUDIT_ACTIONS', () => {
  it('无重复且格式合法', () => {
    expect(new Set(AUDIT_ACTIONS).size).toBe(AUDIT_ACTIONS.length);
    for (const a of AUDIT_ACTIONS) expect(a).toMatch(/^[a-z_]+(\.[a-z_]+)*$/);
  });
  it('P10：auditMessageKey 转换后仍唯一（"." 换 "_" 不产生冲突）', () => {
    const keys = AUDIT_ACTIONS.map(auditMessageKey);
    expect(new Set(keys).size).toBe(AUDIT_ACTIONS.length);
  });
  it('含自助注册与联邦审计动作', () => {
    for (const a of ['user.signup', 'federation.login', 'federation.link', 'federation.failed']) expect(AUDIT_ACTIONS).toContain(a);
  });
});
