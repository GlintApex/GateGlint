// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { glintEnforcedCsp, glintReportOnlyCsp, glintCspNonce, summarizeCspReport, GLINT_SECURITY_HEADERS } from './csp';

const directives = (csp: string) => Object.fromEntries(csp.split('; ').map((d) => { const [k, ...v] = d.split(' '); return [k, v]; }));

describe('glint CSP', () => {
  it('强制层：外链脚本只放行 self 与显式白名单，禁止插件与 base 劫持、禁止被嵌套', () => {
    const d = directives(glintEnforcedCsp({ scriptSrc: ['https://challenges.cloudflare.com'] }));
    expect(d['script-src']).toEqual(["'self'", "'unsafe-inline'", 'https://challenges.cloudflare.com']);
    expect(d['object-src']).toEqual(["'none'"]);
    expect(d['base-uri']).toEqual(["'self'"]);
    expect(d['frame-ancestors']).toEqual(["'none'"]);
    // 强制层不能含会误伤页面的 default-src / form-action（OIDC 登录表单提交后会 302 到各 App）
    expect(d['default-src']).toBeUndefined();
    expect(d['form-action']).toBeUndefined();
  });

  it('只有开发模式才放行 eval', () => {
    expect(glintEnforcedCsp()).not.toContain('unsafe-eval');
    expect(glintEnforcedCsp({ dev: true })).toContain("'unsafe-eval'");
    expect(glintReportOnlyCsp('n')).not.toContain('unsafe-eval');
  });

  it('Report-Only 层：nonce + strict-dynamic，不放行 inline 脚本，带上报地址', () => {
    const d = directives(glintReportOnlyCsp('abc==', { frameSrc: ['https://challenges.cloudflare.com'], connectSrc: ['https://sentry.example.com'] }));
    expect(d['script-src']).toEqual(["'nonce-abc=='", "'strict-dynamic'"]);
    expect(d['default-src']).toEqual(["'self'"]);
    expect(d['frame-src']).toEqual(["'self'", 'https://challenges.cloudflare.com']);
    expect(d['connect-src']).toEqual(["'self'", 'https://sentry.example.com']);
    expect(d['report-uri']).toEqual(['/csp-report']);
    expect(directives(glintReportOnlyCsp('x', { reportUri: '/r' }))['report-uri']).toEqual(['/r']);
  });

  it('nonce 每次不同，为 16 字节 base64', () => {
    const a = glintCspNonce();
    expect(a).not.toBe(glintCspNonce());
    expect(atob(a)).toHaveLength(16);
  });

  it('静态安全头含 nosniff、Permissions-Policy、COOP，不含 CORP', () => {
    const h = Object.fromEntries(GLINT_SECURITY_HEADERS.map((x) => [x.key.toLowerCase(), x.value]));
    expect(h['x-content-type-options']).toBe('nosniff');
    expect(h['permissions-policy']).toContain('camera=()');
    expect(h['cross-origin-opener-policy']).toBe('same-origin');
    expect(h['cross-origin-resource-policy']).toBeUndefined();
  });

  it('违例报告：两种格式都只取白名单字段并截断，非法输入返回 null', () => {
    const legacy = JSON.stringify({ 'csp-report': { 'document-uri': 'https://id.example.com/zh/login', 'violated-directive': 'script-src', 'blocked-uri': 'inline', 'script-sample': 'secret', 'original-policy': 'x'.repeat(5000) } });
    expect(summarizeCspReport(legacy)).toEqual([{ 'document-uri': 'https://id.example.com/zh/login', 'violated-directive': 'script-src', 'blocked-uri': 'inline' }]);
    const modern = JSON.stringify([{ type: 'csp-violation', body: { documentURL: 'https://id.example.com/', effectiveDirective: 'script-src-elem', blockedURL: 'https://evil.example.com/' + 'a'.repeat(400), disposition: 'report' } }]);
    const [m] = summarizeCspReport(modern)!;
    expect(m['effective-directive']).toBe('script-src-elem');
    expect(m['blocked-uri']).toHaveLength(300);
    expect(m.disposition).toBe('report');
    expect(summarizeCspReport('not json')).toBeNull();
    expect(summarizeCspReport('{}')).toBeNull();
    expect(summarizeCspReport('[1,2]')).toBeNull();
  });
});
