// 追加「被动钩子类 / 休息类」STS 遗物（效果在引擎里特判或走 rest 触发）
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const p = join(HERE, '..', '..', '03_数据与原型', 'source', 'entities.mjs');
let s = readFileSync(p, 'utf8');
if (s.includes('rare_tungsten_rod')) {
  console.log('已存在，跳过');
} else {
  const marker = '  // ── Boss（2 件）──';
  const idx = s.indexOf(marker);
  if (idx < 0) throw new Error('marker not found');
  const block = `  // ── 被动钩子类 / 休息类（照搬 STS，效果在引擎里特判）──
  {
    id: 'rare_tungsten_rod', zh: '钨棒', en: 'Tungsten Rod', rarity: 'rare',
    trigger: 'passive', effects: [],
    zh_desc: '每当你失去生命时，少失去 1 点。', en_desc: 'Whenever you lose HP, lose 1 less.',
  },
  {
    id: 'rare_torii', zh: '鸟居', en: 'Torii', rarity: 'rare',
    trigger: 'passive', effects: [],
    zh_desc: '受到 5 点或以下伤害时，将该伤害降为 1 点。', en_desc: 'Whenever you take 5 or less damage, reduce it to 1.',
  },
  {
    id: 'rare_ice_cream', zh: '冰淇淋', en: 'Ice Cream', rarity: 'rare',
    trigger: 'passive', effects: [],
    zh_desc: '能量在回合结束时保留。', en_desc: 'Energy is retained between turns.',
  },
  {
    id: 'rare_paper_phrog', zh: '纸青蛙', en: 'Paper Phrog', rarity: 'rare',
    trigger: 'passive', effects: [],
    zh_desc: '处于易伤状态的敌人受到 75%（而非 50%）额外伤害。', en_desc: 'Vulnerable enemies take 75% (instead of 50%) more damage.',
  },
  {
    id: 'rare_paper_krane', zh: '纸鹤', en: 'Paper Krane', rarity: 'rare',
    trigger: 'passive', effects: [],
    zh_desc: '处于虚弱状态的敌人造成 40%（而非 25%）更少伤害。', en_desc: 'Weak enemies deal 40% (instead of 25%) less damage.',
  },
  {
    id: 'uncommon_royal_pillow', zh: '皇家枕头', en: 'Regal Pillow', rarity: 'uncommon',
    trigger: 'rest', effects: [{ op: 'heal', amount: 15, target: 'self' }],
    zh_desc: '休息时额外回复 15 点生命。', en_desc: 'Heal 15 extra HP when resting.',
  },
  {
    id: 'uncommon_eternal_feather', zh: '永恒之羽', en: 'Eternal Feather', rarity: 'uncommon',
    trigger: 'rest', effects: [{ op: 'heal', amount: 8, target: 'self' }],
    zh_desc: '休息时额外回复 8 点生命。', en_desc: 'Heal 8 extra HP when resting.',
  },
`;
  s = s.slice(0, idx) + block + s.slice(idx);
  writeFileSync(p, s, 'utf8');
  console.log('已追加 7 件（被动 5 + 休息 2）');
}
