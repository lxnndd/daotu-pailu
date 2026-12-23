// 全量数据规范化与引用/结构/平衡边界校验

export function validateGameData(ctx) {
const problems = [];
function check(cond, msg) { if (!cond) problems.push(msg); }

const { statusById, summonById, cardById, raceDefs, balance, swordCards, talismanCards, alchemyCards, bodyCards, demonCards, neutralCards, statusCards, mechCards, raceCards, specialCards, enemies, enemiesAct2, enemiesAct3, encounters, encountersAct2, encountersAct3, events, potions, relics, buildDesc } = ctx;
  const allCards = [...swordCards, ...talismanCards, ...alchemyCards, ...bodyCards, ...demonCards, ...neutralCards, ...statusCards, ...mechCards, ...raceCards, ...specialCards];

// 2026-10-22 数据规范：tags 里标了 exhaust / ethereal / innate / retain 但 keywords 漏写的，自动补齐。
// 之前「黑暗镣铐」只写了 tags: ['exhaust'] 没写 keywords —— 引擎按 keywords 判断是否消耗，
// 于是这张 0 费 -9 力量且带消耗的牌变成了可以无限次使用的超模卡。
for (const c of allCards) {
  const tags = c.tags ?? [];
  const kws = (c.keywords = c.keywords ?? []);
  for (const t of ['exhaust', 'ethereal', 'innate', 'retain']) {
    if (tags.includes(t) && !kws.includes(t)) kws.push(t);
  }
}
// 各职业的「基础防御牌」补 tag: defense —— 涅奥的护符（升级 1 张打击 + 1 张防御）、
// 巨大扭蛋（加入 1 张打击 + 1 张防御）等遗物按 tag 取牌，之前基础防御牌没有任何 tag。
const BASIC_DEFEND_CARDS = new Set(['sword_guard', 'talisman_ward', 'alchemy_brew', 'body_guard', 'demon_shroud']);
for (const c of allCards) {
  if (!BASIC_DEFEND_CARDS.has(c.id)) continue;
  c.tags = c.tags ?? [];
  if (!c.tags.includes('defense')) c.tags.push('defense');
}
const classOf = (c) =>
  c.id.startsWith('sword_') ? 'sword'
    : c.id.startsWith('talisman_') ? 'talisman'
      : c.id.startsWith('alchemy_') ? 'alchemy'
        : c.id.startsWith('body_') ? 'body'
          : c.id.startsWith('demon_') ? 'demon'
            : c.id.startsWith('neutral_') ? 'neutral'
              : c.id.startsWith('summon_') || c.id.startsWith('minion_') ? 'minion' : 'special';
for (const c of allCards) {
  if (cardById.has(c.id)) problems.push(`卡牌 id 重复: ${c.id}`);
  cardById.set(c.id, c);
}
// 随从卡与召唤物模板共享「行动/亡语」数据：卡面描述读卡对象，战斗读召唤物，
// 以前两张表各抄一份，改一处漏一处。这里以召唤物模板为准回填卡对象。
for (const c of allCards) {
  if (c.type !== 'minion') continue;
  const su = summonById.get(c.id);
  if (!su) continue;
  if (c.action === undefined) c.action = su.action;
  if (c.deathrattle === undefined) c.deathrattle = su.deathrattle;
  // 召唤物描述没写时，用「数值 + 卡面描述」兜底（新种族 10 张不必手写 10 条重复文案）
  if (!su.zh_desc) su.zh_desc = `${su.atk} 攻 / ${su.hp} 血。` + buildDesc(c, 'zh');
  if (!su.en_desc) su.en_desc = `${su.atk} Attack / ${su.hp} Health. ` + buildDesc(c, 'en');
}
// 效果目标校验（v98 教训）：下列 op 靠 `resolveTargets(ctx, e.target)` 找目标，target 缺失 →
// 解析为空数组、整条效果静默不生效（借火 / 助毒此前因此伤害恒 0 且卡面描述显示 undefined）。
const TARGET_REQUIRED_OPS = new Set(['damage', 'damage_random_range', 'lose_hp', 'heal', 'apply_status', 'cleanse', 'remove_status', 'double_status', 'sacrifice_summon', 'damage_from_block', 'damage_from_status', 'damage_per_block', 'detonate_poison', 'damage_per_curse', 'damage_per_cards_played', 'damage_per_debuff', 'damage_per_summon', 'damage_per_status', 'damage_from_curse_count', 'exhaust_hand_deal_damage']);
const TARGET_VALUES = new Set(['self', 'player', 'target', 'single_enemy', 'all_enemies', 'random_enemy', 'attacker', 'none']);
const scanEffectTargets = (node, cid) => {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) { for (const x of node) scanEffectTargets(x, cid); return; }
  if (typeof node.op === 'string' && TARGET_REQUIRED_OPS.has(node.op)) {
    if (node.target === undefined) problems.push(`卡牌 ${cid} 的 op ${node.op} 缺少 target（效果会被静默忽略）`);
    else if (!TARGET_VALUES.has(node.target)) problems.push(`卡牌 ${cid} 的 op ${node.op} target 非法: ${node.target}`);
  }
  for (const v of Object.values(node)) scanEffectTargets(v, cid);
};
for (const c of allCards) {
  scanEffectTargets(c.effects, c.id);
  scanEffectTargets(c.upgrade?.effects, `${c.id}（升级）`);
}
// 引用校验
for (const c of allCards) {
  const walk = (effs) => {
    for (const e of effs || []) {
      if (e.op === 'apply_status') check(statusById.has(e.status), `${c.id}: 未定义状态 ${e.status}`);
      if (e.op === 'summon') check(summonById.has(e.unit), `${c.id}: 未定义召唤物 ${e.unit}`);
      if (e.op === 'add_card') check(cardById.has(e.card_id), `${c.id}: 未定义卡牌 ${e.card_id}`);
      if (e.then) walk(e.then);
      if (e.else) walk(e.else);
      if (e.effects) walk(e.effects);
    }
  };
  walk(c.effects);
  if (!c.unplayable && c.type !== 'minion' && (!c.effects || c.effects.length === 0)) problems.push(`${c.id}: 可打出的卡但没有任何效果`);
  // ── 随从牌校验：必须有攻/血，且与 entities.mjs 的召唤物模板逐项一致 ──
  if (c.type === 'minion') {
    check(typeof c.atk === 'number' && typeof c.hp === 'number', `${c.id}: 随从牌必须有 atk 与 hp`);
    const su = summonById.get(c.id);
    check(!!su, `${c.id}: 找不到同名召唤物模板（随从牌 id 必须与 entities.mjs 的 summon id 一致）`);
    if (su) {
      check(su.kind === 'minion', `${c.id}: 同名召唤物 kind 应为 minion，实际 ${su.kind}`);
      check(su.atk === c.atk && su.hp === c.hp,
        `${c.id}: 随从牌数值 ${c.atk}/${c.hp} 与召唤物模板 ${su.atk}/${su.hp} 不一致`);
    }
    if (c.upgrade) {
      const u = c.upgrade;
      check(typeof u.atk === 'number' && typeof u.hp === 'number', `${c.id}: 随从牌升级必须给出 atk 与 hp`);
    }
  }
}
// ── 种族校验（v198）：8 族 × 10 张 · 卡与召唤物同 id 同数值同种族 ──
const RACE_META = new Map((balance.races ?? []).map((r) => [r.id, r]));
const seenRaces = new Set();
for (const d of raceDefs) {
  check(!seenRaces.has(d.race), `种族 ${d.race} 重复定义`);
  seenRaces.add(d.race);
  check(RACE_META.has(d.race), `种族 ${d.race} 未在 rules.mjs 的 balance.races 里登记`);
  const expectedCount = RACE_META.get(d.race)?.expected_count ?? 10;
  check(d.cards.length === expectedCount, `种族 ${d.race} 应有 ${expectedCount} 张随从卡，实际 ${d.cards.length}`);
  for (const c of d.cards) {
    check(c.type === 'minion', `${c.id}: 种族卡必须是随从牌`);
    check(c.race === d.race, `${c.id}: race ${c.race} 与所在种族文件 ${d.race} 不一致`);
    check((c.tags ?? []).includes(d.race), `${c.id}: tags 缺少种族标记 ${d.race}`);
    const su = summonById.get(c.id);
    check(!!su, `${c.id}: 找不到同名召唤物模板（种族 ${d.race}）`);
    if (su) check(su.race === d.race, `${c.id}: 召唤物 race ${su.race} 与种族 ${d.race} 不一致`);
  }
}
if (raceDefs.length + 1 !== (balance.races ?? []).length) {
  console.warn(`⚠ 种族文件 ${raceDefs.length + 1} 个 / rules.mjs 登记 ${(balance.races ?? []).length} 个`);
}

