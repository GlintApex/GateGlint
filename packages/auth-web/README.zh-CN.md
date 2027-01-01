# @glintapex/auth-web

[English](./README.md)

Glint App Web 端的 headless React 认证组件，配合 [`@glintapex/auth-server`](https://www.npmjs.com/package/@glintapex/auth-server) 使用。
会话完全依赖 httpOnly cookie，浏览器侧不保存任何凭证（不使用 localStorage/sessionStorage）。要求 React 19、Node.js >= 22（构建）。

## 安装
    pnpm add @glintapex/auth-web

## Provider 与 hooks

```tsx
import { GlintAuthProvider, useAuth, useRequireAuth } from '@glintapex/auth-web';

<GlintAuthProvider>          {/* authBase 默认 '/auth' */}
  <App />
</GlintAuthProvider>

function Page() {
  const { status, me, logout } = useRequireAuth(); // 未登录时跳转登录
  if (status === 'loading') return null;
  if (status === 'error') return <p>暂时无法连接服务，请稍后重试</p>;
  return <p>{me?.user.email}</p>;
}
```

- `status`：`loading` | `authenticated` | `unauthenticated` | `error`。
- `useAuth()`：只读取状态，不跳转。
- `useRequireAuth()`：`unauthenticated` 时跳转 `${authBase}/login?returnTo=<当前路径>`；`error`（网络错误、5xx，包括服务端存储故障时的 503）**不跳转**，由页面展示错误，避免重定向死循环。
- `reload()`：重新请求 `${authBase}/me`。

## API 客户端

```ts
import { createApiClient, ApiError } from '@glintapex/auth-web';

const api = createApiClient({ baseUrl: '/api' });
const projects = await api.get<Project[]>('/projects');
```

- 所有请求带 `credentials: 'include'`，JSON 自动序列化。
- 401：默认跳转登录（并发多个 401 只跳转一次；已在 `authBase` 路径下时不跳转），然后抛 `ApiError(401)`；可用 `onUnauthorized` 覆盖。
- 其它非 2xx 抛 `ApiError(status, body)`；204 返回 `undefined`。

## 路径前缀（authBase）
App API 由反向代理挂在 `/api` 下时，服务端的认证路由是 `/api/auth/*`（见 auth-server README 第 6 节）。Web 端需一致配置：

```tsx
<GlintAuthProvider authBase="/api/auth">…</GlintAuthProvider>
const api = createApiClient({ baseUrl: '/api', authBase: '/api/auth' });
```

`loginUrl(returnTo?, authBase?)` 与 `redirectToLogin(authBase?)` 同样接受 `authBase`（默认 `'/auth'`）。

## 登出
`logout()` 先 `POST ${authBase}/logout` 删除本地会话，再跳转到服务端返回的 Gate 登出地址（`endSessionUrl`；不可用时跳 `/`；只接受 http(s) 或站内相对路径）。

登出请求失败时 **不跳转**，而是抛出 `ApiError`：网络错误为 `status: 0`，服务端错误为对应状态码。此时会话仍然有效，调用方应提示用户重试：

```ts
try { await logout(); } catch (e) { if (e instanceof ApiError) toast('登出失败，请重试'); }
```
