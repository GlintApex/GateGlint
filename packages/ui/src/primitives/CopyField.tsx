import { useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { App, Button, Space, Typography } from 'antd';
import { Check, Copy, Eye, EyeOff } from 'lucide-react';
import { useTranslations } from 'next-intl';

/** 只读值 + 复制按钮；secret 默认以圆点遮罩，可切换显示（复制始终复制真实值） */
export function CopyField({ value, label, secret }: { value: string; label?: ReactNode; secret?: boolean }): ReactElement {
  const t = useTranslations('glint.primitives.copy');
  const { message } = App.useApp();
  const [shown, setShown] = useState(false);
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // 卸载时清掉“已复制”复位定时器
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      message.success(t('copied'));
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1500);
    } catch { message.error(t('copyFailed')); }
  };
  const text = secret && !shown ? '•'.repeat(Math.min(Math.max(value.length, 8), 24)) : value;
  return (
    <div>
      {label && <div style={{ marginBottom: 4 }}><Typography.Text type="secondary">{label}</Typography.Text></div>}
      <Space.Compact style={{ display: 'flex' }}>
        <Typography.Text code style={{ flex: 1, minWidth: 0, wordBreak: 'break-all', padding: '4px 8px' }}>{text}</Typography.Text>
        {secret && (
          <Button icon={shown ? <EyeOff size={14} /> : <Eye size={14} />} onClick={() => setShown((v) => !v)}>
            {shown ? t('hide') : t('show')}
          </Button>
        )}
        <Button icon={copied ? <Check size={14} /> : <Copy size={14} />} onClick={copy}>{t('copy')}</Button>
      </Space.Compact>
    </div>
  );
}
