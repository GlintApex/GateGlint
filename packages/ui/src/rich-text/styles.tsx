import type { ReactElement } from 'react';

// 编辑区与渲染区共用样式：颜色 / 圆角 / 字体全部取自 --glint-* CSS 变量（由 token 生成）
const CSS = `
.glint-rich-text{color:var(--glint-text);font-family:var(--glint-font-family);font-size:var(--glint-font-size);line-height:1.7;word-break:break-word}
.glint-rich-text>:first-child{margin-top:0}.glint-rich-text>:last-child{margin-bottom:0}
.glint-rich-text h2{font-size:20px;margin:16px 0 8px}.glint-rich-text h3{font-size:16px;margin:12px 0 8px}
.glint-rich-text p{margin:0 0 8px}
.glint-rich-text ul,.glint-rich-text ol{padding-left:24px;margin:0 0 8px}
.glint-rich-text blockquote{margin:0 0 8px;padding:0 12px;border-left:3px solid var(--glint-border-strong);color:var(--glint-text-secondary)}
.glint-rich-text code{background:var(--glint-bg-subtle);border-radius:4px;padding:1px 4px}
.glint-rich-text pre{background:var(--glint-bg-subtle);border:1px solid var(--glint-border);border-radius:var(--glint-radius-control);padding:8px 12px;overflow:auto}
.glint-rich-text pre code{background:none;padding:0}
.glint-rich-text a{color:var(--glint-link);text-decoration:underline}
.glint-rich-text img{max-width:100%;border-radius:var(--glint-radius-control)}
.glint-rich-text .ProseMirror{outline:none;min-height:120px}
.glint-rich-text .ProseMirror p.is-editor-empty:first-child::before{content:attr(data-placeholder);color:var(--glint-text-tertiary);float:left;height:0;pointer-events:none}
.glint-rich-editor{border:1px solid var(--glint-border);border-radius:var(--glint-radius-control);background:var(--glint-bg)}
.glint-rich-editor:focus-within{border-color:var(--glint-primary)}
.glint-rich-editor__toolbar{display:flex;flex-wrap:wrap;align-items:center;gap:4px;padding:4px 8px;border-bottom:1px solid var(--glint-border)}
.glint-rich-editor__body{padding:8px 12px}
@media (prefers-reduced-motion:no-preference){.glint-rich-editor{transition:border-color var(--glint-motion-duration) var(--glint-motion-easing)}}
`;

export function RichTextStyles(): ReactElement {
  return <style data-glint-rich-text>{CSS}</style>;
}
