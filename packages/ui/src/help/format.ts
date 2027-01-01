import { useFormatter, useLocale } from 'next-intl';

/** YYYY-MM-DD（UTC 日期）→ 按界面语言格式化；空或非法原样返回 */
export function useFormatDay(): (day: string | null | undefined) => string {
  const f = useFormatter();
  return (day) => {
    if (!day) return '';
    const d = new Date(`${day}T00:00:00Z`);
    if (Number.isNaN(d.getTime())) return day;
    return f.dateTime(d, { dateStyle: 'medium', timeZone: 'UTC' });
  };
}

/** 语言代码 → 当前界面语言里的名称（如界面中文时 ja → 日语） */
export function useLanguageName(): (code: string) => string {
  const locale = useLocale();
  return (code) => {
    try { return new Intl.DisplayNames([locale], { type: 'language' }).of(code) ?? code; } catch { return code; }
  };
}
