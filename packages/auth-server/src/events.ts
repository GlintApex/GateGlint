import type * as oc from 'openid-client';
import { GLINT_EVENT_TYPES, eventEnvelopeSchema, verifySignature } from '@glintapex/contracts';
import type { AuthResponse, GlintAuthConfig } from './types.js';
import { LogoutTokenError, verifyLogoutToken } from './backchannel.js';
import { logoField } from './orgLogo.js';

/** 撤权事件与 back-channel logout 的处理器；全部为幂等操作，重复投递无副作用 */
export function createEventHandlers(config: GlintAuthConfig, discover: () => Promise<oc.Configuration>, protocolIssuer: string) {
  const { ports } = config;

  async function deprovisionSessions(userId: string) {
    await ports.sessions.deleteByUser(userId);
    await ports.onDeprovisioned?.(userId);
  }

  async function handleEvent(rawBody: string, signature: string | undefined): Promise<AuthResponse> {
    if (!config.eventsSecret) return { status: 404, body: { error: 'events_not_configured' } };
    if (!verifySignature(signature, rawBody, config.eventsSecret)) return { status: 401, body: { error: 'invalid_signature' } };
    let json: unknown;
    try { json = JSON.parse(rawBody); } catch { return { status: 400, body: { error: 'invalid_payload' } }; }
    // 先校验信封基础字段，再按类型分派
    const env = json as { id?: unknown; type?: unknown; issuer?: unknown } | null;
    if (typeof env !== 'object' || env === null || typeof env.id !== 'string' || typeof env.type !== 'string') return { status: 400, body: { error: 'invalid_payload' } };
    if (env.issuer !== protocolIssuer) return { status: 400, body: { error: 'unknown_issuer' } };
    // 未知事件类型（Gate 比 SDK 新）：确认收到并忽略。返回非 2xx 会让 Gate 重试并阻塞该 App 的有序投递
    if (!(GLINT_EVENT_TYPES as readonly string[]).includes(env.type)) {
      console.warn('[glint-auth] ignoring unknown event type', env.type);
      return { status: 204 };
    }
    const parsed = eventEnvelopeSchema.safeParse(json);
    if (!parsed.success) return { status: 400, body: { error: 'invalid_payload' } };
    // 端口里存的 issuer 是规范化后的 config.issuer（默认与信封里的相同）
    const ev = { ...parsed.data, issuer: config.issuer };

    const userIdOf = (sub: string) => ports.users.findUserId(ev.issuer, sub);
    switch (ev.type) {
      case 'user.updated': {
        const id = await userIdOf(ev.data.sub);
        if (id) {
          // upsertUser 的契约会清除禁用标记；资料更新不得让已禁用用户复活，需恢复原状态
          const wasDisabled = (await ports.users.getUser(id))?.disabled ?? false;
          await ports.users.upsertUser({ issuer: ev.issuer, sub: ev.data.sub, email: ev.data.email, name: ev.data.name, picture: ev.data.picture });
          if (wasDisabled) await ports.users.setDisabled(id, true);
        }
        break;
      }
      case 'user.disabled': {
        const id = await userIdOf(ev.data.sub);
        if (id) { await ports.users.setDisabled(id, true); await deprovisionSessions(id); }
        break;
      }
      case 'org_member.role_changed': {
        // 角色变化：只更新已有开通的本地角色（不新增开通；移出组织时访问撤销另经 app_access.revoked）
        if (!ev.data.newRole) break;
        const id = await userIdOf(ev.data.sub);
        const orgId = await ports.users.findOrgId(ev.issuer, ev.data.orgId);
        if (id && orgId && (await ports.access.list(id)).includes(orgId)) await ports.access.add(id, orgId, ev.data.newRole);
        break;
      }
      case 'user.credentials_changed': {
        // 凭证变更（密码重置 / 修改、邮箱修改）：下线该用户全部 App 会话，迫使重新登录
        const id = await userIdOf(ev.data.sub);
        if (id) await deprovisionSessions(id);
        break;
      }
      case 'user.enabled': {
        const id = await userIdOf(ev.data.sub);
        if (id) await ports.users.setDisabled(id, false);
        break;
      }
      case 'app_access.granted': {
        const id = await userIdOf(ev.data.sub);
        if (id) await ports.access.add(id, await ports.users.upsertOrg({ issuer: ev.issuer, gateOrgId: ev.data.org.id, slug: ev.data.org.slug, name: ev.data.org.name, ...logoField(ev.data.org) }));
        break;
      }
      case 'app_access.revoked': {
        const id = await userIdOf(ev.data.sub);
        const orgId = await ports.users.findOrgId(ev.issuer, ev.data.orgId);
        if (id && orgId) {
          await ports.access.remove(id, orgId);
          // 失去最后一个 Org 即下线会话；allowNoOrg 时零 Org 仍是合法状态，不下线
          if (!config.allowNoOrg && (await ports.access.list(id)).length === 0) await deprovisionSessions(id);
        }
        break;
      }
      case 'org.deleted': {
        const localOrgId = await ports.users.findOrgId(ev.issuer, ev.data.orgId);
        if (localOrgId && ports.users.deleteOrg) await ports.users.deleteOrg({ issuer: ev.issuer, gateOrgId: ev.data.orgId, localOrgId });
        break;
      }
      case 'org.updated': {
        if (await ports.users.findOrgId(ev.issuer, ev.data.org.id)) {
          await ports.users.upsertOrg({ issuer: ev.issuer, gateOrgId: ev.data.org.id, slug: ev.data.org.slug, name: ev.data.org.name, ...logoField(ev.data.org) });
        }
        break;
      }
    }
    return { status: 204 };
  }

  async function backchannelLogout(logoutToken: string | undefined): Promise<AuthResponse> {
    const noStore = { 'cache-control': 'no-store' };
    const bad: AuthResponse = { status: 400, headers: noStore, body: { error: 'invalid_request' } };
    const unavailable: AuthResponse = { status: 503, headers: noStore, body: { error: 'temporarily_unavailable' } };
    if (!logoutToken) return bad;
    let result: { sid?: string; sub?: string };
    try {
      const cfg = await discover();
      const jwksUri = cfg.serverMetadata().jwks_uri;
      if (!jwksUri) return unavailable;
      result = await verifyLogoutToken(logoutToken, { issuer: protocolIssuer, clientId: config.clientId, jwksUri });
    } catch (e) {
      // 仅 token 校验失败返回 400；discovery / JWKS 拉取等基础设施故障返回 503，让 IdP 重试
      return e instanceof LogoutTokenError ? bad : unavailable;
    }
    try {
      if (result.sid) await ports.sessions.deleteByGateSid(config.issuer, result.sid);
      else if (result.sub) { const id = await ports.users.findUserId(config.issuer, result.sub); if (id) await ports.sessions.deleteByUser(id); }
      return { status: 200, headers: noStore };
    } catch {
      return unavailable;
    }
  }

  return { handleEvent, backchannelLogout };
}
