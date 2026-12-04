// 探针：找出「状态表里定义、但引擎从未读取」的死状态
// 背景：玩家反馈「血神化身好像并没有在回合开始对所有敌人造成 10 点伤害」——
// 它挂的状态 turn_start_self_damage_aoe 在 src/ 里零命中，等于 5 费白板。
// 状态处理是散在各处的 getStatus(...) 调用，没有集中派发，所以只能这样静态扫。
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, '..', 'src');
const DATA = join(HERE, '..', '..', '03_数据与原型', 'data');

function walk(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (e.name.endsWith('.ts')) out.push(p);
  }
  return out;
}
const sources = walk(SRC).map((p) => readFileSync(p, 'utf8')).join('\n');

const raw = JSON.parse(readFileSync(join(DATA, 'statuses.json'), 'utf8'));
const statuses: any[] = Array.isArray(raw) ? raw : (raw.statuses ?? []);
console.log(`状态表共 ${statuses.length} 条\n`);

const dead: string[] = [];
const weak: string[] = [];
for (const s of statuses) {
  const id = s.id as string;
  // 引擎里以字面量形式出现的次数（getStatus / status === / apply_status 数据不会出现在 src，故只算源码）
  const re = new RegExp(`'${id}'`, 'g');
  const n = (sources.match(re) ?? []).length;
  if (n === 0) dead.push(`${id}（${s.zh ?? ''}）`);
  else if (n === 1) weak.push(`${id}（${s.zh ?? ''}） ×${n}`);
}

console.log(`=== 引擎从未读取的状态（= 永远不生效）：${dead.length} 条 ===`);
for (const d of dead) console.log('  ✗ ' + d);
console.log(`\n=== 只出现 1 次的状态（可能只在施加处、没在结算处）：${weak.length} 条 ===`);
for (const w of weak) console.log('  ? ' + w);
