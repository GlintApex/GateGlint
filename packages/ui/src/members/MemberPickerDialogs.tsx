import type { ReactElement } from 'react';
import { Button, DatePicker, Form, Input, Modal, Select, Space, Tag, Typography } from 'antd';
import { useTranslations } from 'next-intl';
import { UserCell } from '../primitives/UserCell';
import type { CandidateMember, ComingSoonField } from './MemberPicker';
import type { RoleOption } from './MembersTable';

/** MemberPicker 的两个弹窗（antd Modal / Select / Form / Input）：首次打开时才加载，不进页面首屏 JS；状态由 MemberPicker 持有 */
export function MemberPickerDialogs(p: {
  roleOptions: RoleOption[]; hasInvite: boolean; multiple: boolean; comingSoonFields: ComingSoonField[];
  addOpen: boolean; closeAdd: () => void; inviteOpen: boolean; closeInvite: () => void;
  visible: CandidateMember[]; loading: boolean; picked: string[]; setPicked: (v: string[]) => void;
  role: string; setRole: (v: string) => void; email: string; setEmail: (v: string) => void; busy: boolean;
  doAdd: () => void; doInvite: () => void;
}): ReactElement {
  const t = useTranslations('glint');
  const roleSelect = <Select style={{ minWidth: 120 }} value={p.role} options={p.roleOptions} onChange={p.setRole} aria-label={t('common.role')} />;
  return (
    <>
      <Modal open={p.addOpen} title={t('members.addFromOrg')} onCancel={p.closeAdd}
        footer={[
          <Button key="c" onClick={p.closeAdd}>{t('common.cancel')}</Button>,
          <Button key="ok" type="primary" disabled={p.picked.length === 0} loading={p.busy} onClick={p.doAdd}>{t('members.add')}</Button>,
        ]}>
        <Space orientation="vertical" style={{ width: '100%' }}>
          <Select
            showSearch
            aria-label={t('members.pickPlaceholder')}
            placeholder={t('members.pickPlaceholder')}
            loading={p.loading}
            mode={p.multiple ? 'multiple' : undefined}
            value={p.multiple ? p.picked : p.picked[0]}
            onChange={(v: string | string[]) => p.setPicked(Array.isArray(v) ? v : v ? [v] : [])}
            notFoundContent={p.loading ? undefined : t('members.noCandidates')}
            optionFilterProp="label"
            style={{ width: '100%' }}
            options={p.visible.map((c) => ({ value: c.sub, label: `${c.name} <${c.email}>`, member: c }))}
            optionRender={(o) => {
              const m = (o.data as { member: CandidateMember }).member;
              return (
                <Space size="small" style={{ width: '100%', justifyContent: 'space-between' }}>
                  <UserCell name={m.name} email={m.email} seed={m.sub} />
                  {m.existingAccess && <Typography.Text type="secondary" style={{ fontSize: 12 }}>{m.existingAccess}</Typography.Text>}
                </Space>
              );
            }}
          />
          {roleSelect}
          {p.comingSoonFields.length > 0 && (
            <Form layout="vertical" disabled>
              <Typography.Text strong>{t('members.limits')} <Tag>{t('members.comingSoon')}</Tag></Typography.Text>
              {p.comingSoonFields.includes('languages') && (
                <Form.Item label={t('members.limitLanguages')} data-testid="glint-coming-soon-field" style={{ marginBottom: 8 }}>
                  <Select disabled placeholder={t('members.limitLanguagesAll')} aria-label={t('members.limitLanguages')} />
                </Form.Item>
              )}
              {p.comingSoonFields.includes('expires') && (
                <Form.Item label={t('members.expires')} data-testid="glint-coming-soon-field" style={{ marginBottom: 0 }}>
                  <DatePicker disabled placeholder={t('members.expiresNever')} aria-label={t('members.expires')} />
                </Form.Item>
              )}
            </Form>
          )}
        </Space>
      </Modal>

      {p.hasInvite && (
        <Modal open={p.inviteOpen} title={t('members.inviteNew')} onCancel={p.closeInvite}
          footer={[
            <Button key="c" onClick={p.closeInvite}>{t('common.cancel')}</Button>,
            <Button key="ok" type="primary" loading={p.busy} disabled={!p.email.trim()} onClick={p.doInvite}>{t('members.invite')}</Button>,
          ]}>
          <Form layout="vertical">
            <Form.Item label={t('common.email')} htmlFor="glint-invite-email">
              <Input id="glint-invite-email" type="email" value={p.email} onChange={(e) => p.setEmail(e.target.value)} />
            </Form.Item>
            <Form.Item label={t('common.role')}>{roleSelect}</Form.Item>
          </Form>
        </Modal>
      )}
    </>
  );
}
