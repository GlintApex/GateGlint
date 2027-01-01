/**
 * Gate 面向 service 类应用（kind='service'）的管理接口（HTTP Basic：client_id:client_secret，与 /api/v1 管理 API 相同鉴权）。
 * 只加可选字段；消费方忽略未知字段。
 */
import { z } from 'zod';

/** GET /api/v1/service/orgs/{orgId}/admins：该 org 的 owner 与 admin（只含 active 用户），用于给组织管理员发通知邮件 */
export const SERVICE_ORG_ADMINS_PATH = '/api/v1/service/orgs/:orgId/admins';

export const serviceOrgAdminSchema = z.object({
  userId: z.string().uuid(),   // = OIDC sub
  email: z.string(),
  name: z.string(),
  role: z.enum(['owner', 'admin']),
  emailVerified: z.boolean(),
  locale: z.string().nullable(), // zh | en | null（null 按 zh 渲染）
});
export const serviceOrgAdminsResponseSchema = z.object({
  orgId: z.string().uuid(),
  admins: z.array(serviceOrgAdminSchema),
});
export type ServiceOrgAdmin = z.infer<typeof serviceOrgAdminSchema>;
export type ServiceOrgAdminsResponse = z.infer<typeof serviceOrgAdminsResponseSchema>;
/** 错误：401 invalid_client；403 service_only（调用方不是 kind=service）；404 org_not_found */
export type ServiceOrgAdminsError = 'invalid_client' | 'service_only' | 'org_not_found';

/** POST /api/v1/service/orgs/{orgId}/disable | /enable：service 客户端停用 / 启用组织。需企业版，CE 返回 501 not_implemented */
export const SERVICE_ORG_DISABLE_PATH = '/api/v1/service/orgs/:orgId/disable';
export const SERVICE_ORG_ENABLE_PATH = '/api/v1/service/orgs/:orgId/enable';
export const serviceOrgStateResponseSchema = z.object({ orgId: z.string().uuid(), disabled: z.boolean() });
export type ServiceOrgStateResponse = z.infer<typeof serviceOrgStateResponseSchema>;
/** 请求体（可选）：reason 写入审计 meta */
export const serviceOrgStateBodySchema = z.object({ reason: z.string().max(200).optional() });
export type ServiceOrgStateError = 'invalid_client' | 'service_only' | 'org_not_found' | 'not_implemented';

/** kind='platform' 的应用只允许平台管理员登录；ID Token 用这个 claim 标记 */
export const PLATFORM_ADMIN_CLAIM = 'glint_platform_admin' as const;

/**
 * PATCH /api/v1/service/orgs/{orgId}（service 客户端）：修改组织名称与 logo，写审计并向已开通的应用发 org.updated。
 * logo 沿用 Gate 组织 logo 机制：图片经同一处理管线（转 webp、限 5MB）存为内容寻址的 /assets/<hash>.webp；`null` 清除。
 */
export const SERVICE_ORG_UPDATE_PATH = '/api/v1/service/orgs/:orgId';
export const SERVICE_LOGO_MAX_BYTES = 5 * 1024 * 1024;
export const serviceOrgUpdateBodySchema = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  /** base64（不含 data: 前缀）的 PNG/JPEG/WebP 图片；null = 移除 logo */
  logo: z.object({ base64: z.string().min(1).max(Math.ceil(SERVICE_LOGO_MAX_BYTES / 3) * 4 + 4) }).nullable().optional(),
}).refine((b) => b.name !== undefined || b.logo !== undefined, { message: 'name or logo required' });
export type ServiceOrgUpdateBody = z.infer<typeof serviceOrgUpdateBodySchema>;
export const serviceOrgUpdateResponseSchema = z.object({ orgId: z.string().uuid(), name: z.string(), logoUrl: z.string().nullable() });
export type ServiceOrgUpdateResponse = z.infer<typeof serviceOrgUpdateResponseSchema>;
/** 错误：400 invalid_request、413 file_too_large、415 unsupported_media_type、422 image_too_large、403 service_only、404 org_not_found */
export type ServiceOrgUpdateError = 'invalid_request' | 'file_too_large' | 'unsupported_media_type' | 'image_too_large' | 'service_only' | 'org_not_found';

/** service 客户端的专门权限（Application.serviceScopes；CLI `app register|scopes --service-scope`）：默认没有，高危操作须显式授予 */
/**
 * - org:read：列出组织 owner/admin（含邮箱，PII）
 * - org:update：修改组织名称 / logo
 * - org:disable：停用 / 启用组织
 * - org:delete：删除组织
 * - org:members：成员管理（列应用 / 成员、邀请、补授权）
 * 每个 service 接口都要求对应 scope；0.6.10 起已注册的 service 客户端由迁移补授 org:read / org:update / org:disable 以保持原行为
 */
export const SERVICE_SCOPES = ['org:read', 'org:update', 'org:disable', 'org:delete', 'org:members'] as const;
export type ServiceScope = (typeof SERVICE_SCOPES)[number];

