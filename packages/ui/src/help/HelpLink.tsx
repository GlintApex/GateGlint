import type { ReactElement, ReactNode } from 'react';
import { useHelp } from './context';
import { InternalLink } from './InternalLink';

/**
 * 产品内任意处深链到手册的某一章 / 小节：/help/<slug>#<anchor>。只带路径，不加载手册正文。
 * glint-help check 会扫描应用源码里的 <HelpLink slug="…" anchor="…">（配置 linkScan），链到不存在的章或锚点即报错。
 * 不在 HelpProvider（或传了 help 的 AppShell）内时按默认路径 /help 渲染普通链接。
 */
export function HelpLink({ slug, anchor, children }: { slug: string; anchor?: string; children: ReactNode }): ReactElement {
  const h = useHelp();
  const path = `${h?.helpPath ?? '/help'}/${slug}${anchor ? `#${anchor}` : ''}`;
  return h ? <InternalLink h={h} path={path}>{children}</InternalLink> : <a href={path}>{children}</a>;
}
