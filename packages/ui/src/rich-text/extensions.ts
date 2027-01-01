import StarterKit from '@tiptap/starter-kit';
import Link from '@tiptap/extension-link';
import Image from '@tiptap/extension-image';
import type { Extensions } from '@tiptap/core';

/** 编辑器与渲染共用的扩展集：保证 JSON → HTML 与编辑时的 schema 一致 */
export function createExtensions(): Extensions {
  return [
    // 链接由下方单独配置；标题仅开放 H2 / H3；underline 不在本组件范围内
    StarterKit.configure({ heading: { levels: [2, 3] }, link: false, underline: false }),
    Link.configure({
      openOnClick: false,
      autolink: false,
      // 在默认的 http / https 之外再允许 mailto；javascript: 等由 Link 的 isAllowedUri 拒绝，渲染后还会再经 DOMPurify
      protocols: ['mailto'],
      HTMLAttributes: { rel: 'noopener noreferrer', target: '_blank' },
    }),
    Image.configure({ inline: false, allowBase64: false }),
  ];
}