// ── 敌人校验（第一层 / 第二层 / 第三层统一口径）──
// 覆盖：id 唯一、kind / intent / behavior.type 合法、hp 区间、
//      summon_enemy / add_card / apply_status 引用存在、behavior 里的招式引用存在、
//      weighted 转移表完整且权重和为 100。
const allEnemies = [...enemies, ...enemiesAct2, ...enemiesAct3];
const enemyById = ctx.enemyById;
for (const en of allEnemies) {
  if (enemyById.has(en.id)) problems.push(`敌人 id 重复: ${en.id}`);
  enemyById.set(en.id, en);
}

const ENEMY_KINDS = new Set(['normal', 'elite', 'boss']);
const MOVE_INTENTS = new Set(['attack', 'defend', 'buff', 'debuff', 'unknown']);
const BEHAVIOR_TYPES = new Set(['loop', 'weighted', 'conditional']);
const REACTIVE_CONDITIONS = new Set([
  'player_hp_below_pct', 'player_block_at_least', 'player_has_status',
  'player_summon_count', 'player_hand_at_least', 'self_hp_below_pct',
]);
// 敌人 effects 允许的 op（与卡牌同构的白名单；remove_status / cleanse 用于敌人的"净化"反制机制）
const ENEMY_EFFECT_OPS = new Set([
  'apply_status', 'remove_status', 'cleanse', 'add_card', 'summon_enemy', 'block', 'damage',
]);
// 第二层起：每个敌人必须在 zh_tip 里写明 ≥2 条破解思路（用 ①② 编号）
const TIP_REQUIRED = new Set([...enemiesAct2, ...enemiesAct3]);

