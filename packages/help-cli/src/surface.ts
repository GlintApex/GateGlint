// UI 面：路由 + 应用的源语言界面文案 + 角色。手册描述的就是这些东西；它们变了，手册可能要跟着改。
// bump 时把当前 UI 面写进 ui-surface.snapshot.json、hash 写进 manifest；check 发现不一致就列出明细
// （PR 里只警告，check --release 时阻断）。
import { audienceKeys } from './config.js';
import { canonicalJson, shortHash } from './hash.js';
import type { Project } from './project.js';

export interface UiSurface { routes: string[]; messages: Record<string, string>; roles: string[] }

export function computeSurface(p: Project): UiSurface {
  const c = p.cfg.config;
  return {
    routes: p.routes ?? [],
    messages: p.appMessages ?? {},
    roles: [...new Set([...audienceKeys(c), ...Object.keys(c.roles ?? {})])].sort(),
  };
}

/** 没配 messages / routesDir / audience / roles 时 UI 面为空：hash 为 ''（不参与检查） */
export function surfaceHash(s: UiSurface): string {
  if (!s.routes.length && !Object.keys(s.messages).length && !s.roles.length) return '';
  return shortHash(canonicalJson(s), 12);
}

/** 相对快照的变化明细（每条一行：+ 新增、- 删除、~ 文案改了） */
export function diffSurface(prev: UiSurface | null, cur: UiSurface): string[] {
  if (!prev) return ['（没有快照：首次运行 glint-help bump 记录当前 UI 面）'];
  const out: string[] = [];
  const setDiff = (label: string, a: string[], b: string[]): void => {
    const A = new Set(a);
    const B = new Set(b);
    for (const x of b) if (!A.has(x)) out.push(`+ ${label} ${x}`);
    for (const x of a) if (!B.has(x)) out.push(`- ${label} ${x}`);
  };
  setDiff('路由', prev.routes, cur.routes);
  setDiff('角色', prev.roles, cur.roles);
  setDiff('文案', Object.keys(prev.messages), Object.keys(cur.messages));
  for (const [k, v] of Object.entries(cur.messages)) if (k in prev.messages && prev.messages[k] !== v) out.push(`~ 文案 ${k}：「${prev.messages[k]}」→「${v}」`);
  return out;
}
