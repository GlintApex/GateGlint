import type { ReactElement, ReactNode } from 'react';
import { isPlainClick } from '../shell/ShellContext';
import type { ResolvedHelp } from './context';

/** 站内链接：真实 href（修饰键可新标签页打开），普通点击走应用导航 */
export function InternalLink({ h, path, children, ...rest }: { h: ResolvedHelp; path: string; children: ReactNode; rel?: string; 'aria-current'?: 'page' }): ReactElement {
  return (
    <a {...rest} href={h.hrefOf(path)} onClick={(e) => { if (!isPlainClick(e)) return; e.preventDefault(); h.navigate(path); }}>{children}</a>
  );
}
