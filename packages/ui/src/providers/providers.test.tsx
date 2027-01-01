import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { theme } from 'antd';
import { useAuth } from '@glintapex/auth-web';
import zh from '../../messages/zh.json';
import { DEFAULT_ME } from '../../test/render';
import { useAppearance, useThemeSetting } from '../theme/ThemeModeProvider';
import { APP_ACCENTS } from '../theme/tokens';
import { deriveAccent } from '../theme/contrast';
import { useOrgScope } from '../scope/OrgScope';
import { GlintClientProviders } from './GlintClientProviders';

function Probe() {
  const { status } = useAuth();
  const { current } = useOrgScope();
  const { mode } = useThemeSetting();
  const appearance = useAppearance();
  const { token } = theme.useToken();
  return <div data-testid="probe">{[status, current?.name ?? 'none', mode, appearance, token.colorPrimary].join('|')}</div>;
}

describe('GlintClientProviders', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('组合主题 > 认证 > Org：authBase、存储 key 与品牌色都传到对应 Provider', async () => {
    const fetchMock = vi.fn(async (url: string) =>
      url === '/api/auth/me' ? new Response(JSON.stringify(DEFAULT_ME), { status: 200 }) : new Response(null, { status: 404 }));
    vi.stubGlobal('fetch', fetchMock);
    window.localStorage.setItem('x.theme', 'light');
    window.localStorage.setItem('x.org', 'o2');
    render(
      <NextIntlClientProvider locale="zh" messages={zh}>
        <GlintClientProviders authBase="/api/auth/" themeStorageKey="x.theme" orgStorageKey="x.org" accent={APP_ACCENTS.lens}>
          <Probe />
        </GlintClientProviders>
      </NextIntlClientProvider>,
    );
    await waitFor(() => expect(screen.getByTestId('probe').textContent).toBe(`authenticated|Beta|light|light|${deriveAccent(APP_ACCENTS.lens, 'light').primary}`));
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/me', expect.objectContaining({ credentials: 'include' }));
  });
});
