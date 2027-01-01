/**
 * 组织 logo 的输入归一（登录 claims 与事件共用）：
 * - 字段缺失 / 类型不符 → undefined：不改动已存值（旧版 Gate、非 Gate IdP、未带 logo 的事件）
 * - null 或空串 → null：无 logo / 已清除，端口须清除旧值
 * - 非空字符串 → 当前 logo 的绝对地址
 */
export function orgLogoInput(org: object): string | null | undefined {
  if (!('logo' in org)) return undefined;
  const v = (org as { logo?: unknown }).logo;
  if (v === null || v === '') return null;
  return typeof v === 'string' ? v : undefined;
}

/** 组装 upsertOrg 的 logo 部分：undefined 时不带该字段（端口按"缺失=不改"处理） */
export function logoField(org: object): { logo?: string | null } {
  const logo = orgLogoInput(org);
  return logo === undefined ? {} : { logo };
}
