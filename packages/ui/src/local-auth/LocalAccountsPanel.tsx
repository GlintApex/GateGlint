import { useCallback, useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { App, Button, Form, Modal, Select, Skeleton, Tag, Typography } from 'antd';
import { useLocale, useTranslations } from 'next-intl';
import { useAuth } from '@glintapex/auth-web';
import { FormSection } from '../page/FormSection';
import { ConfirmDialog } from '../primitives/ConfirmDialog';
import { CopyField } from '../primitives/CopyField';
import { ErrorState } from '../primitives/ErrorState';
import { StatusTag } from '../primitives/Tags';
import { UserCell } from '../primitives/UserCell';
import { fontSize, space } from '../theme/tokens';
import type { LocalAccount, LocalAuthClient, LocalInvite, LocalLink, LocalRole } from './client';
import { useLocalErrorText } from './errors';
import { EmailField, useLocalClient, useSubmit } from './form';

interface Confirm { title: string; description: string; confirmText: string; run: () => Promise<void> }
interface IssuedLink extends LocalLink { title: string }

// 不用 Table：手机上要能换行，而且 antd Table 很大，账号不多时用不上
const listStyle = { listStyle: 'none', margin: 0, padding: 0 } as const;
const rowStyle = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: space[2], padding: `${space[2]}px 0`, borderBlockStart: '1px solid var(--glint-border)' } as const;
const mainStyle = { flex: '1 1 240px', minWidth: 0 } as const;
const actionsStyle = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: space[1] } as const;
const Note = ({ id, children }: { id?: string; children: ReactNode }): ReactElement =>
  <Typography.Text id={id} type="secondary" style={{ display: 'block', fontSize: fontSize.small }}>{children}</Typography.Text>;

