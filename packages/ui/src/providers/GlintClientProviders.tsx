import type { ReactNode } from 'react';
import { GlintAuthProvider } from '@glintapex/auth-web';
import { ThemeModeProvider } from '../theme/ThemeModeProvider';
import { OrgScopeProvider } from '../scope/OrgScope';

/** 一次性组合：主题 > 认证 > Org 作用域。放在 App 根 layout 的 NextIntlClientProvider 之内 */
export function GlintClientProviders({ children, accent, themeStorageKey, orgStorageKey, authBase }: {
  children: ReactNode; accent?: string; themeStorageKey?: string; orgStorageKey?: string; authBase?: string;
}): ReactNode {
  return (
    <ThemeModeProvider accent={accent} storageKey={themeStorageKey}>
      <GlintAuthProvider authBase={authBase}>
        <OrgScopeProvider storageKey={orgStorageKey}>{children}</OrgScopeProvider>
      </GlintAuthProvider>
    </ThemeModeProvider>
  );
}
