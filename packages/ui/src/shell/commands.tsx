import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactElement, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

export interface Command {
  id: string;
  label: string;
  group?: string;
  icon?: LucideIcon;
  keywords?: string[];
  /** 快捷键提示（如 'g m'，按空格分为多个按键），面板中显示在右侧 */
  shortcut?: string;
  run: () => void;
}

/** ⌘K 资源搜索结果的一项：href 为应用内路径（经 AppShell 的 onNavigate 导航） */
export interface ResourceSearchItem { id: string; label: string; href: string; icon?: LucideIcon }
/** 一组资源搜索结果（group 为已翻译的分组名，如"成员"） */
export interface ResourceSearchGroup { group: string; items: ResourceSearchItem[] }
/** 资源搜索：signal 在查询变化 / 面板关闭时中止，请求应把它传给 fetch */
export type ResourceSearch = (query: string, signal: AbortSignal) => Promise<ResourceSearchGroup[]>;

interface CommandContextValue {
  /** 当前已注册的全部命令（按注册方挂载先后排序，同 id 后者覆盖） */
  commands: Command[];
  open: boolean;
  setOpen: (open: boolean) => void;
  /** 把焦点还给打开面板之前的元素；命令已把焦点移到别处时不抢回 */
  restoreFocus: () => void;
  /** 注册 / 原位更新某注册方的命令（seq 为其挂载时取得的单调序号） */
  register: (owner: symbol, seq: number, cmds: Command[]) => void;
  /** 注册方卸载时注销 */
  unregister: (owner: symbol) => void;
}

const noop = (): void => {};
/** 外壳之外使用时为空实现：注册无效、面板无法打开，不报错 */
const Ctx = createContext<CommandContextValue>({ commands: [], open: false, setOpen: () => {}, restoreFocus: () => {}, register: noop, unregister: noop });

export const useCommandPalette = (): { open: boolean; setOpen: (open: boolean) => void; restoreFocus: () => void } => {
  const { open, setOpen, restoreFocus } = useContext(Ctx);
  return { open, setOpen, restoreFocus };
};

/** 面板读取命令列表用 */
export const useCommands = (): Command[] => useContext(Ctx).commands;

/** 命令注册表 + 面板开关；AppShell 内部已包含，独立使用（如测试、自建外壳）时需手动包裹 */
export function CommandProvider({ children }: { children: ReactNode }): ReactElement {
  // owner -> { 挂载序号, 命令 }；展示顺序按序号排，与 deps 变化 / 重新注册无关
  const [registry, setRegistry] = useState<ReadonlyMap<symbol, { seq: number; cmds: Command[] }>>(() => new Map());
  const [open, setOpenState] = useState(false);
  const openRef = useRef(false);
  const prevFocus = useRef<HTMLElement | null>(null);

  // 打开的瞬间记录焦点（此时面板尚未挂载，不会被面板自身的自动聚焦干扰）
  const setOpen = useCallback((next: boolean) => {
    if (next && !openRef.current) {
      const el = document.activeElement;
      prevFocus.current = el instanceof HTMLElement && el !== document.body ? el : null;
    }
    openRef.current = next;
    setOpenState(next);
  }, []);

  // 延后一拍还原：命令（如跳转、聚焦某输入）可能随后才移动焦点。
  // 焦点已在面板之外的别处（不是 body、也不在面板内）说明命令主动移走了焦点，此时不抢回。
  const restoreFocus = useCallback(() => {
    const el = prevFocus.current;
    prevFocus.current = null;
    if (!el) return;
    setTimeout(() => {
      const cur = document.activeElement;
      const moved = cur instanceof HTMLElement && cur !== document.body && cur !== el && !cur.closest('.glint-palette');
      if (!moved && el.isConnected) el.focus();
    }, 0);
  }, []);

  const register = useCallback((owner: symbol, seq: number, cmds: Command[]) => {
    setRegistry((prev) => new Map(prev).set(owner, { seq, cmds }));
  }, []);

  const unregister = useCallback((owner: symbol) => {
    setRegistry((prev) => {
      if (!prev.has(owner)) return prev;
      const next = new Map(prev);
      next.delete(owner);
      return next;
    });
  }, []);

  const commands = useMemo(() => {
    const byId = new Map<string, Command>();
    for (const { cmds } of [...registry.values()].sort((x, y) => x.seq - y.seq)) for (const c of cmds) byId.set(c.id, c);
    return [...byId.values()];
  }, [registry]);

  const value = useMemo(() => ({ commands, open, setOpen, restoreFocus, register, unregister }), [commands, open, setOpen, restoreFocus, register, unregister]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** 注册方序号：模块级单调递增，每个注册方只在挂载时取一次 */
let nextSeq = 0;

/**
 * 注册命令：deps 变化时原位更新（排序位置不变），组件卸载时才注销。
 * cmds 的引用不参与依赖判断（调用方常内联数组），只看 deps。
 */
export function useRegisterCommands(cmds: Command[], deps: unknown[]): void {
  const { register, unregister } = useContext(Ctx);
  const [owner] = useState<symbol>(() => Symbol('glint-commands'));
  const [seq] = useState<number>(() => nextSeq++);
  const latest = useRef(cmds);
  latest.current = cmds;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { register(owner, seq, latest.current); }, [register, owner, seq, ...deps]);
  useEffect(() => () => unregister(owner), [unregister, owner]);
}

/** 不区分大小写的子串匹配：label 与 keywords 任一命中即可；空查询匹配全部 */
export function matchCommand(c: Command, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [c.label, ...(c.keywords ?? [])].some((s) => s.toLowerCase().includes(q));
}
