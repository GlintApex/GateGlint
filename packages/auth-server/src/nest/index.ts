import {
  Controller, Get, HttpCode, Inject, Injectable, Module, Post, Req, Res, ServiceUnavailableException, UnauthorizedException, createParamDecorator,
  type CanActivate, type DynamicModule, type ExecutionContext,
} from '@nestjs/common';
import { normalizeQuery } from '../http.js';
// 类型一律取自包根入口：声明文件只引用 ../index.js（ESM）/ ../index.cjs（CommonJS）的打包类型，见 scripts/nest-dts.mjs
import type { AuthResponse, GlintAuth, Principal } from '../index.js';

// 全局注册表中的 Symbol：同一进程里 ESM（.js）与 CJS（.cjs）两份产物拿到的是同一个注入令牌
export const GLINT_AUTH: unique symbol = Symbol.for('@glintapex/auth-server/GLINT_AUTH');

// 只依赖 Express 的最小结构，避免强制引入 @types/express。
// 不与 @nestjs/common 的 Req/Res 装饰器同名：否则装饰器元数据的 design:paramtypes 会引用装饰器函数而不是 Object
interface ReqLike { url: string; query: unknown; headers: Record<string, string | string[] | undefined>; body?: unknown; rawBody?: Buffer; principal?: Principal | null }
interface ResLike { status(code: number): ResLike; setHeader(name: string, value: string | string[]): void; redirect(status: number, url: string): void; json(body: unknown): void; send(body?: unknown): void; end(): void }

const header = (req: ReqLike, name: string) => { const v = req.headers[name]; return typeof v === 'string' ? v : undefined; };

/** 安全解析 principal：不向外抛；failed=true 表示解析过程出错（存储故障），调用方应返回 503 而非 401 */
async function resolve(auth: GlintAuth, req: ReqLike): Promise<{ principal: Principal | null; failed: boolean }> {
  try {
    return { principal: await auth.resolvePrincipal({ cookieHeader: header(req, 'cookie'), authorization: header(req, 'authorization') }), failed: false };
  } catch (err) {
    console.error('[glint-auth] principal resolution failed:', err instanceof Error ? err.message : String(err));
    return { principal: null, failed: true };
  }
}

function send(res: ResLike, r: AuthResponse) {
  if (r.setCookies?.length) res.setHeader('set-cookie', r.setCookies);
  for (const [k, v] of Object.entries(r.headers ?? {})) res.setHeader(k, v);
  if (r.redirect) return res.redirect(r.status, r.redirect);
  if (r.body === undefined) return res.status(r.status).end();
  if (typeof r.body === 'string') return res.status(r.status).send(r.body);
  return res.status(r.status).json(r.body);
}

@Controller('auth')
export class GlintAuthController {
  constructor(@Inject(GLINT_AUTH) private readonly auth: GlintAuth) {}

  @Get('login')
  async login(@Req() req: ReqLike, @Res() res: ResLike) { send(res, await this.auth.login(normalizeQuery(req.query))); }

  @Get('callback')
  async callback(@Req() req: ReqLike, @Res() res: ResLike) { send(res, await this.auth.callback(new URL(req.url, 'http://x').search.slice(1), header(req, 'cookie'))); }

  @Post('logout')
  @HttpCode(200)
  async logout(@Req() req: ReqLike, @Res() res: ResLike) { send(res, await this.auth.logout(header(req, 'cookie'))); }

  @Get('me')
  async me(@Req() req: ReqLike, @Res() res: ResLike) {
    res.setHeader('cache-control', 'no-store');
    const { principal, failed } = await resolve(this.auth, req);
    if (failed) return res.status(503).json({ error: 'temporarily_unavailable' });
    if (!principal) return res.status(401).json({ error: 'unauthenticated' });
    res.json(await this.auth.me(principal));
  }

  @Post('backchannel-logout')
  async backchannel(@Req() req: ReqLike, @Res() res: ResLike) {
    const token = (req.body as Record<string, unknown> | undefined)?.logout_token;
    send(res, await this.auth.backchannelLogout(typeof token === 'string' ? token : undefined));
  }

  @Post('events')
  async events(@Req() req: ReqLike, @Res() res: ResLike) {
    if (!req.rawBody) return res.status(500).json({ error: 'raw_body_required' }); // 需 NestFactory.create(..., { rawBody: true })
    send(res, await this.auth.handleEvent(req.rawBody.toString('utf8'), header(req, 'glint-signature')));
  }
}

@Injectable()
export class GlintAuthGuard implements CanActivate {
  constructor(@Inject(GLINT_AUTH) private readonly auth: GlintAuth) {}
  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<ReqLike>();
    const { principal, failed } = await resolve(this.auth, req);
    req.principal = principal;
    if (failed) throw new ServiceUnavailableException({ error: 'temporarily_unavailable' });
    if (!principal) throw new UnauthorizedException({ error: 'unauthenticated' });
    return true;
  }
}

export const CurrentPrincipal = createParamDecorator((_data: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest<ReqLike>().principal ?? null);

@Module({})
export class GlintAuthModule {
  static forRoot(auth: GlintAuth): DynamicModule {
    return {
      module: GlintAuthModule,
      global: true,
      controllers: [GlintAuthController],
      providers: [{ provide: GLINT_AUTH, useValue: auth }, GlintAuthGuard],
      exports: [GLINT_AUTH, GlintAuthGuard],
    };
  }
}
