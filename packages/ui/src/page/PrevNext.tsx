import type { ReactElement } from 'react';
import { Button } from 'antd';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { space } from '../theme/tokens';
import { isPlainClick, useShellApp } from '../shell/ShellContext';

export interface PrevNextLink { href: string; label: string }
export interface PrevNextProps { prev?: PrevNextLink; next?: PrevNextLink }

/** 详情页"上一项 / 下一项"（DetailPage 传 prevNext 时按需加载）：真实链接，外壳内普通点击走外壳导航 */
export function PrevNext({ prev, next }: PrevNextProps): ReactElement {
  const t = useTranslations('glint.nav');
  const shell = useShellApp();
  const item = (l: PrevNextLink | undefined, dir: 'prev' | 'next'): ReactElement => (
    <Button
      icon={dir === 'prev' ? <ChevronLeft size={16} aria-hidden /> : <ChevronRight size={16} aria-hidden />}
      disabled={!l} href={l ? (shell?.hrefOf ?? String)(l.href) : undefined}
      aria-label={l ? t(dir, { label: l.label }) : t(dir === 'prev' ? 'noPrev' : 'noNext')} title={l?.label}
      onClick={(e) => { if (!l || !shell?.navigate || !isPlainClick(e)) return; e.preventDefault(); shell.navigate(l.href); }}
    />
  );
  return (
    <div role="group" aria-label={t('prevNext')} style={{ display: 'flex', gap: space[0] }}>
      {item(prev, 'prev')}
      {item(next, 'next')}
    </div>
  );
}
