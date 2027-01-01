import { lazy, Suspense, useState, type ComponentProps, type ReactElement } from 'react';

// 对话框（antd Modal / Descriptions）按需加载：首次 open 时才下载，不进首屏 JS（外壳页有体积预算）
const Dialog = lazy(() => import('./AboutDialog').then((m) => ({ default: m.AboutDialog })));

/** 首次打开后保持挂载（关闭动画由 Modal 自己处理）；内部使用，不对外导出 */
export function LazyAboutDialog(p: ComponentProps<typeof Dialog>): ReactElement {
  const [mounted, setMounted] = useState(false);
  if (p.open && !mounted) setMounted(true);
  return mounted ? <Suspense fallback={null}><Dialog {...p} /></Suspense> : <></>;
}
