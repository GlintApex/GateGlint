// 编程接口：与 CLI 同一套实现，供应用在自己的测试里调用（例如 content.test 里跑 runCheck 锁住生成物）。
export { loadConfig, DEFAULT_CONFIG_PATH, type HelpConfig, type LoadedConfig } from './config.js';
export { runBuild, runCheck, runBump, runStamp, runMarkTranslated, runStatus, hasErrors, scanHelpLinks, type Result, type CheckOptions, type BumpOptions, type BumpLevel, type StampOptions, type MarkOptions } from './commands.js';
export { loadProject, type Project } from './project.js';
export { validate, buildOutputs, drift, contentHash, translationState } from './build.js';
export { parseFrontmatter } from './frontmatter.js';
export { parseChapterBody, chapterHash, sectionHashes, type ParsedChapter } from './markdown.js';
export { parseUnreleased, compareVersions, UNRELEASED_TEMPLATE } from './changelog.js';
export { computeSurface, diffSurface, surfaceHash, type UiSurface } from './surface.js';
export { main } from './main.js';
export * from './types.js';
