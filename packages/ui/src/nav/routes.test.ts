import { describe, it, expect, vi, afterEach } from 'vitest';
import { Users } from 'lucide-react';
import { defineRoutes, matchRoute, routePath, routeScope, routeTrail, type RouteDef } from './defineRoutes';
import * as mainEntry from '../index';
import { pageTitle } from './titles';
import * as serverEntry from '../routes';

const DEFS: RouteDef[] = [
  { id: 'home', path: '/o/:org', label: '概览' },
  { id: 'members', path: '/o/:org/members', label: '成员', parent: 'home', group: '组织', icon: Users },
  { id: 'member', path: '/o/:org/members/:userId', label: (p) => `成员 ${p.userId}`, parent: 'members' },
  { id: 'invite', path: '/o/:org/members/invite', label: '邀请', parent: 'members' },
  { id: 'settings', path: '/me/settings/:section', label: (p) => p.section!, parent: undefined },
];

describe('defineRoutes 校验', () => {
  it('合法路由表：不可变，byId 可查', () => {
    const t = defineRoutes(DEFS);
    expect(t.byId.get('members')?.label).toBe('成员');
    expect(Object.isFrozen(t)).toBe(true);
    expect(Object.isFrozen(t.routes)).toBe(true);
    expect(Object.isFrozen(t.byId.get('home'))).toBe(true);
    expect(t.routes.map((r) => r.id)).toEqual(DEFS.map((d) => d.id));
  });
  it('parent 不存在', () => {
    expect(() => defineRoutes([{ id: 'a', path: '/a', label: 'a', parent: 'nope' }])).toThrow(/parent 不存在/);
  });
  it('parent 成环（含自环）', () => {
    expect(() => defineRoutes([{ id: 'a', path: '/a', label: 'a', parent: 'a' }])).toThrow(/环/);
    expect(() => defineRoutes([
      { id: 'a', path: '/a', label: 'a', parent: 'c' },
      { id: 'b', path: '/b', label: 'b', parent: 'a' },
      { id: 'c', path: '/c', label: 'c', parent: 'b' },
    ])).toThrow(/环/);
  });
  it('path 重复（参数名不同但形状相同也算）', () => {
    expect(() => defineRoutes([{ id: 'a', path: '/x', label: 'a' }, { id: 'b', path: '/x/', label: 'b' }])).toThrow(/path 重复/);
    expect(() => defineRoutes([{ id: 'a', path: '/o/:org', label: 'a' }, { id: 'b', path: '/o/:id', label: 'b' }])).toThrow(/path 重复/);
  });
  it('id 重复、path 不以 / 开头、参数名重复、缺父路由参数', () => {
    expect(() => defineRoutes([{ id: 'a', path: '/a', label: 'a' }, { id: 'a', path: '/b', label: 'b' }])).toThrow(/id 重复/);
    expect(() => defineRoutes([{ id: 'a', path: 'a', label: 'a' }])).toThrow(/开头/);
    expect(() => defineRoutes([{ id: 'a', path: '/a/:x/:x', label: 'a' }])).toThrow(/参数名重复/);
    expect(() => defineRoutes([{ id: 'p', path: '/o/:org', label: 'p' }, { id: 'c', path: '/c', label: 'c', parent: 'p' }])).toThrow(/缺少父路由 p 需要的参数：org/);
  });
  it('快捷键重复（忽略多余空白）：报错并给出冲突双方 id', () => {
    expect(() => defineRoutes([
      { id: 'home', path: '/o/:org', label: 'h', shortcut: 'g o' },
      { id: 'admin-orgs', path: '/admin/orgs', label: 'o', shortcut: ' g  o ' },
    ])).toThrow(/路由 admin-orgs 与 home 的快捷键重复：g o/);
    expect(() => defineRoutes([
      { id: 'a', path: '/a', label: 'a', shortcut: 'g a' },
      { id: 'b', path: '/b', label: 'b', shortcut: 'g b' },
      { id: 'c', path: '/c', label: 'c' },
    ])).not.toThrow();
  });
  it('快捷键按作用域隔离：不同作用域（含沿 parent 继承）可复用同一按键', () => {
    const t = defineRoutes([
      { id: 'home', path: '/o/:org', label: 'h' },
      { id: 'members', path: '/o/:org/members', label: 'm', parent: 'home', shortcut: 'g m' },
      { id: 'project', path: '/o/:org/p/:pid', label: 'p', parent: 'home', scope: 'project' },
      // 继承 project 作用域（未自行声明 scope）
      { id: 'p-members', path: '/o/:org/p/:pid/members', label: 'pm', parent: 'project', shortcut: 'g m' },
      // 显式声明另一作用域
      { id: 'ws-members', path: '/w/members', label: 'wm', scope: 'workspace', shortcut: ' g  m ' },
    ]);
    expect(t.byId.get('members')!.shortcut).toBe('g m');
    expect(t.byId.get('p-members')!.shortcut).toBe('g m');
    expect(t.byId.get('ws-members')!.shortcut).toBe(' g  m ');
  });
  it('同一作用域内快捷键重复仍报错（作用域沿 parent 继承；子路由可在父路由之前声明）', () => {
    expect(() => defineRoutes([
      { id: 'p-a', path: '/o/:org/p/:pid/a', label: 'a', parent: 'project', shortcut: 'g a' },
      { id: 'home', path: '/o/:org', label: 'h' },
      { id: 'project', path: '/o/:org/p/:pid', label: 'p', parent: 'home', scope: 'project' },
      { id: 'p-b', path: '/o/:org/p/:pid/b', label: 'b', scope: 'project', shortcut: 'g a' },
    ])).toThrow(/路由 p-b 与 p-a 的快捷键重复（作用域 project）：g a/);
    // 未声明作用域的父子路由同属组织层
    expect(() => defineRoutes([
      { id: 'home', path: '/o/:org', label: 'h', shortcut: 'g o' },
      { id: 'apps', path: '/o/:org/apps', label: 'a', parent: 'home', shortcut: 'g o' },
    ])).toThrow(/路由 apps 与 home 的快捷键重复：g o/);
  });
  describe('生产环境', () => {
    afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });
    it('快捷键重复：不抛错，告警一次（同一冲突），以先声明者为准', () => {
      vi.stubEnv('NODE_ENV', 'production');
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const defs: RouteDef[] = [
        { id: 'home', path: '/o/:org', label: 'h', shortcut: 'g o' },
        { id: 'ext-prod', path: '/ext', label: 'e', shortcut: 'g  o' },
      ];
      const t = defineRoutes(defs);
      defineRoutes(defs);
      expect(t.byId.get('home')!.shortcut).toBe('g o');
      expect(t.byId.get('ext-prod')!.shortcut).toBeUndefined();
      expect(warn).toHaveBeenCalledTimes(1);
      expect(String(warn.mock.calls[0]![0])).toMatch(/ext-prod 与 home 的快捷键重复：g o（以 home 为准）/);
      // 不同作用域复用同一按键：不告警、都保留
      const s = defineRoutes([
        { id: 'home', path: '/o/:org', label: 'h', shortcut: 'g m' },
        { id: 'proj', path: '/o/:org/p/:pid', label: 'p', parent: 'home', scope: 'project', shortcut: 'g m' },
      ]);
      expect(s.byId.get('proj')!.shortcut).toBe('g m');
      expect(warn).toHaveBeenCalledTimes(1);
      // 结构性冲突（path / id）在生产环境照样报错
      expect(() => defineRoutes([{ id: 'a', path: '/x', label: 'a' }, { id: 'b', path: '/x', label: 'b' }])).toThrow(/path 重复/);
    });
  });
});

