// 中立牌 vs 官方 colorless 卡（spire-codex）差异核对：费用/类型/稀有度/多人专属
import { readFileSync } from 'node:fs';
const DIR = 'C:/Users/10709/Desktop/AI/卡牌对战游戏/03_数据与原型';
const off = JSON.parse(readFileSync(`${DIR}/参考/_spire_cards.json`, 'utf8'));
const zh = JSON.parse(readFileSync(`${DIR}/i18n/zh-CN.json`, 'utf8'));
const en = JSON.parse(readFileSync(`${DIR}/i18n/en.json`, 'utf8'));
const raw = JSON.parse(readFileSync(`${DIR}/data/cards/neutral.json`, 'utf8'));
const local = Array.isArray(raw) ? raw : raw.cards;

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const colorless = off.filter((c) => c.color === 'colorless');
const byName = new Map(colorless.map((c) => [norm(c.name), c]));
const RARITY = { common: 'Common', uncommon: 'Uncommon', rare: 'Rare', special: 'Special', basic: 'Basic' };
const TYPE = { attack: 'Attack', skill: 'Skill', power: 'Power' };

const rows = [];
const unmatched = [];
for (const c of local) {
  const cEn = en[`card.${c.id}.name`] ?? c.id;
  const o = byName.get(norm(cEn));
  if (!o) { unmatched.push({ id: c.id, zh: zh[`card.${c.id}.name`] ?? c.id, enName: cEn }); continue; }
  const diffs = [];
  const localCost = c.cost === 'X' ? 'X' : String(c.cost);
  const offCost = o.is_x_cost ? 'X' : String(o.cost);
  if (localCost !== offCost) diffs.push(`费用 ${localCost} → 官方 ${offCost}`);
  const lt = TYPE[c.type], ot = o.type;
  if (lt && ot && lt !== ot) diffs.push(`类型 ${lt} → 官方 ${ot}`);
  const lr = RARITY[c.rarity], orr = o.rarity;
  if (lr && orr && lr !== orr) diffs.push(`稀有度 ${lr} → 官方 ${orr}`);
  if (o.multiplayer_only) diffs.push('官方标记为多人专属');
  if (diffs.length) rows.push({ id: c.id, zh: zh[`card.${c.id}.name`], enName: cEn, diffs, offCost, offType: ot, offRarity: orr });
}
console.log(`本地中立牌 ${local.length} 张；匹配官方 colorless ${colorless.length} 张`);
console.log(`\n有差异 ${rows.length} 张：`);
for (const r of rows) console.log(`- ${r.id}（${r.zh}）: ${r.diffs.join('；')}`);
console.log(`\n官方 colorless 中未匹配到本地 ${unmatched.length} 张：`);
for (const u of unmatched) console.log(`- ${u.id}（${u.zh} / ${u.enName}）`);
// 官方 colorless 里本地没有的
const localNames = new Set(local.map((c) => norm(en[`card.${c.id}.name`] ?? c.id)));
const missing = colorless.filter((c) => !localNames.has(norm(c.name)));
console.log(`\n官方 colorless 有、本地没有 ${missing.length} 张：`);
for (const m of missing) console.log(`- ${m.name}（${m.rarity} / ${m.type} / cost ${m.is_x_cost ? 'X' : m.cost}${m.multiplayer_only ? ' / 多人专属' : ''}）`);
