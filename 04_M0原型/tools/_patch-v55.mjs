// v55 补丁：
//  1) 按用户决定删除 10 件涉及跨职业/多人/任务体系的遗物（巨大卷轴/恶魔玻璃/低语耳环/海玻璃/
//     玩具盒/涅奥骨骰/石之剑/寻龙尺/大～抱抱/棱彩宝石）
//  2) 万花筒：奖励池包含其他职业的牌（忠实）；卷轴箱：2 次「本职业」三选一（忠实）
//  3) 欧洛巴斯之触：拾取时把 5 件职业初始遗物替换为强化版（新增 5 件「·」遗物）
//  4) 休息处升级面板：canUpgradeCard 少传 run 导致所有牌不可点（template 修复）
// 5) 沉没雕像事件里的「石之剑」选项改为金币奖励
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const REF = join(ROOT, '03_数据与原型', '参考');
const SRC = join(ROOT, '03_数据与原型', 'source');
const M = join(ROOT, '04_M0原型', 'src', 'core');
const WEB = join(ROOT, '04_M0原型', 'web', 'template.html');

// ───────────────────────── 1) 遗物映射 JSON ─────────────────────────
const rp = join(REF, 'STS2_遗物_映射.json');
const relics = JSON.parse(readFileSync(rp, 'utf8'));
const DEL = new Set([
  'relic_massive_scroll', 'relic_demon_glass', 'relic_whispering_earring', 'relic_sea_glass',
  'relic_toy_box', 'relic_neows_bones', 'relic_sword_of_stone', 'relic_dowsing_rod',
  'relic_biiig_hug', 'relic_prismatic_gem',
]);
const before = relics.length;
const kept = relics.filter((r) => !DEL.has(r.id));
if (kept.length !== before - DEL.size) console.log('⚠ 删除数量不符：', before, '→', kept.length);

const byId = new Map(kept.map((r) => [r.id, r]));
const patch = (id, obj) => {
  const r = byId.get(id);
  if (!r) { console.log('⚠ 找不到', id); return; }
  Object.assign(r, obj);
};

patch('relic_kaleidoscope', {
  effects: [{ op: 'card_reward_pick', kinds: ['any', 'any'], title: '万花筒' }],
  note: '忠实：奖励池包含其他角色的牌（跨职业奖励）',
  zh_desc: '拾取时，获得 2 次卡牌奖励；这些奖励里会出现其他职业的牌。',
  hidden: false,
});
patch('relic_scroll_boxes', {
  effects: [{ op: 'card_reward_pick', kinds: ['any', 'any'], class_only: true, title: '卷轴箱' }],
  note: '忠实：2 个卡牌包，每个包都是 3 张本职业牌的选项',
  zh_desc: '拾取时，获得 2 次卡牌奖励，每次的 3 张候选都是本职业的牌。',
  hidden: false,
});
patch('relic_touch_of_orobas', {
  trigger: 'pick_up',
  effects: [{ op: 'upgrade_starter_relics' }],
  note: '忠实：将你的初始遗物替换为先古版本（5 件职业初始遗物各有强化版）',
  zh_desc: '拾取时，将你的初始遗物替换为先古强化版本。',
  hidden: false,
  ancient_group: 'orobas',
  ancient_act: 2,
});
patch('relic_ninja_scroll', {
  zh_desc: '战斗开始时，将 3 张「小刀」加入手牌。',
  note: '忠实：战斗开始加入 3 张小刀（0 费 4 伤、消耗）',
});

