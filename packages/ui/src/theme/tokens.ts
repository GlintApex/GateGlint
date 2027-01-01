// 本文件只放纯数据 / 纯函数 token（不引入 antd 运行时），因此也可以从服务端入口 `./next` 导出取值。
// 全仓库唯一允许出现颜色字面量的文件；其它文件只能引用这里的 token（或由它派生的 antd token / CSS 变量）。
export type Appearance = 'light' | 'dark';

/** 中性色刻度：中性底 + 品牌强调色的"中性底"部分 */
export interface NeutralScale {
  bg: string; bgSubtle: string; border: string; borderStrong: string;
  text: string; textSecondary: string; textTertiary: string; hover: string;
}

/** 中性色（slate）。暗色单独一套，保证主文字对页面底 ≥ 7:1 */
export const neutral: { light: NeutralScale; dark: NeutralScale } = {
  light: {
    bg: '#ffffff', bgSubtle: '#f8fafc', border: '#e2e8f0', borderStrong: '#cbd5e1',
    text: '#0f172a', textSecondary: '#64748b', textTertiary: '#94a3b8', hover: '#f1f5f9',
  },
  dark: {
    bg: '#0b1120', bgSubtle: '#111827', border: '#1f2937', borderStrong: '#374151',
    text: '#e5e7eb', textSecondary: '#9ca3af', textTertiary: '#6b7280', hover: '#172033',
  },
};

/**
 * 表头文字：亮色比 textSecondary 略深——表头的排序列 / 悬停底色（hover）比 bgSubtle 深，
 * textSecondary 在其上只有约 4.3:1；暗色沿用 textSecondary（已 ≥ 6:1）。对比度由测试守护。
 */
export const tableHeaderText: Record<Appearance, string> = { light: '#556479', dark: neutral.dark.textSecondary };

/** 语义色：全系列共用，不随强调色变化 */
export const semantic: { success: string; warning: string; error: string; info: string } = {
  success: '#14915b',
  warning: '#b3781a',
  error: '#d92d3c',
  info: '#2b74e6',
};

/** 主按钮上的"反色文字"候选：白 / 深墨，由 deriveAccent 择优 */
export const onColor: { light: string; dark: string } = { light: '#ffffff', dark: '#0f172a' };

/** 日志区固定深色（不随主题）：文字 / 背景对比度约 13:1；warn、error 均 ≥ 7:1 */
/** timestamp：时间戳与空状态提示的实色弱化文字（不用 opacity，对比度对 bg >= 4.5:1） */
export const logPalette: { bg: string; info: string; warn: string; error: string; timestamp: string } = {
  bg: '#0f1420', info: '#d6dbe4', warn: '#ffd27d', error: '#ff8a80', timestamp: '#8b95a7',
};

/** 纯黑 / 纯白：仅供对比度派生时作为调整方向，不用于界面绘制 */
export const pole: { black: string; white: string } = { black: '#000000', white: '#ffffff' };

export const radius: { control: 6; card: 10; logo: 6 } = { control: 6, card: 10, logo: 6 };
export const space: readonly [4, 8, 12, 16, 24, 32] = [4, 8, 12, 16, 24, 32];
export const fontSize: { body: 14; small: 12; h3: 16; h2: 20; h1: 24 } = { body: 14, small: 12, h3: 16, h2: 20, h1: 24 };
/**
 * Inter 优先，回退系统中文字体。
 * App 用 next/font 加载 Inter 时把字体变量命名为 --glint-font-inter（见 README「字体」），这里优先取它；
 * 未加载时回退到本机安装的 Inter，再回退系统字体。
 */
export const fontFamily: string =
  'var(--glint-font-inter, Inter),-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue","PingFang SC","Hiragino Sans GB","Microsoft YaHei",Arial,sans-serif';
/** 密度：控件 36、表格行 40、表单项间距 16 */
export const density: { control: 36; tableRow: 40; formItemGap: 16 } = { control: 36, tableRow: 40, formItemGap: 16 };
/** 外壳尺寸：侧栏展开 232 / 收起 56，顶栏 52；窄屏断点 768（< 768 为窄屏，侧栏改为抽屉） */
export const shellSize: { siderWidth: 232; siderCollapsedWidth: 56; topbarHeight: 52; narrowBreakpoint: 768 } = {
  siderWidth: 232, siderCollapsedWidth: 56, topbarHeight: 52, narrowBreakpoint: 768,
};
/**
 * 吸顶层级：表头 < 常驻控制区（StickyToolbar）< 顶栏。均低于 antd 浮层（下拉、弹窗 ≥ 1000），弹出层不会被吸顶条盖住；
 * 也都低于顶栏，内容滚出时从顶栏下方穿过。
 */
export const stickyLayer: { tableHeader: 3; toolbar: 4; topbar: 10 } = { tableHeader: 3, toolbar: 4, topbar: 10 };
/** 页面骨架尺寸：列表搜索框最大宽度、设置页左侧子导航宽度 */
export const pageSize: { searchMaxWidth: 280; settingsNavWidth: 200 } = { searchMaxWidth: 280, settingsNavWidth: 200 };
export const motion: { duration: 160; easing: string } = { duration: 160, easing: 'cubic-bezier(0.2, 0, 0, 1)' };

/** 头像 / 组织 Logo 色块色板：与白色首字母的对比度均 ≥ 4.5（由测试守护），colorFromSeed 从中确定性选取 */
export const avatarPalette: readonly string[] = [
  '#4338ca', '#0f766e', '#0369a1', '#c2410c', '#7e22ce',
  '#be123c', '#15803d', '#a21caf', '#475569', '#b45309',
];

/**
 * 内置产品的强调色，与 PRODUCT_ICONS 一致（由测试守护）；demo 是本仓库示例 App 的专用色。
 * 其它 App 直接把自己的强调色字符串传给 accent，不需要登记在这里。区分度要求见 DESIGN.md 2.4（由 contrast.test.ts 守护）。
 */
export const APP_ACCENTS: Record<'gate' | 'loca' | 'lens' | 'desk' | 'demo', string> = {
  gate: '#4f46e5',
  loca: '#0d9488',
  lens: '#0284c7',
  desk: '#65a30d',
  demo: '#b319a1',
};
