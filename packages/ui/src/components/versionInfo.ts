import type { ReactNode } from 'react';

/** 构建期由 tsup `define` 从 packages/ui/package.json 注入；vitest 同样在 vitest.config 里定义 */
declare const __GLINT_UI_VERSION__: string | undefined;

/** @glintapex/ui 自身的版本号（显示在「关于」里，便于排查 App 与组件库版本不一致） */
export const UI_VERSION: string = typeof __GLINT_UI_VERSION__ === 'string' ? __GLINT_UI_VERSION__ : 'dev';

/** 「关于」对话框与版本徽标所需的版本信息；App 在构建期（NEXT_PUBLIC_*）注入后传入 AppShell 的 about */
export interface AboutInfo {
  /** 版本号，如 0.3.0（也可以是 dev） */
  version: string;
  /** 提交短 sha */
  gitSha?: string;
  /** 构建时间（ISO 字符串） */
  buildTime?: string;
  /** 环境标签：prod / staging / dev */
  env?: string;
  /** 仓库地址（http/https）；提供且有 sha 时，sha 显示为提交链接 */
  repoUrl?: string;
  /** 额外的信息行，如 Gate 服务端版本 */
  extra?: { label: string; value: ReactNode }[];
}

/** 数字开头的版本号补 v 前缀（0.3.0 → v0.3.0）；dev 等非版本号与已带 v 的原样 */
export function displayVersion(version: string): string {
  return /^\d/.test(version) ? `v${version}` : version;
}

/** 构建时间按当前语言格式化（用户本地时区）；无法解析时原样返回 */
export function formatBuildTime(iso: string, locale: string, timeZone?: string): string {
  const d = new Date(iso);
  if (!iso || Number.isNaN(d.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone }).format(d);
  } catch {
    // 非法语言标签 / 时区
    return d.toISOString();
  }
}

/** 提交链接：仓库地址只接受 http(s)，sha 只接受十六进制（"unknown" 等不生成链接） */
export function commitUrl(repoUrl: string | undefined, gitSha: string | undefined): string | null {
  if (!repoUrl || !gitSha || !/^[0-9a-f]{4,40}$/i.test(gitSha)) return null;
  try {
    const u = new URL(repoUrl);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    const base = `${u.origin}${u.pathname.replace(/\/+$/, '').replace(/\.git$/, '')}`;
    return `${base}/commit/${gitSha}`;
  } catch {
    return null;
  }
}

/** 新的 about 优先；缺省时由旧的 version / buildTime 属性组成；都没有则为 null（不显示任何版本入口） */
export function resolveAbout(p: { about?: AboutInfo; version?: string; buildTime?: string }): AboutInfo | null {
  if (p.about) return p.about;
  if (p.version === undefined) return null;
  return p.buildTime ? { version: p.version, buildTime: p.buildTime } : { version: p.version };
}

export interface AboutLabels { version: string; commit: string; buildTime: string; env: string; uiVersion: string }

/** 「复制版本信息」的纯文本：构建时间用原始 ISO（便于对照日志），extra 只收字符串 / 数字值 */
export function aboutPlainText(p: { name: string; about: AboutInfo; labels: AboutLabels }): string {
  const { about, labels } = p;
  const lines = [p.name, `${labels.version}: ${displayVersion(about.version)}`];
  if (about.gitSha) lines.push(`${labels.commit}: ${about.gitSha}`);
  if (about.buildTime) lines.push(`${labels.buildTime}: ${about.buildTime}`);
  if (about.env) lines.push(`${labels.env}: ${about.env}`);
  lines.push(`${labels.uiVersion}: ${UI_VERSION}`);
  for (const e of about.extra ?? []) {
    if (typeof e.value === 'string' || typeof e.value === 'number') lines.push(`${e.label}: ${e.value}`);
  }
  return lines.join('\n');
}
