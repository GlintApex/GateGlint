import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactElement } from 'react';
import { Input, Modal, type InputRef } from 'antd';
import { Search } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { fontSize, radius, space } from '../theme/tokens';
import { Keys } from './Keys';
import { matchCommand, useCommandPalette, useCommands, type Command, type ResourceSearch } from './commands';

/** 资源搜索的防抖间隔 */
export const SEARCH_DEBOUNCE = 200;

/** 视觉隐藏但保留给读屏器的标题（作为对话框的可访问名称） */
const srOnly: CSSProperties = {
  position: 'absolute', width: 1, height: 1, margin: -1, padding: 0, border: 0, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap',
};

/** 按分组首次出现的顺序归并，使方向键顺序与视觉顺序一致 */
function arrange(list: Command[]): Command[] {
  const order: (string | undefined)[] = [];
  for (const c of list) if (!order.includes(c.group)) order.push(c.group);
  return order.flatMap((g) => list.filter((c) => c.group === g));
}

/**
 * 命令面板的对话框部分（antd Modal + Input + 结果列表）：由 CommandPalette 在首次打开时按需加载，不进首屏 JS。
 * 子串过滤（不区分大小写，label + keywords），↑↓ 移动（首尾循环）、Enter 执行、Esc 关闭。
 */
export function CommandPaletteDialog({ search, onNavigate }: { search?: ResourceSearch; onNavigate?: (href: string) => void }): ReactElement {
  const t = useTranslations('glint.palette');
  const { open, setOpen } = useCommandPalette();
  const commands = useCommands();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<InputRef>(null);
  const listId = useId();
  const optionId = (i: number): string => `${listId}-opt-${i}`;

  // 每次打开前重置查询（渲染期同步重置，避免首帧闪现上次的查询）
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) { setQuery(''); setActive(0); }
  }

  // 资源搜索：防抖 200ms；查询变化或关闭时中止上一个请求（AbortController），过期结果一律丢弃。
  // 新结果到达前保留上一批结果（避免列表抖动），searching 只控制 aria-busy 与空列表提示；查询清空或关闭时清除
  const [remote, setRemote] = useState<Command[]>([]);
  const [searching, setSearching] = useState(false);
  const latest = useRef({ search, onNavigate });
  latest.current = { search, onNavigate };
  const hasSearch = search !== undefined;
  useEffect(() => {
    const q = query.trim();
    if (!hasSearch || !open || !q) { setRemote([]); setSearching(false); return; }
    setSearching(true);
    const ctl = new AbortController();
    const timer = setTimeout(() => {
      Promise.resolve().then(() => latest.current.search!(q, ctl.signal)).then(
        (groups) => {
          if (ctl.signal.aborted) return;
          setRemote(groups.flatMap((g) => g.items.map((it): Command => ({
            id: `search:${g.group}:${it.id}`, label: it.label, group: g.group, icon: it.icon,
            run: () => latest.current.onNavigate?.(it.href),
          }))));
        },
        () => { if (!ctl.signal.aborted) setRemote([]); },
      ).finally(() => { if (!ctl.signal.aborted) setSearching(false); });
    }, SEARCH_DEBOUNCE);
    return () => { clearTimeout(timer); ctl.abort(); };
  }, [query, open, hasSearch]);

  const results = useMemo(() => arrange([...commands.filter((c) => matchCommand(c, query)), ...remote]), [commands, query, remote]);
  const current = Math.min(active, Math.max(results.length - 1, 0));

  useEffect(() => {
    // jsdom 无 scrollIntoView
    document.getElementById(optionId(current))?.scrollIntoView?.({ block: 'nearest' });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, open]);

  const run = (c: Command | undefined): void => {
    if (!c) return;
    setOpen(false);
    c.run();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>): void => {
    // 输入法组合输入中的方向键 / 回车属于输入法
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    const n = results.length;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (n) setActive((current + (e.key === 'ArrowDown' ? 1 : n - 1)) % n);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      run(results[current]);
    }
  };

  return (
    <Modal
      open={open}
      onCancel={() => setOpen(false)}
      footer={null}
      closable={false}
      destroyOnHidden
      width={560}
      style={{ top: '15vh' }}
      title={<span style={srOnly}>{t('title')}</span>}
      styles={{ header: { margin: 0 }, body: { padding: 0 }, container: { padding: 0, overflow: 'hidden' } }}
      rootClassName="glint-palette"
      focusable={{ focusTriggerAfterClose: false }}
      // rc-dialog 打开后会把焦点放到对话框容器上，盖过 autoFocus；动画结束后兜底把焦点交给输入框
      afterOpenChange={(o) => { if (o && document.activeElement !== inputRef.current?.input) inputRef.current?.focus(); }}
    >
      <div style={{ padding: space[2], borderBlockEnd: '1px solid var(--glint-border)' }}>
        <Input
          ref={inputRef}
          autoFocus
          variant="borderless"
          size="large"
          prefix={<Search size={18} aria-hidden />}
          placeholder={t('placeholder')}
          aria-label={t('title')}
          role="combobox"
          aria-expanded
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={results.length ? optionId(current) : undefined}
          value={query}
          onChange={(e) => { setQuery(e.target.value); setActive(0); }}
          onKeyDown={onKeyDown}
        />
      </div>
      <ul id={listId} role="listbox" aria-label={t('title')} aria-busy={searching} style={{ listStyle: 'none', margin: 0, padding: space[1], maxHeight: 360, overflowY: 'auto' }}>
        {results.length === 0 && (
          <li role="presentation" style={{ padding: space[3], textAlign: 'center', color: 'var(--glint-text-secondary)' }}>{t(searching ? 'searching' : 'empty')}</li>
        )}
        {results.map((c, i) => {
          const Icon = c.icon;
          const showGroup = c.group && results[i - 1]?.group !== c.group;
          return (
            <li key={c.id} role="presentation">
              {showGroup && (
                <div aria-hidden style={{ padding: `${space[1]}px ${space[2]}px`, fontSize: fontSize.small, color: 'var(--glint-text-secondary)' }}>{c.group}</div>
              )}
              <div
                id={optionId(i)}
                role="option"
                aria-selected={i === current}
                onMouseMove={() => { if (i !== current) setActive(i); }}
                onClick={() => run(c)}
                style={{
                  display: 'flex', alignItems: 'center', gap: space[1], padding: `${space[1]}px ${space[2]}px`, cursor: 'pointer',
                  borderRadius: radius.control, color: 'var(--glint-text)',
                  background: i === current ? 'var(--glint-selected-bg)' : 'transparent',
                }}
              >
                {Icon && <Icon size={16} aria-hidden />}
                <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.label}</span>
                {c.shortcut && <Keys keys={c.shortcut} />}
              </div>
            </li>
          );
        })}
      </ul>
    </Modal>
  );
}
