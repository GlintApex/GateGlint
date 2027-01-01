import { useMemo, type ReactElement, type ReactNode } from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { ResolvedHelp } from './context';
import { InternalLink } from './InternalLink';

/** 标题节点的文字（标题是纯文字，glint-help 保证；这里把 React 子节点拼回字符串） */
function textOf(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  return Array.isArray(node) ? node.map(textOf).join('') : '';
}

const CHAPTER_LINK = /^(?:\.\/)?([a-z0-9][a-z0-9-]*)\.md(?:#(.+))?$/;
const IMG_SRC = /^img\/([A-Za-z-]+)\/([a-z0-9][a-z0-9-]*\.(?:png|jpg|jpeg|webp|gif))$/;

/**
 * 手册正文（/help 各章、HelpDrawer、版本更新说明的条目共用）。安全：不启用原始 HTML（一律当文字显示），
 * react-markdown 默认去掉 javascript: 等协议。链接：章内锚点原样（idPrefix 时加前缀）；别的章、站内页面走应用导航；
 * 外链新窗口打开且不带 opener / referrer。截图只认 img/<语言>/<文件>（glint-help 改写），其余不渲染。
 * inline：只渲染行内内容（版本更新说明的一条），不包段落。
 */
export function HelpMarkdown({ md, h, headings, idPrefix = '', inline = false }: {
  md: string; h: ResolvedHelp; headings?: readonly { text: string; id: string }[]; idPrefix?: string; inline?: boolean;
}): ReactElement {
  const ids = useMemo(() => new Map((headings ?? []).map((x) => [x.text, `${idPrefix}${x.id}`])), [headings, idPrefix]);
  const components = useMemo<Components>(() => ({
    h2: ({ children }) => <h2 id={ids.get(textOf(children))}>{children}</h2>,
    h3: ({ children }) => <h3 id={ids.get(textOf(children))}>{children}</h3>,
    a: ({ href, children }) => {
      if (!href) return <span>{children}</span>;
      if (href.startsWith('#')) return <a href={`#${idPrefix}${href.slice(1)}`}>{children}</a>;
      const other = CHAPTER_LINK.exec(href);
      if (other) return <InternalLink h={h} path={`${h.helpPath}/${other[1]}${other[2] ? `#${other[2]}` : ''}`}>{children}</InternalLink>;
      if (/^\/(?![/\\])/.test(href)) return <InternalLink h={h} path={href}>{children}</InternalLink>;
      return <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>;
    },
    table: ({ node: _node, ...props }) => <div className="glint-help__table" tabIndex={0}><table {...props} /></div>,
    img: ({ src, alt }) => {
      const m = typeof src === 'string' ? IMG_SRC.exec(src) : null;
      return m ? <img src={`${h.imgBase}/${m[1]}/${m[2]}`} alt={alt ?? ''} loading="lazy" /> : null;
    },
    ...(inline ? { p: ({ children }) => <>{children}</> } : {}),
  }), [ids, h, idPrefix, inline]);
  return <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>{md}</ReactMarkdown>;
}
