import { Popover } from 'antd';
import { CircleHelp } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { CSSProperties, ReactNode } from 'react';

const RESET: CSSProperties = {
  marginInlineStart: 5, padding: 0, border: 0, background: 'none', font: 'inherit', lineHeight: 1,
  // 图标是唯一的交互提示：用 secondary（tertiary 对白底仅 2.56:1，低于 WCAG 1.4.11 的 3:1）
  color: 'var(--glint-text-secondary)', cursor: 'help', verticalAlign: 'middle',
};

/** 名词旁的「?」帮助点：hover/点击弹出说明；用原生 button 包裹，键盘 Tab 聚焦后 Enter/Space 也能打开 */
export function HelpTip({ content, title }: { content: ReactNode; title?: ReactNode }): ReactNode {
  const t = useTranslations('glint.common');
  return (
    <Popover title={title} content={<div style={{ maxWidth: 300, lineHeight: 1.6 }}>{content}</div>} trigger={['hover', 'click']}>
      <button type="button" aria-label={t('help')} style={RESET}>
        <CircleHelp aria-hidden size={14} style={{ display: 'block' }} />
      </button>
    </Popover>
  );
}