// 新增 5 件「职业初始遗物 → 先古强化版」
const starterPlus = [
  {
    id: 'relic_sword_manual_plus', zh: '养剑匣·开锋', en: 'Sword Case: Unsheathed', rarity: 'starter', trigger: 'combat_start',
    effects: [{ op: 'apply_status', status: 'strength', stacks: 5, target: 'self' }],
    zh_desc: '每场战斗开始时获得 5 点力量。', en_desc: 'Start each combat with 5 Strength.',
    note: '忠实：欧洛巴斯之触的强化版初始遗物（3 力量 → 5 力量）',
  },
  {
    id: 'relic_demon_seal_plus', zh: '血魔印·噬魂', en: 'Blood Seal: Soul-Eater', rarity: 'starter', trigger: 'on_lose_hp',
    effects: [
      { op: 'block', amount_from_lost_hp: true, multiplier: 3, target: 'self' },
      { op: 'heal', amount: 1, target: 'self' },
    ],
    zh_desc: '每当你失去生命时，获得三倍于该数值的格挡，并回复 1 点生命。',
    en_desc: 'Whenever you lose HP, gain three times that much Block and heal 1 HP.',
    note: '忠实：欧洛巴斯之触的强化版初始遗物（追加回复 1 点生命）',
  },
  {
    id: 'relic_body_mirror_plus', zh: '玄铁护心镜·棘甲', en: 'Iron Mirror: Thorned', rarity: 'starter', trigger: 'turn_start',
    effects: [{ op: 'block', amount: 3, target: 'self' }],
    extra_triggers: [{ trigger: 'combat_start', effects: [{ op: 'apply_status', status: 'thorns', stacks: 1, target: 'self' }] }],
    zh_desc: '每回合开始时获得 3 点格挡；每场战斗开始时获得 1 点荆棘。',
    en_desc: 'At the start of each turn, gain 3 Block. Start each combat with 1 Thorns.',
    note: '忠实：欧洛巴斯之触的强化版初始遗物（追加 1 点荆棘）',
  },
  {
    id: 'relic_alchemy_cauldron_plus', zh: '青囊丹炉·灼心', en: 'Cauldron: Searing Heart', rarity: 'starter', trigger: 'combat_start',
    effects: [
      { op: 'apply_status', status: 'poison', stacks: 3, target: 'all_enemies' },
      { op: 'apply_status', status: 'burn', stacks: 2, target: 'all_enemies' },
    ],
    zh_desc: '每场战斗开始时对所有敌人施加 3 层中毒与 2 层灼烧。',
    en_desc: 'Start each combat by applying 3 Poison and 2 Burn to ALL enemies.',
    note: '忠实：欧洛巴斯之触的强化版初始遗物（追加 2 层灼烧）',
  },
  {
    id: 'relic_talisman_pouch_plus', zh: '百符囊·万符', en: 'Pouch: Myriad Talismans', rarity: 'starter', trigger: 'combat_start',
    effects: [
      { op: 'summon', unit: 'summon_rune_totem', count: 2 },
      { op: 'summon', unit: 'summon_frost_rune', count: 1 },
      { op: 'apply_status', status: 'summon_limit_up', stacks: 3, target: 'self' },
      { op: 'block', amount: 4, target: 'self' },
    ],
    zh_desc: '每场战斗开始时召唤 2 个力符与 1 个霜符，获得 4 点格挡。',
    en_desc: 'Start each combat with 2 Force Runes, 1 Frost Rune and 4 Block.',
    note: '忠实：欧洛巴斯之触的强化版初始遗物（比本体多召唤 1 个随从；描述不提符上限）',
  },
];
for (const p of starterPlus) {
  if (!kept.some((r) => r.id === p.id)) kept.push(p);
}
writeFileSync(rp, JSON.stringify(kept, null, 2) + '\n', 'utf8');
console.log(`遗物映射：删除 ${DEL.size} 件，新增 ${starterPlus.length} 件强化初始遗物；当前 ${kept.length} 件`);

// ───────────────────────── 2) run.ts 代码 ─────────────────────────
const runPath = join(M, 'run.ts');
let run = readFileSync(runPath, 'utf8');

