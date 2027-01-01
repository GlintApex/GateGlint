import { useEffect, useId, useMemo, useRef, useState, type ReactElement } from 'react';
import { Alert, Button, Drawer, Input, Skeleton, Tag } from 'antd';
import { ListTree, Search, SearchX } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { displayVersion } from '../components/versionInfo';
import { EmptyState } from '../primitives/States';
import { ErrorState } from '../primitives/ErrorState';
import { useRequiredHelp, type ResolvedHelp } from './context';
import { useFormatDay, useLanguageName } from './format';
import { HelpMarkdown } from './HelpMarkdown';
import { InternalLink } from './InternalLink';
import { useBundle } from './load';
import { neighbours, searchHelp } from './search';
import { HelpStyles } from './styles';
import type { HelpBundle, HelpChapter } from './types';
import { useWide } from './useWide';

export interface HelpCenterProps {
  /** 当前章（路由 /help/[slug] 的参数）；不传为第一章（/help） */
  slug?: string;
  /** 当前用户的角色：适用于它的章节不再标角色徽标；不传则带 audience 的章都标（访客看到「管理员」等徽标） */
  role?: string | readonly string[];
  /** 服务端预取的 bundle（公开、可被搜索引擎收录的页面用）；不传则挂载后按界面语言懒加载 */
  bundle?: HelpBundle | null;
}

/** 某章的角色徽标 */
function audienceTags(c: HelpChapter, b: HelpBundle, role: HelpCenterProps['role']): string[] {
  if (!c.audience.length) return [];
  const mine = role === undefined ? [] : typeof role === 'string' ? [role] : role;
  if (c.audience.some((a) => mine.includes(a))) return [];
  return c.audience.map((a) => b.audienceLabels[a] ?? a);
}

/**
 * 帮助中心整页：左目录（含搜索与本章小节）+ 正文 + 上一章 / 下一章 + 页脚「手册 vX · 更新于 …」。
 * 窄屏（< 992px）目录收进抽屉。章节缺译时显示回退提示，译文过期时提示并可切换查看原文。
 * 无障碍：目录是 nav（当前章 aria-current="page"），article 带实际语言的 lang；切换章节后焦点移到章标题。
 */
