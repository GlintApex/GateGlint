import { useState, type CSSProperties, type ReactElement, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { fontSize, radius, space } from '../theme/tokens';
import { LazyAboutDialog } from './LazyAboutDialog';
import { displayVersion, type AboutInfo } from './versionInfo';

const style: CSSProperties = {
  display: 'block', width: '100%', margin: 0, padding: `${space[0]}px ${space[1]}px`, border: 0, background: 'transparent',
  color: 'var(--glint-text-secondary)', font: 'inherit', fontSize: fontSize.small, textAlign: 'start', cursor: 'pointer',
  borderRadius: radius.control, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
};

/**
 * 小号弱化的版本号（v0.3.0），放在侧栏用户菜单下方；点击打开「关于」对话框。
 * 在 AppShell 内由外壳渲染并接管打开逻辑（onOpen），收起侧栏时不显示；
 * 独立使用时不传 onOpen，自带按需加载的 AboutDialog。
 */
export function VersionBadge({ about, app, onOpen }: {
  about: AboutInfo;
  /** 独立使用时对话框里显示的应用名与 logo */
  app?: { name: string; logo?: ReactNode };
  onOpen?: () => void;
}): ReactElement {
  const t = useTranslations('glint.shell');
  const [open, setOpen] = useState(false);
  const shown = displayVersion(about.version);
  return (
    <>
      <button type="button" style={style} aria-haspopup={onOpen ? undefined : 'dialog'} aria-label={t('versionBadge', { version: shown })} onClick={onOpen ?? (() => setOpen(true))}>
        {shown}
      </button>
      {!onOpen && <LazyAboutDialog open={open} onClose={() => setOpen(false)} about={about} app={app} />}
    </>
  );
}
