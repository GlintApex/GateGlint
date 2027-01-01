import { describe, it, expect, expectTypeOf } from 'vitest';
import * as ui from './index';
import * as help from './help/index';
import type { NotificationFilter, NotificationCenterProps } from './index';

// 公共 API 收口：内部实现与 v1 遗留不得从主入口导出
describe('公共 API', () => {
  it('不导出内部实现与 v1 别名', () => {
    for (const name of ['readStorage', 'writeStorage', 'clientOnly', 'activeMenuKey', 'GlintMemberPicker', 'glintHtmlStyle']) {
      expect(name in ui, name).toBe(false);
    }
  });
  it('版本信息：导出 VersionBadge / AboutDialog / UI_VERSION，懒加载包装留在内部', () => {
    for (const name of ['VersionBadge', 'AboutDialog', 'UI_VERSION']) expect(name in ui, name).toBe(true);
    expect('LazyAboutDialog' in ui).toBe(false);
  });
  it('导航：导出路由表 API，缓存与外壳内部实现不导出', () => {
    for (const name of ['defineRoutes', 'matchRoute', 'routePath', 'routeTrail', 'routeScope', 'useBreadcrumbTrail', 'invalidateRouteLabel', 'clearRouteLabelCache', 'pageTitle', 'Breadcrumbs', 'NavErrorPage']) expect(name in ui, name).toBe(true);
    for (const name of ['ensureRouteLabel', 'peekRouteLabel', 'resolveTrail', 'availableRoutes', 'routeMenu']) expect(name in ui, name).toBe(false);
  });
  it('导航便利：导出网址状态、返回列表、未保存提示、快捷键；守卫与浮层内部实现不导出', () => {
    for (const name of ['useUrlState', 'useReturnTo', 'useUnsavedChangesGuard', 'useShortcuts', 'ShortcutHelp', 'LIST_URL_SCHEMA', 'useShellNavigate']) expect(name in ui, name).toBe(true);
    for (const name of ['bindShortcuts', 'setNavOverlay', 'confirmLeave', 'guardedNavigate', 'editSearchParams', 'NavOverlay', 'PrevNext', 'Keys', 'useShellApp', 'ShellAppContext']) expect(name in ui, name).toBe(false);
  });
  it('NotificationFilter 与 load 的 filter 参数类型一致', () => {
    expectTypeOf<Parameters<NotificationCenterProps['load']>[1]>().toEqualTypeOf<NotificationFilter>();
    expectTypeOf<NotificationFilter>().toEqualTypeOf<'all' | 'unread'>();
  });
  it('帮助：只在 @glintapex/ui/help 子入口导出（主入口不带 Markdown 渲染）；内部实现不导出', () => {
    expect(Object.keys(help).sort()).toEqual([
      'ChangelogPage', 'HelpCenter', 'HelpDrawer', 'HelpEntry', 'HelpLink', 'HelpProvider',
      'compareVersions', 'localSeenStore', 'searchHelp', 'useChangelogUnseen', 'useHelp', 'useMarkChangelogSeen',
    ]);
    for (const name of ['HelpCenter', 'ChangelogPage', 'HelpEntry', 'HelpProvider', 'ShellHelp', 'HelpMarkdown']) expect(name in ui, name).toBe(false);
  });
});
