import { describe, it, expect, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { GlintAuthProvider, useAuth, type GlintMe } from '@glintapex/auth-web';
import zh from '../../messages/zh.json';
import { renderUI, DEFAULT_ME } from '../../test/render';
import { OrgScopeProvider, useOrgScope } from './OrgScope';

function Current() {
  const { current, setCurrent } = useOrgScope();
  return (
    <div>
      <span data-testid="current">{current?.name ?? 'none'}</span>
      <button onClick={() => setCurrent('o2')}>pick-beta</button>
      <button onClick={() => setCurrent('ghost')}>pick-ghost</button>
    </div>
  );
}

describe('OrgScope', () => {
  it('默认第一个 Org；切换后持久化', async () => {
    renderUI(<OrgScopeProvider storageKey="t.org"><Current /></OrgScopeProvider>);
    await waitFor(() => expect(screen.getByTestId('current').textContent).toBe('Acme'));
    act(() => screen.getByText('pick-beta').click());
    expect(screen.getByTestId('current').textContent).toBe('Beta');
    expect(window.localStorage.getItem('t.org')).toBe('o2');
  });

  it('从存储恢复；存储的 Org 已不在列表中时回退到第一个', async () => {
    window.localStorage.setItem('t.org', 'o2');
    const r = renderUI(<OrgScopeProvider storageKey="t.org"><Current /></OrgScopeProvider>);
    await waitFor(() => expect(screen.getByTestId('current').textContent).toBe('Beta'));
    r.unmount();
    window.localStorage.setItem('t.org', 'gone');
    renderUI(<OrgScopeProvider storageKey="t.org"><Current /></OrgScopeProvider>);
    await waitFor(() => expect(screen.getByTestId('current').textContent).toBe('Acme'));
  });

  it('没有 Org 时 current 为 null', async () => {
    renderUI(<OrgScopeProvider><Current /></OrgScopeProvider>, { me: { ...DEFAULT_ME, orgs: [] } });
    await waitFor(() => expect(screen.getByTestId('current').textContent).toBe('none'));
  });

  it('localStorage 抛错时仍可切换', async () => {
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('denied'); });
    try {
      renderUI(<OrgScopeProvider><Current /></OrgScopeProvider>);
      await waitFor(() => expect(screen.getByTestId('current').textContent).toBe('Acme'));
      act(() => screen.getByText('pick-beta').click());
      expect(screen.getByTestId('current').textContent).toBe('Beta');
    } finally {
      set.mockRestore();
    }
  });

  it('setCurrent 忽略不在 orgs 中的 id（不切换、不写存储）', async () => {
    renderUI(<OrgScopeProvider storageKey="t.org"><Current /></OrgScopeProvider>);
    await waitFor(() => expect(screen.getByTestId('current').textContent).toBe('Acme'));
    act(() => screen.getByText('pick-beta').click());
    act(() => screen.getByText('pick-ghost').click());
    expect(screen.getByTestId('current').textContent).toBe('Beta');
    expect(window.localStorage.getItem('t.org')).toBe('o2');
  });

  it('me 重新加载后当前 Org 被移除：重新解析为新列表的第一个', async () => {
    let me: GlintMe = DEFAULT_ME;
    const fetchImpl = (async () => new Response(JSON.stringify(me), { status: 200 })) as unknown as typeof fetch;
    function Reload() {
      const { reload } = useAuth();
      return <button onClick={reload}>reload</button>;
    }
    render(
      <NextIntlClientProvider locale="zh" messages={zh}>
        <GlintAuthProvider fetchImpl={fetchImpl}>
          <OrgScopeProvider storageKey="t.org"><Current /><Reload /></OrgScopeProvider>
        </GlintAuthProvider>
      </NextIntlClientProvider>,
    );
    await waitFor(() => expect(screen.getByTestId('current').textContent).toBe('Acme'));
    act(() => screen.getByText('pick-beta').click());
    expect(screen.getByTestId('current').textContent).toBe('Beta');
    me = { ...DEFAULT_ME, orgs: [{ id: 'o3', gateOrgId: '0192f3a4-5b6c-7d8e-9f01-0000000000a3', name: 'Gamma' }, DEFAULT_ME.orgs[0]!] };
    act(() => screen.getByText('reload').click());
    await waitFor(() => expect(screen.getByTestId('current').textContent).toBe('Gamma'));
  });
});
