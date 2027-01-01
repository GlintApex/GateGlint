/** 已知审计动作清单：gate-api 的 audit() 只接受这些值；gate-web 为每个动作提供 zh/en 可读模板（messages 的 audit.<action>） */
export const AUDIT_ACTIONS = [
  'login', 'login.no_access', 'login.failed', 'password.change', 'password.reset',
  'mfa.enroll', 'mfa.remove', 'mfa.recovery_codes', 'mfa.failed', 'throttle.blocked',
  'trusted_device.revoke', 'trusted_device.revoke_all',
  'email_change.request', 'email_change.confirm',
  'user.create', 'user.update_profile', 'user.disable', 'user.enable', 'user.set_platform_admin',
  'org.create', 'org.update', 'org.disable', 'org.enable', 'org.delete', 'org.member.set_role', 'org.member.remove',
  'invite.create', 'invite.accept', 'invite.revoke',
  'org_app.enable', 'org_app.disable', 'app_access.grant', 'app_access.revoke',
  'application.register', 'application.register_via_console', 'application.update_meta', 'application.rotate_secret',
  'application.disable', 'application.enable',
  'outbox.retry', 'setup.complete', 'import.org.create', 'janitor.run',
  // 自助注册与社交登录
  'user.signup', 'federation.login', 'federation.link', 'federation.failed',
  // 注册时同意的条款 / 隐私政策版本留证
  'user.accept_terms',
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];

/** 文案 key：next-intl 的 key 不允许含 "."，故 `org.member.remove` → messages 的 `audit.org_member_remove` */
export const auditMessageKey = (action: string): string => `audit.${action.replaceAll('.', '_')}`;
