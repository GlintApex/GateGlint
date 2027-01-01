import { useEffect, useState, type ReactElement } from 'react';
import { generateHTML } from '@tiptap/html';
import { cleanDoc } from './cleanDoc';
import { createExtensions } from './extensions';
import { sanitizeHtml } from './sanitize';
import { RichTextStyles } from './styles';
import type { RichTextDoc } from './types';

/** 把 Tiptap JSON 渲染为 HTML 并净化：先丢弃 schema 之外的节点 / 标记，其余保留；仍无法渲染时为空 */
function render(value: RichTextDoc | null): string {
  const doc = cleanDoc(value);
  if (!doc) return '';
  try {
    return sanitizeHtml(generateHTML(doc as Parameters<typeof generateHTML>[0], createExtensions()));
  } catch {
    return '';
  }
}

/** 只读渲染：HTML 注入前一律经过 DOMPurify（见 sanitizeHtml；仅客户端） */
export function RichTextView(p: { value: RichTextDoc | null }): ReactElement {
  // 挂载后再净化：服务端与水合首帧都输出空容器，避免 hydration mismatch（DOMPurify 也只能在浏览器运行）
  const [html, setHtml] = useState('');
  useEffect(() => { setHtml(render(p.value)); }, [p.value]);
  return (
    <>
      <RichTextStyles />
      {/* 内容已净化 */}
      <div className="glint-rich-text" dangerouslySetInnerHTML={{ __html: html }} />
    </>
  );
}
