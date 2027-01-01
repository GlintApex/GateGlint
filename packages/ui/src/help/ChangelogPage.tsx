import { useEffect, useId, type ReactElement } from 'react';
import { Skeleton, Tag } from 'antd';
import { Sparkles } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { EmptyState } from '../primitives/States';
import { ErrorState } from '../primitives/ErrorState';
import { useRequiredHelp } from './context';
import { useFormatDay } from './format';
import { HelpMarkdown } from './HelpMarkdown';
import { useBundle } from './load';
import { useMarkChangelogSeen } from './seen';
import { HelpStyles } from './styles';
import type { ChangeKind, ChangelogBundle } from './types';
import { compareVersions } from './version';

const KIND: Record<ChangeKind, { color: string; label: 'kindFeature' | 'kindImprove' | 'kindFix' | 'kindChange' | 'kindNotice' }> = {
  feature: { color: 'processing', label: 'kindFeature' },
  improve: { color: 'success', label: 'kindImprove' },
  fix: { color: 'default', label: 'kindFix' },
  change: { color: 'default', label: 'kindChange' },
  notice: { color: 'warning', label: 'kindNotice' },
};

/**
 * 版本更新说明整页：按版本从新到旧；当前运行的版本标「当前版本」；某版本缺译时显示源语言并标「尚未翻译」。
 * 打开（数据就绪）即把最新版本记为已读，顶栏与用户菜单的小红点随之消失。
 * title=false 时不渲染页标题（应用自己用 PageHeader 时）。
 */
export function ChangelogPage({ bundle, title = true }: { bundle?: ChangelogBundle | null; title?: boolean }): ReactElement {
  const h = useRequiredHelp('ChangelogPage');
  const t = useTranslations('glint.help');
  const day = useFormatDay();
  const { data, error, retry } = useBundle(h, 'changelog', bundle);
  const markSeen = useMarkChangelogSeen();
  const headingId = useId();
  const newest = data?.entries[0]?.version;
  const latest = h.latest?.version;
  useEffect(() => {
    if (!data) return;
    // 记较新的那个：latest.json 与本页数据可能来自不同构建
    const v = latest && newest ? (compareVersions(latest, newest) >= 0 ? latest : newest) : latest ?? newest;
    markSeen(v);
  }, [data, latest, newest, markSeen]);

  const header = title ? <h1 id={headingId} style={{ fontSize: 26, margin: '0 0 24px' }}>{t('changelog')}</h1> : null;
  if (error) return <>{header}<ErrorState onRetry={retry} /></>;
  if (!data) return <>{header}<div aria-busy="true"><Skeleton active paragraph={{ rows: 8 }} /></div></>;
  const current = h.appVersion?.replace(/^v/, '');
  return (
    <section className="glint-help-prose" aria-labelledby={title ? headingId : undefined} aria-label={title ? undefined : t('changelog')} style={{ maxWidth: 760 }}>
      <HelpStyles />
      {header}
      {data.entries.length === 0 ? <EmptyState icon={Sparkles} title={t('changelogEmpty')} /> : (
        <ol className="glint-help-log">
          {data.entries.map((e) => (
            <li key={e.version}>
              <h2 id={`v${e.version}`}>
                {`v${e.version}`}
                {current === e.version ? <Tag color="processing" variant="filled">{t('current')}</Tag> : null}
                {e.lang !== h.lang && e.lang !== data.lang ? <Tag variant="filled">{t('untranslated')}</Tag> : null}
              </h2>
              {e.date ? <time dateTime={e.date} style={{ color: 'var(--glint-text-secondary)', fontSize: 13 }}>{day(e.date)}</time> : null}
              {e.summary ? <p lang={e.lang} style={{ margin: '8px 0 0' }}>{e.summary}</p> : null}
              <ul lang={e.lang}>
                {e.items.map((it, i) => (
                  <li key={i}>
                    <Tag color={KIND[it.kind]?.color ?? 'default'} variant="filled" style={{ flex: 'none' }}>{t(KIND[it.kind]?.label ?? 'kindChange')}</Tag>
                    <span><HelpMarkdown md={it.text} h={h} inline /></span>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
