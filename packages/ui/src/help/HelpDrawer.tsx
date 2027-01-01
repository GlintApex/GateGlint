import { useEffect, type ReactElement } from 'react';
import { Drawer, Skeleton } from 'antd';
import { useTranslations } from 'next-intl';
import { ErrorState } from '../primitives/ErrorState';
import { useRequiredHelp } from './context';
import { HelpMarkdown } from './HelpMarkdown';
import { InternalLink } from './InternalLink';
import { useBundle } from './load';
import { HelpStyles } from './styles';

const PREFIX = 'glint-help-drawer-';

/**
 * 页面内侧滑打开手册的某一章（用在复杂表单旁）：打开时才加载手册；anchor 给了就滚到该小节。
 * 抽屉的焦点管理（打开聚焦、Tab 不出抽屉、Esc 关闭并把焦点还给触发按钮）由 antd Drawer 负责。
 * 小节锚点加前缀，避免与同页的帮助中心正文重复 id。
 */
export function HelpDrawer({ open, onClose, slug, anchor, title }: {
  open: boolean; onClose: () => void; slug: string; anchor?: string; title?: string;
}): ReactElement {
  const t = useTranslations('glint.help');
  return (
    <Drawer open={open} onClose={onClose} size={480} title={title ?? t('drawerTitle')} destroyOnHidden>
      {open ? <DrawerBody slug={slug} anchor={anchor} onNavigate={onClose} /> : null}
    </Drawer>
  );
}

function DrawerBody({ slug, anchor, onNavigate }: { slug: string; anchor?: string; onNavigate: () => void }): ReactElement {
  const h = useRequiredHelp('HelpDrawer');
  const t = useTranslations('glint.help');
  const { data, error, retry } = useBundle(h, 'help');
  const c = data?.chapters.find((x) => x.slug === slug);
  useEffect(() => {
    if (c && anchor) document.getElementById(`${PREFIX}${anchor}`)?.scrollIntoView?.();
  }, [c, anchor]);
  if (error) return <ErrorState onRetry={retry} />;
  if (!data) return <div aria-busy="true"><Skeleton active paragraph={{ rows: 8 }} /></div>;
  if (!c) return <p>{t('notFound')}</p>;
  // 抽屉里的站内链接导航后关闭抽屉
  const hh = { ...h, navigate: (p: string) => { onNavigate(); h.navigate(p); } };
  return (
    <article lang={c.lang} className="glint-help-prose" aria-label={c.title}>
      <HelpStyles />
      <h2 style={{ marginTop: 0 }}>{c.title}</h2>
      <HelpMarkdown md={c.md} h={hh} headings={c.headings} idPrefix={PREFIX} />
      <p style={{ marginTop: 24 }}>
        <InternalLink h={hh} path={`${h.helpPath}/${slug}${anchor ? `#${anchor}` : ''}`}>{t('openInHelpCenter')}</InternalLink>
      </p>
    </article>
  );
}
