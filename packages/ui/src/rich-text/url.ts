// URL 判定（编辑器与净化器共用）：去掉浏览器解析时会忽略的控制字符与空白，防止 "java\tscript:" 之类绕过
// eslint-disable-next-line no-control-regex
const IGNORED = /[\u0000- \u007f-\u009f]/g;
const WEB_URL = /^https?:/i;
const SAFE_URL = /^(?:https?:|mailto:|tel:)/i;
// 无协议（相对路径、锚点、查询）：首个 ':' 之前出现 / ? # 即视为相对
const RELATIVE_URL = /^(?:[^:]*[/?#]|[^:]*$)/;

export const normalizeUrl = (raw: string): string => raw.replace(IGNORED, '');
export const isWebUrl = (raw: string): boolean => WEB_URL.test(normalizeUrl(raw));
/** 允许 http(s)、mailto、tel 与相对路径 */
export const isSafeUrl = (raw: string): boolean => {
  const v = normalizeUrl(raw);
  return SAFE_URL.test(v) || RELATIVE_URL.test(v);
};
/** 图片来源：仅 http(s) 或相对路径（data:、mailto: 等不可） */
export const isSafeImageUrl = (raw: string): boolean => {
  const v = normalizeUrl(raw);
  return v.length > 0 && (WEB_URL.test(v) || (RELATIVE_URL.test(v) && !/^[a-z][a-z0-9+.-]*:/i.test(v)));
};
