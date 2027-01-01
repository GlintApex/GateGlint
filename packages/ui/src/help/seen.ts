import { useCallback, useEffect, useState } from 'react';
import { useHelp } from './context';
import { compareVersions, isUnseen } from './version';

/** 同页内「已读版本变了」的通知（ChangelogPage 标记已读后，顶栏与用户菜单的小红点立即消失） */
const EVENT = 'glint:changelog-seen';
const notify = (): void => { try { window.dispatchEvent(new Event(EVENT)); } catch { /* 没有 window */ } };

/**
 * 是否有没读过的版本更新说明（小红点）。挂载前一律 false（避免服务端渲染与水合不一致）；
 * 没有 HelpProvider / latestVersion 时为 false。
 */
export function useChangelogUnseen(): boolean {
  const h = useHelp();
  const latest = h?.latest?.version ?? null;
  const store = h?.seenStore;
  const [unseen, setUnseen] = useState(false);
  useEffect(() => {
    if (!store || !latest) { setUnseen(false); return; }
    let alive = true;
    const sync = (): void => {
      Promise.resolve().then(() => store.get()).then(
        (seen) => { if (alive) setUnseen(isUnseen(latest, seen)); },
        () => { if (alive) setUnseen(isUnseen(latest, null)); },
      );
    };
    sync();
    window.addEventListener(EVENT, sync);
    const off = store.subscribe?.(sync);
    return () => { alive = false; window.removeEventListener(EVENT, sync); off?.(); };
  }, [store, latest]);
  return unseen;
}

/** 把某个版本记为已读（只会往新的方向记）；ChangelogPage 打开时自动调用 */
export function useMarkChangelogSeen(): (version: string | null | undefined) => void {
  const store = useHelp()?.seenStore;
  return useCallback((version) => {
    if (!store || !version) return;
    void Promise.resolve().then(() => store.get()).catch(() => null).then(async (seen) => {
      if (seen && compareVersions(seen, version) >= 0) return;
      try { await store.set(version); } finally { notify(); }
    });
  }, [store]);
}
