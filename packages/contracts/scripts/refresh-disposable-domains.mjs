#!/usr/bin/env node
// 刷新一次性邮箱名单快照：下载 disposable-email-domains（MIT）的 index.json + wildcard.json，
// 合并、小写、去重、排序后写入 src/disposable/domains.json。失败退出码非 0。
// 用法：node scripts/refresh-disposable-domains.mjs [--dry-run]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = 'https://raw.githubusercontent.com/ivolo/disposable-email-domains/master';
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '../src/disposable/domains.json');
const dryRun = process.argv.includes('--dry-run');

async function get(name) {
  const res = await fetch(`${BASE}/${name}`, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  const list = await res.json();
  if (!Array.isArray(list) || list.some((d) => typeof d !== 'string')) throw new Error(`${name}: 格式不是字符串数组`);
  return list;
}

const merged = [...new Set([...(await get('index.json')), ...(await get('wildcard.json'))]
  .map((d) => d.trim().toLowerCase().replace(/\.$/, ''))
  .filter((d) => /^[a-z0-9.-]+\.[a-z0-9-]+$/.test(d)))].sort();
// 防御：上游异常缩水（如被清空）时不覆盖
if (merged.length < 1000) throw new Error(`名单只有 ${merged.length} 条，疑似上游异常，放弃写入`);

const next = `[\n${merged.map((d) => JSON.stringify(d)).join(',\n')}\n]\n`;
const prev = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
const before = prev ? JSON.parse(prev).length : 0;
console.log(`一次性邮箱名单：${before} → ${merged.length}${prev === next ? '（无变化）' : ''}`);
if (!dryRun && prev !== next) fs.writeFileSync(OUT, next);
