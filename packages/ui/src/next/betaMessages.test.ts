// Beta 语言 glint 文案（ja/ko/de/fr/es，经 Loca 往返产出）守护：不得出现英文源以外的键（缺键允许，运行时回退英文）；
// 已翻译的值保留源文的 ICU 占位符与保留词——与 Loca 平台写入校验同一口径，防止手改文件绕过平台。
import { describe, it, expect } from 'vitest';
import en from '../../messages/en.json';
import ja from '../../messages/ja.json';
import ko from '../../messages/ko.json';
import de from '../../messages/de.json';
import fr from '../../messages/fr.json';
import es from '../../messages/es.json';
import { GLINT_BETA_LOCALES, deepMergeMessages, mergeMessages } from './index';

type Tree = Record<string, unknown>;
const flat = (o: unknown, p = '', out: Record<string, string> = {}): Record<string, string> => {
  if (o && typeof o === 'object') for (const [k, v] of Object.entries(o as Tree)) flat(v, p ? `${p}.${k}` : k, out);
  else out[p] = String(o);
  return out;
};
const placeholders = (s: string) => new Set([...s.matchAll(/\{\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*[,}]/g)].map((m) => m[1]));
const RESERVED = ['GlintApex', 'GateGlint', 'LocaGlint', 'Glint'];
const EN = flat(en);

describe.each([['ja', ja], ['ko', ko], ['de', de], ['fr', fr], ['es', es]] as const)('Beta glint 文案 %s', (locale, msgs) => {
  const L = flat(msgs);
  it('没有英文源以外的键', () => { expect(Object.keys(L).filter((k) => !(k in EN))).toEqual([]); });
  it('占位符与保留词与源文一致', () => {
    const bad: string[] = [];
    for (const [k, v] of Object.entries(L)) {
      const src = EN[k]!;
      for (const p of placeholders(src)) if (!placeholders(v).has(p)) bad.push(`${k}: {${p}}`);
      for (const t of RESERVED) if (src.includes(t) && !v.includes(t)) bad.push(`${k}: ${t}`);
    }
    expect(bad).toEqual([]);
  });
  it('mergeMessages：用该语言的 glint 文案，缺键回退英文', () => {
    const merged = flat(mergeMessages({}, locale).glint);
    expect(Object.keys(merged).sort()).toEqual(Object.keys(EN).map((k) => k.replace(/^glint\./, '')).sort());
  });
});

describe('Beta 语言回退', () => {
  it('GLINT_BETA_LOCALES 与 Loca 一致', () => { expect(GLINT_BETA_LOCALES).toEqual(['ja', 'ko', 'de', 'fr', 'es']); });
  it('deepMergeMessages：叶子覆盖、缺键沿用 base、不改 base', () => {
    const base = { a: { x: 'X', y: 'Y' }, b: 'B' };
    expect(deepMergeMessages(base, { a: { x: 'x2' } })).toEqual({ a: { x: 'x2', y: 'Y' }, b: 'B' });
    expect(base.a.x).toBe('X');
  });
  it('未知语言（如 pt）回退英文，zh-TW 回退中文', () => {
    expect(mergeMessages({}, 'pt').glint).toEqual(en.glint);
    expect(flat(mergeMessages({}, 'zh-TW').glint)).toEqual(flat(mergeMessages({}, 'zh').glint));
  });
});
