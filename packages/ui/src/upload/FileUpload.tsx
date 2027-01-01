import { useCallback, useEffect, useRef, useState, type DragEvent, type KeyboardEvent, type ReactElement } from 'react';
import { Button, Progress, Typography, theme } from 'antd';
import { Upload } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { UploadErrorFormatter, UploadFn } from './types';
import { validateFile, type RejectReason } from './validate';

/** 已上传的文件（受控值的一项） */
export interface UploadedFile { url: string; name: string }

/** 进行中 / 失败 / 被拒的条目（组件内部状态；成功后移交给 value） */
interface Item {
  id: number; name: string; file: File;
  status: 'uploading' | 'error' | 'rejected';
  pct: number; reject?: RejectReason;
  /** 上传失败的具体原因（formatError 提供） */
  reason?: string;
}

export interface FileUploadProps {
  upload: UploadFn; accept?: string; maxSizeMB?: number; multiple?: boolean;
  /** 已上传的文件列表（受控）。上传成功追加、移除时去掉，均通过 onChange 回传新列表 */
  value: UploadedFile[];
  onChange: (next: UploadedFile[]) => void;
  /** 可选事件：单个文件上传成功时触发（在 onChange 之后） */
  onUploaded?: (r: UploadedFile) => void;
  disabled?: boolean;
  /** 可选：上传失败时显示的具体原因（见 UploadErrorFormatter） */
  formatError?: UploadErrorFormatter;
}

/**
 * 文件上传（受控）：拖拽 / 点击选择、类型与大小校验、进度、失败重试、取消。
 * 已完成的文件只存在于 `value` 中；单文件模式下新文件上传成功会替换原有文件。
 */
