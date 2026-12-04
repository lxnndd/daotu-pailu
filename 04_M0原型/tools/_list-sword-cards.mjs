// 列出「剑修」在 v7 数据下能拿到的全部卡牌（供重做卡池时逐张审核）
// 口径与 cardPoolOf 一致：本职卡 + 中立卡（排除 basic/status/curse）+ 独立随从池；
// 起始卡组单独列出（不进随机池，但玩家开局就有）。
import { writeFileSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const DATA = join(ROOT, '03_数据与原型', 'data');

const zh = JSON.parse(readFileSync(join(ROOT, '03_数据与原型', 'i18n', 'zh-CN.json'), 'utf8'));
const balance = JSON.parse(readFileSync(join(DATA, 'balance.json'), 'utf8'));

const allCards = [];
for (const f of readdirSync(join(DATA, 'cards'))) {
  const raw = JSON.parse(readFileSync(join(DATA, 'cards', f), 'utf8'));
  allCards.push(...(Array.isArray(raw) ? raw : (raw.cards ?? [])));
}

const name = (id) => zh[`card.${id}.name`] ?? id;
const desc = (id) => zh[`card.${id}.desc`] ?? '';
const descUp = (id) => zh[`card.${id}.desc_upgraded`] ?? '';
const TYPE_ZH = { attack: '攻击', skill: '技能', power: '能力', minion: '随从', curse: '诅咒', status: '状态' };
const RARITY_ZH = { basic: '基础', common: '普通', uncommon: '罕见', rare: '稀有', special: '特殊' };
const row = (c) => `| ${name(c.id)} | ${c.cost === 'X' ? 'X' : c.cost} | ${TYPE_ZH[c.type] ?? c.type} | ${RARITY_ZH[c.rarity] ?? c.rarity} | ${desc(c.id)} | ${descUp(c.id) || '—'} |`;

const sword = allCards.filter((c) => c.class === 'sword');
const neutral = allCards.filter((c) => c.class === 'neutral');
const minion = allCards.filter((c) => c.class === 'minion');
const startDeck = balance.player.starting_deck_by_class.sword ?? {};

const lines = [];
lines.push('# 剑修 · 可获取卡牌清单（v7 数据，供重做审核）');
lines.push('');
lines.push(`- 数据版本：${balance.version} · 剑修专属 ${sword.length} 张 · 中立 ${neutral.length} 张 · 随从池 ${minion.length} 张`);
lines.push('- 「能拿到」= 战后奖励 / 商店 / 事件 / 发现 的池子：本职卡 + 中立卡（不含基础牌、状态、诅咒）+ 独立随从池');
lines.push('- 起始卡组不进随机池，但开局就在手里');
lines.push('');
lines.push('## 一、起始卡组（开局 10 张）');
lines.push('');
lines.push('| 卡牌 | 数量 | 费用 | 类型 | 描述 |');
lines.push('| --- | --- | --- | --- | --- |');
for (const [id, n] of Object.entries(startDeck)) {
  const c = allCards.find((x) => x.id === id);
  if (!c) continue;
  lines.push(`| ${name(id)} | ×${n} | ${c.cost === 'X' ? 'X' : c.cost} | ${TYPE_ZH[c.type] ?? c.type} | ${desc(id)} |`);
}
lines.push('');
for (const r of ['basic', 'common', 'uncommon', 'rare', 'special']) {
  const list = sword.filter((c) => c.rarity === r);
  if (!list.length) continue;
  lines.push(`## 二、剑修专属 · ${RARITY_ZH[r]}（${list.length} 张）`);
  lines.push('');
  lines.push('| 卡牌 | 费用 | 类型 | 稀有度 | 描述 | 升级后 |');
  lines.push('| --- | --- | --- | --- | --- | --- |');
  for (const c of list.sort((a, b) => (a.cost === 'X' ? 99 : a.cost) - (b.cost === 'X' ? 99 : b.cost))) lines.push(row(c));
  lines.push('');
}
lines.push(`## 三、中立卡（${neutral.length} 张，任何职业都能拿）`);
lines.push('');
lines.push('| 卡牌 | 费用 | 类型 | 稀有度 | 描述 | 升级后 |');
lines.push('| --- | --- | --- | --- | --- | --- |');
for (const c of neutral) lines.push(row(c));
lines.push('');
lines.push(`## 四、随从牌池（${minion.length} 张，独立池 · 约 20% 出现率）`);
lines.push('');
lines.push('| 卡牌 | 费用 | 类型 | 稀有度 | 攻击/生命 | 描述 |');
lines.push('| --- | --- | --- | --- | --- | --- |');
for (const c of minion) {
  lines.push(`| ${name(c.id)} | ${c.cost === 'X' ? 'X' : c.cost} | ${TYPE_ZH[c.type] ?? c.type} | ${RARITY_ZH[c.rarity] ?? c.rarity} | ${c.atk ?? '—'}/${c.hp ?? '—'} | ${desc(c.id)} |`);
}

const out = join(ROOT, '03_数据与原型', '剑修卡池_20261022.md');
writeFileSync(out, lines.join('\n'), 'utf8');
console.log(`已生成：${out}`);
console.log(`剑修专属 ${sword.length} · 中立 ${neutral.length} · 随从 ${minion.length} · 起始 ${Object.keys(startDeck).length} 种`);