export function HelpCenter({ slug, role, bundle }: HelpCenterProps): ReactElement {
  const h = useRequiredHelp('HelpCenter');
  const t = useTranslations('glint.help');
  const { data, error, retry } = useBundle(h, 'help', bundle);
  const wide = useWide();
  const [query, setQuery] = useState('');
  const [tocOpen, setTocOpen] = useState(false);
  const [showSource, setShowSource] = useState(false);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const first = useRef(true);
  // 从窄屏目录抽屉里选了章：抽屉关闭时 antd 会把焦点还给「目录」按钮，关闭动画结束后再移到章标题
  const focusAfterDrawer = useRef(false);
  const titleId = useId();
  const chapters = data?.chapters ?? [];
  const chapter = slug === undefined ? chapters[0] : chapters.find((c) => c.slug === slug);
  const hits = useMemo(() => (query.trim() ? searchHelp(chapters, query) : null), [chapters, query]);

  useEffect(() => { setShowSource(false); }, [slug]);
  // 深链：挂载后补一次滚动到 #小节；之后每次换章把焦点移到章标题（读屏用户知道页面换了）
  useEffect(() => {
    if (!chapter) return;
    const id = decodeURIComponent(window.location.hash.slice(1));
    const el = id ? document.getElementById(id) : null;
    if (el) el.scrollIntoView?.();
    else if (!first.current) titleRef.current?.focus();
    first.current = false;
  }, [chapter?.slug, chapter?.lang]);

  if (error) return <ErrorState onRetry={retry} />;
  if (!data) return <div aria-busy="true"><Skeleton active paragraph={{ rows: 10 }} /></div>;

  const go = (path: string): void => {
    if (tocOpen) focusAfterDrawer.current = true;
    setQuery(''); setTocOpen(false); h.navigate(path);
  };
  const toc = (
    <nav aria-label={t('toc')}>
      <div role="search" className="glint-help__search">
        <Input
          type="search" value={query} onChange={(e) => setQuery(e.target.value)} allowClear
          aria-label={t('search')} placeholder={t('searchPlaceholder')} prefix={<Search size={14} aria-hidden />}
        />
      </div>
      <ul>
        {chapters.map((c) => {
          const current = c === chapter && !hits;
          const tags = audienceTags(c, data, role);
          return (
            <li key={c.slug}>
              <a
                href={h.hrefOf(`${h.helpPath}/${c.slug}`)} aria-current={current ? 'page' : undefined}
                onClick={(e) => { if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; e.preventDefault(); go(`${h.helpPath}/${c.slug}`); }}
              >
                {c.title}{tags.length ? <span style={{ color: 'var(--glint-text-secondary)', fontSize: 12 }}>{` · ${tags.join('、')}`}</span> : null}
              </a>
              {current && c.headings.some((x) => x.depth === 2) ? (
                <ul aria-label={t('onThisPage')}>
                  {c.headings.filter((x) => x.depth === 2).map((x) => (
                    <li key={x.id}><a href={`#${x.id}`} onClick={() => setTocOpen(false)}>{x.text}</a></li>
                  ))}
                </ul>
              ) : null}
            </li>
          );
        })}
      </ul>
    </nav>
  );

  return (
    <div className="glint-help">
      <HelpStyles />
      {wide ? <aside className="glint-help__toc">{toc}</aside> : null}
      <div className="glint-help__main">
        {wide ? null : (
          <>
            <Button icon={<ListTree size={16} aria-hidden />} aria-haspopup="dialog" aria-expanded={tocOpen} onClick={() => setTocOpen(true)} style={{ marginBlockEnd: 16 }}>{t('tocButton')}</Button>
            <Drawer
              open={tocOpen} onClose={() => setTocOpen(false)} placement="left" size={300} title={t('toc')}
              afterOpenChange={(o) => { if (!o && focusAfterDrawer.current) { focusAfterDrawer.current = false; setTimeout(() => titleRef.current?.focus(), 0); } }}
            >
              <div className="glint-help__toc" style={{ position: 'static', width: 'auto', maxHeight: 'none' }}>{toc}</div>
            </Drawer>
          </>
        )}
        {hits ? <SearchResults h={h} query={query} hits={hits} onPick={go} /> : chapter ? (
          showSource
            ? <SourceChapter h={h} slug={chapter.slug} onBack={() => setShowSource(false)} titleRef={titleRef} titleId={titleId} />
            : <ChapterView h={h} bundle={data} chapter={chapter} role={role} titleRef={titleRef} titleId={titleId} onViewSource={() => setShowSource(true)} />
        ) : (
          <EmptyState icon={SearchX} title={t('notFound')} description={t('notFoundDesc')} action={<InternalLink h={h} path={h.helpPath}>{t('backToIndex')}</InternalLink>} />
        )}
      </div>
    </div>
  );
}

