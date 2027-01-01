import type { ReactElement } from 'react';
import { useTranslations } from 'next-intl';
import { ConfirmDialog } from '../primitives/ConfirmDialog';
import { setNavOverlay, type NavOverlayState } from './guard';
import { ShortcutHelp } from './ShortcutHelp';

/** AppShell 的导航浮层（按需加载）：快捷键帮助或"离开此页？"确认；内部使用，不对外导出 */
export function NavOverlay({ overlay }: { overlay: NavOverlayState }): ReactElement {
  const t = useTranslations('glint.nav');
  if (overlay.kind === 'help') return <ShortcutHelp open items={overlay.items} onClose={() => setNavOverlay(null)} />;
  return (
    <ConfirmDialog
      open danger title={t('leaveTitle')} description={t('leaveDesc')} confirmText={t('leave')}
      onConfirm={() => overlay.resolve(true)} onCancel={() => overlay.resolve(false)}
    />
  );
}
