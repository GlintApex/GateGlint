// 测试用的手册树：临时目录里放 docs/help、messages、app 路由与应用源码
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadConfig, type LoadedConfig } from './config.js';

export interface Fixture { dir: string; help: string; cfg: () => LoadedConfig; write: (rel: string, content: string | Buffer) => void; read: (rel: string) => string; rm: (rel: string) => void }

export const PNG = Buffer.from('89504e470d0a1a0a', 'hex');

export function makeFixture(overrides: Record<string, unknown> = {}): Fixture {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'glint-help-'));
  const write = (rel: string, content: string | Buffer): void => {
    const f = path.join(dir, rel);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, content);
  };
  const config = {
    sourceLang: 'en', targetLangs: ['zh-CN', 'ja'], fallbackLang: 'en',
    outDir: '../../web/content', publicDir: '../../web/public',
    audience: { admin: { en: 'Admin', 'zh-CN': '管理员' } },
    messages: { dir: '../../web/messages' }, routesDir: '../../web/app', roles: { owner: 'roles.owner' },
    appLocales: ['en', 'zh', 'ja'], linkScan: ['../../web/src'],
    ...overrides,
  };
  write('docs/help/help.config.json', JSON.stringify(config, null, 2));
  write('web/messages/en.json', JSON.stringify({ nav: { billing: 'Billing', greet: 'Hi {name}' }, roles: { owner: 'Owner' } }));
  write('web/messages/zh.json', JSON.stringify({ nav: { billing: '账单', greet: '你好 {name}' }, roles: { owner: '所有者' } }));
  write('web/messages/ja.json', JSON.stringify({ nav: { billing: '請求' } }));
  write('web/app/(main)/billing/page.tsx', 'export default function P() { return null; }');
  write('web/app/o/[org]/page.tsx', 'export default function P() { return null; }');
  write('web/src/Page.tsx', '<HelpLink slug="billing" anchor="invoices">x</HelpLink>');
  write('docs/help/en/getting-started.md', `---
title: Getting started
order: 10
---
Welcome. Open {{ui:nav.billing}} at {{route:/billing}} as {{role:owner}}. See [[Project]].

## First steps {#first-steps}

Read [billing](billing.md#invoices) and [below](#more).

![The billing page](img/shot.png)

### More {#more}

\`{{ui:not.processed}}\` stays.
`);
  write('docs/help/en/billing.md', `---
title: Billing
order: 20
audience: [admin]
---
## Invoices {#invoices}

Download invoices from [the page](/o/acme).
`);
  write('docs/help/en/img/shot.png', PNG);
  write('docs/help/zh-CN/getting-started.md', `---
title: 快速上手
---
欢迎。在 {{route:/billing}} 打开 {{ui:nav.billing}}，身份 {{role:owner}}。见 [[Project]]。

## 第一步 {#first-steps}

阅读 [账单](billing.md#invoices) 与 [下文](#more)。

![账单页](img/shot.png)

### 更多 {#more}

正文。
`);
  write('docs/help/glossary.zh-CN.json', JSON.stringify({ Project: '项目' }));
  write('docs/help/changelog/unreleased.md', '# Unreleased\n\n- feature: Download invoices ([billing](billing.md#invoices))\n- fix: Clearer invite errors\n');
  const help = path.join(dir, 'docs/help');
  return {
    dir, help, write,
    cfg: () => loadConfig(path.join(help, 'help.config.json')),
    read: (rel) => fs.readFileSync(path.join(dir, rel), 'utf8'),
    rm: (rel) => fs.rmSync(path.join(dir, rel), { recursive: true, force: true }),
  };
}
