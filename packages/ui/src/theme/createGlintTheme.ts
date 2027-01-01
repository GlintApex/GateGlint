import { theme as antdTheme, type ThemeConfig } from 'antd';
import type { MappingAlgorithm } from 'antd/es/theme/interface';
import { bestOn, deriveAccent, deriveTint, readableOn } from './contrast';
import { density, fontFamily, fontSize, motion, neutral, radius, semantic, shellSize, tableHeaderText } from './tokens';

/**
 * 由强调色 + 明暗模式生成 antd 主题。
 * 需要 antd 的算法（antd 模块带 "use client"），所以只从客户端入口导出。
 */
// 表格行高 = 行高(round(14 × 1.5714) = 22) + 上下内边距 + 底边框 1 = density.tableRow
const tableCellPaddingBlock = (density.tableRow - Math.round(fontSize.body * 1.5714285714285714) - 1) / 2;

export function createGlintTheme(opts: { accent: string; mode: 'light' | 'dark' }): ThemeConfig {
  const n = neutral[opts.mode];
  const a = deriveAccent(opts.accent, opts.mode);
  // 语义色的达标文字（在其浅底上 ≥ 4.5，因而在页面底上也 ≥ 4.5）
  const tints = (['Success', 'Info', 'Warning', 'Error'] as const).map((k) => [k, deriveTint(semantic[k.toLowerCase() as keyof typeof semantic], opts.mode)] as const);
  // 全局：colorXxxText（StatCard 趋势、Alert、Typography type 等文字）
  const semanticText = Object.fromEntries(tints.map(([k, t]) => [`color${k}Text`, t.text]));
  // 状态标签（Tag success / processing(info) / warning / error）：浅底 + 达标文字，只作用于 Tag
  const tagTint = Object.fromEntries(tints.flatMap(([k, t]) => [[`color${k}`, t.text], [`color${k}Bg`, t.bg]]));
  // 危险色作文字（默认 / 文本危险按钮、危险区标题）时在页面底与浅底上 ≥ 4.5；实心危险按钮的文字取其反色
  const error = readableOn(semantic.error, opts.mode, [n.bg, n.bgSubtle]);
  /**
   * 钉住算法结果：antd 的算法会按种子重新生成色板（暗色下 colorPrimary / colorLink / colorError 被改写、
   * colorBgContainer 被提亮成偏蓝的颜色），而种子 token 不能经 token 覆盖。这里作为算法链的最后一步，
   * 把这些映射 token 改回设计 token 派生的值，亮暗两种模式都与 DESIGN.md 一致。
   */
  const pin: MappingAlgorithm = (_seed, map) => ({
    ...map!,
    colorPrimary: a.primary,
    // 主色作文字（Tabs 选中、链接按钮等）时用链接色：对各层底色 ≥ 4.5
    colorPrimaryText: a.link, colorPrimaryTextHover: a.linkHover, colorPrimaryTextActive: a.linkActive,
    colorLink: a.link, colorLinkHover: a.linkHover, colorLinkActive: a.linkActive,
    colorError: error,
    colorBgContainer: n.bg,
    // 浮层（下拉、弹窗、抽屉）：亮色为白，暗色比页面底略亮一级
    colorBgElevated: opts.mode === 'dark' ? n.bgSubtle : n.bg,
  });
  const ctl = { controlHeight: density.control, controlHeightSM: 28, controlHeightLG: 44, borderRadius: radius.control };
  return {
    algorithm: [opts.mode === 'dark' ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm, pin],
    token: {
      colorPrimary: a.primary,
      // 链接用强调色派生（antd 默认从 colorInfo 派生成信息蓝）；派生时已保证在 bg / bgSubtle / hover（表格悬停行、排序列）上 ≥ 4.5
      colorLink: a.link,
      colorLinkHover: a.linkHover,
      colorLinkActive: a.linkActive,
      colorSuccess: semantic.success,
      colorWarning: semantic.warning,
      colorError: semantic.error,
      colorInfo: semantic.info,
      colorBgBase: n.bg,
      colorTextBase: n.text,
      colorBorder: n.borderStrong,
      colorBorderSecondary: n.border,
      colorBgLayout: n.bgSubtle,
      // 说明文字（Typography secondary、Result 副标题、面包屑链接）：antd 默认 45% 透明度对比度不足 4.5，改用次要文字色
      colorTextDescription: n.textSecondary,
      ...semanticText,
      borderRadius: radius.control,
      borderRadiusLG: radius.card,
      fontSize: fontSize.body,
      fontFamily,
      motionDurationMid: `${motion.duration / 1000}s`,
      motionEaseInOut: motion.easing,
    },
    components: {
      Button: { ...ctl, fontWeight: 500, primaryColor: a.onPrimary, dangerColor: bestOn(error) },
      // 数字徽标（菜单待办数、通知未读数）：文字对 colorError 底 ≥ 4.5（暗色下 colorError 被提亮，白字只有 3.8）
      Badge: { colorTextLightSolid: bestOn(error) },
      Input: ctl,
      InputNumber: ctl,
      Select: ctl,
      Card: { borderRadiusLG: radius.card, paddingLG: 16, headerFontSize: fontSize.h3 },
      // 排序列 / 悬停表头底色显式取 hover（antd 默认更深），表头文字取 tableHeaderText，三种表头底色上都 ≥ 4.5（axe color-contrast）
      Table: {
        borderRadiusLG: radius.card, headerBg: n.bgSubtle, headerColor: tableHeaderText[opts.mode], rowHoverBg: n.hover, cellPaddingBlock: tableCellPaddingBlock,
        headerSortActiveBg: n.hover, headerSortHoverBg: n.hover,
      },
      Form: { itemMarginBottom: density.formItemGap },
      Menu: {
        itemBorderRadius: radius.control, itemHeight: 36, itemMarginInline: 8, activeBarWidth: 0,
        itemSelectedBg: a.selectedBg, itemSelectedColor: a.selectedText, itemHoverBg: n.hover, itemBg: 'transparent',
        // 分组标题：antd 默认 colorTextDescription 在侧栏底色上对比度不足 4.5（axe color-contrast），改用次要文字色
        groupTitleColor: n.textSecondary,
        // 收起态菜单宽度与侧栏收起宽度一致（antd 默认 80）
        collapsedWidth: shellSize.siderCollapsedWidth,
      },
      Layout: { headerBg: n.bg, siderBg: n.bgSubtle, bodyBg: n.bg },
      Tag: { borderRadiusSM: radius.control, ...tagTint },
      // 选中 / 悬停的标签文字是"主色作文字"：用链接色保证对比度；下划线仍用主色
      Tabs: { itemSelectedColor: a.link, itemHoverColor: a.linkHover, itemActiveColor: a.linkActive, inkBarColor: a.primary },
      Segmented: { borderRadius: radius.control, trackBg: n.hover, itemSelectedBg: n.bg },
    },
  };
}
