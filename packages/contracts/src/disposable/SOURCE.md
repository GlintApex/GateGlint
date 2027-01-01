# 一次性邮箱名单来源

- `domains.json`：npm 包 [`disposable-email-domains`](https://github.com/ivolo/disposable-email-domains)（MIT 许可）的 `index.json` 与 `wildcard.json` 合并、小写、去重、排序后的快照。由 `scripts/refresh-disposable-domains.mjs` 生成，每周自动刷新；运行时不联网。
- `extra.json`：GlintApex 维护的追加名单（只放上游没有的域名），手工编辑。

上游 MIT 许可：Copyright (c) 2014 Ilya Volodarsky。
