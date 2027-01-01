// 由 tsc 的临时声明产物生成 dist/nest/index.d.ts（ESM）与 dist/nest/index.d.cts（CommonJS）
// 只允许引用包根入口的打包类型（../index.js），CommonJS 版本改指 ../index.cjs（对应 index.d.cts）
import fs from 'node:fs';

const tmp = new URL('../dist/.nest-dts/', import.meta.url);
const out = new URL('../dist/nest/', import.meta.url);
const src = fs.readFileSync(new URL('nest/index.d.ts', tmp), 'utf8');

const relative = [...src.matchAll(/from\s+'(\.[^']*)'/g)].map((m) => m[1]);
const unexpected = relative.filter((r) => r !== '../index.js');
if (unexpected.length) throw new Error(`nest 声明文件只能引用 '../index.js'，实际还引用了：${unexpected.join(', ')}`);

fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(new URL('index.d.ts', out), src);
fs.writeFileSync(new URL('index.d.cts', out), src.replaceAll("from '../index.js'", "from '../index.cjs'"));
fs.rmSync(tmp, { recursive: true, force: true });
