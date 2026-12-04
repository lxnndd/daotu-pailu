// 一次性迁移脚本：把全部旧曲线卡牌重定费到「炉石式法力曲线」
//
// 背景（用户 m05093）：原来每回合固定 3 点能量，现在改成第 1 回合 3 费、每回合 +1、上限 10。
// 若卡牌费用不变，玩家每回合能打出的牌数会从 1~2 张暴涨到 3~5 张，整套数值直接崩掉
// （实测三层全通 13% → 47%）。所以按「每回合能打出的牌数大致不变」把费用整体放大。
//
// 映射：newCost = round(oldCost * 2.6)  →  0→0 · 1→3 · 2→5 · 3→8
// 量级理由：第 1 回合 3 费要刚好能打出 1 张原 1 费牌（3 费），第 3 回合 5 费能打出 1 张原 2 费牌，
//          第 5 回合 7 费开始能连打两张小牌 —— 与炉石 1~5 回合的手感一致。
//
// 用法：node tools/recost.mjs            （先预览）
//       node tools/recost.mjs --write    （真正写回源表）
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SOURCE = join(dirname(fileURLToPath(import.meta.url)), '..', 'source');
const WRITE = process.argv.includes('--write');

// cards.minion.mjs 是按新曲线手写的，不参与迁移
const FILES = [
  'cards.sword.mjs', 'cards.talisman.mjs', 'cards.alchemy.mjs',
  'cards.body.mjs', 'cards.demon.mjs', 'cards.neutral.mjs',
];

const argOf = (name, dflt) => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? Number(hit.split('=')[1]) : dflt;
};
// --from 用来「撤销上一次迁移」：先把当前费用除回去还原成原始费用，再乘新系数。
// 例：node tools/recost.mjs --from=2.6 --factor=1.8 --write
const FROM = argOf('from', 1);
const FACTOR = argOf('factor', 2.6);
// 旧费用上限是 3，还原时用四舍五入即可无损回到原值（8/2.6=3.08→3、5/2.6=1.92→2、3/2.6=1.15→1）
const origCost = (cur) => Math.round(cur / FROM);
const mapCost = (old) => Math.min(10, Math.round(old * FACTOR));

let grandTotal = 0;
const before = new Map();

for (const f of FILES) {
  const p = join(SOURCE, f);
  const src = readFileSync(p, 'utf8');
  const dist = new Map();
  let n = 0;
  // 源表里 cost 与 type/rarity 写在同一行（`type: 'attack', rarity: 'common', cost: 0, target: ...`），
  // 所以不能假定它独占一行。`cost: { remove_card: 1 }` 这种对象写法因为后面不是数字，天然不会命中。
  const out = src.replace(/(cost: )(\d+)(?=,)/g, (m, head, digits) => {
    const raw = Number(digits);
    const old = origCost(raw);
    const next = mapCost(old);
    dist.set(old, (dist.get(old) ?? 0) + 1);
    before.set(old, (before.get(old) ?? 0) + 1);
    n += 1;
    return `${head}${next}`;
  });
  if (WRITE && n > 0) writeFileSync(p, out, 'utf8');
  const detail = [...dist.entries()].sort((a, b) => a[0] - b[0]).map(([k, v]) => `${k}→${mapCost(k)} ×${v}`).join(' · ');
  console.log(`${WRITE ? '写入' : '预览'} ${f.padEnd(22)} ${String(n).padStart(3)} 张   ${detail}`);
  grandTotal += n;
}

const total = [...before.entries()].sort((a, b) => a[0] - b[0]).map(([k, v]) => `${k}→${mapCost(k)} ×${v}`).join(' · ');
console.log(`\n合计 ${grandTotal} 张卡 · 旧费用分布 ${total}`);
console.log(WRITE ? '✅ 已写回源表，请重跑 node tools/build-data.mjs' : '（预览模式，加 --write 才写回）');
