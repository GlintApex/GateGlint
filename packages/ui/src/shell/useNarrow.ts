import { useEffect, useState } from 'react';
import { shellSize } from '../theme/tokens';

/** 窄屏（< 768px）判断：SSR 与首帧按桌面处理，挂载后再读 matchMedia，避免水合分叉 */
export function useNarrow(): boolean {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(`(max-width: ${shellSize.narrowBreakpoint - 1}px)`);
    setNarrow(mq.matches);
    const onChange = (e: MediaQueryListEvent): void => setNarrow(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return narrow;
}
