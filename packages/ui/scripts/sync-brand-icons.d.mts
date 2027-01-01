// sync-brand-icons.mjs 的类型声明（供单测引用）
export interface BrandProduct { id: string; name: string; accent: string; iconSvg: string; avatarSvg: string }
export interface BrandDoc { version: string; products: BrandProduct[] }
export const PUBLIC_PRODUCT_IDS: string[];
export function resolveSource(arg: string, env?: Record<string, string | undefined>): string;
export function validate(doc: unknown): BrandDoc;
export function render(doc: BrandDoc): string;
