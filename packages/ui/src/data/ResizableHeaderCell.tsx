// packages/ui/src/data/ResizableHeaderCell.tsx
import { useRef, type HTMLAttributes, type KeyboardEvent, type PointerEvent, type ReactElement } from 'react';
import { theme } from 'antd';
import { clampWidth } from './tablePrefs';

/** antd components.header.cell：带 onResizeWidth 时在右缘显示可拖拽 / 可键盘操作的分隔条 */
export interface ResizableHeaderCellProps extends HTMLAttributes<HTMLTableCellElement> {
  width?: number;
  minWidth?: number;
  resizeLabel?: string;
  onResizeWidth?: (w: number, commit: boolean) => void;
}

const STEP = 16;
const BIG_STEP = 64;

export function ResizableHeaderCell({ width, minWidth, resizeLabel, onResizeWidth, children, style, ...rest }: ResizableHeaderCellProps): ReactElement {
  const { token } = theme.useToken();
  const start = useRef<{ x: number; w: number } | null>(null);
  if (!onResizeWidth || width === undefined) return <th {...rest} style={style}>{children}</th>;

  const set = (w: number, commit: boolean): void => onResizeWidth(clampWidth(w, minWidth), commit);
  const onPointerDown = (e: PointerEvent<HTMLSpanElement>): void => {
    e.preventDefault();
    e.stopPropagation();
    start.current = { x: e.clientX, w: width };
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e: PointerEvent<HTMLSpanElement>): void => {
    if (start.current) set(start.current.w + e.clientX - start.current.x, false);
  };
  const onPointerUp = (e: PointerEvent<HTMLSpanElement>): void => {
    if (!start.current) return;
    set(start.current.w + e.clientX - start.current.x, true);
    start.current = null;
  };
  const onKeyDown = (e: KeyboardEvent<HTMLSpanElement>): void => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    set(width + d * (e.shiftKey ? BIG_STEP : STEP), true);
  };

  return (
    <th {...rest} style={{ ...style, position: 'relative' }}>
      {children}
      <span
        role="separator" aria-orientation="vertical" aria-label={resizeLabel}
        aria-valuenow={width} aria-valuemin={minWidth} tabIndex={0}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
        onKeyDown={onKeyDown} onClick={(e) => e.stopPropagation()}
        style={{
          position: 'absolute', insetBlock: 0, insetInlineEnd: -4, width: 8, cursor: 'col-resize', zIndex: 1,
          touchAction: 'none', outlineOffset: -2, borderInlineEnd: `2px solid transparent`,
        }}
        onFocus={(e) => { e.currentTarget.style.borderInlineEndColor = token.colorPrimary; }}
        onBlur={(e) => { e.currentTarget.style.borderInlineEndColor = 'transparent'; }}
      />
    </th>
  );
}
