/** 语义化版本比较（忽略 v 前缀；预发布段排在正式版之前） */
export function compareVersions(a: string, b: string): number {
  const [ma = '', pa = ''] = a.replace(/^v/, '').split('-', 2);
  const [mb = '', pb = ''] = b.replace(/^v/, '').split('-', 2);
  const x = ma.split('.').map((n) => Number.parseInt(n, 10) || 0);
  const y = mb.split('.').map((n) => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d) return d;
  }
  if (pa === pb) return 0;
  if (!pa) return 1;
  if (!pb) return -1;
  return pa < pb ? -1 : 1;
}

/** 有已发布版本，且用户读过的版本比它旧（没读过也算） */
export const isUnseen = (latest: string | null | undefined, seen: string | null): boolean =>
  !!latest && (seen === null || compareVersions(latest, seen) > 0);
