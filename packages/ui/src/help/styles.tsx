import type { ReactElement } from 'react';

// 手册与版本更新说明的排版：颜色 / 圆角 / 字体全部取自 --glint-* CSS 变量（暗色自动适配）。
// 双栏：目录 240 + 正文（最大 760）；≥ 992px 显示双栏，窄屏目录收进抽屉（由组件判断，这里只管宽屏布局）。
const CSS = `
.glint-help{display:flex;gap:32px;align-items:flex-start;min-width:0}
.glint-help__toc{flex:none;width:240px;position:sticky;top:72px;max-height:calc(100vh - 96px);overflow:auto;padding-inline-end:4px}
.glint-help__main{flex:1;min-width:0;max-width:760px}
.glint-help__toc ul{list-style:none;margin:0;padding:0}
.glint-help__toc li{margin:0}
.glint-help__toc a{display:block;padding:4px 8px;border-radius:var(--glint-radius-control);color:var(--glint-text);text-decoration:none;line-height:1.5}
.glint-help__toc a:hover{background:var(--glint-hover)}
.glint-help__toc a[aria-current="page"]{background:var(--glint-selected-bg);color:var(--glint-selected-text);font-weight:500}
.glint-help__toc ul ul a{padding-inline-start:20px;font-size:13px;color:var(--glint-text-secondary)}
.glint-help__toc .glint-help__search{margin-bottom:12px}
.glint-help__meta{display:flex;flex-wrap:wrap;gap:8px;align-items:center;color:var(--glint-text-secondary);font-size:13px;margin:4px 0 16px}
.glint-help__pager{display:flex;justify-content:space-between;gap:16px;margin-top:40px;padding-top:16px;border-top:1px solid var(--glint-border)}
.glint-help__pager a{display:flex;flex-direction:column;max-width:48%;color:var(--glint-link);text-decoration:none}
.glint-help__pager a span{font-size:12px;color:var(--glint-text-secondary)}
.glint-help__pager a[rel="next"]{margin-inline-start:auto;text-align:end}
.glint-help__footer{margin-top:24px;color:var(--glint-text-secondary);font-size:12px}
.glint-help__hits{list-style:none;margin:0;padding:0}
.glint-help__hits li{padding:12px 0;border-bottom:1px solid var(--glint-border)}
.glint-help__hits a{color:var(--glint-link);font-weight:500}
.glint-help__hits p{margin:4px 0 0;color:var(--glint-text-secondary)}
.glint-help__hits mark{background:var(--glint-selected-bg);color:var(--glint-text);border-radius:2px;padding:0 1px}
.glint-help-prose{color:var(--glint-text);font-family:var(--glint-font-family);font-size:var(--glint-font-size);line-height:1.75;word-break:break-word}
.glint-help-prose>:first-child{margin-top:0}
.glint-help-prose h1{font-size:26px;line-height:1.3;margin:0}
.glint-help-prose h2{font-size:20px;line-height:1.4;margin:32px 0 12px;scroll-margin-top:72px}
.glint-help-prose h3{font-size:16px;line-height:1.4;margin:24px 0 8px;scroll-margin-top:72px}
.glint-help-prose p{margin:0 0 12px}
.glint-help-prose ul,.glint-help-prose ol{padding-inline-start:24px;margin:0 0 12px}
.glint-help-prose li+li{margin-top:4px}
.glint-help-prose blockquote{margin:0 0 12px;padding:4px 12px;border-inline-start:3px solid var(--glint-border-strong);color:var(--glint-text-secondary)}
.glint-help-prose code{background:var(--glint-bg-subtle);border-radius:4px;padding:1px 4px;font-size:.92em}
.glint-help-prose pre{background:var(--glint-bg-subtle);border:1px solid var(--glint-border);border-radius:var(--glint-radius-control);padding:8px 12px;overflow:auto;margin:0 0 12px}
.glint-help-prose pre code{background:none;padding:0}
.glint-help-prose a{color:var(--glint-link);text-decoration:underline}
.glint-help-prose img{max-width:100%;height:auto;border:1px solid var(--glint-border);border-radius:var(--glint-radius-control)}
.glint-help-prose hr{border:0;border-top:1px solid var(--glint-border);margin:24px 0}
.glint-help-prose .glint-help__table{overflow-x:auto;margin:0 0 12px}
.glint-help-prose table{border-collapse:collapse;min-width:100%}
.glint-help-prose th,.glint-help-prose td{border:1px solid var(--glint-border);padding:6px 10px;text-align:start;vertical-align:top}
.glint-help-prose th{background:var(--glint-bg-subtle);font-weight:600}
.glint-help-log{list-style:none;margin:0;padding:0}
.glint-help-log>li{padding:24px 0;border-bottom:1px solid var(--glint-border)}
.glint-help-log>li:first-child{padding-top:0}
.glint-help-log h2{display:flex;flex-wrap:wrap;align-items:center;gap:8px;font-size:18px;margin:0 0 4px}
.glint-help-log ul{list-style:none;margin:12px 0 0;padding:0}
.glint-help-log ul li{display:flex;gap:8px;align-items:baseline;margin:6px 0}
.glint-help-dot{display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--glint-error);flex:none}
`;

export function HelpStyles(): ReactElement {
  return <style data-glint-help>{CSS}</style>;
}
