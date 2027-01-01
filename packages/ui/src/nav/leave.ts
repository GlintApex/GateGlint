import { currentNavOverlay, guardState, needsLeaveConfirm, setNavOverlay } from './guard';

// 未保存守卫的登记与确认流程（useUnsavedChangesGuard 静态引用；AppShell 只在有守卫时才按需加载）

/** 登记一个有未保存更改的守卫（message 用于没有外壳宿主时的 window.confirm）；返回注销函数 */
export function addLeaveGuard(message: string): () => void {
  guardState.n++;
  guardState.msg = message;
  guardState.at = 0;
  return () => { guardState.n--; };
}

/** 刚确认过离开（1 秒内）：随后的 beforeunload（如确认后跳到整页链接）不再二次提示 */
export const leaveJustConfirmed = (): boolean => Date.now() - guardState.at < 1000;

/**
 * 有未保存更改时请求确认：外壳内弹出确认框，外壳外退回 window.confirm；无守卫时直接通过。
 * 同时只有一个确认框：重复请求时先前的请求按"取消"处理。
 */
export function confirmLeave(): Promise<boolean> {
  if (!needsLeaveConfirm()) return Promise.resolve(true);
  const done = (ok: boolean): boolean => { if (ok) guardState.at = Date.now(); return ok; };
  if (!guardState.hosts) return Promise.resolve(done(window.confirm(guardState.msg)));
  const prev = currentNavOverlay();
  if (prev?.kind === 'leave') prev.resolve(false);
  return new Promise((resolve) => setNavOverlay({ kind: 'leave', resolve: (ok) => { setNavOverlay(null); resolve(done(ok)); } }));
}
