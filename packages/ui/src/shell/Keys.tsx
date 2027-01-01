import type { CSSProperties, ReactElement } from 'react';
import { fontSize, radius, space } from '../theme/tokens';

/** 按键样式（命令面板的快捷键提示、快捷键帮助共用） */
const kbd: CSSProperties = {
  fontFamily: 'inherit', fontSize: fontSize.small, lineHeight: '18px', minWidth: 20, textAlign: 'center', paddingInline: space[0],
  borderRadius: radius.control, border: '1px solid var(--glint-border)', color: 'var(--glint-text-secondary)', background: 'var(--glint-bg-subtle)',
};

/** 按键序列（'g m' 按空格拆成多个按键）；整体以 keys 原文作为可访问名称 */
export function Keys({ keys }: { keys: string }): ReactElement {
  return (
    <span aria-label={keys} style={{ display: 'flex', gap: space[0], flex: 'none' }}>
      {keys.split(/\s+/).filter(Boolean).map((k, j) => <kbd key={j} aria-hidden style={kbd}>{k}</kbd>)}
    </span>
  );
}
