/**
 * Playwright 辅助：经模拟 Gate 以指定邮箱登录 App（需先 mockGate.addUser）。
 * 注意：若该浏览器上下文已有模拟 Gate 的会话，Gate 会沿用已登录的用户而忽略 login_hint；
 * 需要切换用户时请为每个用户使用新的 browser context。
 */
export async function loginAs(page: { goto(url: string): Promise<unknown> }, opts: { appBaseUrl: string; email: string; returnTo?: string }): Promise<void> {
  const q = new URLSearchParams({ interactive: '1', login_hint: opts.email, returnTo: opts.returnTo ?? '/' });
  await page.goto(`${opts.appBaseUrl}/auth/login?${q}`);
}
