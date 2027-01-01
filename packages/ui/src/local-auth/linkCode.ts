import { useEffect, useState } from 'react';

const cleanUrl = (): string => window.location.pathname + window.location.search;

/** 取出地址栏 #code= 里的一次性码，并立刻把它从地址栏去掉；没有则返回 null */
function takeCode(): string | null {
  const code = new URLSearchParams(window.location.hash.slice(1)).get('code');
  if (!code) return null;
  // 这时 Next 的路由可能还没就绪，先保留它的历史状态、只换网址，让码立刻消失
  window.history.replaceState(window.history.state, '', cleanUrl());
  // Next 自己也记着带码的网址，之后刷新路由时会写回地址栏；等它就绪后再同步一次（state 传 null 它才会处理）
  setTimeout(() => window.history.replaceState(null, '', cleanUrl()), 0);
  return code;
}

/**
 * 链接里的一次性码：只从 # 之后读取，只留在内存里。undefined = 还没读（服务端与首帧），null = 没有。
 * 在同一标签页打开另一个链接只触发 hashchange，也要读取。
 */
export function useLinkCode(): string | null | undefined {
  const [code, setCode] = useState<string | null>();
  useEffect(() => {
    const read = (): void => {
      const found = takeCode();
      setCode((prev) => found ?? prev ?? null);
    };
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);
  return code;
}
