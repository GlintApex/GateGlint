/**
 * 一次性邮箱拦截。
 * 独立入口 `@glintapex/contracts/disposable`：名单约 2MB，避免主入口（含浏览器端使用方）被拖大。
 * 匹配规则：取邮箱域名，逐级父域匹配（a.b.mailinator.com → b.mailinator.com → mailinator.com）。
 * 公共邮箱（gmail 等，见 publicEmail.ts）永远不判为一次性，防止上游名单误收。
 */
import upstream from './disposable/domains.json' with { type: 'json' };
import extraList from './disposable/extra.json' with { type: 'json' };
import { emailDomain, isPublicEmailDomain } from './publicEmail.js';

const BUILTIN: ReadonlySet<string> = new Set<string>([...(upstream as string[]), ...(extraList as string[])]);

/** 内置名单大小（上游快照 + 追加名单，去重后） */
export const DISPOSABLE_DOMAIN_COUNT = BUILTIN.size;

const normalize = (d: string) => d.trim().toLowerCase().replace(/\.$/, '');

/** 构造判定函数；`extra` 为部署方追加名单（如 Gate 的 GATE_DISPOSABLE_DOMAINS_EXTRA） */
export function createDisposableChecker(extra: readonly string[] = []): (email: string) => boolean {
  const more = new Set(extra.map(normalize).filter(Boolean));
  return (email: string) => {
    const domain = emailDomain(email);
    if (!domain || isPublicEmailDomain(domain)) return false;
    const labels = domain.split('.');
    for (let i = 0; i < labels.length - 1; i++) {
      const d = labels.slice(i).join('.');
      if (BUILTIN.has(d) || more.has(d)) return true;
    }
    return false;
  };
}

/** 非法邮箱（无 @、无域名）返回 false，交给调用方的格式校验拦截 */
export function isDisposableEmail(email: string, extra: readonly string[] = []): boolean {
  return createDisposableChecker(extra)(email);
}

export { emailDomain, isPublicEmailDomain, PUBLIC_EMAIL_DOMAINS } from './publicEmail.js';
