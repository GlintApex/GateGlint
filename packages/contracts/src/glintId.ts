// Glint ID：存储与 claim 中用原始 UUID；对外展示为 gid_ + 26 位 Crockford base32（小写）
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(s: unknown): s is string {
  return typeof s === 'string' && UUID_RE.test(s);
}

export function formatGlintId(uuid: string): string {
  if (!isUuid(uuid)) throw new Error('formatGlintId: invalid uuid');
  let n = BigInt('0x' + uuid.replace(/-/g, ''));
  let out = '';
  for (let i = 0; i < 26; i++) {
    out = ALPHABET[Number(n & 31n)] + out;
    n >>= 5n;
  }
  return 'gid_' + out.toLowerCase();
}

export function parseGlintId(gid: string): string {
  const m = /^gid_([0-9a-z]{26})$/i.exec(gid);
  if (!m) throw new Error('parseGlintId: malformed');
  let n = 0n;
  for (const c of m[1]!.toUpperCase()) {
    const v = ALPHABET.indexOf(c);
    if (v < 0) throw new Error('parseGlintId: invalid character');
    n = (n << 5n) | BigInt(v);
  }
  if (n >> 128n) throw new Error('parseGlintId: out of range');
  const h = n.toString(16).padStart(32, '0');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