describe('matchRoute', () => {
  const t = defineRoutes(DEFS);
  it('提取参数（解码），忽略查询串、hash 与末尾斜杠', () => {
    expect(matchRoute(t, '/o/acme/members/u%201?tab=apps#x')).toEqual({ route: t.byId.get('member'), params: { org: 'acme', userId: 'u 1' } });
    expect(matchRoute(t, '/o/acme/')?.route.id).toBe('home');
  });
  it('静态段优先于参数段，与声明顺序无关', () => {
    expect(matchRoute(t, '/o/acme/members/invite')?.route.id).toBe('invite');
    expect(matchRoute(t, '/o/acme/members/u1')?.route.id).toBe('member');
  });
  it('未匹配返回 null', () => {
    expect(matchRoute(t, '/nope')).toBeNull();
    expect(matchRoute(t, '/o/acme/members/u1/extra')).toBeNull();
  });
  it('根路径', () => {
    const r = defineRoutes([{ id: 'root', path: '/', label: '首页' }]);
    expect(matchRoute(r, '/')?.route.id).toBe('root');
    expect(matchRoute(r, '')?.route.id).toBe('root');
  });
});

describe('routePath / routeTrail / pageTitle', () => {
  const t = defineRoutes(DEFS);
  it('routePath 填参数并编码；缺参数或未知 id 抛错', () => {
    expect(routePath(t, 'member', { org: 'a b', userId: 'u1' })).toBe('/o/a%20b/members/u1');
    expect(() => routePath(t, 'member', { org: 'a' })).toThrow(/缺少参数/);
    expect(() => routePath(t, 'x')).toThrow(/未知路由/);
  });
  it('routeTrail：从根到当前，末项无 href；函数 label 按参数求值', () => {
    expect(routeTrail(t, '/o/acme/members/u1')).toEqual([
      { label: '概览', href: '/o/acme' },
      { label: '成员', href: '/o/acme/members' },
      { label: '成员 u1' },
    ]);
  });
  it('routeTrail：带 resolveLabel 的层同步回退为最后一个参数值', () => {
    const r = defineRoutes([{ id: 'u', path: '/u/:id', label: '用户', resolveLabel: async () => 'Alice' }]);
    expect(routeTrail(r, '/u/42')).toEqual([{ label: '42' }]);
  });
  it('routeTrail：未知路径回退到最近的已知祖先（均可点击）', () => {
    expect(routeTrail(t, '/o/acme/members/u1/nope/deeper')).toEqual([
      { label: '概览', href: '/o/acme' },
      { label: '成员', href: '/o/acme/members' },
      { label: '成员 u1', href: '/o/acme/members/u1' },
    ]);
    expect(routeTrail(t, '/zzz')).toEqual([]);
  });
  it('pageTitle：当前 · 父级 … · 应用名', () => {
    expect(pageTitle(routeTrail(t, '/o/acme/members/u1'), 'Gate')).toBe('成员 u1 · 成员 · 概览 · Gate');
    expect(pageTitle([], 'Gate')).toBe('Gate');
  });
  it('服务端入口 @glintapex/ui/routes 导出同一份实现', () => {
    expect(serverEntry.defineRoutes).toBe(defineRoutes);
    expect(serverEntry.pageTitle).toBe(pageTitle);
    expect(serverEntry.routeScope).toBe(routeScope);
    expect(mainEntry.routeScope).toBe(routeScope);
  });
});

