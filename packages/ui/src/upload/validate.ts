export type RejectReason = 'type' | 'size';

/** accept 是否放行该文件：支持扩展名（.pdf）、通配（image/*）与精确 MIME，大小写不敏感；accept 为空表示不限 */
export function matchesAccept(file: File, accept?: string): boolean {
  const tokens = (accept ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (tokens.length === 0) return true;
  const name = file.name.toLowerCase();
  const type = file.type.toLowerCase();
  return tokens.some((tk) => {
    if (tk === '*/*' || tk === '*') return true;
    if (tk.startsWith('.')) return name.endsWith(tk);
    if (tk.endsWith('/*')) return type.startsWith(tk.slice(0, -1));
    return type === tk;
  });
}

/** 校验类型与大小；通过返回 null，否则返回原因（调用方按原因显示 i18n 文案） */
export function validateFile(file: File, opts: { accept?: string; maxSizeMB?: number }): RejectReason | null {
  if (!matchesAccept(file, opts.accept)) return 'type';
  if (opts.maxSizeMB !== undefined && file.size > opts.maxSizeMB * 1024 * 1024) return 'size';
  return null;
}
