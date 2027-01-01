import { useCallback } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { ApiError } from '@glintapex/auth-web';

/** 与 @glintapex/auth-local 的密码规则一致；以服务端为准，这里只用于提前提示 */
export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 256;

interface ErrorBody { error?: unknown; field?: unknown; reason?: unknown; retryAfterSec?: unknown }
const bodyOf = (e: unknown): ErrorBody => (e instanceof ApiError && e.body && typeof e.body === 'object' ? e.body : {});

export const errorCode = (e: unknown): string | null => {
  const code = bodyOf(e).error;
  return typeof code === 'string' ? code : null;
};

/** 出错的是哪个输入框（接口字段名），用来移动焦点 */
export function errorField(e: unknown): string | null {
  const { error, field } = bodyOf(e);
  if (error === 'invalid_credentials' || error === 'weak_password') return 'password';
  if (error === 'invalid_current_password') return 'currentPassword';
  if (error === 'email_taken') return 'email';
  return error === 'invalid_request' && typeof field === 'string' ? field : null;
}

/** 接口错误 → 当前语言的提示；认不出的一律用通用提示，不显示原始内容 */
export function useLocalErrorText(): (e: unknown) => string {
  const t = useTranslations('glint.localAuth');
  const locale = useLocale();
  return useCallback((e: unknown): string => {
    const { field, reason, retryAfterSec } = bodyOf(e);
    const status = e instanceof ApiError ? e.status : undefined;
    switch (errorCode(e)) {
      case 'invalid_credentials': return t('errors.credentials');
      case 'invalid_current_password': return t('errors.currentPassword');
      case 'weak_password': return reason === 'password_too_long' ? t('errors.passwordTooLong', { max: PASSWORD_MAX }) : t('errors.passwordTooShort', { min: PASSWORD_MIN });
      case 'code_invalid': return t('linkInvalid');
      case 'invalid_request': return field === 'email' ? t('errors.email') : t('errors.invalid');
      case 'unauthenticated': return t('errors.signedOut');
      case 'admin_required': return t('errors.adminRequired');
      case 'csrf_rejected': return t('errors.wrongOrigin');
      case 'email_taken': return t('errors.emailTaken');
      case 'last_admin': return t('lastAdmin');
      case 'account_disabled': return t('errors.accountDisabled');
      case 'conflict': return t('errors.conflict');
      case 'not_found': return t('errors.notFound');
    }
    if (status === 429) {
      if (typeof retryAfterSec !== 'number') return t('errors.tooManyLater');
      const minutes = retryAfterSec > 60;
      const wait = new Intl.NumberFormat(locale, { style: 'unit', unit: minutes ? 'minute' : 'second', unitDisplay: 'long' })
        .format(Math.ceil(minutes ? retryAfterSec / 60 : retryAfterSec));
      return t('errors.tooMany', { wait });
    }
    return status === 0 ? t('errors.network') : t('errors.generic');
  }, [t, locale]);
}
