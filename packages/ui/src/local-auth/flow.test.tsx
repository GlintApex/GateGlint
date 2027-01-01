// 用真实的 Fastify 接口（内存存储）跑每个页面；接口改了而页面没跟上时，这里会失败。
// 每条测试只走一个页面流程，前置账号直接用服务端函数建好：合成一条时，在繁忙的 CI 上会超过单测超时
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import { render, screen, waitFor, cleanup, fireEvent } from '@testing-library/react';
import type { ReactElement } from 'react';
import { NextIntlClientProvider } from 'next-intl';
import { createLocalAuth, type LocalAuth } from '@glintapex/auth-local';
import { glintLocalAuthFastify } from '@glintapex/auth-local/fastify';
import { createMemoryLocalAuth } from '@glintapex/auth-local/testing';
import { GlintAuthProvider } from '@glintapex/auth-web';
import zh from '../../messages/zh.json';
import { ThemeModeProvider } from '../theme/ThemeModeProvider';
import { createLocalAuthClient, LocalAccountsPanel, LocalInvitePage, LocalPasswordForm, LocalResetPage, LocalSetupPage, LocalSignInPage } from '../index';

const ORIGIN = 'http://localhost:3000';
const IP = { ip: '192.0.2.1' };
let auth: LocalAuth;
let app: FastifyInstance;
beforeEach(async () => {
  window.history.replaceState(null, '', '/');
  const mem = createMemoryLocalAuth();
  auth = createLocalAuth({ mode: 'local', baseUrl: `${ORIGIN}/api`, webBaseUrl: ORIGIN, org: { slug: 'acme', name: 'Acme' }, ports: mem.ports, transaction: mem.transaction });
  app = Fastify();
  await app.register(glintLocalAuthFastify, { auth, prefix: '/api' });
  await app.ready();
});
afterEach(() => app.close());

/** 一个浏览器：有自己的 cookie，请求直接进 Fastify */
function browser(signedIn?: { setCookies: string[] }) {
  let cookie = signedIn?.setCookies[0]!.split(';')[0] ?? '';
  const fetchImpl = (async (url: string, init: RequestInit = {}) => {
    const res = await app.inject({
      method: (init.method ?? 'GET') as 'GET', url, payload: init.body as string | undefined,
      headers: { ...(init.headers as Record<string, string>), ...(cookie ? { cookie } : {}), origin: ORIGIN, 'sec-fetch-site': 'same-origin' },
    });
    const set = res.headers['set-cookie'];
    for (const c of Array.isArray(set) ? set : set ? [set] : []) cookie = String(c).split(';')[0]!;
    return new Response(res.body, { status: res.statusCode });
  }) as unknown as typeof fetch;
  const client = createLocalAuthClient({ authBase: '/api/auth', fetchImpl });
  return {
    principal: () => auth.resolvePrincipal({ cookieHeader: cookie }),
    me: async () => (await fetchImpl('/api/auth/me')).status,
    open(ui: (client: ReturnType<typeof createLocalAuthClient>) => ReactElement, url = '/') {
      cleanup();
      window.history.replaceState(null, '', url.replace(ORIGIN, ''));
      render(
        <NextIntlClientProvider locale="zh" messages={zh}><ThemeModeProvider>
          <GlintAuthProvider authBase="/api/auth" fetchImpl={fetchImpl}>{ui(client)}</GlintAuthProvider>
        </ThemeModeProvider></NextIntlClientProvider>,
      );
    },
  };
}
const fill = async (label: string, value: string) => { fireEvent.change(await screen.findByLabelText(label), { target: { value } }); };
/** 按可见文字或 aria-label 找按钮。不用 findByRole：它对整页逐个算可访问性，是这些测试里最慢的一步（按角色查找由各页面自己的测试覆盖） */
const button = (name: string | RegExp, scope = 'body') => waitFor(() => {
  const found = [...document.querySelectorAll<HTMLButtonElement>(`${scope} button`)].filter((b) => {
    const text = b.getAttribute('aria-label') ?? b.textContent!.trim();
    return typeof name === 'string' ? text === name : name.test(text);
  });
  expect(found, String(name)).toHaveLength(1);
  expect(found[0]!.disabled, String(name)).toBe(false);
  return found[0]!;
});
const click = async (name: string | RegExp, scope?: string) => { fireEvent.click(await button(name, scope)); };
const page = { logo: null, appName: 'Demo' };
const linkIn = async (path: string) => (await screen.findByText(new RegExp(`^${ORIGIN}/${path}#code=`))).textContent!;
const alertText = async () => (await waitFor(() => { const e = document.querySelector('[role="alert"]'); expect(e).toBeTruthy(); return e!; })).textContent;