function SearchResults({ h, query, hits, onPick }: { h: ResolvedHelp; query: string; hits: ReturnType<typeof searchHelp>; onPick: (path: string) => void }): ReactElement {
  const t = useTranslations('glint.help');
  return (
    <section aria-label={t('searchTitle', { query })}>
      <h1 style={{ fontSize: 22, margin: '0 0 4px' }}>{t('searchTitle', { query })}</h1>
      <p role="status" style={{ color: 'var(--glint-text-secondary)', margin: '0 0 12px' }}>{t('searchCount', { count: hits.length })}</p>
      <ol className="glint-help__hits">
        {hits.map((x) => {
          const path = `${h.helpPath}/${x.slug}${x.heading ? `#${x.heading.id}` : ''}`;
          return (
            <li key={path}>
              <a href={h.hrefOf(path)} onClick={(e) => { if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; e.preventDefault(); onPick(path); }}>
                {x.chapterTitle}{x.heading ? ` › ${x.heading.text}` : ''}
              </a>
              <p>{x.snippet.before}{x.snippet.match ? <mark>{x.snippet.match}</mark> : null}{x.snippet.after}</p>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function ChapterView({ h, bundle, chapter, role, titleRef, titleId, onViewSource }: {
  h: ResolvedHelp; bundle: HelpBundle; chapter: HelpChapter; role: HelpCenterProps['role'];
  titleRef: React.RefObject<HTMLHeadingElement | null>; titleId: string; onViewSource: () => void;
}): ReactElement {
  const t = useTranslations('glint.help');
  const day = useFormatDay();
  const langName = useLanguageName();
  const { prev, next } = neighbours(bundle.chapters, chapter.slug);
  const tags = audienceTags(chapter, bundle, role);
  const m = bundle.manifest;
  return (
    <article lang={chapter.lang} aria-labelledby={titleId} className="glint-help-prose">
      <h1 id={titleId} ref={titleRef} tabIndex={-1} style={{ outline: 'none' }}>{chapter.title}</h1>
      <div className="glint-help__meta">
        {tags.length ? <Tag variant="filled">{t('audience', { roles: tags.join('、') })}</Tag> : null}
        {chapter.updatedAt ? <span>{t('updated', { date: day(chapter.updatedAt) })}</span> : null}
      </div>
      {chapter.status === 'fallback' && chapter.lang !== h.lang ? (
        <Alert type="info" showIcon style={{ marginBlockEnd: 16 }} title={t('fallbackNotice', { lang: langName(h.lang), shown: langName(chapter.lang) })} />
      ) : null}
      {chapter.status === 'stale' ? (
        <Alert type="warning" showIcon style={{ marginBlockEnd: 16 }} title={t('staleNotice')}
          action={<Button size="small" type="link" onClick={onViewSource}>{t('viewSource')}</Button>} />
      ) : null}
      <HelpMarkdown md={chapter.md} h={h} headings={chapter.headings} />
      {prev || next ? (
        <nav aria-label={t('chapterNav')} className="glint-help__pager">
          {prev ? <InternalLink h={h} path={`${h.helpPath}/${prev.slug}`} rel="prev"><span>{t('prev')}</span>{prev.title}</InternalLink> : null}
          {next ? <InternalLink h={h} path={`${h.helpPath}/${next.slug}`} rel="next"><span>{t('next')}</span>{next.title}</InternalLink> : null}
        </nav>
      ) : null}
      <p className="glint-help__footer">
        {[
          m.docVersion && m.docVersion !== '0.0.0' ? t('footer', { docVersion: m.docVersion, date: day(m.updatedAt) || '—' }) : null,
          h.appVersion ? t('footerApp', { version: displayVersion(h.appVersion) }) : null,
        ].filter(Boolean).join(' · ')}
      </p>
    </article>
  );
}

/** 译文过期时查看原文：加载源语言的 bundle，只显示这一章 */
function SourceChapter({ h, slug, onBack, titleRef, titleId }: {
  h: ResolvedHelp; slug: string; onBack: () => void; titleRef: React.RefObject<HTMLHeadingElement | null>; titleId: string;
}): ReactElement {
  const t = useTranslations('glint.help');
  const { data, error, retry } = useBundle(h, 'help', undefined, [h.options.sourceLang]);
  const c = data?.chapters.find((x) => x.slug === slug);
  useEffect(() => { if (c) titleRef.current?.focus(); }, [c, titleRef]);
  if (error) return <ErrorState onRetry={retry} />;
  if (!c) return <div aria-busy="true"><Skeleton active paragraph={{ rows: 8 }} /></div>;
  return (
    <article lang={c.lang} aria-labelledby={titleId} className="glint-help-prose">
      <h1 id={titleId} ref={titleRef} tabIndex={-1} style={{ outline: 'none' }}>{c.title}</h1>
      <div className="glint-help__meta"><Button size="small" onClick={onBack}>{t('viewTranslation')}</Button></div>
      <HelpMarkdown md={c.md} h={h} headings={c.headings} />
    </article>
  );
}
