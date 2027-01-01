// prepack 钩子：把根目录 LICENSE 与 NOTICE 复制到当前包目录（包目录中的副本不入库，保证 tarball 始终带最新版本）
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
for (const f of ['LICENSE', 'NOTICE']) fs.copyFileSync(path.join(root, f), path.join(process.cwd(), f));
