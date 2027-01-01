import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useAuth } from '@glintapex/auth-web';
// 类型从 auth-web 取（它是 peer 依赖）；contracts 只是本包的 devDependency，不能出现在产物 d.ts 中
import type { GlintMe } from '@glintapex/auth-web';
import { readStorage, writeStorage } from '../storage';

/** 组织：直接取契约类型（logo / role 为可选展示字段，未下发时外壳降级） */
export type GlintOrg = GlintMe['orgs'][number];

interface OrgScopeValue { orgs: GlintOrg[]; current: GlintOrg | null; setCurrent: (id: string) => void }
const Ctx = createContext<OrgScopeValue>({ orgs: [], current: null, setCurrent: () => {} });

export const useOrgScope = (): OrgScopeValue => useContext(Ctx);

/**
 * 当前 Org：来自 GlintMe.orgs（只含已开通本 App 的 Org）。
 * 存储里的 Org 不在列表中（如已被撤销开通）时回退到第一个；me 重新加载后同样重新解析。挂载后才读存储，避免水合分叉。
 */
export function OrgScopeProvider({ children, storageKey = 'glint.currentOrg' }: { children: ReactNode; storageKey?: string }): ReactNode {
  const { me } = useAuth();
  const orgs = useMemo(() => me?.orgs ?? [], [me]);
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => { setSelected(readStorage(storageKey)); }, [storageKey]);

  // 只接受当前列表中的 Org；未知 id（如过期链接带来的）直接忽略，不切换也不写存储
  const setCurrent = useCallback((id: string) => {
    if (!orgs.some((o) => o.id === id)) return;
    setSelected(id);
    writeStorage(storageKey, id);
  }, [orgs, storageKey]);

  const current = orgs.find((o) => o.id === selected) ?? orgs[0] ?? null;
  const value = useMemo(() => ({ orgs, current, setCurrent }), [orgs, current, setCurrent]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
