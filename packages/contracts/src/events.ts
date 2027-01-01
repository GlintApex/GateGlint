import { z } from 'zod';
import { signupAttributionSchema } from './attribution.js';

const uuid = z.string().uuid();
const org = z.object({ id: uuid, slug: z.string(), name: z.string(), logo: z.string().nullable().optional() });
const base = { id: uuid, occurredAt: z.string().datetime(), issuer: z.string().url() };

export const eventEnvelopeSchema = z.discriminatedUnion('type', [
  z.object({ ...base, type: z.literal('user.updated'), data: z.object({ sub: uuid, email: z.string(), name: z.string(), picture: z.string().nullable() }) }),
  z.object({ ...base, type: z.literal('user.disabled'), data: z.object({ sub: uuid }) }),
  z.object({ ...base, type: z.literal('user.enabled'), data: z.object({ sub: uuid }) }),
  z.object({ ...base, type: z.literal('app_access.granted'), data: z.object({ sub: uuid, org }) }),
  z.object({ ...base, type: z.literal('app_access.revoked'), data: z.object({ sub: uuid, orgId: uuid }) }),
  z.object({ ...base, type: z.literal('org.updated'), data: z.object({ org }) }),
  /** 组织已被删除（软删除，0.7.9）：App 可据此清理/归档本地组织数据；成员的访问撤销另以 app_access.revoked 下发。旧版 SDK 忽略未知事件 */
  z.object({ ...base, type: z.literal('org.deleted'), data: z.object({ orgId: uuid }) }),
  /**
   * 成员在组织中的 Gate 角色变化（0.7.12）：改角色时 newRole 为新角色，移出组织时 newRole=null（访问撤销另经 app_access.revoked）。
   * 发给该组织已开通的全部 App；App 据此立即更新本地角色，不必等下次登录。旧版 SDK 忽略未知事件
   */
  z.object({ ...base, type: z.literal('org_member.role_changed'), data: z.object({ orgId: uuid, sub: uuid, oldRole: z.enum(['owner', 'admin', 'member']), newRole: z.enum(['owner', 'admin', 'member']).nullable() }) }),
  /** 用户凭证已变更（重置 / 修改密码、修改邮箱，0.7.12）：App 应下线该用户的全部会话。旧版 SDK 忽略未知事件（Gate 另发 back-channel logout） */
  z.object({ ...base, type: z.literal('user.credentials_changed'), data: z.object({ sub: uuid, reason: z.enum(['password_reset', 'password_change', 'email_change']) }) }),
]);

export type GlintEventEnvelope = z.infer<typeof eventEnvelopeSchema>;
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
/** 入队时使用的事件（信封字段在投递时补齐） */
export type GlintEvent = DistributiveOmit<GlintEventEnvelope, 'id' | 'occurredAt' | 'issuer'>;

export const GLINT_EVENT_TYPES = [
  'user.updated', 'user.disabled', 'user.enabled', 'app_access.granted', 'app_access.revoked', 'org.updated', 'org.deleted', 'user.credentials_changed', 'org_member.role_changed',
] as const satisfies readonly GlintEventEnvelope['type'][];

/* ---------------- service 事件（Gate → kind='service' 的 Application） ----------------
 * 与 glint App 用的 eventEnvelopeSchema 完全分开：eventEnvelopeSchema 不接受 org.created，普通 App 永远收不到。
 * 消费方忽略未知字段（zod 默认 strip，不得 .strict()）。 */

export const SIGNUP_METHODS = ['password', 'google', 'github', 'microsoft'] as const;
export type SignupMethod = (typeof SIGNUP_METHODS)[number];
export const ORG_CREATED_VIA = ['signup', 'console', 'import'] as const;

/** 注册引导问卷：三题多选，值为选项标识或自由文本 */
const surveyAnswers = z.array(z.string().trim().min(1).max(60)).max(12);
export const signupSurveySchema = z.object({ engine: surveyAnswers.optional(), tool: surveyAnswers.optional(), ai: surveyAnswers.optional() });
export type SignupSurvey = z.infer<typeof signupSurveySchema>;

const orgCreatedData = z.object({
  org: z.object({ id: uuid, slug: z.string(), name: z.string() }),
  // emailVerified：自助注册恒为 true；其他路径按真实状态
  owner: z.object({
    sub: uuid, email: z.string(), emailVerified: z.boolean(), locale: z.string().nullable(),
    /** 可选（0.7.2）：注册时勾选接收产品资讯（GDPR 默认 false） */
    marketingOptIn: z.boolean().optional(),
  }),
  via: z.enum(ORG_CREATED_VIA),
  signupMethod: z.enum(SIGNUP_METHODS).nullable(), // via!=='signup' 时为 null
  apps: z.array(z.string()), // 已开通的 clientId，如 ['loca']
  /** 可选（0.7.2）：注册引导问卷（可跳过） */
  survey: z.lazy(() => signupSurveySchema).nullable().optional(),
  /** 可选（0.7.5）：HMAC-SHA256(密钥, 注册 IP 的 IPv4 /24 或 IPv6 /56 前缀) 的 hex；不含原始 IP，仅用于风控去重 */
  signupIpHash: z.string().regex(/^[0-9a-f]{64}$/).optional(),
  /** 可选（0.10.0）：注册来源（落地页经 glint_attr 透传，Gate 已清洗）；仅 via='signup' 且有来源时出现 */
  attribution: signupAttributionSchema.optional(),
}).superRefine((d, ctx) => {
  if ((d.via === 'signup') !== (d.signupMethod !== null)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['signupMethod'], message: "signupMethod must be set iff via === 'signup'" });
  }
});

export const SIGNUP_PROGRESS_STEPS = ['started', 'verified'] as const;
/**
 * 注册进度（0.10.0）：started = 新邮箱首次提交注册表单并已发信（同一 interaction 只发一次）；
 * verified = 邮箱验证通过、用户已建（联邦注册直接 verified）。只对自助注册 client 下发；不含邮箱 / 姓名 / IP；
 * attribution 不带点击 ID。消费方按信封 id（started）或 sub（verified）去重
 */
const signupProgressData = z.object({
  step: z.enum(SIGNUP_PROGRESS_STEPS),
  clientId: z.string(),
  method: z.enum(SIGNUP_METHODS),
  /** 仅 step='verified' */
  sub: uuid.optional(),
  attribution: signupAttributionSchema.optional(),
}).superRefine((d, ctx) => {
  if ((d.step === 'verified') !== (d.sub !== undefined)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['sub'], message: "sub must be set iff step === 'verified'" });
});

export const serviceEventSchema = z.discriminatedUnion('type', [
  z.object({ ...base, type: z.literal('org.created'), data: orgCreatedData }),
  z.object({ ...base, type: z.literal('signup.progress'), data: signupProgressData }),
  // 【预留】org.updated | org.disabled | org.enabled | org_app.enabled | org_app.disabled | org.deleted
]);

export type ServiceEventEnvelope = z.infer<typeof serviceEventSchema>;
/** 入队时使用的 service 事件（信封字段在投递时补齐） */
export type ServiceEvent = DistributiveOmit<ServiceEventEnvelope, 'id' | 'occurredAt' | 'issuer'>;
export type OrgCreatedData = z.infer<typeof orgCreatedData>;
export type SignupProgressData = z.infer<typeof signupProgressData>;

export const SERVICE_EVENT_TYPES = ['org.created', 'signup.progress'] as const satisfies readonly ServiceEventEnvelope['type'][];