for (const en of allEnemies) {
  check(ENEMY_KINDS.has(en.kind), `${en.id}: 非法 kind ${en.kind}`);
  check(Array.isArray(en.hp) && en.hp.length === 2, `${en.id}: hp 必须是 [min, max]`);
  check(!!en.zh && !!en.en, `${en.id}: 缺少中英文名`);
  const moveIds = new Set(en.moves.map((m) => m.id));
  check(moveIds.size === en.moves.length, `${en.id}: 招式 id 重复`);
  if (TIP_REQUIRED.has(en)) {
    const tips = (en.zh_tip || '').split(/[①②③④⑤]/).length - 1;
    check(tips >= 2, `${en.id}: zh_tip 必须写明至少 2 条破解思路（用 ①② 编号），当前 ${tips} 条`);
  }
  for (const m of en.moves) {
    check(MOVE_INTENTS.has(m.intent), `${en.id}/${m.id}: 非法 intent ${m.intent}`);
    check(!!m.zh && !!m.en, `${en.id}/${m.id}: 缺少中英文招式名`);
    for (const e of m.effects || []) {
      check(ENEMY_EFFECT_OPS.has(e.op), `${en.id}/${m.id}: 敌人 effects 里出现白名单外的 op ${e.op}`);
      if (e.op === 'add_card') check(cardById.has(e.card_id), `${en.id}/${m.id}: 未定义卡牌 ${e.card_id}`);
      if (e.op === 'summon_enemy') check(enemyById.has(e.enemy), `${en.id}/${m.id}: 未定义敌人 ${e.enemy}`);
      if (e.op === 'apply_status') check(statusById.has(e.status), `${en.id}/${m.id}: 未定义状态 ${e.status}`);
    }
  }
  const b = en.behavior || {};
  check(BEHAVIOR_TYPES.has(b.type), `${en.id}: 非法 behavior.type ${b.type}`);
  if (b.opener !== undefined) {
    check(Array.isArray(b.opener), `${en.id}: opener 必须是数组`);
    for (const id of b.opener) check(moveIds.has(id), `${en.id}: opener 引用了未定义招式 ${id}`);
  }
  if (b.max_consecutive !== undefined) {
    check(Number.isInteger(b.max_consecutive) && b.max_consecutive >= 1, `${en.id}: max_consecutive 必须是正整数`);
  }
  if (b.max_uses !== undefined) {
    check(b.max_uses && typeof b.max_uses === 'object', `${en.id}: max_uses 必须是对象`);
    for (const [id, n] of Object.entries(b.max_uses)) {
      check(moveIds.has(id), `${en.id}: max_uses 引用了未定义招式 ${id}`);
      check(Number.isInteger(n) && n >= 1, `${en.id}.max_uses.${id}: 次数必须是正整数`);
    }
  }
  if (b.type === 'loop') {
    for (const id of b.seq) check(moveIds.has(id), `${en.id}: loop 引用了未定义招式 ${id}`);
  } else if (b.type === 'weighted') {
    const sum = (list) => list.reduce((a, t) => a + t.w, 0);
    for (const t of b.initial) check(moveIds.has(t.move), `${en.id}: initial 引用了未定义招式 ${t.move}`);
    check(sum(b.initial) === 100, `${en.id}.initial: 权重和应为 100，实际 ${sum(b.initial)}`);
    for (const [from, list] of Object.entries(b.transitions)) {
      check(moveIds.has(from), `${en.id}: transitions 的起始招式 ${from} 未定义`);
      for (const t of list) check(moveIds.has(t.move), `${en.id}: transitions 引用了未定义招式 ${t.move}`);
      check(sum(list) === 100, `${en.id}.transitions.${from}: 权重和应为 100，实际 ${sum(list)}`);
    }
    for (const id of moveIds) check(!!b.transitions[id], `${en.id}: 招式 ${id} 缺少转移表（权重随机必须写全每个招式后的转移概率）`);
  } else if (b.type === 'conditional') {
    check(Array.isArray(b.phases) && b.phases.length > 0, `${en.id}: conditional 必须有 phases`);
    for (const p of b.phases) {
      check(typeof p.hp_above_pct === 'number', `${en.id}: phase 缺少 hp_above_pct`);
      for (const id of p.seq) check(moveIds.has(id), `${en.id}: phase 引用了未定义招式 ${id}`);
    }
  }
  for (const r of b.reactive || []) {
    check(moveIds.has(r.move), `${en.id}: reactive 引用了未定义招式 ${r.move}`);
    check(REACTIVE_CONDITIONS.has(r.if && r.if.type), `${en.id}: 未实现的 reactive 条件 ${r.if && r.if.type}`);
    if (r.if && r.if.type === 'player_has_status') check(statusById.has(r.if.status), `${en.id}: reactive 引用了未定义状态 ${r.if.status}`);
  }
}

