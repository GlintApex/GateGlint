import { useState, type ReactElement, type ReactNode } from 'react';
import { Alert, Input, Modal, Typography } from 'antd';
import { useTranslations } from 'next-intl';

/**
 * 确认对话框：危险态、"输入名称确认"。错误与取消约定（全包一致，见 README「错误与取消约定」）：
 * - onConfirm 抛出（已本地化的）Error：message 显示在弹窗内，保持打开；
 * - onConfirm 返回 false：用户中途取消（如重新验证弹窗被关闭），静默保持打开，不显示错误；
 * - 其它情况视为成功，由调用方把 open 置 false。
 */
export function ConfirmDialog({ open, title, description, danger, confirmText, requireTyping, onConfirm, onCancel }: {
  open: boolean; title: ReactNode; description?: ReactNode; danger?: boolean; confirmText?: string;
  requireTyping?: string; onConfirm: () => Promise<void | false> | void | false; onCancel: () => void;
}): ReactElement {
  const t = useTranslations('glint');
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mismatch = requireTyping !== undefined && typed !== requireTyping;
  const submit = async (): Promise<void> => {
    if (busy || mismatch) return;
    setError(null);
    setBusy(true);
    try { await onConfirm(); }
    catch (e) { setError(e instanceof Error && e.message ? e.message : t('primitives.confirm.failed')); }
    finally { setBusy(false); }
  };
  return (
    <Modal
      open={open} destroyOnHidden title={title} onCancel={onCancel} onOk={submit}
      okText={confirmText ?? t('common.confirm')} cancelText={t('common.cancel')}
      okButtonProps={{ danger, loading: busy, disabled: mismatch }}
      cancelButtonProps={{ disabled: busy }}
      keyboard={!busy} closable={!busy} mask={{ closable: !busy }}
      afterClose={() => { setTyped(''); setError(null); }}
    >
      {description && <Typography.Paragraph>{description}</Typography.Paragraph>}
      {requireTyping !== undefined && (
        <>
          <Typography.Paragraph type="secondary">{t('primitives.confirm.typeToConfirm', { text: requireTyping })}</Typography.Paragraph>
          <Input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={t('primitives.confirm.typePlaceholder', { text: requireTyping })} disabled={busy} onPressEnter={submit} />
        </>
      )}
      {error && <Alert type="error" showIcon title={error} style={{ marginTop: 16 }} />}
    </Modal>
  );
}
