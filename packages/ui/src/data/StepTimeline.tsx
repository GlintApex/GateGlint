import { type ReactElement, type ReactNode } from 'react';
import { Typography, theme } from 'antd';
import { Circle, CircleCheck, CircleMinus, CirclePause, CircleSlash, CircleX, LoaderCircle, type LucideIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { space } from '../theme/tokens';

export type StepStatus = 'pending' | 'running' | 'succeeded' | 'failed' | 'deferred' | 'skipped' | 'canceled';
export interface StepItem {
  key: string;
  title: ReactNode;
  description?: ReactNode;
  status: StepStatus;
  duration?: ReactNode;
  summary?: ReactNode;
  /** 连续相同的 group 归为一组，组首显示标题 */
  group?: string;
  /** 行内操作（放在选择按钮之外，互不干扰） */
  actions?: ReactNode;
}
export interface StepTimelineProps { steps: StepItem[]; selectedKey?: string; onSelect?: (key: string) => void; label?: string }

const ICON: Record<StepStatus, LucideIcon> = {
  pending: Circle, running: LoaderCircle, succeeded: CircleCheck, failed: CircleX, deferred: CirclePause, skipped: CircleMinus, canceled: CircleSlash,
};

// 旋转图标所需 keyframes；同名重复声明没有副作用，避免新增 CSS 文件
const SPIN_CSS = '@keyframes glint-spin{to{transform:rotate(360deg)}}'
  // 尊重“减少动效”偏好：停止旋转
  + '@media (prefers-reduced-motion: reduce){.glint-step-spin{animation:none !important}}';

/** 步骤时间线：状态图标 + 可读状态文本 + 耗时 / 摘要；可选中（onSelect）；按 group 分组 */
export function StepTimeline({ steps, selectedKey, onSelect, label }: StepTimelineProps): ReactElement {
  const t = useTranslations('glint.data');
  const { token } = theme.useToken();
  const color: Record<StepStatus, string> = {
    pending: token.colorTextQuaternary, running: token.colorPrimary, succeeded: token.colorSuccess, failed: token.colorError,
    deferred: token.colorWarning, skipped: token.colorTextQuaternary, canceled: token.colorTextTertiary,
  };
  // 状态文字用文本级 token（对比度 >= 4.5:1）；图标是装饰性图形，继续用填充色
  const textColor: Record<StepStatus, string> = {
    pending: token.colorTextSecondary, running: token.colorLink, succeeded: token.colorSuccessText, failed: token.colorErrorText,
    deferred: token.colorWarningText, skipped: token.colorTextSecondary, canceled: token.colorTextSecondary,
  };

  return (
    <>
      <style>{`${SPIN_CSS}.glint-step-select:focus-visible{outline:2px solid ${token.colorPrimary};outline-offset:2px;border-radius:${token.borderRadius}px}`}</style>
      <ol aria-label={label ?? t('steps')} style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {steps.map((s, i) => {
          const Icon = ICON[s.status];
          const newGroup = s.group && s.group !== steps[i - 1]?.group;
          const selected = s.key === selectedKey;
          const body = (
            <span style={{ display: 'flex', gap: space[2], alignItems: 'flex-start', minWidth: 0, flex: 1, textAlign: 'start' }}>
              <Icon className={s.status === 'running' ? 'glint-step-spin' : undefined} size={18} color={color[s.status]} aria-hidden style={{ flexShrink: 0, marginTop: 2, animation: s.status === 'running' ? 'glint-spin 1s linear infinite' : undefined }} />
              <span style={{ minWidth: 0 }}>
                <span style={{ fontWeight: 600 }}>{s.title}</span>
                {s.description && <Typography.Text type="secondary" style={{ marginInlineStart: space[2], fontSize: token.fontSizeSM }}>{s.description}</Typography.Text>}
                <span style={{ display: 'block', fontSize: token.fontSizeSM, color: token.colorTextSecondary }}>
                  <span style={{ color: textColor[s.status] }}>{t(`stepStatus.${s.status}`)}</span>
                  {s.duration && <> · <span style={{ fontVariantNumeric: 'tabular-nums' }}>{s.duration}</span></>}
                </span>
                {s.summary && <span style={{ display: 'block', fontSize: token.fontSizeSM }}>{s.summary}</span>}
              </span>
            </span>
          );
          return (
            // 分组标题放在该组首个步骤的 <li> 内（列表只能直接包含 <li>），每步仍恰好一个 <li>
            <li key={s.key} style={newGroup && i ? { marginBlockStart: space[2], paddingBlockStart: space[2], borderBlockStart: `1px dashed ${token.colorBorderSecondary}` } : undefined}>
              {newGroup && (
                <Typography.Title level={5} style={{ margin: `0 0 ${space[1]}px`, fontSize: token.fontSizeSM, color: token.colorTextSecondary }}>{s.group}</Typography.Title>
              )}
              <div style={{
                display: 'flex', alignItems: 'flex-start', gap: space[2], padding: `${space[2]}px ${space[2]}px`, borderRadius: token.borderRadius,
                background: selected ? token.controlItemBgActive : undefined,
              }}>
                {onSelect ? (
                  <button type="button" className="glint-step-select" aria-current={selected ? 'step' : undefined} onClick={() => onSelect(s.key)}
                    style={{ appearance: 'none', background: 'none', border: 0, padding: 0, margin: 0, font: 'inherit', color: 'inherit', textAlign: 'inherit', cursor: 'pointer', display: 'flex', flex: 1, minWidth: 0 }}>{body}</button>
                ) : body}
                {s.actions && <span style={{ flexShrink: 0 }}>{s.actions}</span>}
              </div>
            </li>
          );
        })}
      </ol>
    </>
  );
}
