// glint-help 的参数解析与分发（bin 入口是 cli.ts）。用法见 HELP 文本或 README。
import { DEFAULT_CONFIG_PATH, loadConfig } from './config.js';
import { hasErrors, runBuild, runBump, runCheck, runMarkTranslated, runStamp, runStatus, type BumpLevel, type Result } from './commands.js';
import type { Problem } from './types.js';

const HELP = `glint-help <命令> [选项]

命令：
  build                         校验并生成 content/help/*.json、content/changelog/*.json 与截图副本
  check [--release] [--version <x.y.z>]
                                全部校验（不写盘）。默认 PR 口径：UI 面漂移、缺译、过期译文、草稿只警告；
                                --release 发版口径：UI 面漂移、草稿、过期超过 staleDays 天的译文阻断；
                                --version 同时核对该版本已盖章（缺失只警告，changelog.requireStamp 时阻断）
  bump [major|minor|patch] [--app-version <x.y.z>] [--date <YYYY-MM-DD>]
                                内容变了就升手册版本、记录各章更新时间与 UI 面快照，然后重新生成
  stamp <x.y.z> [--date <YYYY-MM-DD>] | stamp --check <x.y.z>
                                发版：unreleased.md 盖上版本号与日期，追加到 releases.<源语言>.json（semantic-release prepare 用）
  mark-translated <lang> [slug…] [--by agent|human|agent+review] [--reviewed]
                                译文翻译 / 重译完成后记录原文 hash（过期检测的依据）
  status                        各语言翻译完成度

通用选项：
  --config <path>               配置文件，默认 ${DEFAULT_CONFIG_PATH}
`;

interface Args { cmd: string | undefined; pos: string[]; flags: Map<string, string | true> }

export function parseArgs(argv: readonly string[]): Args {
  const flags = new Map<string, string | true>();
  const pos: string[] = [];
  const valued = new Set(['config', 'version', 'app-version', 'date', 'by']);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a.startsWith('--')) {
      const [k, v] = a.slice(2).split('=', 2) as [string, string?];
      if (v !== undefined) flags.set(k, v);
      else if (valued.has(k) && argv[i + 1] !== undefined && !argv[i + 1]!.startsWith('--')) flags.set(k, argv[++i]!);
      else flags.set(k, true);
    } else pos.push(a);
  }
  return { cmd: pos.shift(), pos, flags };
}

const str = (v: string | true | undefined): string | undefined => (typeof v === 'string' ? v : undefined);

function print(r: Result, out: (s: string) => void, err: (s: string) => void): void {
  const gh = process.env.GITHUB_ACTIONS === 'true';
  const where = (p: Problem): string => (p.file ? `${p.file}${p.line ? `:${p.line}` : ''}：` : '');
  for (const p of r.problems) {
    if (gh) {
      const loc = p.file ? ` file=${p.file}${p.line ? `,line=${p.line}` : ''}` : '';
      err(`::${p.level}${loc}::${p.message.replace(/\n/g, '%0A')}`);
    } else err(`${p.level === 'error' ? '✖' : '⚠'} ${where(p)}${p.message}`);
  }
  for (const n of r.notes) out(n);
  const e = r.problems.filter((p) => p.level === 'error').length;
  const w = r.problems.length - e;
  if (e || w) err(`${e} 个错误，${w} 个警告`);
}

/** 运行 CLI，返回退出码（不直接 process.exit，便于测试） */
export function main(argv: readonly string[], out: (s: string) => void = console.log, err: (s: string) => void = console.error): number {
  const { cmd, pos, flags } = parseArgs(argv);
  if (!cmd || cmd === 'help' || flags.has('help')) { out(HELP); return cmd ? 0 : 1; }
  let r: Result;
  try {
    const cfg = loadConfig(str(flags.get('config')) ?? DEFAULT_CONFIG_PATH);
    switch (cmd) {
      case 'build': r = runBuild(cfg); break;
      case 'check': r = runCheck(cfg, { release: flags.has('release'), version: str(flags.get('version')) }); break;
      case 'bump': {
        const level = pos[0] as BumpLevel | undefined;
        if (level && !['major', 'minor', 'patch'].includes(level)) { err(`bump 的级别只能是 major / minor / patch：${level}`); return 2; }
        r = runBump(cfg, { level, appVersion: str(flags.get('app-version')), date: str(flags.get('date')) });
        break;
      }
      case 'stamp': {
        const check = flags.get('check');
        const version = typeof check === 'string' ? check : pos[0];
        if (!version) { err('用法：glint-help stamp <x.y.z> | stamp --check <x.y.z>'); return 2; }
        r = runStamp(cfg, version, { date: str(flags.get('date')), check: check !== undefined });
        break;
      }
      case 'mark-translated': {
        const [lang, ...slugs] = pos;
        if (!lang) { err('用法：glint-help mark-translated <lang> [slug…]'); return 2; }
        const by = str(flags.get('by'));
        if (by && !['agent', 'human', 'agent+review'].includes(by)) { err('--by 只能是 agent / human / agent+review'); return 2; }
        r = runMarkTranslated(cfg, lang, slugs, { by: by as 'agent' | 'human' | 'agent+review' | undefined, reviewed: flags.has('reviewed') ? true : undefined });
        break;
      }
      case 'status': r = runStatus(cfg); break;
      default: err(`不认识的命令：${cmd}\n\n${HELP}`); return 2;
    }
  } catch (e) {
    err(`✖ ${(e as Error).message}`);
    return 1;
  }
  print(r, out, err);
  return hasErrors(r.problems) ? 1 : 0;
}