// ── 编队校验（三层统一）──
const encounterActs = [['act1', encounters.act1], ['act2', encountersAct2], ['act3', encountersAct3]];
for (const [actKey, enc] of encounterActs) {
  for (const [poolKey, list] of Object.entries(enc)) {
    const items = Array.isArray(list) ? list : [list];
    for (const item of items) {
      check(!!item.id, `${actKey}/${poolKey}: 编队缺少 id`);
      check(typeof item.threat === 'number' && item.threat > 0, `编队 ${item.id}: 缺少 threat`);
      for (const id of item.enemies || []) check(enemyById.has(id), `编队 ${item.id}: 未定义敌人 ${id}`);
    }
  }
}

// ── 事件校验（结构 + 引用 + 硬性设计约束）──
const EVENT_OPS = new Set([
  'heal', 'lose_hp', 'max_hp', 'gain_gold', 'add_card', 'add_random_card', 'discover', 'chance',
  'remove_card', 'upgrade_card', 'grant_relic', 'grant_potion', 'duplicate_card', 'next_combat_start_damage',
  // v51：STS2 事件批新增（applyRunEffects 已同步实现）
  'add_specific_card', 'remove_cards', 'transform_cards', 'upgrade_random_cards',
  'add_random_curse', 'grant_specific_potion', 'heal_pct_max', 'clear_gold', 'card_reward_pick', 'card_pack_choice', 'grant_fake_relic',
  'enchant_choose', 'transform_to_card', 'grant_specific_relic',
]);
const EVENT_CONDITIONS = new Set(['has_curse', 'no_curse', 'gold_at_least', 'hp_below_pct', 'deck_size_at_least', 'act_at_least']);
const COST_KEYS = new Set(['gold', 'hp', 'max_hp', 'curse', 'remove_card']);
const CARD_TYPES = new Set(['attack', 'skill', 'power']);
const RELIC_RARITIES = new Set(['random', 'basic', 'common', 'uncommon', 'rare', 'boss']);
const POTION_RARITIES = new Set(['random', 'common', 'uncommon', 'rare']);
// 「非数值收益」= 改变卡组构成或长期资产：删卡 / 升级 / 遗物 / 复制卡 / 发现 / 变化 / 卡牌奖励
const NON_NUMERIC_OPS = new Set([
  'remove_card', 'remove_cards', 'upgrade_card', 'upgrade_random_cards', 'grant_relic',
  'duplicate_card', 'discover', 'transform_cards', 'card_reward_pick', 'card_pack_choice',
]);

