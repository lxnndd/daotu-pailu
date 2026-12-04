// 把 STS2_遗物_映射.json（304 件）全量导入 entities.mjs 的 relics 数组（保留 5 件初始遗物）
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const mapped = JSON.parse(readFileSync(join(ROOT, '03_数据与原型', '参考', 'STS2_遗物_映射.json'), 'utf8'));

const p = join(ROOT, '03_数据与原型', 'source', 'entities.mjs');
let s = readFileSync(p, 'utf8');

// 保留 5 件初始遗物
const starters = [
  { id: 'basic_sword_manual', zh: '养剑匣', en: 'Sword Nurturing Case', trigger: 'combat_start', effects: [{ op: 'apply_status', status: 'strength', stacks: 3, target: 'self' }], zd: '每场战斗开始时获得 3 点力量。', ed: 'Start each combat with 3 Strength.' },
  { id: 'basic_talisman_pouch', zh: '百符囊', en: 'Hundred-Talisman Pouch', trigger: 'combat_start', effects: [{ op: 'summon', unit: 'summon_rune_totem', count: 1 }, { op: 'summon', unit: 'summon_frost_rune', count: 1 }, { op: 'apply_status', status: 'summon_limit_up', stacks: 2, target: 'self' }, { op: 'block', amount: 4, target: 'self' }], zd: '每场战斗开始时召唤 1 个力符与 1 个霜符，获得 4 点格挡，随从与符上限 +2。', ed: 'Start each combat with a Force Rune, a Frost Rune, 4 Block and +2 minion/rune limit.' },
  { id: 'basic_alchemy_cauldron', zh: '青囊丹炉', en: 'Medicine Cauldron', trigger: 'combat_start', effects: [{ op: 'apply_status', status: 'poison', stacks: 3, target: 'all_enemies' }], zd: '每场战斗开始时对所有敌人施加 3 层中毒。', ed: 'Start each combat by applying 3 Poison to ALL enemies.' },
  { id: 'basic_body_mirror', zh: '玄铁护心镜', en: 'Iron Mirror', trigger: 'turn_start', effects: [{ op: 'block', amount: 3, target: 'self' }], zd: '每回合开始时获得 3 点格挡。', ed: 'At the start of each turn, gain 3 Block.' },
  { id: 'basic_demon_seal', zh: '血魔印', en: 'Blood Demon Seal', trigger: 'on_lose_hp', effects: [{ op: 'block', amount_from_lost_hp: true, multiplier: 3, target: 'self' }], zd: '每当你失去生命时，获得三倍于该数值的格挡。', ed: 'Whenever you lose HP, gain three times that much Block.' },
];

const lines = [];
lines.push('export const relics = [');
lines.push('  // ── 初始遗物（5 件，按职业；不进随机池）──');
for (const st of starters) {
  lines.push(`  {
    id: '${st.id}', zh: ${JSON.stringify(st.zh)}, en: ${JSON.stringify(st.en)}, rarity: 'starter',
    rarity_key: 'starter', pool: 'starter',
    trigger: '${st.trigger}',
    effects: ${JSON.stringify(st.effects)},
    zh_desc: ${JSON.stringify(st.zd)}, en_desc: ${JSON.stringify(st.ed)},
  },`);
}
lines.push('  // ── STS2 全量遗物（304 件，由 参考/STS2_遗物_映射.json 导入）──');
for (const r of mapped) {
  const extra = [];
  if (r.trigger === 'count_trigger') extra.push(`    count: ${JSON.stringify(r.count ?? { what: 'attacks_played', every: 3 })},`);
  if (r.condition) extra.push(`    condition: ${JSON.stringify(r.condition)},`);
  if (r.passives) extra.push(`    passives: ${JSON.stringify(r.passives)},`);
  if (r.extra_triggers) extra.push(`    extra_triggers: ${JSON.stringify(r.extra_triggers)},`);
  // v54：先古归属（先古遗物不进普通随机池，只能由先古三选一按层池获得）
  if (r.ancient_group) extra.push(`    ancient_group: ${JSON.stringify(r.ancient_group)},`);
  if (r.ancient_act !== undefined) extra.push(`    ancient_act: ${JSON.stringify(r.ancient_act)},`);
  // 描述：显式 zh_desc 优先；否则按 note 生成。
  // 忠实条目写成「名称：效果」，近似条目写成「名称（近似：原因）」——
  // 旧逻辑对忠实 note 也加「（近似：」前缀，玩家会看到「名称（近似：忠实：…）」的双重前缀。
  let desc;
  if (r.zh_desc) desc = r.zh_desc;
  else if (!r.note) desc = r.zh;
  else if (String(r.note).startsWith('忠实')) {
    // 兼容「忠实：xxx」与「忠实（战斗内附魔）：xxx」两种写法，取冒号后的正文
    const note = String(r.note);
    const i = note.indexOf('：');
    desc = `${r.zh}：${i >= 0 ? note.slice(i + 1) : note}`;
  } else desc = `${r.zh}（近似：${r.note}）`;
  lines.push(`  {
    id: '${r.id}', zh: ${JSON.stringify(r.zh)}, en: ${JSON.stringify(r.en)}, rarity: 'relic',
    rarity_key: ${JSON.stringify(r.rarity_key ?? 'special')}, pool: ${JSON.stringify(r.pool ?? 'shared')},
    trigger: '${r.trigger}',${extra.length ? '\n' + extra.join('\n') : ''}
    effects: ${JSON.stringify(r.effects)},${r.note ? `\n    note: ${JSON.stringify(r.note)},` : ''}
    zh_desc: ${JSON.stringify(desc)},
    en_desc: ${JSON.stringify(r.en)},
  },`);
}
lines.push('];');
lines.push('');

const start = s.indexOf('export const relics = [');
const end = s.indexOf('export const enemies = [');
if (start < 0 || end < 0) throw new Error('relics block not found');
s = s.slice(0, start) + lines.join('\n') + '\n' + s.slice(end);
writeFileSync(p, s, 'utf8');
console.log(`STS2 全量遗物导入：5 初始 + ${mapped.length} 件（近似 ${mapped.filter((x) => x.note).length}）`);
