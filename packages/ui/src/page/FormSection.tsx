import type { ReactElement, ReactNode } from 'react';
import { theme } from 'antd';
import { fontSize, space } from '../theme/tokens';

/** 表单分区：卡片式容器，标题 + 说明 + 内容 + 页脚（如保存按钮） */
export function FormSection({ title, description, children, footer }: {
  title: ReactNode; description?: ReactNode; children: ReactNode; footer?: ReactNode;
}): ReactElement {
  const { token } = theme.useToken();
  return (
    <section style={{ border: `1px solid ${token.colorBorderSecondary}`, borderRadius: token.borderRadiusLG, background: token.colorBgContainer }}>
      <div style={{ padding: space[4] }}>
        <h2 style={{ margin: 0, fontSize: fontSize.h3, fontWeight: 600, color: token.colorText }}>{title}</h2>
        {description && <div style={{ marginBlockStart: space[0], color: token.colorTextSecondary }}>{description}</div>}
        <div style={{ marginBlockStart: space[3] }}>{children}</div>
      </div>
      {footer && (
        <footer style={{
          display: 'flex', justifyContent: 'flex-end', gap: space[1], padding: `${space[2]}px ${space[4]}px`,
          borderBlockStart: `1px solid ${token.colorBorderSecondary}`, background: token.colorFillQuaternary,
        }}>{footer}</footer>
      )}
    </section>
  );
}
