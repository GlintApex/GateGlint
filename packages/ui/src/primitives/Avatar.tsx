import { useState, type ReactElement } from 'react';
import { avatarPalette, onColor, radius } from '../theme/tokens';

const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
/** 按字素簇切分（emoji、ZWJ 序列保持完整）；无 Intl.Segmenter 时退化为码点 */
function graphemes(s: string): string[] {
  return segmenter ? [...segmenter.segment(s)].map((x) => x.segment) : [...s];
}
const HAN = /\p{Script=Han}/u;
/** 可作首字母的字符：字母、数字、emoji；括号、连字符等符号会被跳过 */
const INITIAL = /^[\p{L}\p{N}\p{Extended_Pictographic}]/u;

/**
 * 首字母：
 * - 含汉字且末词以汉字结尾：取末词末字（"欧阳 娜娜" → "娜"，"张三" → "三"）
 * - 否则取前两个词各自第一个字母 / 数字 / emoji，字母转大写（"(Alice) Chen" → "AC"）
 * - 没有可用字符返回 '?'
 */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean).map(graphemes);
  const last = words[words.length - 1];
  if (last && HAN.test(last[last.length - 1] ?? '')) return last[last.length - 1];
  return words
    .map((w) => w.find((g) => INITIAL.test(g)))
    .filter((g): g is string => g !== undefined)
    .slice(0, 2)
    .map((g) => g.toUpperCase())
    .join('') || '?';
}

/** 确定性色块色：FNV-1a 哈希 seed 后取色板（跨应用一致） */
export function colorFromSeed(seed: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return avatarPalette[h % avatarPalette.length];
}

function Badge({ src, name, seed, size, round, decorative }: {
  src?: string | null; name: string; seed: string; size: number; round: boolean; decorative?: boolean;
}): ReactElement {
  // key={src}：src 变化后重新挂载，失败态自然重置
  return <BadgeInner key={src ?? ''} src={src} name={name} seed={seed} size={size} round={round} decorative={decorative} />;
}

function BadgeInner({ src, name, seed, size, round, decorative }: {
  src?: string | null; name: string; seed: string; size: number; round: boolean; decorative?: boolean;
}): ReactElement {
  const [failed, setFailed] = useState(false);
  const shape = { width: size, height: size, borderRadius: round ? '50%' : radius.logo, flex: 'none' as const };
  if (src && !failed) {
    // 头像地址可能在外部主机：no-referrer 避免把 App 页面地址泄露给头像所在主机
    // eslint-disable-next-line @next/next/no-img-element -- 头像地址为任意外部 URL，不走 next/image
    return <img src={src} referrerPolicy="no-referrer" alt={decorative ? '' : name} aria-hidden={decorative || undefined} width={size} height={size} onError={() => setFailed(true)} style={{ ...shape, objectFit: 'cover', display: 'block' }} />;
  }
  return (
    <span {...(decorative ? { 'aria-hidden': true } : { role: 'img', 'aria-label': name })} style={{
      ...shape, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
      background: colorFromSeed(seed), color: onColor.light, fontSize: Math.round(size * 0.42), fontWeight: 600, lineHeight: 1, userSelect: 'none',
    }}>{initialsOf(name)}</span>
  );
}

/** 用户头像：优先图片，加载失败回退首字母色块；seed 取 Glint ID。decorative：旁边已有姓名文本时使用，对读屏隐藏 */
export function Avatar({ src, name, seed, size = 32, shape = 'circle', decorative }: {
  src?: string | null; name: string; seed: string; size?: 20 | 24 | 32 | 40 | 64; shape?: 'circle' | 'square'; decorative?: boolean;
}): ReactElement {
  return <Badge src={src} name={name} seed={seed} size={size} round={shape === 'circle'} decorative={decorative} />;
}

/** 组织 Logo：方形圆角；seed 取组织 ID */
export function OrgLogo({ src, name, seed, size = 32, decorative }: {
  src?: string | null; name: string; seed: string; size?: 20 | 24 | 32 | 40; decorative?: boolean;
}): ReactElement {
  return <Badge src={src} name={name} seed={seed} size={size} round={false} decorative={decorative} />;
}
