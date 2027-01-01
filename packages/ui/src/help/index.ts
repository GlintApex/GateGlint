// @glintapex/ui/help：帮助中心与版本更新说明。手册正文与 Markdown 渲染只在用到 HelpCenter / ChangelogPage / HelpDrawer 的页面加载；
// 数据由 @glintapex/help-cli（glint-help build）生成。AppShell 传 help 时顶栏入口与菜单项自动具备，见 README「帮助与版本更新说明」。
export { HelpProvider, useHelp, type ResolvedHelp } from './context';
export { HelpEntry } from './HelpEntry';
export { HelpCenter, type HelpCenterProps } from './HelpCenter';
export { ChangelogPage } from './ChangelogPage';
export { HelpLink } from './HelpLink';
export { HelpDrawer } from './HelpDrawer';
export { useChangelogUnseen, useMarkChangelogSeen } from './seen';
export { localSeenStore } from './seenStore';
export { searchHelp, type HelpHit } from './search';
export { compareVersions } from './version';
export type {
  HelpOptions, HelpBundle, HelpChapter, HelpChapterStatus, HelpHeading, ChangelogBundle, ChangelogEntry, ChangelogItem, ChangeKind,
  LatestInfo, SeenStore,
} from './types';
