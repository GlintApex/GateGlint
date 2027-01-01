import type { ReactElement, ReactNode } from 'react';
import { App, Button, Descriptions, Modal, Tag, Typography } from 'antd';
import { Copy } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useShellApp } from '../shell/ShellContext';
import { fontSize, space } from '../theme/tokens';
import { UI_VERSION, aboutPlainText, commitUrl, displayVersion, formatBuildTime, type AboutInfo } from './versionInfo';

/**
 * 「关于」对话框：应用 logo 与名称、版本、构建时间（按当前语言格式化）、提交 sha（有 repoUrl 时为链接）、
 * 环境标签、@glintapex/ui 版本，以及 about.extra 的额外行（如 Gate 服务端版本）。
 * 「复制版本信息」复制一段纯文本，便于粘贴到工单。
 * app 省略时取 AppShell 提供的应用信息；通常由 AppShell 按需加载并管理，App 不必自己渲染。
 */
export function AboutDialog({ open, onClose, about, app }: {
  open: boolean;
  onClose: () => void;
  about: AboutInfo;
  app?: { name: string; logo?: ReactNode };
}): ReactElement {
  const t = useTranslations('glint.about');
  const tShell = useTranslations('glint.shell');
  const locale = useLocale();
  const { message } = App.useApp();
  const shellApp = useShellApp();
  const name = app?.name ?? shellApp?.name ?? '';
  const logo = app ? app.logo : shellApp?.logo;
  const link = commitUrl(about.repoUrl, about.gitSha);

  const copy = async (): Promise<void> => {
    const text = aboutPlainText({
      name: name || tShell('about'), about,
      labels: { version: t('version'), commit: t('commit'), buildTime: t('buildTime'), env: t('env'), uiVersion: t('uiVersion') },
    });
    try {
      await navigator.clipboard.writeText(text);
      message.success(t('copied'));
    } catch {
      message.error(t('copyFailed'));
    }
  };

  const rows: { key: string; label: ReactNode; children: ReactNode }[] = [
    { key: 'version', label: t('version'), children: displayVersion(about.version) },
  ];
  if (about.buildTime) rows.push({ key: 'buildTime', label: t('buildTime'), children: formatBuildTime(about.buildTime, locale) });
  if (about.gitSha) {
    rows.push({
      key: 'commit', label: t('commit'),
      children: link
        ? <Typography.Link href={link} target="_blank" rel="noopener noreferrer">{about.gitSha}</Typography.Link>
        : about.gitSha,
    });
  }
  if (about.env) rows.push({ key: 'env', label: t('env'), children: <Tag>{about.env}</Tag> });
  rows.push({ key: 'ui', label: t('uiVersion'), children: displayVersion(UI_VERSION) });
  (about.extra ?? []).forEach((e, i) => rows.push({ key: `extra-${i}`, label: e.label, children: e.value }));

  return (
    <Modal
      open={open} destroyOnHidden onCancel={onClose} width={440} closable={false}
      title={name ? t('title', { name }) : tShell('about')}
      footer={[
        <Button key="copy" icon={<Copy size={14} aria-hidden />} onClick={copy}>{t('copy')}</Button>,
        <Button key="close" type="primary" onClick={onClose}>{t('close')}</Button>,
      ]}
    >
      {(logo || name) && (
        <div style={{ display: 'flex', alignItems: 'center', gap: space[2], marginBlockEnd: space[3] }}>
          {logo}
          <Typography.Text strong style={{ fontSize: fontSize.h3 }}>{name}</Typography.Text>
        </div>
      )}
      <Descriptions column={1} size="small" items={rows} styles={{ label: { whiteSpace: 'nowrap' } }} />
    </Modal>
  );
}
