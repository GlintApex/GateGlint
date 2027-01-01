import { lazy, Suspense, useMemo, useRef, useState, type ReactElement } from 'react';
import { App, Button, Space } from 'antd';
import { useTranslations } from 'next-intl';
import type { RoleOption } from './MembersTable';

export interface CandidateMember {
  sub: string; email: string; name: string;
  /** 可选：候选人当前已有的访问（如"已是 studio reviewer"），显示在候选行，帮助判断是否需要再授予 */
  existingAccess?: string;
}

/** 预留但尚未开放的授予字段：以禁用态 + "即将推出"占位显示 */
export type ComingSoonField = 'languages' | 'expires';

// 弹窗按需加载（见 MemberPickerDialogs）
const MemberPickerDialogs = lazy(() => import('./MemberPickerDialogs').then((m) => ({ default: m.MemberPickerDialogs })));

/**
 * 「从组织添加」：候选人来自 Gate（已开通本 App 的 Org 成员），选中即授予本 App 内角色；
 * 「邀请新成员」：由 App 后端代调 Gate 管理 API 发邀请。两步合成一次操作，用户不必跳转 Gate。
 */
export function MemberPicker(props: {
  loadCandidates: () => Promise<CandidateMember[]>;
  excludeSubs?: string[];
  roleOptions: RoleOption[];
  onAdd: (sub: string, role: string) => Promise<void>;
  /** 多选添加（默认单选，保持兼容） */
  multiple?: boolean;
  /** 多选时一次提交；未提供则对每个人依次调用 onAdd */
  onAddMany?: (subs: string[], role: string) => Promise<void>;
  /** 在添加弹窗显示禁用的占位字段（如限定语言、到期时间） */
  comingSoonFields?: ComingSoonField[];
  onInvite?: (email: string, role: string) => Promise<void>;
  /** 禁用：两个入口按钮都不可用（如当前用户无管理权限） */
  disabled?: boolean;
}): ReactElement {
  const t = useTranslations('glint');
  const { message } = App.useApp();
  const defaultRole = String(props.roleOptions[0]?.value ?? '');
  const [addOpen, setAddOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [candidates, setCandidates] = useState<CandidateMember[]>([]);
  const [loading, setLoading] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [role, setRole] = useState(defaultRole);
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [mounted, setMounted] = useState(false);

  // 每次打开递增；只有最新一次加载可以写入候选与 loading，旧请求（含乱序返回）一律忽略
  const loadSeq = useRef(0);
  // excludeSubs 在渲染期应用，弹窗打开后它变化也能即时生效
  const excludeKey = (props.excludeSubs ?? []).join('\n');
  const visible = useMemo(() => {
    const exclude = new Set(excludeKey ? excludeKey.split('\n') : []);
    return candidates.filter((c) => !exclude.has(c.sub));
  }, [candidates, excludeKey]);

  const fail = (e: unknown) => message.error(t('members.actionFailed', { error: e instanceof Error ? e.message : String(e) }));

  const openAdd = async () => {
    const seq = ++loadSeq.current;
    setAddOpen(true);
    setPicked([]);
    setRole(defaultRole);
    setCandidates([]);
    setLoading(true);
    try {
      const list = await props.loadCandidates();
      if (seq === loadSeq.current) setCandidates(list);
    } catch (e) {
      if (seq === loadSeq.current) fail(e);
    } finally {
      if (seq === loadSeq.current) setLoading(false);
    }
  };

  const doAdd = async () => {
    if (picked.length === 0) return;
    setBusy(true);
    try {
      if (props.multiple && props.onAddMany) await props.onAddMany(picked, role);
      else for (const sub of picked) await props.onAdd(sub, role);
      message.success(t('members.added'));
      setAddOpen(false);
    } catch (e) { fail(e); } finally { setBusy(false); }
  };

  const doInvite = async () => {
    if (!props.onInvite || !email.trim()) return;
    setBusy(true);
    try {
      await props.onInvite(email.trim(), role);
      message.success(t('members.invited'));
      setInviteOpen(false);
      setEmail('');
    } catch (e) { fail(e); } finally { setBusy(false); }
  };

  // 弹窗首次打开后保持挂载（保留关闭动画）
  if ((addOpen || inviteOpen) && !mounted) setMounted(true);

  return (
    <Space>
      <Button type="primary" disabled={props.disabled} onClick={openAdd}>{t('members.addFromOrg')}</Button>
      {props.onInvite && <Button disabled={props.disabled} onClick={() => { setRole(defaultRole); setInviteOpen(true); }}>{t('members.inviteNew')}</Button>}
      {mounted && (
        <Suspense fallback={null}>
          <MemberPickerDialogs
            roleOptions={props.roleOptions} hasInvite={props.onInvite !== undefined} multiple={props.multiple === true} comingSoonFields={props.comingSoonFields ?? []}
            addOpen={addOpen} closeAdd={() => setAddOpen(false)} inviteOpen={inviteOpen} closeInvite={() => setInviteOpen(false)}
            visible={visible} loading={loading} picked={picked} setPicked={setPicked}
            role={role} setRole={setRole} email={email} setEmail={setEmail} busy={busy}
            doAdd={() => { void doAdd(); }} doInvite={() => { void doInvite(); }}
          />
        </Suspense>
      )}
    </Space>
  );
}