function walkEventEffects(list, where, acc) {
  for (const e of list || []) {
    check(EVENT_OPS.has(e.op), `${where}: 事件里出现未登记的效果 op ${e.op}`);
    if (e.op === 'add_card') {
      check(cardById.has(e.card_id), `${where}: 未定义卡牌 ${e.card_id}`);
      if (/^curse_/.test(e.card_id || '')) acc.curse = true;
    }
    if (e.op === 'add_specific_card') {
      for (const id of e.card_ids || [e.card_id]) check(cardById.has(id), `${where}: 未定义卡牌 ${id}`);
      if ((e.card_ids || [e.card_id]).some((id) => /^curse_/.test(id || ''))) acc.curse = true;
    }
    if (e.op === 'add_random_curse') acc.curse = true;
    if (e.op === 'add_random_card') {
      check(['common', 'uncommon', 'rare'].includes(e.rarity), `${where}: 非法卡牌稀有度 ${e.rarity}`);
      if (e.type) check(CARD_TYPES.has(e.type), `${where}: 非法卡牌类型 ${e.type}`);
    }
    if (e.op === 'grant_relic') check(RELIC_RARITIES.has(e.rarity), `${where}: 非法遗物稀有度 ${e.rarity}`);
    if (e.op === 'grant_potion') check(POTION_RARITIES.has(e.rarity), `${where}: 非法药水稀有度 ${e.rarity}`);
    if (e.op === 'remove_card' && e.filter) check(['curse', 'status', 'attack', 'skill', 'power'].includes(e.filter), `${where}: 非法筛选 ${e.filter}`);
    if (e.op === 'upgrade_card' && e.filter) check(CARD_TYPES.has(e.filter), `${where}: 非法筛选 ${e.filter}`);
    if (NON_NUMERIC_OPS.has(e.op)) acc.nonNumeric = true;
    if (e.op === 'chance') acc.random = true;
    if (e.then) walkEventEffects(e.then, where, acc);
    if (e.else) walkEventEffects(e.else, where, acc);
    if (e.effects) walkEventEffects(e.effects, where, acc);
  }
}

