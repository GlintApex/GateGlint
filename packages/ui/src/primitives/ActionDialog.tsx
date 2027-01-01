import type { CSSProperties, ReactElement, ReactNode } from 'react';
import { Drawer, Modal, theme } from 'antd';
import { useTranslations } from 'next-intl';
import { space } from '../theme/tokens';

export interface ActionDialogProps {
  open: boolean;
  title: ReactNode;
  onClose: () => void;
  /** 决定类操作（批准、驳回、保存、下一条…）：固定在头部（或底部），内容滚动时始终可点 */
  actions?: ReactNode;
  /** 操作放在固定头部（默认）或固定底部 */
  actionsPlacement?: 'header' | 'footer';
  /** 弹窗（默认）或右侧抽屉 */
  kind?: 'modal' | 'drawer';
  /** 弹窗宽度 / 抽屉尺寸，默认弹窗 640、抽屉 antd 默认 */
  width?: number | string;
  /** 关闭后销毁内容，默认 true */
  destroyOnHidden?: boolean;
  /** 处理中：禁止关闭（Esc、遮罩、关闭按钮） */
  busy?: boolean;
  children: ReactNode;
}

/** 弹窗整体最大高度：视口减去上下各 24 的留白 */
const MODAL_MAX_HEIGHT = `calc(100vh - ${space[4] * 2}px)`;

/**
 * 详情 / 审阅弹窗与抽屉：决定类操作固定在头部（或底部），只有内容区滚动，整个弹窗不随内容一起滚（DESIGN.md 第 3 节「常驻控制区吸顶」）。
 * - 弹窗：居中，容器 max-height = 视口 − 48，flex 纵向排布；内容区 flex: 1 + overflow: auto。
 *   头部操作放在内容区顶部的吸顶条里（不放进 title：antd 把 title 作为对话框的可访问名称，按钮文字会混进名称）；底部操作用 antd footer。
 * - 抽屉：antd Drawer 本身头部 / 底部固定、内容区滚动；头部操作放 extra，底部操作放 footer。
 * 轻量确认请继续用 ConfirmDialog；这里用于"边看内容边做决定"的场景（素材审批、工单处理）。
 */
export function ActionDialog({
  open, title, onClose, actions, actionsPlacement = 'header', kind = 'modal', width, destroyOnHidden = true, busy, children,
}: ActionDialogProps): ReactElement {
  const t = useTranslations('glint.page');
  const { token } = theme.useToken();
  const atHeader = actions !== undefined && actions !== null && actionsPlacement === 'header';
  const atFooter = actions !== undefined && actions !== null && actionsPlacement === 'footer';
  const group = (style?: CSSProperties): ReactElement => (
    <div role="group" aria-label={t('dialogActions')} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: space[2], ...style }}>
      {actions}
    </div>
  );

  if (kind === 'drawer') {
    return (
      <Drawer
        open={open} title={title} onClose={onClose} size={width} destroyOnHidden={destroyOnHidden}
        keyboard={!busy} closable={!busy} mask={{ closable: !busy }}
        extra={atHeader ? group() : undefined}
        footer={atFooter ? group({ justifyContent: 'flex-end' }) : undefined}
      >
        {children}
      </Drawer>
    );
  }

  return (
    <Modal
      open={open} title={title} onCancel={onClose} centered width={width ?? 640} destroyOnHidden={destroyOnHidden}
      keyboard={!busy} closable={!busy} mask={{ closable: !busy }}
      footer={atFooter ? group({ justifyContent: 'flex-end' }) : null}
      styles={{
        container: { display: 'flex', flexDirection: 'column', maxHeight: MODAL_MAX_HEIGHT },
        body: { flex: '1 1 auto', minHeight: 0, overflowY: 'auto' },
      }}
    >
      {atHeader && group({
        // 内容区是滚动容器：吸在它的顶部（top: 0），底色与弹窗一致，下方分隔线
        position: 'sticky', top: 0, zIndex: 1, background: token.colorBgElevated,
        paddingBlockEnd: space[2], marginBlockEnd: space[3], borderBlockEnd: '1px solid var(--glint-border)',
      })}
      {children}
    </Modal>
  );
}
