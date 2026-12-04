// 追加 6 件 STS2 遗物（回合条件类 + 蜥蜴尾巴 + 会员卡）：在 relics 数组末尾插入
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const p = join(HERE, '..', '..', '03_数据与原型', 'source', 'entities.mjs');
let s = readFileSync(p, 'utf8');
if (s.includes('relic_cloak_clasp')) {
  console.log('已存在，跳过');
} else {
  const start = s.indexOf('export const relics = [');
  const end = s.indexOf('];', start);
  if (start < 0 || end < 0) throw new Error('relics block not found');
  const extra = `  // ── STS2 补充：回合条件类 + 被动特判 ──
  {
    id: 'relic_cloak_clasp', zh: '斗篷扣', en: 'Cloak Clasp', rarity: 'relic',
    trigger: 'turn_end',
    effects: [{ op: 'block_per_hand', amount: 1, target: 'self' }],
    zh_desc: '回合结束时，每有 1 张手牌获得 1 点格挡。', en_desc: 'At the end of your turn, gain 1 Block for each card in your Hand.',
  },
  {
    id: 'relic_captains_wheel', zh: '舵盘', en: "Captain's Wheel", rarity: 'relic',
    trigger: 'turn_start', condition: { type: 'turn_number', value: 3 },
    effects: [{ op: 'block', amount: 18, target: 'self' }],
    zh_desc: '第 3 回合开始时获得 18 点格挡。', en_desc: 'At the start of your 3rd turn, gain 18 Block.',
  },
  {
    id: 'relic_chandelier', zh: '吊灯', en: 'Chandelier', rarity: 'relic',
    trigger: 'turn_start', condition: { type: 'turn_number', value: 3 },
    effects: [{ op: 'gain_energy', amount: 3 }],
    zh_desc: '第 3 回合开始时获得 3 点能量。', en_desc: 'At the start of your 3rd turn, gain 3 Energy.',
  },
  {
    id: 'relic_stone_calendar', zh: '历石', en: 'Stone Calendar', rarity: 'relic',
    trigger: 'turn_end', condition: { type: 'turn_number', value: 7 },
    effects: [{ op: 'damage', amount: 52, target: 'all_enemies' }],
    zh_desc: '第 7 回合结束时对所有敌人造成 52 点伤害。', en_desc: 'At the end of turn 7, deal 52 damage to ALL enemies.',
  },
  {
    id: 'relic_membership_card', zh: '会员卡', en: 'Membership Card', rarity: 'relic',
    trigger: 'passive', effects: [],
    zh_desc: '商店所有商品 5 折。', en_desc: 'All shop products are 50% off.',
  },
  {
    id: 'relic_lizard_tail', zh: '蜥蜴尾巴', en: 'Lizard Tail', rarity: 'relic',
    trigger: 'passive', effects: [],
    zh_desc: '生命值降至 0 时改为回复至最大生命的 50%（每场一次）。', en_desc: 'When your HP would be reduced to 0, heal to 50% of your Max HP instead (once per combat).',
  },
`;
  s = s.slice(0, end) + extra + s.slice(end);
  writeFileSync(p, s, 'utf8');
  console.log('已追加 6 件 STS2 遗物');
}