describe('routeScope（两层导航的作用域）', () => {
  const t = defineRoutes([
    { id: 'home', path: '/', label: '项目' },
    { id: 'members', path: '/members', label: '成员', parent: 'home' },
    { id: 'project', path: '/p/:slug', label: '概览', parent: 'home', scope: 'project' },
    { id: 'builds', path: '/p/:slug/builds', label: '构建', parent: 'project' },
    { id: 'build', path: '/p/:slug/builds/:id', label: '构建详情', parent: 'builds' },
    { id: 'machine', path: '/p/:slug/m/:mid', label: '机器', parent: 'project', scope: 'machine' },
    { id: 'disk', path: '/p/:slug/m/:mid/disk', label: '磁盘', parent: 'machine' },
  ]);
  const scopeOf = (id: string): string | undefined => routeScope(t, t.byId.get(id)!);
  it('根部未声明 = 组织层（undefined）', () => {
    expect(scopeOf('home')).toBeUndefined();
    expect(scopeOf('members')).toBeUndefined();
  });
  it('子路由未声明时继承 parent 链上最近的声明', () => {
    expect(scopeOf('project')).toBe('project');
    expect(scopeOf('builds')).toBe('project');
    expect(scopeOf('build')).toBe('project');
  });
  it('子路由可声明新的作用域（如项目下的机器层），其子路由继承之', () => {
    expect(scopeOf('machine')).toBe('machine');
    expect(scopeOf('disk')).toBe('machine');
  });
  it('未声明任何 scope 的路由表全部为 undefined', () => {
    const plain = defineRoutes(DEFS);
    for (const r of plain.routes) expect(routeScope(plain, r)).toBeUndefined();
  });
});
