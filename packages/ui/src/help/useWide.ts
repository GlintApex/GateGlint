import { useEffect, useState } from 'react';

/** 宽屏（≥ 992px）才显示双栏；SSR 与首帧按宽屏处理，挂载后再读 matchMedia，避免水合分叉 */
export function useWide(): boolean {
  const [wide, setWide] = useState(true);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(min-width: 992px)');
    setWide(mq.matches);
    const onChange = (e: MediaQueryListEvent): void => setWide(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return wide;
}
