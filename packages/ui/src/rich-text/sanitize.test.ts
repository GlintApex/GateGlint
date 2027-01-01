import { describe, it, expect } from 'vitest';
import { sanitizeHtml } from './sanitize';

const parse = (html: string): HTMLElement => {
  const d = document.createElement('div');
  d.innerHTML = html;
  return d;
};

describe('sanitizeHtml', () => {
  it('去掉 script / iframe / style 等标签', () => {
    const out = sanitizeHtml('<p>ok</p><script>alert(1)</script><iframe src="https://example.com"></iframe><style>p{}</style>');
    expect(out).toBe('<p>ok</p>');
  });

  it('去掉所有 on* 事件属性', () => {
    const el = parse(sanitizeHtml('<img src="https://example.com/a.png" onerror="alert(1)"><p onclick="x()" onmouseover="y()">t</p>'));
    for (const n of Array.from(el.querySelectorAll('*'))) {
      expect(n.getAttributeNames().filter((a) => a.startsWith('on'))).toEqual([]);
    }
  });

  it.each([
    'javascript:alert(1)',
    ' JaVaScRiPt:alert(1)',
    'java\tscript:alert(1)',
    'vbscript:msgbox(1)',
    'data:text/html;base64,PHNjcmlwdD4=',
  ])('a[href=%j] 的危险协议被移除', (href) => {
    const a = parse(sanitizeHtml(`<a href="${href}">x</a>`)).querySelector('a');
    expect(a?.getAttribute('href') ?? null).toBeNull();
  });

  it.each([
    'jav&#x61;script&colon;alert(1)',
    '&#106;avascript:alert(1)',
    '&#x6A;&#x61;vascript&#58;alert(1)',
    '\u0001javascript:alert(1)',
    'JAVASCRIPT:alert(1)',
  ])('实体 / 大小写 / 控制字符混淆的 javascript:（%s）被移除', (href) => {
    const a = parse(sanitizeHtml(`<a href="${href}">x</a>`)).querySelector('a');
    expect(a?.getAttribute('href') ?? null).toBeNull();
  });

  it('srcset / style / object / embed / iframe / svg onload 全被剔除', () => {
    const out = sanitizeHtml('<img src="https://example.com/a.png" srcset="javascript:alert(1) 1x" style="background:url(javascript:alert(1))"><p style="color:red">s</p><object data="https://example.com/x"></object><embed src="https://example.com/x"><iframe srcdoc="<script>1</script>"></iframe><svg onload="alert(1)"><circle/></svg>');
    expect(out).not.toMatch(/srcset|style|<object|<embed|<iframe|<svg|onload|<circle/i);
    expect(out).toContain('<p>s</p>');
  });

  it('只有 target 没有 rel 的链接补 rel；内部链接的 target 被去掉', () => {
    const el = parse(sanitizeHtml('<a href="https://example.com" target="_blank">e</a><a href="/in" target="_blank">i</a>'));
    const [e, i] = Array.from(el.querySelectorAll('a'));
    expect(e.getAttribute('rel')).toBe('noopener noreferrer');
    expect(i.getAttribute('rel')).toBe('noopener noreferrer');
    expect(i.getAttribute('target')).toBeNull();
  });

  it('class 一律剥离，仅 code 上的 language-* 保留', () => {
    const el = parse(sanitizeHtml('<p class="x">p</p><a href="/a" class="language-ts">a</a><pre><code class="language-ts">c</code></pre><pre><code class="language-ts evil">d</code></pre><pre><code class="a language-x">e</code></pre>'));
    expect(el.querySelector('p')?.hasAttribute('class')).toBe(false);
    expect(el.querySelector('a')?.hasAttribute('class')).toBe(false);
    const codes = Array.from(el.querySelectorAll('code'));
    expect(codes[0].getAttribute('class')).toBe('language-ts');
    expect(codes[1].hasAttribute('class')).toBe(false);
    expect(codes[2].hasAttribute('class')).toBe(false);
  });

  it('img 的 javascript: 与 data: 来源被移除（data: 图片一律不放行，应走 upload）', () => {
    for (const src of ['javascript:alert(1)', 'data:image/png;base64,AAAA', 'data:image/svg+xml,<svg onload=alert(1)>']) {
      const img = parse(sanitizeHtml(`<img src="${src}" alt="x">`)).querySelector('img');
      expect(img?.getAttribute('src') ?? null).toBeNull();
    }
  });

  it('保留 https / mailto / 相对路径', () => {
    const el = parse(sanitizeHtml('<a href="https://example.com/x">a</a><a href="mailto:a@example.com">b</a><a href="/p">c</a><img src="https://example.com/a.png" alt="i">'));
    expect(Array.from(el.querySelectorAll('a')).map((a) => a.getAttribute('href'))).toEqual(['https://example.com/x', 'mailto:a@example.com', '/p']);
    expect(el.querySelector('img')?.getAttribute('src')).toBe('https://example.com/a.png');
  });

  it('所有 a 补 rel；外链 target=_blank', () => {
    const el = parse(sanitizeHtml('<a href="https://example.com">e</a><a href="/in">i</a><a href="https://example.com" rel="opener" target="_self">o</a>'));
    const [e, i, o] = Array.from(el.querySelectorAll('a'));
    expect(e.getAttribute('rel')).toBe('noopener noreferrer');
    expect(e.getAttribute('target')).toBe('_blank');
    expect(i.getAttribute('rel')).toBe('noopener noreferrer');
    expect(i.getAttribute('target')).toBeNull();
    expect(o.getAttribute('rel')).toBe('noopener noreferrer');
    expect(o.getAttribute('target')).toBe('_blank');
  });

  it('保留富文本结构标签', () => {
    const html = '<h2>t</h2><p><strong>b</strong><em>i</em><s>s</s><code>c</code></p><ul><li>a</li></ul><ol><li>b</li></ol><blockquote><p>q</p></blockquote><pre><code>x</code></pre>';
    expect(sanitizeHtml(html)).toBe(html);
  });

  it('mXSS 与嵌套畸形输入不产生脚本', () => {
    const out = sanitizeHtml('<svg><p><style><img src=x onerror=alert(1)></style></p></svg><math><mi xlink:href="javascript:alert(1)">x</mi></math><form action="javascript:alert(1)"><input></form>');
    expect(out).not.toMatch(/onerror|javascript:|<svg|<math|<form|<input/i);
  });
});
