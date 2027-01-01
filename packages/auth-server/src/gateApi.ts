import type { ServiceOrgApp, ServiceOrgMember } from '@glintapex/contracts';
export interface GateMember { sub: string; email: string; name: string; picture: string | null; orgRole: string }

export class GateApiError extends Error {
  constructor(public readonly status: number, public readonly code: string) {
    super(`Gate API ${status}: ${code}`);
  }
}

export interface GateApi {
  readonly issuer: string;
  listMembers(gateOrgId: string): Promise<GateMember[]>;
  /** App 只能邀请 member（Gate 0.6.10 起 orgRole=admin → GateApiError 403 role_not_allowed；admin 经 Gate 控制台邀请） */
  invite(gateOrgId: string, input: { email: string; orgRole?: 'admin' | 'member' }, actorSub: string): Promise<{ inviteId: string; expiresAt: string }>;
  grantAccess(gateOrgId: string, sub: string, actorSub: string): Promise<void>;
  /**
   * service 客户端（kind=service）的成员管理接口，需 Gate 授予 scope `org:members`。
   * 用 service 客户端自己的 clientId / secret 创建本 GateApi；glint App 调用会得到 403 service_only
   */
  readonly service: {
    /** 组织已开通的应用 */
    listOrgApps(gateOrgId: string): Promise<ServiceOrgApp[]>;
    /** 邀请成员并预授权应用（appIds 取自 listOrgApps 的 appId；未开通 → GateApiError 422 app_not_enabled） */
    invite(gateOrgId: string, input: { email: string; orgRole?: 'admin' | 'member'; appIds?: string[] }): Promise<{ inviteId: string; expiresAt: string }>;
    /** 为成员补授权某个已开通应用；幂等（已有 → false） */
    grantAccess(gateOrgId: string, clientId: string, sub: string): Promise<boolean>;
    /** 组织全部成员与各自已开通的应用 clientId */
    listMembers(gateOrgId: string): Promise<ServiceOrgMember[]>;
  };
}

/**
 * Gate 管理 API 客户端（HTTP Basic 客户端认证；写操作带 X-Glint-Actor）。
 * gateApiBase：服务端到服务端调用的基址（如内网 `http://gate-api:4100`）；缺省用 issuer。OIDC 登录始终用公网 issuer。
 */
export function createGateApi(opts: { issuer: string; clientId: string; clientSecret: string; gateApiBase?: string | null; fetchImpl?: typeof fetch; timeoutMs?: number }): GateApi {
  const doFetch = opts.fetchImpl ?? fetch;
  const issuer = opts.issuer.replace(/\/+$/, '');
  const apiBase = (opts.gateApiBase?.trim() || issuer).replace(/\/+$/, '');
  const authorization = `Basic ${Buffer.from(`${opts.clientId}:${opts.clientSecret}`).toString('base64')}`;
  const enc = encodeURIComponent;
  const invalid = () => new GateApiError(502, 'invalid_response');
  const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

  async function call(method: string, path: string, body?: unknown, actor?: string): Promise<Record<string, unknown>> {
    let res: Response;
    let text: string;
    try {
      res = await doFetch(`${apiBase}${path}`, {
        method,
        headers: { authorization, 'content-type': 'application/json', ...(actor ? { 'x-glint-actor': actor } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(opts.timeoutMs ?? 10_000),
      });
      text = await res.text();
    } catch {
      // 网络错误或超时：Gate 暂不可用
      throw new GateApiError(503, 'gate_unavailable');
    }
    let data: unknown;
    try { data = text ? JSON.parse(text) : undefined; } catch { data = undefined; }
    if (!res.ok) throw new GateApiError(res.status, isObj(data) && typeof data.error === 'string' ? data.error : 'unknown_error');
    // 2xx 但不是 JSON 对象（如代理返回的 HTML）
    if (!isObj(data)) throw invalid();
    return data;
  }

  return {
    issuer,
    async listMembers(orgId) {
      const data = await call('GET', `/api/v1/orgs/${enc(orgId)}/apps/${enc(opts.clientId)}/members`);
      if (!Array.isArray(data.members)) throw invalid();
      return data.members as GateMember[];
    },
    async invite(orgId, input, actor) {
      const data = await call('POST', `/api/v1/orgs/${enc(orgId)}/invites`, { email: input.email, orgRole: input.orgRole ?? 'member' }, actor);
      if (typeof data.inviteId !== 'string' || typeof data.expiresAt !== 'string') throw invalid();
      return { inviteId: data.inviteId, expiresAt: data.expiresAt };
    },
    async grantAccess(orgId, sub, actor) {
      await call('POST', `/api/v1/orgs/${enc(orgId)}/apps/${enc(opts.clientId)}/access`, { sub }, actor);
    },
    service: {
      async listOrgApps(orgId) {
        const data = await call('GET', `/api/v1/service/orgs/${enc(orgId)}/apps`);
        if (!Array.isArray(data.apps)) throw invalid();
        return data.apps as ServiceOrgApp[];
      },
      async invite(orgId, input) {
        const data = await call('POST', `/api/v1/service/orgs/${enc(orgId)}/invites`, { email: input.email, orgRole: input.orgRole ?? 'member', appIds: input.appIds ?? [] });
        if (typeof data.inviteId !== 'string' || typeof data.expiresAt !== 'string') throw invalid();
        return { inviteId: data.inviteId, expiresAt: data.expiresAt };
      },
      async grantAccess(orgId, clientId, sub) {
        const data = await call('POST', `/api/v1/service/orgs/${enc(orgId)}/apps/${enc(clientId)}/access`, { sub });
        if (typeof data.granted !== 'boolean') throw invalid();
        return data.granted;
      },
      async listMembers(orgId) {
        const data = await call('GET', `/api/v1/service/orgs/${enc(orgId)}/members`);
        if (!Array.isArray(data.members)) throw invalid();
        return data.members as ServiceOrgMember[];
      },
    },
  };
}
