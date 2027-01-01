// front-matter 只认 YAML 的一个小子集（一行一个 key: value），够手册用且不引入 YAML 依赖：
//   字符串（可加引号）、整数、true / false、[a, b] 行内数组、{a: b, c: d} 行内映射。
export type FmValue = string | number | boolean | string[] | Record<string, string>;

export interface Frontmatter {
  data: Record<string, FmValue>;
  /** front-matter 之后的正文 */
  body: string;
  /** 正文第一行在原文件里的行号（从 1 开始） */
  bodyLine: number;
}

const unquote = (s: string): string => {
  const t = s.trim();
  return /^(["']).*\1$/.test(t) ? t.slice(1, -1) : t;
};

/** 按逗号切分（引号里的逗号不切） */
function splitList(s: string): string[] {
  const out: string[] = [];
  let cur = '';
  let q: string | null = null;
  for (const ch of s) {
    if (q) { if (ch === q) q = null; cur += ch; continue; }
    if (ch === '"' || ch === "'") { q = ch; cur += ch; continue; }
    if (ch === ',') { out.push(cur); cur = ''; continue; }
    cur += ch;
  }
  if (cur.trim()) out.push(cur);
  return out.map((x) => x.trim()).filter(Boolean);
}

export function parseValue(raw: string): FmValue {
  const v = raw.trim();
  if (v.startsWith('[')) {
    if (!v.endsWith(']')) throw new Error(`数组没有结束的 ]：${v}`);
    return splitList(v.slice(1, -1)).map(unquote);
  }
  if (v.startsWith('{')) {
    if (!v.endsWith('}')) throw new Error(`映射没有结束的 }：${v}`);
    const out: Record<string, string> = {};
    for (const pair of splitList(v.slice(1, -1))) {
      const i = pair.indexOf(':');
      if (i <= 0) throw new Error(`映射项要写成 键: 值：${pair}`);
      out[unquote(pair.slice(0, i))] = unquote(pair.slice(i + 1));
    }
    return out;
  }
  if (v === 'true' || v === 'false') return v === 'true';
  if (/^-?\d+$/.test(v)) return Number(v);
  return unquote(v);
}

/** 解析 front-matter；没有 front-matter 时 data 为空。格式错误抛 Error */
export function parseFrontmatter(source: string): Frontmatter {
  const text = source.replace(/\r\n?/g, '\n');
  if (!text.startsWith('---\n')) return { data: {}, body: text, bodyLine: 1 };
  const end = text.indexOf('\n---', 3);
  const after = end < 0 ? -1 : end + 4;
  if (end < 0 || (text[after] !== undefined && text[after] !== '\n')) throw new Error('front-matter 没有结束的 ---');
  const head = text.slice(4, end);
  const data: Record<string, FmValue> = {};
  for (const line of head.split('\n')) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const m = /^([A-Za-z][A-Za-z0-9]*):(.*)$/.exec(line);
    if (!m) throw new Error(`front-matter 每行要写成 key: value：${line}`);
    if (m[1]! in data) throw new Error(`front-matter 重复的键：${m[1]}`);
    // 去掉行尾注释（引号外的 " #"）
    const value = m[2]!.replace(/\s+#(?=(?:[^"']|["'][^"']*["'])*$).*$/, '');
    data[m[1]!] = parseValue(value);
  }
  const body = after >= text.length ? '' : text.slice(after + 1);
  return { data, body, bodyLine: head.split('\n').length + 3 };
}

const needsQuote = (s: string): boolean => s === '' || /^[\s[{"'#]|[:#,\]}]|\s$/.test(s) || /^(true|false|-?\d+)$/.test(s);
const fmt = (s: string): string => (needsQuote(s) ? JSON.stringify(s) : s);

export function stringifyValue(v: FmValue): string {
  if (Array.isArray(v)) return `[${v.map(fmt).join(', ')}]`;
  if (typeof v === 'object') return `{${Object.entries(v).map(([k, x]) => `${fmt(k)}: ${fmt(x)}`).join(', ')}}`;
  if (typeof v === 'string') return fmt(v);
  return String(v);
}

/** 按给定顺序写回 front-matter + 正文 */
export function stringifyFrontmatter(entries: [string, FmValue][], body: string): string {
  return `---\n${entries.map(([k, v]) => `${k}: ${stringifyValue(v)}`).join('\n')}\n---\n${body}`;
}
