// 扫描中立牌：找出「效果为空 / 占位 / 描述有但 effects 空」的牌
import { readFileSync } from 'node:fs';
const DIR = 'C:/Users/10709/Desktop/AI/卡牌对战游戏/03_数据与原型';
const raw = JSON.parse(readFileSync(`${DIR}/data/cards/neutral.json`, 'utf8'));
const cards = Array.isArray(raw) ? raw : raw.cards;
const zh = JSON.parse(readFileSync(`${DIR}/i18n/zh-CN.json`, 'utf8'));
const PLACEHOLDER = new Set(['noop', 'placeholder', 'todo', 'unimplemented', 'none']);
const rows = [];
for (const c of cards) {
  const eff = c.effects ?? [];
  const upEff = c.upgrade?.effects ?? [];
  const desc = zh[`card.${c.id}.desc`] ?? '';
  const empties = [];
  if (!eff.length && !(c.passives && Object.keys(c.passives).length)) empties.push('基础效果为空');
  if (c.upgrade && !upEff.length && (c.upgrade.desc_key || c.upgrade.description)) empties.push('升级效果为空');
  const placeholder = eff.filter((e) => PLACEHOLDER.has(e.op)).map((e) => e.op);
  if (placeholder.length) empties.push('占位 op: ' + placeholder.join(','));
  const needCheck = empties.length > 0 && desc.trim().length > 0;
  if (empties.length) rows.push({ id: c.id, type: c.type, rarity: c.rarity, desc, empties, effects: eff });
}
console.log(`中立牌 ${cards.length} 张，疑似未实现 ${rows.length} 张：`);
for (const r of rows) {
  console.log(`- ${r.id} (${r.type}/${r.rarity}): ${r.empties.join('；')}`);
  console.log(`    描述: ${r.desc}`);
  console.log(`    effects: ${JSON.stringify(r.effects)}`);
}