/** 管理员的账号管理：邀请、待接受的邀请、账号列表（改角色、重置链接、停用与启用）。页面标题与权限判断由 App 负责 */
export function LocalAccountsPanel({ client }: { client?: LocalAuthClient }): ReactElement {
  const t = useTranslations('glint');
  const locale = useLocale();
  const { message } = App.useApp();
  const { me, reload: reloadMe } = useAuth();
  const api = useLocalClient(client);
  const errorText = useLocalErrorText();
  const [data, setData] = useState<{ accounts: LocalAccount[]; invites: LocalInvite[] } | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [link, setLink] = useState<IssuedLink | null>(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const [form] = Form.useForm<{ email: string; role: LocalRole }>();
  const invite = useSubmit(form);

  const seq = useRef(0);
  const loaded = useRef(false);
  const load = useCallback(async (): Promise<void> => {
    const n = ++seq.current;
    try {
      const [accounts, invites] = await Promise.all([api.listAccounts(), api.listInvites()]);
      if (n === seq.current) { loaded.current = true; setData({ accounts, invites }); }
    } catch (e) {
      if (n !== seq.current) return;
      // 刷新失败时保留现有内容：刚生成的链接可能正显示着，换成出错页就再也看不到了
      if (loaded.current) message.error(errorText(e)); else setLoadError(e);
    }
  }, [api, message, errorText]);
  useEffect(() => { void load(); return () => { seq.current++; }; }, [load]);

  if (loadError) return <ErrorState description={errorText(loadError)} onRetry={() => { setLoadError(null); void load(); }} />;
  if (!data) return <Skeleton active paragraph={{ rows: 6 }} />;

  const roleOptions = (['member', 'admin'] as const).map((value) => ({ value, label: t(`primitives.role.${value}`) }));
  const dateTime = (iso: string): string => new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));
  const activeAdmins = data.accounts.filter((a) => a.role === 'admin' && !a.disabled).length;
  const isMe = (a: LocalAccount): boolean => a.id === me?.user.glintId;

  const ask = (c: Confirm): void => { setConfirm(c); setConfirmOpen(true); };
  const showLink = (title: string, l: LocalLink): void => { setLink({ ...l, title }); setLinkOpen(true); };
  /** 改动账号后刷新；改的是自己时，登录状态或权限也变了，要重新读取 */
  const refresh = (a?: LocalAccount): Promise<void> => { if (a && isMe(a)) { reloadMe(); return Promise.resolve(); } return load(); };
  /** 不需要确认的操作：出错时提示，并刷新（列表可能已经过时） */
  const act = async (id: string, fn: () => Promise<void>): Promise<void> => {
    setBusy(id);
    try { await fn(); } catch (e) { message.error(errorText(e)); void load(); } finally { setBusy(null); }
  };

  const sendInvite = async (v: { email: string; role: LocalRole }): Promise<void> => {
    await invite.run(async () => {
      const l = await api.createInvite(v);
      form.resetFields();
      showLink(t('localAuth.inviteLinkTitle', { email: v.email }), l);
      void load();
    });
  };
  const changeRole = (a: LocalAccount, role: LocalRole): void => {
    const run = async (): Promise<void> => { await api.setRole(a.id, role); message.success(t('localAuth.roleChanged')); await refresh(a); };
    if (isMe(a)) ask({ title: t('localAuth.demoteSelfTitle'), description: t('localAuth.demoteSelfHint'), confirmText: t('localAuth.demoteSelf'), run });
    else void act(a.id, run);
  };
  const disable = (a: LocalAccount): void => ask({
    title: t('localAuth.disableTitle', { email: a.email }), description: t(isMe(a) ? 'localAuth.disableSelfHint' : 'localAuth.disableHint'), confirmText: t('localAuth.disable'),
    run: async () => { await api.disableAccount(a.id); message.success(t('localAuth.disabled', { email: a.email })); await refresh(a); },
  });
  const enable = (a: LocalAccount): void => void act(a.id, async () => { await api.enableAccount(a.id); message.success(t('localAuth.enabled', { email: a.email })); await load(); });
  const resetLink = (a: LocalAccount): void => void act(a.id, async () => showLink(t('localAuth.resetLinkTitle', { email: a.email }), await api.createResetLink(a.id)));
  const revoke = (i: LocalInvite): void => ask({
    title: t('localAuth.revokeTitle', { email: i.email }), description: t('localAuth.revokeHint'), confirmText: t('localAuth.revoke'),
    run: async () => { await api.revokeInvite(i.id); message.success(t('localAuth.revoked')); await load(); },
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: space[3] }}>
      <FormSection title={t('localAuth.invite')} description={t('localAuth.inviteFormHint')}>
        {invite.alert}
        <Form form={form} name="local-invite-create" layout="vertical" requiredMark={false} initialValues={{ role: 'member' }} onFinish={sendInvite}
          style={{ display: 'flex', flexWrap: 'wrap', columnGap: space[2], alignItems: 'flex-start' }}>
          <div style={{ flex: '1 1 240px', maxWidth: 360 }}><EmailField autoComplete="off" /></div>
          <Form.Item name="role" label={t('common.role')} style={{ flex: '0 1 140px' }}><Select options={roleOptions} /></Form.Item>
          {/* 空标签占位，让按钮与输入框对齐 */}
          <Form.Item label=" " colon={false}><Button type="primary" htmlType="submit" loading={invite.busy}>{t('localAuth.createInviteLink')}</Button></Form.Item>
        </Form>
        <h3 style={{ margin: `0 0 ${space[1]}px`, fontSize: fontSize.body, fontWeight: 600 }}>{t('localAuth.pendingInvites')}</h3>
        {data.invites.length === 0 ? <Typography.Text type="secondary">{t('localAuth.noInvites')}</Typography.Text> : (
          <ul style={listStyle}>
            {data.invites.map((i) => (
              <li key={i.id} style={rowStyle}>
                <div style={mainStyle}>
                  <Typography.Text style={{ overflowWrap: 'anywhere' }}>{i.email}</Typography.Text>
                  <Note>{t('localAuth.inviteMeta', { role: t(`primitives.role.${i.role}`), date: dateTime(i.expiresAt) })}</Note>
                </div>
                <Button size="small" aria-label={`${t('localAuth.revoke')} ${i.email}`} onClick={() => revoke(i)}>{t('localAuth.revoke')}</Button>
              </li>
            ))}
          </ul>
        )}
      </FormSection>

      <FormSection title={t('localAuth.accounts')}>
        <ul style={listStyle}>
          {data.accounts.map((a) => {
            const last = activeAdmins === 1 && a.role === 'admin' && !a.disabled;
            const noteId = last ? `local-last-admin-${a.id}` : undefined;
            return (
              <li key={a.id} style={rowStyle}>
                <div style={mainStyle}>
                  <UserCell name={a.name} email={a.email} seed={a.id} extra={<>
                    {isMe(a) && <Tag variant="filled">{t('localAuth.you')}</Tag>}
                    {a.disabled && <StatusTag status="disabled" />}
                  </>} />
                  {last ? <Note id={noteId}>{t('localAuth.lastAdmin')}</Note>
                    : a.lastLoginAt && <Note>{t('localAuth.lastSignIn', { date: dateTime(a.lastLoginAt) })}</Note>}
                </div>
                <div style={actionsStyle}>
                  <Select<LocalRole> size="small" style={{ minWidth: 104 }} value={a.role} options={roleOptions} disabled={last || busy === a.id}
                    aria-label={`${t('common.role')} ${a.email}`} aria-describedby={noteId} onChange={(role) => changeRole(a, role)} />
                  {a.disabled
                    ? <Button size="small" disabled={busy === a.id} aria-label={`${t('localAuth.enable')} ${a.email}`} onClick={() => enable(a)}>{t('localAuth.enable')}</Button>
                    : <>
                        <Button size="small" disabled={busy === a.id} aria-label={`${t('localAuth.createResetLink')} ${a.email}`} onClick={() => resetLink(a)}>{t('localAuth.createResetLink')}</Button>
                        <Button size="small" danger disabled={last || busy === a.id} aria-label={`${t('localAuth.disable')} ${a.email}`} aria-describedby={noteId} onClick={() => disable(a)}>{t('localAuth.disable')}</Button>
                      </>}
                </div>
              </li>
            );
          })}
        </ul>
      </FormSection>

      <ConfirmDialog open={confirmOpen} danger title={confirm?.title} description={confirm?.description} confirmText={confirm?.confirmText}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={async () => {
          try { await confirm?.run(); } catch (e) { void load(); throw new Error(errorText(e)); }
          setConfirmOpen(false);
        }} />
      {/* 点遮罩不关闭：链接关掉就看不到了。关闭后把链接从内存里清掉 */}
      <Modal open={linkOpen} title={link?.title} destroyOnHidden mask={{ closable: false }} onCancel={() => setLinkOpen(false)} afterClose={() => setLink(null)}
        footer={<Button type="primary" onClick={() => setLinkOpen(false)}>{t('localAuth.done')}</Button>}>
        {link && <>
          <Typography.Paragraph>{t('localAuth.linkHint', { date: dateTime(link.expiresAt) })}</Typography.Paragraph>
          <CopyField value={link.url} />
        </>}
      </Modal>
    </div>
  );
}