const BOB = 'bob@example.com';
/** 前置数据：管理员 Ann */
async function seedAdmin() {
  const { code } = await auth.issueSetupCode();
  return browser(await auth.completeSetup({ code, email: 'ann@example.com', name: 'Ann', password: 'ann password 1' }, IP));
}
/** 前置数据：管理员 Ann 与已登录的成员 Bob */
async function seed() {
  const admin = await seedAdmin();
  const { code } = await auth.createInvite(await admin.principal(), { email: BOB, role: 'member' });
  const bob = browser(await auth.acceptInvite({ code, name: 'Bob', password: 'bob password 1' }, IP));
  expect(await bob.me()).toBe(200);
  return { admin, bob };
}
async function signIn(b: ReturnType<typeof browser>, password: string) {
  const go = vi.fn();
  b.open((c) => <LocalSignInPage {...page} client={c} onSignedIn={go} />, '/login?returnTo=/desk');
  await fill('邮箱', BOB); await fill('密码', password); await click(/^登\s?录$/);
  return go;
}

it('初始化：登录页提示还没有管理员；用初始化链接创建后直接登录', async () => {
  const admin = browser();
  const go = vi.fn();
  admin.open((c) => <LocalSignInPage {...page} client={c} />);
  expect(await screen.findByText(/还没有管理员账号/)).toBeTruthy();
  const { url } = await auth.issueSetupCode();
  admin.open((c) => <LocalSetupPage {...page} signInHref="/login" client={c} onSignedIn={go} />, url);
  await fill('邮箱', 'ann@example.com'); await fill('名称', 'Ann'); await fill('密码', 'ann password 1'); await fill('确认密码', 'ann password 1');
  await click('创建账号');
  await waitFor(() => expect(go).toHaveBeenCalledWith('/'));
  expect(await admin.me()).toBe(200);
});

it('邀请 → 接受：邮箱来自邀请不能改，接受后直接登录，链接只能用一次', async () => {
  const admin = await seedAdmin();
  admin.open((c) => <LocalAccountsPanel client={c} />);
  expect(await screen.findByText(/唯一可用的管理员/)).toBeTruthy();
  expect(await screen.findByText('你')).toBeTruthy(); // 账号 id 与 /auth/me 的 glintId 对得上
  await fill('邮箱', BOB); await click('生成邀请链接');
  const inviteUrl = await linkIn('invite');
  expect(await screen.findByText(BOB)).toBeTruthy();

  const bob = browser();
  const go = vi.fn();
  bob.open((c) => <LocalInvitePage {...page} signInHref="/login" client={c} onSignedIn={go} />, inviteUrl);
  expect(((await screen.findByLabelText('邮箱')) as HTMLInputElement).value).toBe(BOB);
  await fill('名称', 'Bob'); await fill('密码', 'bob password 1'); await fill('确认密码', 'bob password 1');
  await click('创建账号');
  await waitFor(() => expect(go).toHaveBeenCalledWith('/'));
  expect(await bob.me()).toBe(200);
  bob.open((c) => <LocalInvitePage {...page} signInHref="/login" client={c} />, inviteUrl);
  expect(await screen.findByText('链接已失效')).toBeTruthy();
});

it('登录 → 改密码：密码错有提示；改完当前浏览器仍登录，旧密码不能再用', async () => {
  await seed();
  const bob = browser();
  await signIn(bob, 'wrong password');
  expect(await alertText()).toBe('邮箱或密码不正确');
  const go = await signIn(bob, 'bob password 1');
  await waitFor(() => expect(go).toHaveBeenCalledWith('/desk'));

  bob.open((c) => <LocalPasswordForm client={c} />);
  await fill('当前密码', 'bob password 1'); await fill('新密码', 'bob password 2'); await fill('确认密码', 'bob password 2');
  await click('修改密码');
  expect(await screen.findByText(/密码已修改/)).toBeTruthy();
  expect(await bob.me()).toBe(200);
  await expect(auth.login({ email: BOB, password: 'bob password 1' }, IP)).rejects.toMatchObject({ code: 'invalid_credentials' });
});

it('重置：之前的登录失效，用新密码登录', async () => {
  const { admin, bob } = await seed();
  admin.open((c) => <LocalAccountsPanel client={c} />);
  await click(`生成重置链接 ${BOB}`);
  const resetUrl = await linkIn('reset');
  bob.open((c) => <LocalResetPage {...page} signInHref="/login" client={c} />, resetUrl);
  await fill('新密码', 'bob password 3'); await fill('确认密码', 'bob password 3'); await click('保存新密码');
  expect(await screen.findByText('密码已更新')).toBeTruthy();
  expect(await bob.me()).toBe(401);
  const go = await signIn(bob, 'bob password 3');
  await waitFor(() => expect(go).toHaveBeenCalledWith('/desk'));
});

it('停用：立即退出，且登录提示不说明账号状态', async () => {
  const { admin, bob } = await seed();
  admin.open((c) => <LocalAccountsPanel client={c} />);
  await click(`停用 ${BOB}`);
  await click(/^停\s?用$/, '[role="dialog"]');
  await button(`启用 ${BOB}`);
  expect(await bob.me()).toBe(401);
  await signIn(bob, 'bob password 1');
  expect(await alertText()).toBe('邮箱或密码不正确');
});
