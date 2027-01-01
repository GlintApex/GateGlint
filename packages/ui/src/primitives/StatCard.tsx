import type { ReactElement, ReactNode } from 'react';
import { Card, Skeleton, theme } from 'antd';
import type { LucideIcon } from 'lucide-react';
import { fontSize } from '../theme/tokens';
import { ArrowDownRight, ArrowRight, ArrowUpRight } from 'lucide-react';

const TREND = { up: ArrowUpRight, down: ArrowDownRight, flat: ArrowRight } as const;

/** 指标卡：标签、数值、涨跌与图标；loading 时显示骨架屏 */
export function StatCard({ label, value, delta, icon: Icon, loading, invert }: {
  label: ReactNode; value: ReactNode; delta?: { value: string; trend: 'up' | 'down' | 'flat' }; icon?: LucideIcon; loading?: boolean;
  /** 反向语义：数值上升是坏事（如错误率），涨用错误色、跌用成功色 */
  invert?: boolean;
}): ReactElement {
  const { token } = theme.useToken();
  const TrendIcon = delta ? TREND[delta.trend] : null;
  const good = invert ? 'down' : 'up';
  const trendColor = !delta || delta.trend === 'flat' ? token.colorTextSecondary : delta.trend === good ? token.colorSuccessText : token.colorErrorText;
  return (
    <Card>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ color: token.colorTextSecondary, fontSize: fontSize.body }}>{label}</div>
          {loading ? <Skeleton active title={{ width: 96 }} paragraph={false} style={{ marginTop: 8 }} /> : (
            <>
              {/* 等宽数字：同列 / 同排的指标卡数值上下对齐，刷新时不跳动 */}
              <div style={{ fontSize: fontSize.h1, fontWeight: 600, marginTop: 4, color: token.colorText, fontVariantNumeric: 'tabular-nums' }}>{value}</div>
              {delta && TrendIcon && (
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 2, fontSize: fontSize.small, color: trendColor, marginTop: 4, fontVariantNumeric: 'tabular-nums' }}>
                  <TrendIcon size={14} aria-hidden />{delta.value}
                </div>
              )}
            </>
          )}
        </div>
        {Icon && <Icon size={20} color={token.colorTextTertiary} aria-hidden />}
      </div>
    </Card>
  );
}
