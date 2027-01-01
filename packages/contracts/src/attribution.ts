import { z } from 'zod';

/* ---------------- 注册来源透传（glint_attr，0.10.0） ----------------
 * 落地页把访客的营销来源编码为 base64url(JSON) 放在授权请求参数 `glint_attr` 上；
 * SDK 只做长度与字符集检查后原样透传，Gate 解码、按白名单清洗后存到自助注册的组织上，
 * 并随 service 事件（org.created / signup.progress）下发。
 * 原则：不合格的值直接丢弃、不拒绝请求（归因参数不能挡住注册）；不含任何个人信息。 */

/** 授权参数 glint_attr 的最大长度（字符） */
export const GLINT_ATTR_MAX_LEN = 1500;
/** 单个取值：与落地页 attribution.js 的 SAFE 一致 */
const SAFE = /^[A-Za-z0-9._~-]{1,100}$/;
/** 广告点击 ID 的单个取值：字符集同 SAFE，长度放宽到 512（新版 fbclid 常超过 100） */
const CLICK_SAFE = /^[A-Za-z0-9._~-]{1,512}$/;
/** 点击 ID 单个取值的最大长度 */
export const ATTRIBUTION_CLICK_MAX_LEN = 512;
/** 页面只取路径（不含查询串与片段） */
const PAGE = /^\/[A-Za-z0-9._~/-]{0,99}$/;
/** 访客随机 ID（落地页生成：128 位随机数的 base62，22 位；放宽到 16–32 位） */
const AID = /^[A-Za-z0-9]{16,32}$/;

export const ATTRIBUTION_TOUCH_KEYS = ['ref', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'] as const;
/** 广告点击 ID：Google（gclid / gbraid / wbraid）、Meta（fbclid）、Microsoft（msclkid）、LinkedIn（li_fat_id）、Reddit（rdt_cid）；
 * 只有 consent.ads='granted' 时才保留 */
export const ATTRIBUTION_CLICK_KEYS = ['gclid', 'gbraid', 'wbraid', 'fbclid', 'msclkid', 'li_fat_id', 'rdt_cid'] as const;
export const ADS_CONSENT_VALUES = ['granted', 'denied', 'unset'] as const;

const safe = z.string().regex(SAFE);
const touchSchema = z.object({
  /** 触点时间（epoch 毫秒） */
  ts: z.number().int().positive().max(1e13).optional(),
  page: z.string().regex(PAGE).optional(),
  ...Object.fromEntries(ATTRIBUTION_TOUCH_KEYS.map((k) => [k, safe.optional()])) as Record<(typeof ATTRIBUTION_TOUCH_KEYS)[number], z.ZodOptional<z.ZodString>>,
});
const clickSafe = z.string().regex(CLICK_SAFE);
const clickSchema = z.object(Object.fromEntries(ATTRIBUTION_CLICK_KEYS.map((k) => [k, clickSafe.optional()])) as Record<(typeof ATTRIBUTION_CLICK_KEYS)[number], z.ZodOptional<z.ZodString>>);

export const signupAttributionSchema = z.object({
  v: z.literal(1),
  aid: z.string().regex(AID).optional(),
  /** 本标签页第一次看到的非空来源（不覆盖） */
  first: touchSchema.optional(),
  /** 最近一次带参数的落地 */
  last: touchSchema.optional(),
  /** 广告点击 ID：只有 consent.ads='granted' 时才会保留（Gate 清洗时强制） */
  click: clickSchema.optional(),
  consent: z.object({ ads: z.enum(ADS_CONSENT_VALUES) }).optional(),
});
export type SignupAttribution = z.infer<typeof signupAttributionSchema>;
export type AttributionTouch = z.infer<typeof touchSchema>;

/** SDK 侧的轻量检查：长度与 base64url 字符集（不解码） */
export function isGlintAttrParam(v: unknown): v is string {
  return typeof v === 'string' && v.length > 0 && v.length <= GLINT_ATTR_MAX_LEN && /^[A-Za-z0-9_-]+$/.test(v);
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function cleanTouch(raw: unknown): AttributionTouch | undefined {
  if (!isObj(raw)) return undefined;
  const out: Record<string, unknown> = {};
  if (typeof raw.ts === 'number' && Number.isInteger(raw.ts) && raw.ts > 0 && raw.ts <= 1e13) out.ts = raw.ts;
  if (typeof raw.page === 'string' && PAGE.test(raw.page)) out.page = raw.page;
  for (const k of ATTRIBUTION_TOUCH_KEYS) if (typeof raw[k] === 'string' && SAFE.test(raw[k] as string)) out[k] = raw[k];
  return Object.keys(out).length ? (out as AttributionTouch) : undefined;
}

/**
 * 清洗任意输入为合法的 SignupAttribution：只保留白名单键与合规取值，其余丢弃；
 * 没有同意（consent.ads !== 'granted'）时丢弃点击 ID；什么都不剩（无 aid / first / last / 已同意的 click）时返回 null。
 */
export function sanitizeSignupAttribution(raw: unknown): SignupAttribution | null {
  if (!isObj(raw) || raw.v !== 1) return null;
  const out: SignupAttribution = { v: 1 };
  if (typeof raw.aid === 'string' && AID.test(raw.aid)) out.aid = raw.aid;
  const first = cleanTouch(raw.first);
  const last = cleanTouch(raw.last);
  if (first) out.first = first;
  if (last) out.last = last;
  const ads = isObj(raw.consent) && (ADS_CONSENT_VALUES as readonly unknown[]).includes(raw.consent.ads) ? (raw.consent.ads as (typeof ADS_CONSENT_VALUES)[number]) : undefined;
  if (ads) out.consent = { ads };
  if (ads === 'granted' && isObj(raw.click)) {
    const click: Record<string, string> = {};
    for (const k of ATTRIBUTION_CLICK_KEYS) if (typeof raw.click[k] === 'string' && CLICK_SAFE.test(raw.click[k] as string)) click[k] = raw.click[k] as string;
    if (Object.keys(click).length) out.click = click;
  }
  return out.aid || out.first || out.last || out.click ? out : null;
}

/** 解码授权参数 glint_attr（base64url(JSON)）并清洗；任何异常都返回 null */
export function decodeGlintAttr(param: unknown): SignupAttribution | null {
  if (!isGlintAttrParam(param)) return null;
  try {
    const b64 = param.replace(/-/g, '+').replace(/_/g, '/');
    return sanitizeSignupAttribution(JSON.parse(atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4))));
  } catch {
    return null;
  }
}

/** 去掉点击 ID（signup.progress 只带 utm / ref，不带点击 ID） */
export function withoutClickIds(a: SignupAttribution | null): SignupAttribution | null {
  if (!a) return null;
  const { click: _click, ...rest } = a;
  return rest;
}
