import { useState, type ReactElement, type ReactNode } from 'react';
import { App, Button, Popconfirm, Select, Space, Table, Tag, Typography } from 'antd';
import { useTranslations } from 'next-intl';
import { RoleTag } from '../primitives/Tags';
import { UserCell } from '../primitives/UserCell';

export interface MemberRow {
  /** App 内的行主键（可以是本地主键） */
  id: string;
  /**
   * 成员的 Glint ID（OIDC sub）：作为头像色块的 seed，保证同一个人在各 App、UserMenu 与成员表里颜色一致。
   * 必须是 Glint ID，不要传 App 本地主键。
   */
  glintId: string;
  email: string; name: string; role: string;
  /** 头像地址（Glint 头像）；缺省或加载失败时回退首字母色块 */
  avatarUrl?: string | null;
  /** 继承而来（如 Org 角色带入）：只读，并显示「继承」标签 */
  inherited?: boolean;
  /** 只读但不显示标签（如当前用户无权管理的 owner）：角色不可改、没有移除 */
  readOnly?: boolean;
  source?: ReactNode;
  /** 可选：来源文字（Direct / Inherited from studio …），在 showSourceColumn 时成列显示 */
  sourceLabel?: ReactNode;
  /** 可选：成员下方的小字说明（如"另有 studio Contributor"） */
  note?: ReactNode;
}
export interface RoleOption { value: string; label: ReactNode }

/** 数据无关的成员表：数据与操作全部由 App 注入；继承成员与 readOnly 行只读 */
export function MembersTable(props: {
  members: MemberRow[];
  loading?: boolean;
  roleOptions: RoleOption[];
  canManage: boolean;
  onChangeRole: (m: MemberRow, role: string) => Promise<void>;
  /** 返回 false 表示用户中途取消（如重新验证弹窗被关闭）：不显示「已移除」提示 */
  onRemove: (m: MemberRow) => Promise<void | false>;
  /** 显示"来源"列（取 MemberRow.sourceLabel）；默认不显示，保持兼容 */
  showSourceColumn?: boolean;
}): ReactElement {
  const t = useTranslations('glint');
  const { message } = App.useApp();
  const run = async (fn: () => Promise<void | false>, ok?: string) => {
    try {
      const r = await fn();
      if (ok && r !== false) message.success(ok);
    } catch (e) {
      message.error(t('members.actionFailed', { error: e instanceof Error ? e.message : String(e) }));
    }
  };
  // 正在修改角色的行：期间禁用该行的角色选择，避免重复提交
  const [pending, setPending] = useState<ReadonlySet<string>>(() => new Set());
  const changeRole = async (m: MemberRow, role: string): Promise<void> => {
    setPending((p) => new Set(p).add(m.id));
    try {
      await run(() => props.onChangeRole(m, role));
    } finally {
      setPending((p) => { const n = new Set(p); n.delete(m.id); return n; });
    }
  };
  const editable = (m: MemberRow): boolean => props.canManage && !m.inherited && !m.readOnly;
  // 只有 App 给了标签文案才覆盖 RoleTag 的默认本地化
  const labelOf = (role: string): ReactNode => props.roleOptions.find((o) => o.value === role)?.label;

  return (
    <Table<MemberRow>
      rowKey="id"
      loading={props.loading}
      dataSource={props.members}
      pagination={false}
      columns={[
        {
          title: t('members.member'),
          key: 'member',
          render: (_, m) => (
            <Space orientation="vertical" size={0}>
              <UserCell name={m.name} email={m.email} avatarUrl={m.avatarUrl} seed={m.glintId} />
              {m.note && <Typography.Text type="secondary" style={{ fontSize: 12 }}>{m.note}</Typography.Text>}
            </Space>
          ),
        },
        {
          title: t('common.role'),
          dataIndex: 'role',
          render: (_, m) =>
            !editable(m) ? (
              <Space size="small" wrap>
                <RoleTag role={m.role} label={labelOf(m.role)} />
                {m.inherited && <Tag variant="filled">{t('members.inherited')}</Tag>}
                {m.source}
              </Space>
            ) : (
              // source 槽位在可编辑行同样渲染（P4 把「应用开关」等行内自定义内容放在这里）
              <Space size="small">
                <Select size="small" style={{ minWidth: 120 }} value={m.role} options={props.roleOptions}
                  aria-label={`${t('common.role')} ${m.email}`} disabled={pending.has(m.id)}
                  onChange={(role) => { void changeRole(m, role); }} />
                {m.source}
              </Space>
            ),
        },
        ...(props.showSourceColumn ? [{ title: t('members.source'), key: 'source', render: (_: unknown, m: MemberRow) => m.sourceLabel ?? null }] : []),
        ...(props.canManage
          ? [{
              title: t('common.actions'),
              key: 'actions',
              render: (_: unknown, m: MemberRow) =>
                !editable(m) ? null : (
                  <Popconfirm title={t('members.confirmRemove')} okText={t('common.confirm')} cancelText={t('common.cancel')}
                    onConfirm={() => run(() => props.onRemove(m), t('members.removed'))}>
                    <Button size="small" danger>{t('common.remove')}</Button>
                  </Popconfirm>
                ),
            }]
          : []),
      ]}
    />
  );
}
