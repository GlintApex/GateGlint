// 富文本独立入口：Tiptap 只在此入口打包，主入口不得 import 本目录
export { RichTextEditor } from './RichTextEditor';
export { RichTextView } from './RichTextView';
export { sanitizeHtml } from './sanitize';
export type { RichTextDoc } from './types';
