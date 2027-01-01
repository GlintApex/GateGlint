import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { Button, Input, Typography, theme } from 'antd';
import { ArrowDownToLine, Copy } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { logPalette, space } from '../theme/tokens';
import { stripAnsi } from './logText';

export interface LogLine { seq?: number; ts?: string; text: string; level?: 'info' | 'warn' | 'error' }
export interface LogViewerProps {
  lines: LogLine[];
  height?: number | string;
  /** 在底部时随新行自动滚动；用户上翻后暂停，显示"跳到最新" */
  follow?: boolean;
  /** 最多渲染的行数（取最后 N 行） */
  maxLines?: number;
  title?: ReactNode;
  toolbarExtra?: ReactNode;
}

const NEAR_BOTTOM = 24;
// 日志区固定深色，颜色来自 theme/tokens.ts 的 logPalette
const LOG_BG = logPalette.bg;
const LEVEL_COLOR = { info: logPalette.info, warn: logPalette.warn, error: logPalette.error } as const;

function highlight(text: string, q: string): ReactNode {
  if (!q) return text;
  const out: ReactNode[] = [];
  const lower = text.toLowerCase();
  let i = 0;
  for (let j = lower.indexOf(q, i); j >= 0; j = lower.indexOf(q, i)) {
    out.push(text.slice(i, j), <mark key={j}>{text.slice(j, j + q.length)}</mark>);
    i = j + q.length;
  }
  out.push(text.slice(i));
  return out;
}

/** 日志查看：去 ANSI、截断到最后 maxLines 行、筛选高亮、复制、跟随滚动。文本一律作为 React 文本节点渲染。 */
export function LogViewer({ lines, height = 360, follow = true, maxLines = 5000, title, toolbarExtra }: LogViewerProps): ReactElement {
  const t = useTranslations('glint.data');
  const { token } = theme.useToken();
  const box = useRef<HTMLDivElement>(null);
  const [q, setQ] = useState('');
  const [pinned, setPinned] = useState(true);
  const [copied, setCopied] = useState(false);

  const truncated = lines.length > maxLines;
  const tail = useMemo(() => (truncated ? lines.slice(-maxLines) : lines).map((l) => ({ ...l, text: stripAnsi(l.text) })), [lines, maxLines, truncated]);
  const needle = q.trim().toLowerCase();
  const visible = useMemo(() => (needle ? tail.filter((l) => l.text.toLowerCase().includes(needle)) : tail), [tail, needle]);

  const toBottom = (): void => { const el = box.current; if (el) el.scrollTop = el.scrollHeight; };
  // 依赖 visible 引用而非长度：达到 maxLines 后长度恒定，但新行仍要触发滚动
  useLayoutEffect(() => { if (follow && pinned) toBottom(); }, [visible, follow, pinned]);
  useEffect(() => { if (!copied) return; const h = setTimeout(() => setCopied(false), 1500); return () => clearTimeout(h); }, [copied]);

  const onScroll = (): void => {
    const el = box.current;
    if (el) setPinned(el.scrollHeight - el.scrollTop - el.clientHeight <= NEAR_BOTTOM);
  };
  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard?.writeText(visible.map((l) => (l.ts ? `${l.ts} ${l.text}` : l.text)).join('\n'));
      setCopied(true);
    } catch {
      // 剪贴板被拒绝时静默：不显示"已复制"
    }
  };

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: space[2], marginBlockEnd: space[2], flexWrap: 'wrap' }}>
        {title && <Typography.Text strong>{title}</Typography.Text>}
        <Input.Search size="small" allowClear placeholder={t('logFilter')} aria-label={t('logFilter')} role="searchbox"
          value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 240 }} />
        <span style={{ flex: 1 }} />
        {toolbarExtra}
        {follow && !pinned && (
          <Button size="small" icon={<ArrowDownToLine size={14} />} onClick={() => { setPinned(true); toBottom(); }}>{t('logJumpLatest')}</Button>
        )}
        <Button size="small" icon={<Copy size={14} />} aria-label={t('logCopy')} onClick={() => void copy()}>{copied ? t('logCopied') : null}</Button>
      </div>
      {truncated && <Typography.Text type="secondary" style={{ fontSize: token.fontSizeSM }}>{t('logTruncated', { count: maxLines })}</Typography.Text>}
      <div
        ref={box} role="log" aria-live="off" aria-label={typeof title === 'string' ? title : t('log')} tabIndex={0} onScroll={onScroll}
        style={{
          height, overflow: 'auto', background: LOG_BG, color: LEVEL_COLOR.info, borderRadius: token.borderRadius,
          padding: `${space[2]}px ${space[3]}px`, fontFamily: token.fontFamilyCode, fontSize: 12, lineHeight: 1.6,
          whiteSpace: 'pre-wrap', wordBreak: 'break-all',
        }}
      >
        {visible.length === 0
          ? <span style={{ color: logPalette.timestamp }}>{lines.length === 0 ? t('logEmpty') : t('logNoMatch')}</span>
          : visible.map((l, i) => (
            <div key={l.seq ?? i} data-log-line="" data-level={l.level ?? 'info'} style={{ color: LEVEL_COLOR[l.level ?? 'info'] }}>
              {l.ts && <span style={{ color: logPalette.timestamp, marginInlineEnd: space[2] }}>{l.ts}</span>}
              {highlight(l.text, needle)}
            </div>
          ))}
      </div>
    </div>
  );
}
