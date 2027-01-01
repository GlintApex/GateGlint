/**
 * 公共邮箱域名：按邮箱域名判断是否同一家公司时，用来跳过个人邮箱。
 * 只收主流个人邮箱服务；不追求完整，部署方可在各自服务里追加。
 */
export const PUBLIC_EMAIL_DOMAINS: readonly string[] = [
  'gmail.com', 'googlemail.com', 'outlook.com', 'hotmail.com', 'live.com', 'msn.com', 'outlook.jp', 'hotmail.co.uk',
  'yahoo.com', 'yahoo.co.jp', 'yahoo.co.uk', 'ymail.com', 'icloud.com', 'me.com', 'mac.com', 'aol.com',
  'proton.me', 'protonmail.com', 'pm.me', 'tutanota.com', 'tuta.io', 'fastmail.com', 'hey.com', 'zoho.com',
  'gmx.com', 'gmx.de', 'gmx.net', 'web.de', 't-online.de', 'orange.fr', 'free.fr', 'laposte.net', 'libero.it',
  'mail.ru', 'yandex.ru', 'yandex.com', 'naver.com', 'daum.net', 'hanmail.net', 'rediffmail.com',
  'qq.com', 'foxmail.com', '163.com', '126.com', 'yeah.net', '139.com', 'sina.com', 'sina.cn', 'sohu.com', 'aliyun.com',
];
const SET = new Set(PUBLIC_EMAIL_DOMAINS);

/** 取邮箱域名（小写）；非法邮箱返回 null */
export function emailDomain(email: string): string | null {
  const at = email.lastIndexOf('@');
  if (at <= 0 || at === email.length - 1) return null;
  const d = email.slice(at + 1).trim().toLowerCase().replace(/\.$/, '');
  return d.includes('.') ? d : null;
}

/** 参数可为域名或邮箱 */
export function isPublicEmailDomain(domainOrEmail: string): boolean {
  const d = domainOrEmail.includes('@') ? emailDomain(domainOrEmail) : domainOrEmail.trim().toLowerCase();
  return d !== null && SET.has(d);
}
