import { useEffect, useRef } from 'react';
import { restoreReturnScroll } from './useReturnTo';

/**
 * 列表滚动位置兜底恢复：浏览器后退由 Next 内置恢复；但列表数据异步加载时，Next 恢复的那一刻页面还不够高。
 * ready（数据已渲染）首次变为 true 时，若当前正是 useReturnTo(key) 记住的列表网址，恢复记住的滚动位置。每次挂载最多一次。
 */
export function useRestoreScroll(key: string | null | undefined, ready: boolean): void {
  const done = useRef(false);
  useEffect(() => {
    if (!key || !ready || done.current) return;
    done.current = true;
    restoreReturnScroll(key);
  }, [key, ready]);
}