export function FileUpload(p: FileUploadProps): ReactElement {
  const t = useTranslations('glint');
  const { token } = theme.useToken();
  const [items, setItems] = useState<Item[]>([]);
  const [over, setOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const seq = useRef(0);
  // 进行中任务的 AbortController；取消、移除、卸载时统一中止
  const controllers = useRef(new Map<number, AbortController>());
  const onUploadedRef = useRef(p.onUploaded);
  onUploadedRef.current = p.onUploaded;
  const onChangeRef = useRef(p.onChange);
  onChangeRef.current = p.onChange;
  // 最近一次回传的列表：父组件尚未重渲染时（如两个上传在同一批次完成）以它为基准，避免后一次覆盖前一次
  const valueRef = useRef(p.value);
  valueRef.current = p.value;
  const multipleRef = useRef(p.multiple);
  multipleRef.current = p.multiple;
  const formatErrorRef = useRef(p.formatError);
  formatErrorRef.current = p.formatError;
  const emit = useCallback((next: UploadedFile[]): void => { valueRef.current = next; onChangeRef.current(next); }, []);
  const patch = useCallback((id: number, v: Partial<Item>) => setItems((xs) => xs.map((x) => (x.id === id ? { ...x, ...v } : x))), []);

  useEffect(() => {
    const map = controllers.current;
    return () => { map.forEach((c) => c.abort()); map.clear(); };
  }, []);

  const run = (it: Item): void => {
    const ctrl = new AbortController();
    controllers.current.set(it.id, ctrl);
    patch(it.id, { status: 'uploading', pct: 0, reason: undefined });
    p.upload(it.file, (pct) => { if (!ctrl.signal.aborted) patch(it.id, { pct }); }, ctrl.signal).then(
      (r) => {
        controllers.current.delete(it.id);
        if (ctrl.signal.aborted) return;
        const done = { url: r.url, name: it.name };
        setItems((xs) => xs.filter((x) => x.id !== it.id));
        emit(multipleRef.current ? [...valueRef.current, done] : [done]);
        onUploadedRef.current?.(done);
      },
      (e: unknown) => {
        controllers.current.delete(it.id);
        if (!ctrl.signal.aborted) patch(it.id, { status: 'error', reason: formatErrorRef.current?.(e) || undefined });
      },
    );
  };

  const drop = (id: number): void => {
    controllers.current.get(id)?.abort();
    controllers.current.delete(id);
    setItems((xs) => xs.filter((x) => x.id !== id));
  };

  const removeDone = (index: number): void => { emit(valueRef.current.filter((_, i) => i !== index)); };

  const accept = (list: FileList | File[] | null | undefined): void => {
    if (p.disabled) return;
    let files = Array.from(list ?? []);
    if (files.length === 0) return;
    if (!p.multiple) files = files.slice(0, 1);
    const created: Item[] = files.map((file) => {
      const reject = validateFile(file, { accept: p.accept, maxSizeMB: p.maxSizeMB }) ?? undefined;
      return { id: ++seq.current, name: file.name, file, status: reject ? 'rejected' : 'uploading', pct: 0, reject };
    });
    if (p.multiple) {
      setItems((xs) => [...xs, ...created]);
    } else if (created[0].reject) {
      // 单文件模式：新文件校验失败时保留进行中的上传，只丢弃已结束的旧条目
      setItems((xs) => [...xs.filter((x) => x.status === 'uploading'), created[0]]);
    } else {
      // 校验通过才替换进行中的条目：中止旧上传（已完成的文件在新文件上传成功后才被替换）
      controllers.current.forEach((c) => c.abort());
      controllers.current.clear();
      setItems(created);
    }
    created.filter((c) => !c.reject).forEach(run);
  };

  const onDrop = (e: DragEvent): void => { e.preventDefault(); setOver(false); accept(e.dataTransfer?.files); };
  const pick = (): void => { if (!p.disabled) inputRef.current?.click(); };
  const onKey = (e: KeyboardEvent): void => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } };

  const hint = [p.accept && t('upload.accepted', { accept: p.accept }), p.maxSizeMB !== undefined && t('upload.maxSize', { max: p.maxSizeMB })].filter(Boolean).join(' · ');

  return (
    <div>
      <div role="button" tabIndex={p.disabled ? -1 : 0} aria-disabled={p.disabled || undefined} aria-label={t('upload.dropHint')} onClick={pick} onKeyDown={onKey}
        onDragOver={(e) => { e.preventDefault(); if (!p.disabled) setOver(true); }} onDragLeave={() => setOver(false)} onDrop={onDrop}
        style={{
          display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, padding: 24, textAlign: 'center',
          cursor: p.disabled ? 'not-allowed' : 'pointer', opacity: p.disabled ? 0.6 : 1,
          border: `1px dashed ${over ? token.colorPrimary : token.colorBorder}`, borderRadius: token.borderRadiusLG,
          background: over ? token.colorPrimaryBg : token.colorBgLayout,
        }}>
        <Upload size={24} aria-hidden color={token.colorTextTertiary} />
        <Typography.Text>{t('upload.dropHint')}</Typography.Text>
        {hint && <Typography.Text type="secondary" style={{ fontSize: 12 }}>{hint}</Typography.Text>}
      </div>
      <input ref={inputRef} type="file" hidden tabIndex={-1} accept={p.accept} multiple={p.multiple} disabled={p.disabled} aria-label={t('upload.dropHint')}
        onChange={(e) => { accept(e.target.files); e.target.value = ''; }} />
      <ul aria-live="polite" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {p.value.map((f, i) => (
          <li key={`v-${i}-${f.url}`} style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 8 }}>
            <Typography.Text ellipsis style={{ flex: 1, minWidth: 0 }}>{f.name}</Typography.Text>
            <Typography.Text type="success">{t('upload.done')}</Typography.Text>
            <Button size="small" type="link" disabled={p.disabled} onClick={() => removeDone(i)}>{t('common.remove')}</Button>
          </li>
        ))}
        {items.map((it) => (
          <li key={it.id} style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 8 }}>
            <Typography.Text ellipsis style={{ flex: 1, minWidth: 0 }}>{it.name}</Typography.Text>
            {it.status === 'uploading' && (
              <>
                <Progress percent={it.pct} size="small" aria-label={t('upload.progressLabel', { name: it.name })} style={{ width: 140, margin: 0 }} />
                <Button size="small" type="link" onClick={() => drop(it.id)}>{t('common.cancel')}</Button>
              </>
            )}
            {it.status === 'error' && (
              <>
                <Typography.Text type="danger">{it.reason ?? t('upload.failed')}</Typography.Text>
                <Button size="small" type="link" disabled={p.disabled} onClick={() => run(it)}>{t('common.retry')}</Button>
              </>
            )}
            {it.status === 'rejected' && (
              <Typography.Text type="danger" role="alert">
                {it.reject === 'type' ? t('upload.typeNotAllowed', { name: it.name, accept: p.accept ?? '' }) : t('upload.tooLarge', { name: it.name, max: p.maxSizeMB ?? 0 })}
              </Typography.Text>
            )}
            {it.status !== 'uploading' && <Button size="small" type="link" disabled={p.disabled} onClick={() => drop(it.id)}>{t('common.remove')}</Button>}
          </li>
        ))}
      </ul>
    </div>
  );
}
