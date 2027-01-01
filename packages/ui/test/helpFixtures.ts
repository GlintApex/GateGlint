import type { ChangelogBundle, HelpBundle, HelpChapter } from '../src/help/types';

const manifest = { docVersion: '1.3.0', appVersion: '2.0.0', updatedAt: '2026-12-08', sourceLang: 'en' };
const ch = (c: Partial<HelpChapter> & Pick<HelpChapter, 'slug' | 'title' | 'md'>): HelpChapter => ({
  order: 0, audience: [], version: '2.0.0', updatedAt: '2026-12-01', lang: 'zh-CN', status: 'translated', headings: [], ...c,
});

export const HELP_ZH: HelpBundle = {
  lang: 'zh-CN', manifest, audienceLabels: { admin: '管理员' },
  chapters: [
    ch({
      slug: 'getting-started', title: '快速上手', order: 10,
      headings: [{ depth: 2, text: '第一步', id: 'first-steps' }, { depth: 3, text: '更多', id: 'more' }],
      md: '欢迎使用。打开「账单」。\n\n## 第一步\n\n阅读 [账单](billing.md#invoices)，或看 [下文](#more)，或去 [设置](/settings)，或 [外链](https://example.com)。\n\n![截图](img/en/shot.png)\n\n### 更多\n\n| 列 | 值 |\n|---|---|\n| a | b |\n\n<b>不渲染</b>\n',
    }),
    ch({ slug: 'billing', title: '账单', order: 20, audience: ['admin'], status: 'stale', staleSections: ['invoices'], headings: [{ depth: 2, text: '发票', id: 'invoices' }], md: '## 发票\n\n下载发票。\n' }),
    ch({ slug: 'faq', title: 'FAQ', order: 30, lang: 'en', status: 'fallback', headings: [{ depth: 2, text: 'Café questions', id: 'cafe' }], md: '## Café questions\n\nAsk the barista.\n' }),
  ],
};

export const HELP_EN: HelpBundle = {
  lang: 'en', manifest, audienceLabels: { admin: 'Admin' },
  chapters: [
    { ...HELP_ZH.chapters[0]!, title: 'Getting started', lang: 'en', status: 'source', headings: [{ depth: 2, text: 'First steps', id: 'first-steps' }, { depth: 3, text: 'More', id: 'more' }], md: 'Welcome.\n\n## First steps\n\nText.\n\n### More\n\nMore.\n' },
    { ...HELP_ZH.chapters[1]!, title: 'Billing', lang: 'en', status: 'source', headings: [{ depth: 2, text: 'Invoices', id: 'invoices' }], md: '## Invoices\n\nDownload invoices (original).\n' },
    { ...HELP_ZH.chapters[2]!, status: 'source' },
  ],
};

export const LOG_ZH: ChangelogBundle = {
  lang: 'zh-CN',
  entries: [
    { version: '2.1.0', date: '2026-12-08', lang: 'zh-CN', items: [{ kind: 'feature', text: '可以下载发票（见 [账单](billing.md#invoices)）' }, { kind: 'fix', text: '邀请过期提示更清楚' }] },
    { version: '2.0.0', date: '2026-11-20', lang: 'en', summary: 'Big release', items: [{ kind: 'notice', text: 'Old API removed' }] },
  ],
};