const a1 = `export function cardPoolOf(data: GameData, run: RunState, which: 'class' | 'minion'): CardDef[] {
  return [...data.cards.values()].filter((c) => {
    if (c.rarity === 'basic' || c.type === 'status' || c.type === 'curse') return false;
    return which === 'minion' ? c.class === 'minion' : c.class === run.classId || c.class === 'neutral';
  });
}`;
const b1 = `export function cardPoolOf(data: GameData, run: RunState, which: 'class' | 'minion'): CardDef[] {
  // 万花筒（Kaleidoscope）：奖励池里会出现其他职业的牌（用户口径）
  const kaleido = run.relics.includes('relic_kaleidoscope');
  return [...data.cards.values()].filter((c) => {
    if (c.rarity === 'basic' || c.type === 'status' || c.type === 'curse' || c.class === 'special') return false;
    if (which === 'minion') return c.class === 'minion';
    if (kaleido) return c.class !== 'minion';
    return c.class === run.classId || c.class === 'neutral';
  });
}`;
if (!run.includes(a1)) throw new Error('cardPoolOf anchor not found');
run = run.replace(a1, b1);

const a2 = `export function rollCardRewardChoices(
  data: GameData, run: RunState, rng: Rng, kind = 'any', count = 3,
): string[] {
  let pool: CardDef[];
  if (kind === 'colorless') {`;
const b2 = `export function rollCardRewardChoices(
  data: GameData, run: RunState, rng: Rng, kind = 'any', count = 3, classOnly = false,
): string[] {
  let pool: CardDef[];
  if (classOnly) {
    // 卷轴箱：每个选项都是「本职业」的牌（不含中立 / 随从 / 其他职业）
    pool = [...data.cards.values()].filter(
      (c) => c.class === run.classId && c.rarity !== 'basic' && c.type !== 'status' && c.type !== 'curse',
    );
  } else if (kind === 'colorless') {`;
if (!run.includes(a2)) throw new Error('rollCardRewardChoices anchor not found');
run = run.replace(a2, b2);

const a3 = `function queueCardRewards(
  data: GameData, run: RunState, rng: Rng, kinds: string | string[] = 'any', title?: string, choices = 3,
): void {
  const list = Array.isArray(kinds) ? kinds : [kinds];
  run.pendingCardRewards = run.pendingCardRewards ?? [];
  for (const k of list) {
    run.pendingCardRewards.push({
      choices: rollCardRewardChoices(data, run, rng, k, Math.max(2, choices)),`;
const b3 = `function queueCardRewards(
  data: GameData, run: RunState, rng: Rng, kinds: string | string[] = 'any', title?: string, choices = 3, classOnly = false,
): void {
  const list = Array.isArray(kinds) ? kinds : [kinds];
  run.pendingCardRewards = run.pendingCardRewards ?? [];
  for (const k of list) {
    run.pendingCardRewards.push({
      choices: rollCardRewardChoices(data, run, rng, k, Math.max(2, choices), classOnly),`;
if (!run.includes(a3)) throw new Error('queueCardRewards anchor not found');
run = run.replace(a3, b3);

const a4 = `        queueCardRewards(
          data, run, rng, kinds,
          (e.title as string | undefined) ?? undefined,
          typeof e.choices === 'number' ? e.choices : 3,
        );`;
const b4 = `        queueCardRewards(
          data, run, rng, kinds,
          (e.title as string | undefined) ?? undefined,
          typeof e.choices === 'number' ? e.choices : 3,
          e.class_only === true,
        );`;
if (!run.includes(a4)) throw new Error('card_reward_pick anchor not found');
run = run.replace(a4, b4);

