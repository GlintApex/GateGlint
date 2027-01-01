// 路由表纯函数入口 @glintapex/ui/routes：不带 "use client"，服务端（generateMetadata、路由守卫）与客户端都可直接调用。
// 主入口 @glintapex/ui 带 "use client"，服务端从那里拿到的只是客户端引用；两处导出的是同一份实现（dist/nav/*.js），
// 由本入口 defineRoutes 得到的 RouteTable 可直接传给主入口的 AppShell / useBreadcrumbTrail。
export {
  defineRoutes, matchRoute, routePath, routeTrail, routeScope,
  type RouteDef, type RouteTable, type RouteMatch, type RouteParams, type BreadcrumbItem,
} from './nav/defineRoutes';
export { pageTitle } from './nav/titles';
