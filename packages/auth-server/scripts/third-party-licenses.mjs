// CommonJS 产物打包了 jose / openid-client / oauth4webapi（均为 MIT）：把它们的许可证随包分发（dist/THIRD_PARTY_LICENSES.md）
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

/** 从入口文件向上找到包根（不依赖包是否在 exports 中暴露 package.json） */
function packageDir(entry, name) {
  let dir = path.dirname(entry);
  while (dir !== path.dirname(dir)) {
    const pj = path.join(dir, 'package.json');
    if (fs.existsSync(pj) && JSON.parse(fs.readFileSync(pj, 'utf8')).name === name) return dir;
    dir = path.dirname(dir);
  }
  throw new Error(`找不到 ${name} 的包目录`);
}

const self = createRequire(import.meta.url);
const openidDir = packageDir(self.resolve('openid-client'), 'openid-client');
const bundled = [
  ['jose', packageDir(self.resolve('jose'), 'jose')],
  ['openid-client', openidDir],
  ['oauth4webapi', packageDir(createRequire(path.join(openidDir, 'package.json')).resolve('oauth4webapi'), 'oauth4webapi')],
];

let out = '# Third-party licenses\n\nThe CommonJS build (`dist/**/*.cjs`) bundles the following packages.\n';
for (const [name, dir] of bundled) {
  const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
  const file = fs.readdirSync(dir).find((f) => /^licen[sc]e(\.md|\.txt)?$/i.test(f));
  if (!file) throw new Error(`${name} 缺少 LICENSE 文件`);
  out += `\n## ${name}@${pkg.version} (${pkg.license})\n\n${fs.readFileSync(path.join(dir, file), 'utf8').trim()}\n`;
}
fs.writeFileSync(new URL('../dist/THIRD_PARTY_LICENSES.md', import.meta.url), out);
