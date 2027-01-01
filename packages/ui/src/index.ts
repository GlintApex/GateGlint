// 显式导出设计 token；onColor / pole 仅供包内派生使用，不对外暴露
export {
  neutral, semantic, radius, space, fontSize, fontFamily, motion, density, shellSize, stickyLayer, avatarPalette, APP_ACCENTS,
  type NeutralScale, type Appearance,
} from './theme/tokens';
export { createGlintTheme } from './theme/createGlintTheme';
export { glintCssVars } from './theme/cssVars';
export { contrastRatio, deriveAccent, type DerivedAccent } from './theme/contrast';
export { ThemeModeProvider, useThemeSetting, useAppearance, type ThemeMode } from './theme/ThemeModeProvider';
export { LocaleSwitcher, localizedPath } from './components/LocaleSwitcher';
export { HelpTip } from './components/HelpTip';
export { AppVersion } from './components/AppVersion';
export { VersionBadge } from './components/VersionBadge';
export { AboutDialog } from './components/AboutDialog';
export { UI_VERSION, type AboutInfo } from './components/versionInfo';
export { AuthGate, FullPageSpin } from './auth/AuthGate';
export { NoAccessResult } from './auth/NoAccessResult';
export { SignInLanding } from './auth/SignInLanding';
export { safeReturnTo, landingUrl } from './auth/returnTo';
// 内置账号（@glintapex/auth-local）：只在 App 的登录方式为 local 时使用
export { createLocalAuthClient, type LocalAccount, type LocalAuthClient, type LocalInvite, type LocalLink, type LocalRole } from './local-auth/client';
export type { LocalAuthPageProps } from './local-auth/LocalAuthFrame';
export { LocalSignInPage } from './local-auth/LocalSignInPage';
export { LocalSetupPage, type LocalLinkPageProps } from './local-auth/LocalSetupPage';
export { LocalInvitePage } from './local-auth/LocalInvitePage';
export { LocalResetPage } from './local-auth/LocalResetPage';
export { LocalPasswordForm } from './local-auth/LocalPasswordForm';
export { LocalAccountsPanel } from './local-auth/LocalAccountsPanel';
export { OrgScopeProvider, useOrgScope, type GlintOrg } from './scope/OrgScope';
export { GlintClientProviders } from './providers/GlintClientProviders';
export { AppShell, type AppShellProps, type CrumbSwitcher, type ScopeBackLink, type ShellMenuItem } from './shell/AppShell';
export { useShellNavigate } from './shell/ShellContext';
export { OrgSwitcher } from './shell/OrgSwitcher';
export { UserMenu } from './shell/UserMenu';
export type { UserMenuItem } from './shell/userMenuShared';
export { MembersTable, type MemberRow, type RoleOption } from './members/MembersTable';
export { MemberPicker, type CandidateMember, type ComingSoonField } from './members/MemberPicker';
export { FileUpload, type FileUploadProps, type UploadedFile } from './upload/FileUpload';
export { AvatarUpload } from './upload/AvatarUpload';
export { LogoUpload } from './upload/LogoUpload';
export type { UploadErrorFormatter, UploadFn } from './upload/types';
export { Avatar, OrgLogo, initialsOf, colorFromSeed } from './primitives/Avatar';
export { ProductIcon, productIconSvg, type ProductIconProps, type ProductIconSource } from './brand/ProductIcon';
export { PRODUCT_IDS, PRODUCT_ICONS, BRAND_VERSION, type ProductId } from './brand/productIcons.generated';
export type { ProductIconData } from './brand/types';
export { UserCell } from './primitives/UserCell';
export { RoleTag, StatusTag } from './primitives/Tags';
export { CopyField } from './primitives/CopyField';
export { ConfirmDialog } from './primitives/ConfirmDialog';
export { ActionDialog, type ActionDialogProps } from './primitives/ActionDialog';
export { EmptyState } from './primitives/States';
export { ErrorState } from './primitives/ErrorState';
export { StatCard } from './primitives/StatCard';
export { DataTable, type DataTableProps } from './data/DataTable';
export { applyPrefs, parsePrefs, prefsKey, type GlintColumn, type TablePrefs, type Density } from './data/tablePrefs';
export { LogViewer, type LogLine, type LogViewerProps } from './data/LogViewer';
export { stripAnsi } from './data/logText';
export { StepTimeline, type StepItem, type StepStatus, type StepTimelineProps } from './data/StepTimeline';
export { ThemeToggle } from './primitives/ThemeToggle';
export { ReauthModal, type ReauthValues } from './reauth/ReauthModal';
export { useReauthPrompt, type ReauthPromptOptions } from './reauth/useReauthPrompt';
export {
  CommandProvider, useRegisterCommands, useCommandPalette,
  type Command, type ResourceSearch, type ResourceSearchGroup, type ResourceSearchItem,
} from './shell/commands';
export { CommandPalette } from './shell/CommandPalette';
export { NotificationCenter, type GlintNotification, type NotificationCenterProps, type NotificationFilter } from './notifications/NotificationCenter';
export { PageHeader, type PageHeaderProps } from './page/PageHeader';
export { ListPage, LIST_URL_SCHEMA, type ListPageProps } from './page/ListPage';
export { StickyToolbar, type StickyToolbarProps, type StickyToolbarSelection } from './page/StickyToolbar';
export { DetailPage, type DetailPageProps } from './page/DetailPage';
export type { PrevNextProps, PrevNextLink } from './page/PrevNext';
export { SettingsLayout, type SettingsLayoutProps } from './page/SettingsLayout';
export { FormSection } from './page/FormSection';
export { DangerZone, type DangerItem } from './page/DangerZone';
export {
  defineRoutes, matchRoute, routePath, routeTrail, routeScope,
  type RouteDef, type RouteTable, type RouteMatch, type RouteParams, type BreadcrumbItem,
} from './nav/defineRoutes';
export { useBreadcrumbTrail, invalidateRouteLabel, clearRouteLabelCache } from './nav/useRoute';
export { pageTitle } from './nav/titles';
export { Breadcrumbs, type BreadcrumbsProps } from './nav/Breadcrumbs';
export { NavErrorPage, type NavErrorPageProps } from './nav/NavErrorPage';
export { useUrlState, type UrlParam, type UrlSchema, type UrlValues, type UrlStateOptions, type UrlStateSetOptions } from './nav/useUrlState';
export { useReturnTo, type ReturnTo } from './nav/useReturnTo';
export { useUnsavedChangesGuard } from './nav/useUnsavedChangesGuard';
export { useShortcuts, type ShortcutBinding } from './nav/shortcuts';
export { ShortcutHelp } from './nav/ShortcutHelp';
export type { ShortcutItem } from './nav/guard';
