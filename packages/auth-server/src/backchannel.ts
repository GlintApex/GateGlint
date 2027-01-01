import { createRemoteJWKSet, errors, jwtVerify } from 'jose';

const BCL_EVENT = 'http://schemas.openid.net/event/backchannel-logout';
const jwksCache = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

/** token 本身无效（与基础设施故障区分）：调用方应返回 400 */
export class LogoutTokenError extends Error {}

/** 属于“token 无效”的 jose 错误；JWKS 超时/拉取失败/JWKS 格式错误等属于基础设施故障 */
function isTokenFault(e: unknown): boolean {
  if (e instanceof LogoutTokenError) return true;
  if (!(e instanceof errors.JOSEError)) return false;
  return !(e instanceof errors.JWKSTimeout) && e.code !== 'ERR_JOSE_GENERIC' && e.code !== 'ERR_JWKS_INVALID';
}

/** OIDC Back-Channel Logout 1.0 §2.6 校验；失败抛错 */
export async function verifyLogoutToken(token: string, opts: { issuer: string; clientId: string; jwksUri: string }): Promise<{ sid?: string; sub?: string }> {
  const jwks = jwksCache.get(opts.jwksUri) ?? jwksCache.set(opts.jwksUri, createRemoteJWKSet(new URL(opts.jwksUri))).get(opts.jwksUri)!;
  let payload;
  try {
    ({ payload } = await jwtVerify(token, jwks, { issuer: opts.issuer, audience: opts.clientId, maxTokenAge: '10m', algorithms: ['ES256', 'RS256', 'PS256', 'EdDSA'] }));
  } catch (e) {
    if (isTokenFault(e)) throw new LogoutTokenError(e instanceof Error ? e.message : 'invalid logout token');
    throw e;
  }
  const events = payload.events;
  if (typeof events !== 'object' || events === null || Array.isArray(events)) throw new LogoutTokenError('missing events');
  const bcl = (events as Record<string, unknown>)[BCL_EVENT];
  if (typeof bcl !== 'object' || bcl === null || Array.isArray(bcl)) throw new LogoutTokenError('missing backchannel-logout event');
  if ('nonce' in payload) throw new LogoutTokenError('nonce not allowed');
  const sid = typeof payload.sid === 'string' ? payload.sid : undefined;
  const sub = typeof payload.sub === 'string' && payload.sub ? payload.sub : undefined;
  if (!sid && !sub) throw new LogoutTokenError('sid or sub required');
  return { sid, sub };
}
