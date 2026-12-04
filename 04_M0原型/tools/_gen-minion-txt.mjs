// 生成「随从牌设定」纯 txt（简洁版，方便直接改）
import { readFileSync, writeFileSync, unlinkSync, existsSync } from 'node:fs';
const ROOT = 'C:/Users/10709/Desktop/AI/卡牌对战游戏';
const D = ROOT + '/03_数据与原型';
const raw = JSON.parse(readFileSync(D + '/data/cards/minion.json', 'utf8'));
const cards = Array.isArray(raw) ? raw : raw.cards;
const zh = JSON.parse(readFileSync(D + '/i18n/zh-CN.json', 'utf8'));
const en = JSON.parse(readFileSync(D + '/i18n/en.json', 'utf8'));

const RARITY_ZH = { common: '普通', uncommon: '罕见', rare: '稀有' };
const RARITY_ORDER = ['common', 'uncommon', 'rare'];
const groups = {};
for (const c of cards) (groups[c.rarity] = groups[c.rarity] ?? []).push(c);
for (const g of Object.values(groups)) g.sort((a, b) => (a.cost ?? 0) - (b.cost ?? 0) || String(zh[`card.${a.id}.name`]).localeCompare(String(zh[`card.${b.id}.name`]), 'zh'));

const lines = [];
lines.push('随从牌设定（共 ' + cards.length + ' 张）');
lines.push('');
lines.push('改法：直接在下面每行里改数值/文字，然后告诉我改好了；或只告诉我要改哪几张。');
lines.push('格式：费用 中文名 英文名 攻/血 →升级后攻/血 ｜ 标签 ｜ 效果');
lines.push('标签意思：taunt 嘲讽（敌人先打它）、charge 冲锋（上场即可攻击）、rush 突袭（上场可攻击随从）、');
lines.push('          windfury 风怒（每回合攻击两次）、divine_shield 圣盾（免一次伤害）、lifesteal 吸血（伤害回血）、');
lines.push('          guard 护卫（替玩家挡 50% 伤害）、battlecry 战吼（上场触发一次效果）。');
lines.push('');
for (const rar of RARITY_ORDER) {
  const list = groups[rar];
  if (!list?.length) continue;
  lines.push('【' + RARITY_ZH[rar] + '】' + list.length + ' 张');
  for (const c of list) {
    const name = zh[`card.${c.id}.name`] ?? c.id;
    const enName = en[`card.${c.id}.name`] ?? '';
    const desc = (zh[`card.${c.id}.desc`] ?? '').replace(/\n/g, ' ');
    const up = c.upgrade ? `→${c.upgrade.atk ?? c.atk}/${c.upgrade.hp ?? c.hp}` : '';
    const tags = (c.tags ?? []).filter((t) => t !== 'minion').join(', ');
    lines.push(`${c.cost}费 ${name} ${enName} ${c.atk}/${c.hp}${up} ｜ ${tags || '-'} ｜ ${desc || '-'}`);
  }
  lines.push('');
}
lines.push('（本文档由 tools/_gen-minion-txt.mjs 生成，仅供审核修改，改完数据请同步到 source/cards.minion.mjs）');
writeFileSync(D + '/随从牌设定.txt', lines.join('\n'), 'utf8');
console.log('已生成:', D + '/随从牌设定.txt');
// 删除旧的复杂 md 版本，避免两份文档混淆
const oldMd = D + '/随从牌设定_20261024.md';
if (existsSync(oldMd)) { unlinkSync(oldMd); console.log('已删除旧 md 版'); }
