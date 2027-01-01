import type { ReactElement } from 'react';
import { render, type RenderResult } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { GlintAuthProvider } from '@glintapex/auth-web';
import type { GlintMe } from '@glintapex/contracts';
import zh from '../messages/zh.json';
import en from '../messages/en.json';
import { ThemeModeProvider } from '../src/theme/ThemeModeProvider';

export const DEFAULT_ME: GlintMe = {
  user: { glintId: '0192f3a4-5b6c-7d8e-9f01-000000000001', email: 'alice@example.com', name: 'Alice', picture: null },
  orgs: [
    { id: 'o1', gateOrgId: '0192f3a4-5b6c-7d8e-9f01-0000000000a1', name: 'Acme' },
    { id: 'o2', gateOrgId: '0192f3a4-5b6c-7d8e-9f01-0000000000a2', name: 'Beta' },
  ],
};

/** 包裹 i18n + 认证 + 主题；me=null 表示未登录（401），meStatus 可模拟服务错误 */
export function renderUI(ui: ReactElement, opts: { me?: GlintMe | null; meStatus?: number | 'network-error'; locale?: 'zh' | 'en'; logoutStatus?: number } = {}): RenderResult {
  const me = opts.me === undefined ? DEFAULT_ME : opts.me;
  const fetchImpl = (async (url: string) => {
    if (opts.meStatus === 'network-error') throw new TypeError('network');
    if (String(url).endsWith('/logout')) return new Response(JSON.stringify({ endSessionUrl: null }), { status: opts.logoutStatus ?? 200 });
    if (opts.meStatus) return new Response(null, { status: opts.meStatus });
    return me ? new Response(JSON.stringify(me), { status: 200 }) : new Response(null, { status: 401 });
  }) as unknown as typeof fetch;
  const locale = opts.locale ?? 'zh';
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === 'zh' ? zh : en}>
      <ThemeModeProvider>
        <GlintAuthProvider fetchImpl={fetchImpl}>{ui}</GlintAuthProvider>
      </ThemeModeProvider>
    </NextIntlClientProvider>,
  );
}
