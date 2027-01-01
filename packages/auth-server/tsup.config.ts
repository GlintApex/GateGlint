import { defineConfig, type Options } from 'tsup';

// 每个入口同时产出 ESM（.js / .d.ts）与 CommonJS（.cjs / .d.cts）
const entry = ['src/index.ts', 'src/fastify/index.ts', 'src/nest/index.ts', 'src/prisma/index.ts', 'src/testing/index.ts'];
// 框架与测试用 IdP 由 App 自行安装（peerDependencies）；contracts 自身也是双格式
const external = ['fastify', 'fastify-plugin', '@nestjs/common', '@nestjs/core', 'oidc-provider', '@glintapex/contracts'];

const common: Options = {
  entry,
  // Nest 入口的声明由 tsc 生成（见 tsconfig.nest-dts.json、scripts/nest-dts.mjs）
  dts: { resolve: true, entry: ['src/index.ts', 'src/fastify/index.ts', 'src/prisma/index.ts', 'src/testing/index.ts'] },
  // 输出目录由 build 脚本统一清空：两份配置并行构建，各自 clean 会互删产物
  clean: false,
  // 与 engines.node（>=20.19）一致
  target: 'node20',
  // tsconfig 开启了 emitDecoratorMetadata：tsup 改用 @swc/core 编译，Nest 入口带 design:paramtypes 等装饰器元数据
};

export default defineConfig([
  // ESM 共享代码放进公共 chunk
  { ...common, format: ['esm'], external, splitting: true },
  // jose / openid-client（及其依赖 oauth4webapi）只提供 ESM：CommonJS 产物把它们打包进来，
  // 使 require() 不依赖 Node 的 require(esm)（22.0–22.11 默认不可用）
  // CommonJS 不拆 chunk：tsup 的 CJS 拆分经 sucrase 转换，会把 jose 的类字段改写成非法代码。
  // 各入口之间只共享无状态的工具函数（http.ts），重复打包不影响行为
  {
    ...common, format: ['cjs'], external, noExternal: ['jose', 'openid-client'], splitting: false,
    banner: { js: '/*! bundles jose, openid-client, oauth4webapi (MIT); see THIRD_PARTY_LICENSES.md */' },
  },
]);