/**
 * DELETE /api/v1/service/orgs/{orgId}（service 客户端，须带 `org:delete` scope）：软删除组织。
 * 写 deletedAt（并停用：全部开通记录发 app_access.revoked），向已开通的应用发 org.deleted，审计 org.delete。
 * 幂等：已删除再调用返回原 deletedAt。删除后该组织对 service 接口视为不存在（404），不可再启用；slug 仍占用。需企业版，CE 返回 501。
 * 请求体可选：`{ reason? }` 写入审计 meta。
 */
export const SERVICE_ORG_DELETE_PATH = '/api/v1/service/orgs/:orgId';
export const serviceOrgDeleteResponseSchema = z.object({ orgId: z.string().uuid(), deletedAt: z.string().datetime() });
export type ServiceOrgDeleteResponse = z.infer<typeof serviceOrgDeleteResponseSchema>;
/** 错误：401 invalid_client；403 service_only / insufficient_scope；404 org_not_found；501 not_implemented（CE） */
export type ServiceOrgDeleteError = 'invalid_client' | 'service_only' | 'insufficient_scope' | 'org_not_found' | 'not_implemented';

/* ---------------- 成员管理（scope `org:members`）。CE 同样提供 ----------------
 * 通用错误：401 invalid_client；403 service_only / insufficient_scope；404 org_not_found（含已删除）；409 org_disabled（写操作） */

/** GET /api/v1/service/orgs/{orgId}/apps：组织已开通的应用 */
export const SERVICE_ORG_APPS_PATH = '/api/v1/service/orgs/:orgId/apps';
export const serviceOrgAppSchema = z.object({ appId: z.string().uuid(), clientId: z.string(), name: z.string(), iconUrl: z.string().nullable(), launchUrl: z.string() });
export const serviceOrgAppsResponseSchema = z.object({ orgId: z.string().uuid(), apps: z.array(serviceOrgAppSchema) });
export type ServiceOrgApp = z.infer<typeof serviceOrgAppSchema>;
export type ServiceOrgAppsResponse = z.infer<typeof serviceOrgAppsResponseSchema>;

/**
 * POST /api/v1/service/orgs/{orgId}/invites：邀请成员并预授权应用。appIds 为 apps 接口返回的 appId，必须都是该组织已开通的应用，
 * 否则 422 app_not_enabled；orgRole 只允许 admin / member（设为 owner 须在控制台经重新验证）。写审计 invite.create（meta.via=service:<clientId>）。
 * 同一邮箱已有待接受的邀请时作废旧邀请。→ 201
 */
export const SERVICE_ORG_INVITES_PATH = '/api/v1/service/orgs/:orgId/invites';
export const serviceOrgInviteBodySchema = z.object({
  email: z.string().trim().email().max(320),
  orgRole: z.enum(['admin', 'member']).default('member'),
  appIds: z.array(z.string().uuid()).max(50).default([]),
});
export type ServiceOrgInviteBody = z.input<typeof serviceOrgInviteBodySchema>;
export const serviceOrgInviteResponseSchema = z.object({ inviteId: z.string().uuid(), expiresAt: z.string().datetime() });
export type ServiceOrgInviteResponse = z.infer<typeof serviceOrgInviteResponseSchema>;

/**
 * POST /api/v1/service/orgs/{orgId}/apps/{clientId}/access：为组织成员补授权某个已开通应用。幂等（已有授权 → granted=false）；
 * 新授权写审计 app_access.grant 并向该应用发 app_access.granted。应用未开通 → 422 app_not_enabled；不是成员 → 409 not_member
 */
export const SERVICE_ORG_ACCESS_PATH = '/api/v1/service/orgs/:orgId/apps/:clientId/access';
export const serviceOrgAccessBodySchema = z.object({ sub: z.string().uuid() });
export const serviceOrgAccessResponseSchema = z.object({ granted: z.boolean() });
export type ServiceOrgAccessResponse = z.infer<typeof serviceOrgAccessResponseSchema>;

/** GET /api/v1/service/orgs/{orgId}/members：组织全部成员（active 用户）与各自已开通的应用 clientId（按加入时间升序） */
export const SERVICE_ORG_MEMBERS_PATH = '/api/v1/service/orgs/:orgId/members';
export const serviceOrgMemberSchema = z.object({
  sub: z.string().uuid(), email: z.string(), name: z.string(), picture: z.string().nullable(),
  orgRole: z.enum(['owner', 'admin', 'member']), joinedAt: z.string().datetime(), apps: z.array(z.string()),
});
export const serviceOrgMembersResponseSchema = z.object({ orgId: z.string().uuid(), members: z.array(serviceOrgMemberSchema) });
export type ServiceOrgMember = z.infer<typeof serviceOrgMemberSchema>;
export type ServiceOrgMembersResponse = z.infer<typeof serviceOrgMembersResponseSchema>;

