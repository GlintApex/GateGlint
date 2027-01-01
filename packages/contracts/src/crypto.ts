import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

/** AES-256-GCM 加密：输出 v1.<iv>.<tag>.<ciphertext>（均为 base64url） */
export function seal(key: Buffer, plaintext: string): string {
  if (key.length !== 32) throw new Error('seal: key must be 32 bytes');
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([c.update(plaintext, 'utf8'), c.final()]);
  return ['v1', iv.toString('base64url'), c.getAuthTag().toString('base64url'), ct.toString('base64url')].join('.');
}

export function open(key: Buffer, sealed: string): string {
  if (key.length !== 32) throw new Error('open: key must be 32 bytes');
  const [v, iv, tag, ct] = sealed.split('.');
  if (v !== 'v1' || !iv || !tag || ct === undefined) throw new Error('open: malformed');
  // 只接受完整的 16 字节认证标签：GCM 截断标签会显著降低伪造难度
  const tagBuf = Buffer.from(tag, 'base64url');
  if (tagBuf.length !== 16) throw new Error('open: invalid auth tag length');
  const d = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'), { authTagLength: 16 });
  d.setAuthTag(tagBuf);
  return Buffer.concat([d.update(Buffer.from(ct, 'base64url')), d.final()]).toString('utf8');
}

export function sha256(s: string): string {
  return createHash('sha256').update(s).digest('hex');
}

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}
