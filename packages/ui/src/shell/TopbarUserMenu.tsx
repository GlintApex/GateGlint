import { useState, type CSSProperties, type ReactElement } from 'react';
import { Dropdown, type MenuProps } from 'antd';
import { CircleUserRound, LogOut } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useAuth } from '@glintapex/auth-web';
import { Avatar } from '../primitives/Avatar';
import { fontSize } from '../theme/tokens';
import { extraMenuItems, handleExtraKey, useAccountItem, useLogoutAction, type UserMenuItem } from './userMenuShared';

const ellipsis: CSSProperties = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };
/** 原生 button 去掉默认外观（保留浏览器焦点环），只包头像 */
const triggerStyle: CSSProperties = {
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', margin: 0, padding: 0,
  border: 0, background: 'transparent', color: 'inherit', cursor: 'pointer', borderRadius: '50%',
};

/**
 * 顶栏右上角头像简单下拉：姓名 + 邮箱（不可点）、账号设置、退出登录。
 * 账号设置与退出与左下角 UserMenu 同源（同一 accountHref / onNavigate / useAuth().logout）；未登录（含加载中）不渲染。
 */
export function TopbarUserMenu({ accountHref, onNavigate, hrefOf, extraItems }: {
  accountHref: string; onNavigate: (path: string) => void;
  /** 插在「账号设置」之后的自定义项（与左下角 UserMenu 同源） */
  extraItems?: readonly UserMenuItem[];
  /** 账号设置链接的 href（如加 locale 前缀）；onNavigate 仍收到原始 accountHref */
  hrefOf?: (path: string) => string;
}): ReactElement | null {
  const t = useTranslations('glint.shell');
  const { me } = useAuth();
  const [open, setOpen] = useState(false);
  const accountItem = useAccountItem(accountHref, hrefOf);
  const logout = useLogoutAction();
  if (!me) return null;
  const { user } = me;

  const items: MenuProps['items'] = [
    {
      key: 'profile', disabled: true, icon: <CircleUserRound size={16} aria-hidden />,
      label: (
        <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0, maxWidth: 240, lineHeight: 1.3 }}>
          <span style={{ ...ellipsis, fontWeight: 500, color: 'var(--glint-text)' }}>{user.name}</span>
          <span style={{ ...ellipsis, fontSize: fontSize.small, color: 'var(--glint-text-secondary)' }}>{user.email}</span>
        </span>
      ),
    },
    { type: 'divider' },
    accountItem,
    ...extraMenuItems(extraItems, hrefOf),
    { key: 'logout', icon: <LogOut size={16} aria-hidden />, label: t('logout') },
  ];
  const onClick: NonNullable<MenuProps['onClick']> = ({ key }) => {
    setOpen(false);
    if (key === 'account') onNavigate(accountHref);
    else if (handleExtraKey(key, extraItems, onNavigate)) return;
    else if (key === 'logout') logout();
  };

  return (
    <Dropdown trigger={['click']} open={open} onOpenChange={setOpen} placement="bottomRight" menu={{ items, onClick }}>
      <button type="button" aria-haspopup="menu" aria-expanded={open} aria-label={t('userMenu')} style={triggerStyle}>
        <Avatar src={user.picture} name={user.name} seed={user.glintId} size={32} decorative />
      </button>
    </Dropdown>
  );
}