const a5 = `    case 'clear_gold': {`;
const b5 = `    case 'upgrade_starter_relics': {
      // 欧洛巴斯之触：把职业初始遗物替换为先古强化版（5 件职业各有一版）
      const map: Record<string, string> = {
        basic_sword_manual: 'relic_sword_manual_plus',
        basic_demon_seal: 'relic_demon_seal_plus',
        basic_body_mirror: 'relic_body_mirror_plus',
        basic_alchemy_cauldron: 'relic_alchemy_cauldron_plus',
        basic_talisman_pouch: 'relic_talisman_pouch_plus',
      };
      let replaced = 0;
      run.relics = run.relics.map((id) => {
        const plus = map[id];
        if (!plus) return id;
        replaced++;
        return plus;
      });
      if (replaced) run.log.push(\`欧洛巴斯之触：\${replaced} 件初始遗物被替换为先古版本\`);
      else notes.push('没有可替换的初始遗物');
      return replaced > 0;
    }
    case 'clear_gold': {`;
if (!run.includes(a5)) throw new Error('clear_gold anchor not found');
run = run.replace(a5, b5);
writeFileSync(runPath, run, 'utf8');
console.log('run.ts 已更新（万花筒/卷轴箱/欧洛巴斯之触）');

// ───────────────────────── 3) template：升级面板修复 ─────────────────────────
let html = readFileSync(WEB, 'utf8');
const h1 = `const ok = isDup ? true : isUp ? canUpgradeCard(data, d.id) : canRemoveCard(data, d.id, pc.filter);`;
const h2 = `const ok = isDup ? true : isUp ? canUpgradeCard(data, G.run, d.id) : canRemoveCard(data, d.id, pc.filter);`;
if (!html.includes(h1)) throw new Error('template canUpgradeCard(1) anchor not found');
html = html.replace(h1, h2);
const h3 = `if (!canUpgradeCard(data, id)) { flash('这张牌已经升满了'); return; }`;
const h4 = `if (!canUpgradeCard(data, G.run, id)) { flash('这张牌已经升满了'); return; }`;
if (!html.includes(h3)) throw new Error('template canUpgradeCard(2) anchor not found');
html = html.replace(h3, h4);
writeFileSync(WEB, html, 'utf8');
console.log('template 已修复（休息升级面板所有牌不可点）');

// ───────────────────────── 4) 沉没雕像事件：去掉石之剑 ─────────────────────────
const evPath = join(SRC, 'events.sts2.mjs');
let ev = readFileSync(evPath, 'utf8');
const e1 = `      { id: 'sword', zh: '拿起石剑', en: 'Take the Sword', effects: [RELIC(1)], zh_result: '获得石之剑（近似为一件随机遗物）。', en_result: 'Gain the Stone Sword (approximated as a random Relic).' },`;
const e2 = `      { id: 'sword', zh: '取下宝石', en: 'Take the Gem', effects: [GOLD(80)], zh_result: '石像手按的石剑上镶着一颗宝石，你取下它换取 80 金币。', en_result: 'Pry the gem from the statue and gain 80 Gold.' },`;
if (ev.includes(e1)) { ev = ev.replace(e1, e2); writeFileSync(evPath, ev, 'utf8'); console.log('沉没雕像事件已去掉石之剑'); }
else console.log('⚠ 沉没雕像石剑选项锚点未命中');

// ───────────────────────── 5) build-data：新 op 描述 ─────────────────────────
const bdPath = join(ROOT, '03_数据与原型', 'tools', 'build-data.mjs');
let bd = readFileSync(bdPath, 'utf8');
const bdAnchor = `    case 'upgrade_all_cards':`;
const bdAdd = `    case 'upgrade_starter_relics':
      return zh ? '将你的初始遗物替换为先古强化版本。' : 'Replace your starter relic with its Ancient version.';
    case 'upgrade_all_cards':`;
if (bd.includes(bdAnchor) && !bd.includes("case 'upgrade_starter_relics'")) {
  bd = bd.replace(bdAnchor, bdAdd);
  writeFileSync(bdPath, bd, 'utf8');
  console.log('build-data 已补 upgrade_starter_relics 描述');
} else console.log('⚠ build-data 描述锚点未命中');
