import DOMPurify from 'dompurify';
import { isSafeUrl, isWebUrl } from './url';

/**
 * HTML 净化（DOMPurify）。**仅客户端可用**：依赖浏览器 DOM（测试中由 jsdom 提供）。
 * 没有 DOM 时直接抛错（失败即关闭），绝不原样返回未净化的 HTML；
 * 富文本组件均为 "use client"，服务端渲染阶段只会输出空容器，由客户端挂载后再净化。
 *
 * 策略：
 * - 标签 / 属性白名单（不含 class / style / srcset），仅保留富文本需要的结构；script、iframe、style、svg、math、form 等一律剔除；
 * - 去掉全部 on* 事件属性（不在属性白名单内）；
 * - href / src 仅允许 http(s)、mailto、tel 与相对路径；javascript:、vbscript:、data: 一律移除。
 *   决定：data: 图片也不放行（体积大、难审计、SVG 可携带脚本），图片请走编辑器的 upload 得到 URL；
 * - 所有 a 补 rel="noopener noreferrer"；绝对地址（外链）补 target="_blank"。
 */
const ALLOWED_TAGS = ['p', 'br', 'h1', 'h2', 'h3', 'h4', 'strong', 'b', 'em', 'i', 's', 'del', 'u', 'code', 'pre', 'blockquote', 'ul', 'ol', 'li', 'hr', 'a', 'img', 'span'];
const ALLOWED_ATTR = ['href', 'src', 'alt', 'title', 'target', 'rel', 'start'];
// DOMPurify 默认正则收窄到 http(s) / mailto / tel / 相对路径（去掉 ftp、sms 等）
const ALLOWED_URI_REGEXP = /^(?:https?:|mailto:|tel:|[^a-z]|[a-z+.-]+(?:[^a-z+.\-:]|$))/i;
const CODE_CLASS = /^language-[\w-]+$/;

type Purifier = ReturnType<typeof DOMPurify>;
let purifier: Purifier | null = null;

function getPurifier(): Purifier {
  if (purifier) return purifier;
  if (typeof window === 'undefined') throw new Error('sanitizeHtml 仅支持浏览器环境（需要 DOM）');
  const p = DOMPurify(window);
  if (!p.isSupported) throw new Error('当前环境不支持 DOMPurify');
  // class 不在白名单内；仅 code 上形如 language-xxx 的 class 通过 forceKeepAttr 放行（代码块语言标记）
  p.addHook('uponSanitizeAttribute', (node, data) => {
    if (data.attrName === 'class' && node.tagName === 'CODE' && CODE_CLASS.test(data.attrValue)) data.forceKeepAttr = true;
  });
  p.addHook('afterSanitizeAttributes', (node) => {
    for (const attr of ['href', 'src'] as const) {
      const raw = node.getAttribute?.(attr);
      if (raw != null && !isSafeUrl(raw)) node.removeAttribute(attr);
    }
    if (node.tagName === 'A') {
      node.setAttribute('rel', 'noopener noreferrer');
      const href = node.getAttribute('href');
      if (href && isWebUrl(href)) node.setAttribute('target', '_blank');
      else node.removeAttribute('target');
    }
  });
  purifier = p;
  return p;
}

export function sanitizeHtml(html: string): string {
  return getPurifier().sanitize(html, {
    ALLOWED_TAGS,
    ALLOWED_ATTR,
    ALLOWED_URI_REGEXP,
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
  });
}
