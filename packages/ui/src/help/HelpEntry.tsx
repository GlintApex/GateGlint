import { useState, type CSSProperties, type ReactElement } from 'react';
import { Button, Dropdown, Tooltip, type MenuProps } from 'antd';
import { BookOpen, CircleHelp, Info, Keyboard, Sparkles } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { shellLinkClick, useShellApp } from '../shell/ShellContext';
import { useHelp } from './context';
import { useChangelogUnseen } from './seen';

const dot: CSSProperties = { display: 'inline-block', width: 8, height: 8, borderRadius: '50%', background: 'var(--glint-error)' };
/** 按钮右上角的小红点：叠在按钮上、不拦截点击 */
const buttonDot: CSSProperties = { ...dot, position: 'absolute', top: 4, insetInlineEnd: 4, pointerEvents: 'none', boxShadow: '0 0 0 2px var(--glint-bg)' };

/**
 * 顶栏「?」：下拉里是帮助中心、版本更新说明（有未读时带小红点）、键盘快捷键、关于；按钮本身也带小红点。
 * AppShell 传 help 时外壳自动放置（在通知铃铛左边）；自建外壳在 HelpProvider 内手动放置，
 * 并按需传 onOpenShortcuts / onOpenAbout（外壳内「关于」默认取外壳的关于对话框；没有就不显示这两项）。
 */
export function HelpEntry({ onOpenShortcuts, onOpenAbout }: { onOpenShortcuts?: () => void; onOpenAbout?: () => void }): ReactElement | null {
  const t = useTranslations('glint.help');
  const ts = useTranslations('glint.shell');
  const h = useHelp();
  const shell = useShellApp();
  const unseen = useChangelogUnseen();
  const [open, setOpen] = useState(false);
  if (!h) return null;
  const shortcuts = onOpenShortcuts;
  const about = onOpenAbout ?? shell?.openAbout;
  const hasLog = !!h.options.loadChangelog;
  const link = (path: string, label: string, aria?: string): ReactElement => <a href={h.hrefOf(path)} onClick={shellLinkClick} aria-label={aria}>{label}</a>;

  const items: MenuProps['items'] = [
    { key: 'help', icon: <BookOpen size={16} aria-hidden />, label: link(h.helpPath, t('helpCenter')) },
    ...(hasLog ? [{
      key: 'changelog', icon: <Sparkles size={16} aria-hidden />,
      label: link(h.changelogPath, t('changelog'), unseen ? t('changelogUnseen') : undefined),
      extra: unseen ? <span aria-hidden style={dot} /> : undefined,
    }] : []),
    ...(shortcuts || about ? [{ type: 'divider' as const }] : []),
    ...(shortcuts ? [{ key: 'shortcuts', icon: <Keyboard size={16} aria-hidden />, label: t('shortcuts'), extra: <kbd aria-hidden style={{ fontFamily: 'inherit', color: 'var(--glint-text-secondary)' }}>?</kbd> }] : []),
    ...(about ? [{ key: 'about', icon: <Info size={16} aria-hidden />, label: ts('about') }] : []),
  ];
  const onClick: NonNullable<MenuProps['onClick']> = ({ key }) => {
    setOpen(false);
    if (key === 'help') h.navigate(h.helpPath);
    else if (key === 'changelog') h.navigate(h.changelogPath);
    else if (key === 'shortcuts') shortcuts?.();
    else if (key === 'about') about?.();
  };
  const label = unseen && hasLog ? t('entryUnseen') : t('entry');

  return (
    <Dropdown trigger={['click']} open={open} onOpenChange={setOpen} placement="bottomRight" menu={{ items, onClick }}>
      <span style={{ position: 'relative', display: 'inline-flex' }}>
        <Tooltip title={open ? undefined : t('entry')}>
          <Button type="text" aria-label={label} aria-haspopup="menu" aria-expanded={open} icon={<CircleHelp size={18} aria-hidden />} />
        </Tooltip>
        {unseen && hasLog ? <span aria-hidden style={buttonDot} /> : null}
      </span>
    </Dropdown>
  );
}
