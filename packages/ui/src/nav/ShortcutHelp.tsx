import type { ReactElement } from 'react';
import { Modal } from 'antd';
import { useTranslations } from 'next-intl';
import { fontSize, space } from '../theme/tokens';
import { Keys } from '../shell/Keys';
import type { ShortcutItem } from './guard';

function Section({ title, items }: { title: string; items: ShortcutItem[] }): ReactElement {
  return (
    <section>
      <h3 style={{ margin: `0 0 ${space[1]}px`, fontSize: fontSize.small, fontWeight: 600, color: 'var(--glint-text-secondary)' }}>{title}</h3>
      <dl style={{ margin: 0, display: 'flex', flexDirection: 'column', gap: space[1] }}>
        {items.map((it) => (
          <div key={it.keys} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: space[2] }}>
            <dt style={{ color: 'var(--glint-text)' }}>{it.label}</dt>
            <dd style={{ margin: 0 }}><Keys keys={it.keys} /></dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/**
 * 快捷键帮助面板：上半部分为路由表声明的跳转快捷键（'g' + 字母），下半部分为通用快捷键（⌘K、⌘B、?）。
 * AppShell 按 '?' 时按需加载并打开；不使用 AppShell 时可自行渲染。
 */
export function ShortcutHelp({ open, onClose, items }: { open: boolean; onClose: () => void; items: readonly ShortcutItem[] }): ReactElement {
  const t = useTranslations('glint.nav');
  const general: ShortcutItem[] = [
    { keys: '⌘ K', label: t('keyPalette') },
    { keys: '⌘ B', label: t('keySidebar') },
    { keys: '?', label: t('keyHelp') },
  ];
  return (
    <Modal open={open} onCancel={onClose} footer={null} destroyOnHidden width={440} title={t('shortcutsTitle')}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: space[3] }}>
        {items.length > 0 && <Section title={t('shortcutsNavigate')} items={[...items]} />}
        <Section title={t('shortcutsGeneral')} items={general} />
      </div>
    </Modal>
  );
}
