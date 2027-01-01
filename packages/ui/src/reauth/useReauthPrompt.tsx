import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
import type { ReauthValues } from './ReauthModal';

// 弹窗（antd Form / Input / Modal）在第一次 prompt 时才加载，不进页面首屏 JS
const ReauthModal = lazy(() => import('./ReauthModal').then((m) => ({ default: m.ReauthModal })));

export interface ReauthPromptOptions {
  title?: ReactNode;
  hint?: ReactNode;
  /**
   * 带凭证执行真正的操作。提交时会 await；抛错则弹窗保持打开并显示错误
   * （Error.message，必须已由调用方本地化）；成功则弹窗关闭，prompt 以凭证 resolve。
   * 不传时，提交即关闭并返回凭证，由调用方自行执行操作。
   */
  run?: (v: ReauthValues) => Promise<void>;
}

/**
 * 命令式重新验证：prompt() 弹出弹窗，提交（及 run 成功）后返回凭证，用户取消返回 null。
 * 把 modal 放进组件树即可。同一时刻只处理一个请求：已有弹窗时新的 prompt 直接返回 null；
 * 组件卸载时尚未结算的 prompt 以 null 结算（不泄漏挂起的 Promise）。
 */
export function useReauthPrompt(needOtp: boolean): {
  prompt: (opts?: ReauthPromptOptions) => Promise<ReauthValues | null>; modal: ReactElement;
} {
  const [opts, setOpts] = useState<ReauthPromptOptions>({});
  const [open, setOpen] = useState(false);
  // 首次打开后保持挂载（保留关闭动画）
  const [mounted, setMounted] = useState(false);
  if (open && !mounted) setMounted(true);
  const settle = useRef<((v: ReauthValues | null) => void) | null>(null);
  const optsRef = useRef(opts);
  optsRef.current = opts;

  const finish = useCallback((v: ReauthValues | null): void => {
    setOpen(false);
    const s = settle.current;
    settle.current = null;
    s?.(v);
  }, []);

  // 卸载：结算挂起的 prompt 并复位
  useEffect(() => () => {
    const s = settle.current;
    settle.current = null;
    s?.(null);
  }, []);

  const prompt = useCallback((o: ReauthPromptOptions = {}): Promise<ReauthValues | null> => {
    if (settle.current) return Promise.resolve(null);
    setOpts(o);
    setOpen(true);
    return new Promise<ReauthValues | null>((resolve) => { settle.current = resolve; });
  }, []);

  const modal = mounted ? (
    <Suspense fallback={null}>
      <ReauthModal open={open} needOtp={needOtp} title={opts.title} hint={opts.hint}
        onSubmit={async (v) => { await optsRef.current.run?.(v); finish(v); }}
        onCancel={() => finish(null)} />
    </Suspense>
  ) : <></>;
  return { prompt, modal };
}
