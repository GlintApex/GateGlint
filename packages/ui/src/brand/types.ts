/**
 * 一个产品的图标数据。本包只内置公开产品（见 PRODUCT_ICONS）；其它产品按这个结构自备数据，
 * 传给 ProductIcon 的 icon 或各 Next 辅助函数的 product 即可。
 * SVG 会内联进页面，必须是随代码发布的受信任常量，不得来自用户输入。
 */
export interface ProductIconData {
  /** 产品短名（不含 Glint 后缀）；应用名缺省为「短名 + Glint」 */
  name: string;
  /** 产品强调色（CSS 颜色，建议 #rrggbb） */
  accent: string;
  /** 圆角方形图标（四角透明），根元素固定为 64×64：favicon、侧栏 logo、登录页 */
  iconSvg: string;
  /** 满铺方形头像（无透明区），根元素固定为 64×64：apple-touch-icon、头像位、会被系统裁圆的场景 */
  avatarSvg: string;
}
