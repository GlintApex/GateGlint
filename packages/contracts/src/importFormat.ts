import { z } from 'zod';

const slug = z.string().regex(/^[a-z0-9-]+$/);

/** 各 App 的 scripts/export-identity.ts 产出；source 必须等于该 App 在 Gate 中的 clientId */
export const identityExportSchema = z.object({
  version: z.literal(1),
  source: slug,
  users: z.array(z.object({
    localId: z.string().min(1),
    email: z.string().email(),
    name: z.string(),
    bcryptHash: z.string().nullable(),
    totpSecret: z.string().nullable(),
  })),
  orgs: z.array(z.object({ localId: z.string().min(1), name: z.string().min(1) })),
  memberships: z.array(z.object({ userLocalId: z.string(), orgLocalId: z.string() })),
});
export type IdentityExport = z.infer<typeof identityExportSchema>;

/** 人工确认的 Org 合并映射 */
export const orgMapSchema = z.object({
  orgs: z.array(z.object({
    slug,
    name: z.string().min(1),
    owners: z.array(z.string().email()).default([]),
    /** 同 slug 的 Org 已在 Gate 中存在时，必须人工确认才允许并入 */
    mergeIntoExisting: z.boolean().default(false),
    sources: z.array(z.object({ source: slug, localId: z.string() })).min(1),
  })),
});
export type OrgMap = z.infer<typeof orgMapSchema>;

/** 回写给各 App 的映射文件 */
export const importMappingSchema = z.object({
  source: slug,
  issuer: z.string().url(),
  users: z.record(z.string(), z.string().uuid()),
  orgs: z.record(z.string(), z.string().uuid()),
});
export type ImportMapping = z.infer<typeof importMappingSchema>;
