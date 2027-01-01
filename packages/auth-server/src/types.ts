// SDK 与 App 之间的契约：SDK 负责认证流程，App 通过端口负责数据存储

export interface ShadowUser { id: string; issuer: string; sub: string; email: string; name: string; picture: string | null; disabled: boolean }
export interface LocalOrg { id: string; gateOrgId: string; name: string; /** 可选；未存储时省略 */ logo?: string | null }

export interface UserSync {
  /** 必须同时清除禁用标记 */
  upsertUser(input: { issuer: string; sub: string; email: string; name: string; picture: string | null }): Promise<string>;
  getUser(userId: string): Promise<ShadowUser | null>;
  findUserId(issuer: string, sub: string): Promise<string | null>;
  setDisabled(userId: string, disabled: boolean): Promise<void>;
  /**
   * logo：Gate 下发的绝对地址。三态：字段缺失（undefined）= 未提供，保留旧值不改；null = 无/已清除，须清除旧值；
   * 字符串 = 当前 logo。旧实现忽略该字段即可。
   */
  upsertOrg(input: { issuer: string; gateOrgId: string; slug: string; name: string; logo?: string | null }): Promise<string>;
  findOrgId(issuer: string, gateOrgId: string): Promise<string | null>;
  /**
   * 可选（0.7.9）：Gate 软删除了组织（org.deleted 事件）。App 据此清理 / 归档本地组织数据；
   * 成员的访问撤销另以 app_access.revoked 下发，无需在这里处理。未实现则忽略该事件
   */
  deleteOrg?(input: { issuer: string; gateOrgId: string; localOrgId: string }): Promise<void>;
  getOrgs(orgIds: string[]): Promise<LocalOrg[]>;
}

/**
 * idToken：登录时 Gate 签发的 ID Token，只存在服务端会话里（cookie 只放随机 token）；登出时作为 id_token_hint，
 * Gate 据此不再弹登出确认页。可选：未持久化该字段的 store 照常工作，只是登出时仍会看到确认页。
 */
export interface SessionRecord { id: string; userId: string; issuer: string; gateSid: string | null; expiresAt: Date; idToken?: string | null }
export interface SessionStore {
  create(r: SessionRecord): Promise<void>;
  find(id: string): Promise<SessionRecord | null>;
  delete(id: string): Promise<void>;
  deleteByGateSid(issuer: string, gateSid: string): Promise<number>;
  deleteByUser(userId: string): Promise<number>;
  /** 删除 expiresAt < before 的会话，返回删除数量；由 GlintAuth.purgeExpiredSessions() 定期调用 */
  deleteExpired(before: Date): Promise<number>;
}

export interface AccessStore {
  /** roles：本地 orgId → 该用户在组织中的 Gate 角色（可选；旧实现可忽略第三个参数） */
  replace(userId: string, orgIds: string[], roles?: Record<string, string>): Promise<void>;
  /** role 缺省（如由 app_access.granted 事件触发）时必须保留既有 role、不得清空；下次登录同步时更新 */
  add(userId: string, orgId: string, role?: string): Promise<void>;
  remove(userId: string, orgId: string): Promise<void>;
  list(userId: string): Promise<string[]>;
  /** 可选：返回本地 orgId → 角色；未实现则 /auth/me 不带 role */
  roles?(userId: string): Promise<Record<string, string>>;
}

export interface PatResolver { resolve(token: string): Promise<string | null> }

export interface GlintAuthPorts {
  users: UserSync;
  sessions: SessionStore;
  access: AccessStore;
  pats?: PatResolver;
  onDeprovisioned?(userId: string): Promise<void>;
}

export interface Principal { userId: string; glintId: string; issuer: string; email: string; name: string; orgIds: string[]; via: 'session' | 'pat'; /** 仅 via='session'：当前会话 id（cookie token 的 sha256） */ sessionId?: string }

export interface AuthResponse { status: number; headers?: Record<string, string>; setCookies?: string[]; body?: unknown; redirect?: string }

/** authorizeLogin 收到的声明：已校验的 ID Token 声明；启用 userInfoFallback 且 ID Token 缺 email 时已合并 userinfo */
export type LoginClaims = Readonly<Record<string, unknown>> & { readonly sub: string; readonly email: string };

export interface GlintAuthConfig {
  /** 末尾斜杠会被去掉（见 issuerTrailingSlash） */
  issuer: string;
  /**
   * issuer 末尾斜杠的处理，默认 'strip'（与以前一致）。'preserve'：discovery、ID Token / logout token / 事件的 issuer 比对都用
   * 配置的原值，用于 issuer 以 `/` 结尾的 IdP。写入端口（用户、Org、会话）的 issuer 始终是去掉末尾斜杠的值，
   * 所以切换此项不会让已有用户变成新用户。
   */
  issuerTrailingSlash?: 'strip' | 'preserve';
  /**
   * 登录前钩子：换到并校验令牌之后、写入任何数据之前调用。只有严格返回 true 才放行；否则 403，
   * 且以前登录过的人会被清空开通、删除全部会话（与"没有任何组织"的 403 相同，另加删会话）。
   * 抛错表示暂时无法判断：返回 503，不写入也不清空。不配置时不做检查。
   */
  authorizeLogin?(claims: LoginClaims): boolean | Promise<boolean>;
  /** ID Token 没有 email 时查 userinfo 端点（核对 sub 一致）并合并声明；默认 false（直接 400） */
  userInfoFallback?: boolean;
  clientId: string;
  clientSecret: string;
  /** App API 对外基址（含路径前缀，如 `https://app.example.com/api`），redirect_uri = `${baseUrl}/auth/callback`；末尾斜杠会被去掉 */
  baseUrl: string;
  /** 默认 GLINT_SCOPES；非 Gate IdP 用 'openid email profile' */
  scope?: string;
  eventsSecret?: string | null;
  /** IdP 不提供 glint_orgs 时使用 */
  defaultOrg?: { id: string; slug: string; name: string } | null;
  /**
   * 允许没有任何 Org 的用户登录（默认 false）。为 true 时：回调接受空 glint_orgs（并同步为空列表），
   * principal 的 orgIds 可为空数组，/auth/me 返回 orgs: []；已禁用用户仍被拒绝。
   * 适用于"账户中心"类应用（如 Gate 自己的控制台）。
   */
  allowNoOrg?: boolean;
  postLogoutRedirectUri?: string;
  /** 默认 'glint_session' */
  cookieName?: string;
  /** 仅测试：允许 http issuer */
  allowInsecureIssuer?: boolean;
  ports: GlintAuthPorts;
  now?: () => Date;
  /**
   * 管理 API（gate.listMembers / invite / grantAccess）的基址，服务端调用走内网（如 `http://gate-api:4100`）；
   * 缺省用 issuer。OIDC（discovery、授权、token、JWKS）始终用公网 issuer。末尾斜杠会被去掉
   */
  gateApiBase?: string;
  /** 仅 gateApi 使用 */
  fetchImpl?: typeof fetch;
}
