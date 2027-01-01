// glint-help 的 bin 入口：只做一件事——运行 main 并设置退出码
import { main } from './main.js';

process.exitCode = main(process.argv.slice(2));
