import { useEffect, useRef, useState, type KeyboardEvent, type ReactElement } from 'react';
import { Button, Divider, Input, Modal, Tooltip, Typography } from 'antd';
import {
  Bold, Code, Code2, Heading2, Heading3, Image as ImageIcon, Italic, Link as LinkIcon, List, ListOrdered, Quote, Redo2, Strikethrough, Undo2,
  type LucideIcon,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import type { Editor, JSONContent } from '@tiptap/core';
import { Placeholder } from '@tiptap/extensions';
import type { UploadFn } from '../upload/types';
import { createExtensions } from './extensions';
import { isSafeImageUrl } from './url';
import { RichTextStyles } from './styles';
import type { RichTextDoc } from './types';

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
const noop = (): void => {};
/** 链接只接受 http(s) 与 mailto 绝对地址 */
function validUrl(s: string): boolean {
  try { return ['http:', 'https:', 'mailto:'].includes(new URL(s).protocol); } catch { return false; }
}

interface Btn { key: string; icon: LucideIcon; run: (e: Editor) => void; active?: (e: Editor) => boolean; disabled?: (e: Editor) => boolean }

const GROUPS: Btn[][] = [
  [
    { key: 'h2', icon: Heading2, run: (e) => e.chain().focus().toggleHeading({ level: 2 }).run(), active: (e) => e.isActive('heading', { level: 2 }) },
    { key: 'h3', icon: Heading3, run: (e) => e.chain().focus().toggleHeading({ level: 3 }).run(), active: (e) => e.isActive('heading', { level: 3 }) },
  ],
  [
    { key: 'bold', icon: Bold, run: (e) => e.chain().focus().toggleBold().run(), active: (e) => e.isActive('bold') },
    { key: 'italic', icon: Italic, run: (e) => e.chain().focus().toggleItalic().run(), active: (e) => e.isActive('italic') },
    { key: 'strike', icon: Strikethrough, run: (e) => e.chain().focus().toggleStrike().run(), active: (e) => e.isActive('strike') },
  ],
  [
    { key: 'bulletList', icon: List, run: (e) => e.chain().focus().toggleBulletList().run(), active: (e) => e.isActive('bulletList') },
    { key: 'orderedList', icon: ListOrdered, run: (e) => e.chain().focus().toggleOrderedList().run(), active: (e) => e.isActive('orderedList') },
    { key: 'blockquote', icon: Quote, run: (e) => e.chain().focus().toggleBlockquote().run(), active: (e) => e.isActive('blockquote') },
  ],
  [
    { key: 'code', icon: Code, run: (e) => e.chain().focus().toggleCode().run(), active: (e) => e.isActive('code') },
    { key: 'codeBlock', icon: Code2, run: (e) => e.chain().focus().toggleCodeBlock().run(), active: (e) => e.isActive('codeBlock') },
  ],
];

/** 富文本编辑器（Tiptap）：值为 Tiptap JSON；图片复用 upload */
export function RichTextEditor(p: {
  value: RichTextDoc | null; onChange: (doc: RichTextDoc) => void; upload?: UploadFn; placeholder?: string; readOnly?: boolean;
}): ReactElement {
  const t = useTranslations('glint');
  const onChangeRef = useRef(p.onChange);
  onChangeRef.current = p.onChange;
  const fileRef = useRef<HTMLInputElement>(null);
  const ctrlRef = useRef<AbortController | null>(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkErr, setLinkErr] = useState(false);
  const [imgErr, setImgErr] = useState(false);
  const toolbarRef = useRef<HTMLDivElement>(null);
  // roving tabindex：工具栏只有一个 tab 停靠点
  const [rover, setRover] = useState('');

  const editor = useEditor({
    extensions: [...createExtensions(), Placeholder.configure({ placeholder: p.placeholder ?? '' })],
    content: (p.value ?? '') as JSONContent | '',
    editable: !p.readOnly,
    // 避免 SSR 水合不一致：首次渲染后再创建编辑器
    immediatelyRender: false,
    editorProps: { attributes: { role: 'textbox', 'aria-multiline': 'true', 'aria-label': t('richText.editor') } },
    onUpdate: ({ editor: e }) => onChangeRef.current(e.getJSON() as RichTextDoc),
  });

  // 外部 value 变化 → 同步到编辑器（与当前内容相同则跳过，避免回声重置光标）
  useEffect(() => {
    if (!editor) return;
    const cur = editor.getJSON();
    if (p.value ? !same(p.value, cur) : !editor.isEmpty) editor.commands.setContent((p.value ?? '') as JSONContent | '', { emitUpdate: false });
  }, [editor, p.value]);
  useEffect(() => { editor?.setEditable(!p.readOnly, false); }, [editor, p.readOnly]);
  // 卸载时中止进行中的上传
  useEffect(() => () => ctrlRef.current?.abort(), []);

  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      if (!e) return null;
      const active: Record<string, boolean> = { link: e.isActive('link') };
      for (const b of GROUPS.flat()) active[b.key] = b.active?.(e) ?? false;
      return { active, canUndo: e.can().undo(), canRedo: e.can().redo() };
    },
    equalityFn: (a, b) => same(a, b),
  });

  const openLink = (): void => {
    if (!editor) return;
    setLinkUrl((editor.getAttributes('link').href as string | undefined) ?? '');
    setLinkErr(false);
    setLinkOpen(true);
  };
  const applyLink = (): void => {
    if (!editor) return;
    const url = linkUrl.trim();
    if (!validUrl(url)) { setLinkErr(true); return; }
    const chain = editor.chain().focus();
    if (editor.state.selection.empty && !editor.isActive('link')) {
      chain.insertContent({ type: 'text', text: url, marks: [{ type: 'link', attrs: { href: url } }] }).run();
    } else {
      chain.extendMarkRange('link').setLink({ href: url }).run();
    }
    setLinkOpen(false);
  };
  const removeLink = (): void => {
    editor?.chain().focus().extendMarkRange('link').unsetLink().run();
    setLinkOpen(false);
  };

  const onPickImage = (file: File | undefined): void => {
    if (!file || !p.upload || !editor) return;
    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    setImgErr(false);
    p.upload(file, noop, ctrl.signal).then(
      ({ url }) => {
        if (ctrl.signal.aborted) return;
        // 上传结果来自 App 注入的函数，仍需校验：仅 http(s) 或相对路径
        if (!isSafeImageUrl(url)) { setImgErr(true); return; }
        editor.chain().focus().setImage({ src: url, alt: file.name }).run();
      },
      () => { if (!ctrl.signal.aborted) setImgErr(true); },
    );
  };

  interface Item { key: string; icon: LucideIcon; onClick: () => void; active?: boolean; disabled: boolean }
  const noEditor = !editor;
  const groups: Item[][] = [
    ...GROUPS.map((g) => g.map((b) => ({ key: b.key, icon: b.icon, onClick: () => editor && b.run(editor), active: state?.active[b.key], disabled: noEditor }))),
    [
      { key: 'link', icon: LinkIcon, onClick: openLink, active: state?.active.link, disabled: noEditor },
      { key: 'image', icon: ImageIcon, onClick: () => fileRef.current?.click(), disabled: noEditor || !p.upload },
    ],
    [
      { key: 'undo', icon: Undo2, onClick: () => editor?.chain().focus().undo().run(), disabled: !state?.canUndo },
      { key: 'redo', icon: Redo2, onClick: () => editor?.chain().focus().redo().run(), disabled: !state?.canRedo },
    ],
  ];
  const all = groups.flat();
  const stopKey = all.find((i) => i.key === rover && !i.disabled)?.key ?? all.find((i) => !i.disabled)?.key;

  // 方向键 / Home / End 在可用按钮间移动焦点（循环）
  const onToolbarKey = (e: KeyboardEvent<HTMLDivElement>): void => {
    const btns = Array.from(toolbarRef.current?.querySelectorAll<HTMLButtonElement>('button[data-tb]:not([disabled])') ?? []);
    if (!btns.length) return;
    const cur = btns.indexOf(document.activeElement as HTMLButtonElement);
    let next: number;
    if (e.key === 'ArrowRight') next = (cur + 1) % btns.length;
    else if (e.key === 'ArrowLeft') next = (cur - 1 + btns.length) % btns.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = btns.length - 1;
    else return;
    e.preventDefault();
    btns[next].focus();
  };

  const btn = (i: Item): ReactElement => {
    const label = t(`richText.${i.key}`);
    const Icon = i.icon;
    return (
      <Tooltip key={i.key} title={label}>
        <Button
          type={i.active ? 'primary' : 'text'} size="small" aria-label={label} aria-pressed={i.active ?? undefined}
          data-tb={i.key} tabIndex={i.key === stopKey ? 0 : -1}
          disabled={i.disabled} icon={<Icon size={16} aria-hidden />} onClick={i.onClick}
        />
      </Tooltip>
    );
  };

  return (
    <div className={p.readOnly ? undefined : 'glint-rich-editor'}>
      <RichTextStyles />
      {!p.readOnly && (
        <div
          ref={toolbarRef} role="toolbar" aria-label={t('richText.toolbar')} className="glint-rich-editor__toolbar"
          onKeyDown={onToolbarKey}
          onFocus={(e) => { const k = (e.target as HTMLElement).dataset.tb; if (k) setRover(k); }}
        >
          {groups.map((g, gi) => (
            <span key={gi} style={{ display: 'contents' }}>
              {gi > 0 && <Divider orientation="vertical" />}
              {g.map(btn)}
            </span>
          ))}
          <input
            ref={fileRef} type="file" accept="image/*" hidden tabIndex={-1} aria-hidden
            onChange={(e) => { onPickImage(e.target.files?.[0]); e.target.value = ''; }}
          />
        </div>
      )}
      <div className={`glint-rich-text${p.readOnly ? '' : ' glint-rich-editor__body'}`}>
        <EditorContent editor={editor} />
      </div>
      {imgErr && <Typography.Text type="danger" role="alert" style={{ display: 'block', padding: '0 12px 8px' }}>{t('richText.imageFailed')}</Typography.Text>}
      <Modal
        open={linkOpen} title={t('richText.linkTitle')} destroyOnHidden
        okText={t('common.confirm')} cancelText={t('common.cancel')}
        onOk={applyLink} onCancel={() => setLinkOpen(false)}
        footer={(_, { OkBtn, CancelBtn }) => (
          <>
            {state?.active.link && <Button danger onClick={removeLink}>{t('richText.linkRemove')}</Button>}
            <CancelBtn /><OkBtn />
          </>
        )}
      >
        <Input
          aria-label={t('richText.linkUrl')} placeholder="https://example.com" value={linkUrl} status={linkErr ? 'error' : undefined}
          onChange={(e) => { setLinkUrl(e.target.value); setLinkErr(false); }} onPressEnter={applyLink}
        />
        {linkErr && <Typography.Text type="danger" role="alert">{t('richText.linkUrlInvalid')}</Typography.Text>}
      </Modal>
    </div>
  );
}