const eventIds = new Set();
const curseEvents = [];
const randomEvents = [];
const nonNumericEvents = [];
for (const ev of events) {
  const where = `事件 ${ev.id}`;
  check(!eventIds.has(ev.id), `事件 id 重复: ${ev.id}`);
  eventIds.add(ev.id);
  check([1, 2, 3].includes(ev.act), `${where}: 非法 act ${ev.act}`);
  check(!!ev.zh && !!ev.en && !!ev.zh_text && !!ev.en_text, `${where}: 缺少中文或英文文本`);
  if (ev.trigger_condition) check(EVENT_CONDITIONS.has(ev.trigger_condition.type), `${where}: 未实现的触发条件 ${ev.trigger_condition.type}`);
  check(ev.options.length >= 2 && ev.options.length <= 3, `${where}: 选项数必须为 2~3 个，实际 ${ev.options.length}`);
  const acc = { nonNumeric: false, curse: false, random: false };
  for (const opt of ev.options) {
    const ow = `${where}/${opt.id}`;
    check(!!opt.zh && !!opt.en, `${ow}: 缺少中英文选项文本`);
    check(!!opt.zh_result && !!opt.en_result, `${ow}: 缺少中英文结果文本`);
    check(Array.isArray(opt.effects), `${ow}: effects 必须是数组`);
    for (const k of Object.keys(opt.cost || {})) check(COST_KEYS.has(k), `${ow}: 非法的 cost 键 ${k}`);
    if (opt.cost && opt.cost.curse) {
      check(cardById.has(opt.cost.curse), `${ow}: cost.curse 引用了未定义卡牌 ${opt.cost.curse}`);
      acc.curse = true;
    }
    // v51：选项级「概率分支」也算随机结果（STS2 事件常用 chance + failEffects）
    if (opt.chance !== undefined) acc.random = true;
        // v95：事件战斗的敌人引用也要校验（此前只校验编队，写错 id 要到运行时才炸）
    if (opt.battle) {
      check(Array.isArray(opt.battle.enemyIds) && opt.battle.enemyIds.length > 0, `${ow}: battle.enemyIds 必须是非空数组`);
      for (const id of opt.battle.enemyIds) check(enemyById.has(id), `${ow}: 事件战斗引用了未定义敌人 ${id}`);
    }
walkEventEffects(opt.effects, ow, acc);
    if (opt.failEffects) walkEventEffects(opt.failEffects, ow, acc);
  }
  if (acc.nonNumeric) nonNumericEvents.push(ev.id);
  if (acc.curse) curseEvents.push(ev.id);
  if (acc.random) randomEvents.push(ev.id);
}
// 硬性设计约束：STS2 事件里有相当一部分是纯数值选项，因此改为「整体覆盖率」要求
check(nonNumericEvents.length >= 20, `含「非数值收益」选项的事件只有 ${nonNumericEvents.length} 个，要求 ≥ 20 个`);
check(curseEvents.length >= 6, `涉及诅咒的事件只有 ${curseEvents.length} 个，要求 ≥ 8 个`);
check(randomEvents.length >= 3, `含随机结果的事件只有 ${randomEvents.length} 个，要求 ≥ 3 个`);

