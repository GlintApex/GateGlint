import type { MouseEvent, ReactElement, ReactNode } from 'react';
import { Button, Result } from 'antd';
import { ArrowLeft, House } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { space } from '../theme/tokens';
import { isPlainClick } from '../shell/ShellContext';
import type { BreadcrumbItem } from './core';
import { Breadcrumbs, upItem } from './Breadcrumbs';

export interface NavErrorPageProps {
  kind: '403' | '404';
  /** 面包屑（useBreadcrumbTrail 的结果）；"返回上一级"指向其中最近的可点击项 */
  trail?: readonly BreadcrumbItem[];
  /** 403：访问所需角色（已翻译），显示在说明中 */
  requiredRole?: string;
  /** 自定义说明（覆盖默认文案） */
  description?: ReactNode;
  /** 首页地址，默认 '/' */
  homeHref?: string;
  onNavigate: (href: string) => void;
  /** href → 链接地址（如加 locale 前缀）；默认原样 */
  hrefOf?: (href: string) => string;
  /** 在 AppShell 内（顶栏已有面包屑）时传 false，不再重复显示；默认 true */
  showBreadcrumbs?: boolean;
}

/**
 * 导航错误页（403 / 404）：面包屑、"返回上一级"、"回首页"；403 说明所需角色，404 提示可能已被删除。
 * 两个按钮都是真实链接（普通点击走 onNavigate，修饰键交给浏览器）。
 */
export function NavErrorPage(p: NavErrorPageProps): ReactElement {
  const t = useTranslations('glint');
  const hrefOf = p.hrefOf ?? ((h: string) => h);
  const trail = p.trail ?? [];
  const up = upItem(trail);
  const home = p.homeHref ?? '/';
  const go = (href: string) => (e: MouseEvent<HTMLElement>): void => {
    if (!isPlainClick(e)) return;
    e.preventDefault();
    p.onNavigate(href);
  };
  const desc = p.description ?? (p.kind === '403'
    ? (p.requiredRole ? t('nav.forbiddenRole', { role: p.requiredRole }) : t('primitives.state.403Desc'))
    : t('nav.notFoundDesc'));

  return (
    <div>
      {p.showBreadcrumbs !== false && trail.length > 0 && (
        <Breadcrumbs trail={trail} onNavigate={p.onNavigate} hrefOf={p.hrefOf} ariaLabel={t('page.pageBreadcrumb')} style={{ marginBlockEnd: space[2] }} />
      )}
      <Result
        status={p.kind}
        title={t(`primitives.state.${p.kind}`)}
        subTitle={desc}
        extra={(
          <div style={{ display: 'flex', gap: space[1], justifyContent: 'center', flexWrap: 'wrap' }}>
            {up?.href !== undefined && (
              <Button type="primary" href={hrefOf(up.href)} onClick={go(up.href)} icon={<ArrowLeft size={16} aria-hidden />}>{t('nav.upTo')}</Button>
            )}
            <Button href={hrefOf(home)} onClick={go(home)} icon={<House size={16} aria-hidden />}>{t('nav.home')}</Button>
          </div>
        )}
      />
    </div>
  );
}
