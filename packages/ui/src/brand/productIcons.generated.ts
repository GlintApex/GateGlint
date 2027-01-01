// 由 scripts/sync-brand-icons.mjs 生成，勿手改：品牌版本 1.1.0。
import type { ProductIconData } from './types';

/** 品牌包版本 */
export const BRAND_VERSION = "1.1.0";

/** 内置产品 id（按品牌包顺序） */
export const PRODUCT_IDS = ['loca', 'lens', 'gate', 'desk'] as const;

export type ProductId = (typeof PRODUCT_IDS)[number];

/** 产品 id → 品牌图标数据 */
export const PRODUCT_ICONS: Readonly<Record<ProductId, ProductIconData>> = {
  loca: {
    name: "Loca",
    accent: "#0d9488",
    iconSvg: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 64 64\" width=\"64\" height=\"64\"><path d=\"M14 0H42L64 22V50A14 14 0 0 1 50 64H14A14 14 0 0 1 0 50V14A14 14 0 0 1 14 0Z\" fill=\"#0d9488\"/><path d=\"M50 0H64V14Z\" fill=\"#06A2E1\"/><circle cx=\"31\" cy=\"35\" r=\"16\" fill=\"none\" stroke=\"#FFFFFF\" stroke-width=\"4.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/>\n      <ellipse cx=\"31\" cy=\"35\" rx=\"7\" ry=\"16\" fill=\"none\" stroke=\"#FFFFFF\" stroke-width=\"4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/>\n      <path d=\"M15.5 35H46.5\" fill=\"none\" stroke=\"#FFFFFF\" stroke-width=\"4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></svg>",
    avatarSvg: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 64 64\" width=\"64\" height=\"64\"><rect width=\"64\" height=\"64\" fill=\"#0d9488\"/><g transform=\"translate(9 9) scale(.72)\"><circle cx=\"31\" cy=\"35\" r=\"16\" fill=\"none\" stroke=\"#FFFFFF\" stroke-width=\"4.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/>\n      <ellipse cx=\"31\" cy=\"35\" rx=\"7\" ry=\"16\" fill=\"none\" stroke=\"#FFFFFF\" stroke-width=\"4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/>\n      <path d=\"M15.5 35H46.5\" fill=\"none\" stroke=\"#FFFFFF\" stroke-width=\"4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></g><path d=\"M44 8H56V20Z\" fill=\"#06A2E1\"/></svg>",
  },
  lens: {
    name: "Lens",
    accent: "#0284c7",
    iconSvg: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 64 64\" width=\"64\" height=\"64\"><path d=\"M14 0H42L64 22V50A14 14 0 0 1 50 64H14A14 14 0 0 1 0 50V14A14 14 0 0 1 14 0Z\" fill=\"#0284c7\"/><path d=\"M50 0H64V14Z\" fill=\"#06A2E1\"/><circle cx=\"28\" cy=\"31\" r=\"14\" fill=\"none\" stroke=\"#FFFFFF\" stroke-width=\"5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/>\n      <path d=\"M38.5 41.5L50 53\" fill=\"none\" stroke=\"#FFFFFF\" stroke-width=\"6.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/>\n      <path d=\"M22 37V33M28 37V27M34 37V30\" fill=\"none\" stroke=\"#FFFFFF\" stroke-width=\"3.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></svg>",
    avatarSvg: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 64 64\" width=\"64\" height=\"64\"><rect width=\"64\" height=\"64\" fill=\"#0284c7\"/><g transform=\"translate(9 9) scale(.72)\"><circle cx=\"28\" cy=\"31\" r=\"14\" fill=\"none\" stroke=\"#FFFFFF\" stroke-width=\"5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/>\n      <path d=\"M38.5 41.5L50 53\" fill=\"none\" stroke=\"#FFFFFF\" stroke-width=\"6.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/>\n      <path d=\"M22 37V33M28 37V27M34 37V30\" fill=\"none\" stroke=\"#FFFFFF\" stroke-width=\"3.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></g><path d=\"M44 8H56V20Z\" fill=\"#06A2E1\"/></svg>",
  },
  gate: {
    name: "Gate",
    accent: "#4f46e5",
    iconSvg: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 64 64\" width=\"64\" height=\"64\"><path d=\"M14 0H42L64 22V50A14 14 0 0 1 50 64H14A14 14 0 0 1 0 50V14A14 14 0 0 1 14 0Z\" fill=\"#4f46e5\"/><path d=\"M50 0H64V14Z\" fill=\"#06A2E1\"/><circle cx=\"31\" cy=\"26\" r=\"11\" fill=\"#FFFFFF\"/>\n      <path d=\"M24.5 30H37.5L41.5 53H20.5Z\" fill=\"#FFFFFF\"/></svg>",
    avatarSvg: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 64 64\" width=\"64\" height=\"64\"><rect width=\"64\" height=\"64\" fill=\"#4f46e5\"/><g transform=\"translate(9 9) scale(.72)\"><circle cx=\"31\" cy=\"26\" r=\"11\" fill=\"#FFFFFF\"/>\n      <path d=\"M24.5 30H37.5L41.5 53H20.5Z\" fill=\"#FFFFFF\"/></g><path d=\"M44 8H56V20Z\" fill=\"#06A2E1\"/></svg>",
  },
  desk: {
    name: "Desk",
    accent: "#65a30d",
    iconSvg: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 64 64\" width=\"64\" height=\"64\"><path d=\"M14 0H42L64 22V50A14 14 0 0 1 50 64H14A14 14 0 0 1 0 50V14A14 14 0 0 1 14 0Z\" fill=\"#65a30d\"/><path d=\"M50 0H64V14Z\" fill=\"#06A2E1\"/><path d=\"M30 28H48A5 5 0 0 1 53 33V45A5 5 0 0 1 48 50H47V55L41 50H30A5 5 0 0 1 25 45V33A5 5 0 0 1 30 28Z\" fill=\"#FFFFFF\"/>\n      <path d=\"M15 14H36A5 5 0 0 1 41 19V33A5 5 0 0 1 36 38H22L15 44V38A5 5 0 0 1 10 33V19A5 5 0 0 1 15 14Z\" fill=\"#FFFFFF\" stroke=\"#65a30d\" stroke-width=\"3.5\" stroke-linejoin=\"round\"/>\n      <circle cx=\"18.5\" cy=\"26\" r=\"2.6\" fill=\"#65a30d\"/><circle cx=\"25.5\" cy=\"26\" r=\"2.6\" fill=\"#65a30d\"/><circle cx=\"32.5\" cy=\"26\" r=\"2.6\" fill=\"#65a30d\"/></svg>",
    avatarSvg: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 64 64\" width=\"64\" height=\"64\"><rect width=\"64\" height=\"64\" fill=\"#65a30d\"/><g transform=\"translate(9 9) scale(.72)\"><path d=\"M30 28H48A5 5 0 0 1 53 33V45A5 5 0 0 1 48 50H47V55L41 50H30A5 5 0 0 1 25 45V33A5 5 0 0 1 30 28Z\" fill=\"#FFFFFF\"/>\n      <path d=\"M15 14H36A5 5 0 0 1 41 19V33A5 5 0 0 1 36 38H22L15 44V38A5 5 0 0 1 10 33V19A5 5 0 0 1 15 14Z\" fill=\"#FFFFFF\" stroke=\"#65a30d\" stroke-width=\"3.5\" stroke-linejoin=\"round\"/>\n      <circle cx=\"18.5\" cy=\"26\" r=\"2.6\" fill=\"#65a30d\"/><circle cx=\"25.5\" cy=\"26\" r=\"2.6\" fill=\"#65a30d\"/><circle cx=\"32.5\" cy=\"26\" r=\"2.6\" fill=\"#65a30d\"/></g><path d=\"M44 8H56V20Z\" fill=\"#06A2E1\"/></svg>",
  },
};