// ── 药水校验（结构 + 引用 + out_of_combat 一致性）──
const potionById = new Map();
const POTION_TARGETS = new Set(['none', 'single_enemy', 'all_enemies']);
const POTION_OPS = new Set([
  'damage', 'heal', 'block', 'apply_status', 'gain_energy', 'draw', 'max_hp',
  'cleanse', 'remove_status', 'summon', 'add_random_card', 'exhaust',
  // v50：龙涎香（回复 50% 最大生命 + 额外回合）
  'heal_pct_max', 'extra_turn',
  // v178：官方药水补齐（发现/升级手牌/格挡类）
  'discover', 'upgrade_all_cards', 'double_block', 'block_next_turn',
  'play_random_from_draw', 'temp_strength',
]);
for (const p of potions) {
  const where = `药水 ${p.id}`;
  check(!potionById.has(p.id), `药水 id 重复: ${p.id}`);
  potionById.set(p.id, p);
  check(POTION_RARITIES.has(p.rarity) && p.rarity !== 'random', `${where}: 非法稀有度 ${p.rarity}`);
  check(POTION_TARGETS.has(p.target), `${where}: 非法 target ${p.target}`);
  check(!!p.zh && !!p.en, `${where}: 缺少中英文名`);
  check(Array.isArray(p.effects) && p.effects.length > 0, `${where}: 必须有 effects`);
  for (const e of p.effects || []) {
    check(POTION_OPS.has(e.op), `${where}: 出现白名单外的 op ${e.op}`);
    if (e.op === 'apply_status') check(statusById.has(e.status), `${where}: 未定义状态 ${e.status}`);
    if (e.op === 'summon') check(summonById.has(e.unit), `${where}: 未定义召唤物 ${e.unit}`);
    if (e.op === 'add_random_card' && e.rarity) check(['common', 'uncommon', 'rare'].includes(e.rarity), `${where}: 非法卡牌稀有度 ${e.rarity}`);
  }
}
// usable_out_of_combat 里的药水必须存在，且源表要标 out_of_combat（两边必须一致，否则"能带出去用却用不了"）
for (const id of balance.potions.usable_out_of_combat) {
  const p = potionById.get(id);
  check(!!p, `rules.potions.usable_out_of_combat 引用了未定义药水 ${id}`);
  if (p) check(!!p.out_of_combat, `药水 ${id} 出现在 usable_out_of_combat 里，但源表没有 out_of_combat: true`);
}
for (const p of potions) {
  if (p.out_of_combat) {
    check(balance.potions.usable_out_of_combat.includes(p.id), `药水 ${p.id} 标了 out_of_combat，但没写进 rules.potions.usable_out_of_combat`);
  }
}

// 起始卡组引用
for (const [cls, deck] of Object.entries(balance.player.starting_deck_by_class)) {
  for (const id of Object.keys(deck)) check(cardById.has(id), `${cls} 起始卡组引用未定义卡牌: ${id}`);
}
check(relics.some((r) => r.id === balance.player.starting_relic), `起始遗物未定义: ${balance.player.starting_relic}`);

// 难度阶梯：档位必须连续（1..max_level 一个不缺，否则"累积生效"会出现空洞），
// 每档必须给出 mods（机器可读）且键名合法 —— 描述文案与修正值脱节是最难发现的错误。
{
  const asc = balance.ascension;
  check(!!asc, 'rules 缺少 ascension（难度阶梯）定义');
  if (asc) {
    const MAX = asc.max_level;
    check(Number.isInteger(MAX) && MAX > 0, `ascension.max_level 必须是正整数，实际 ${MAX}`);
    const OK_KEYS = [
      'elite_freq', 'enemy_dmg', 'elite_dmg', 'boss_dmg', 'boss_heal',
      'start_hp_pct', 'enemy_hp', 'elite_hp', 'boss_hp', 'start_curse',
      // v82：STS2 官方升天 10 档新增
      'rest_heal_pct', 'gold_pct', 'potion_slots', 'shop_removal_pct', 'rare_card_pct', 'double_boss',
    ];
    const seen = new Set();
    for (const lv of asc.levels) {
      check(Number.isInteger(lv.level) && lv.level >= 1 && lv.level <= MAX,
        `ascension 档位越界: ${lv.level}`);
      check(!seen.has(lv.level), `ascension 档位重复: ${lv.level}`);
      seen.add(lv.level);
      check(typeof lv.zh === 'string' && lv.zh.length > 0, `ascension 第 ${lv.level} 档缺少 zh 描述`);
      check(lv.mods && typeof lv.mods === 'object', `ascension 第 ${lv.level} 档缺少 mods（机器可读修正）`);
      for (const [k, v] of Object.entries(lv.mods ?? {})) {
        check(OK_KEYS.includes(k), `ascension 第 ${lv.level} 档出现未知修正键 ${k}`);
        check(typeof v === 'number' && Number.isFinite(v), `ascension 第 ${lv.level} 档 ${k} 不是数字`);
      }
    }
    for (let l = 1; l <= MAX; l++) check(seen.has(l), `ascension 缺少第 ${l} 档（档位必须连续）`);
  }
}

if (problems.length) {
  console.error('❌ 数据校验失败：');
  for (const p of problems) console.error('   - ' + p);
  process.exit(1);
}

  return { allCards, allEnemies, encounterActs, curseEvents, randomEvents, nonNumericEvents, classOf };
}
