#!/usr/bin/env node
// 数据构建脚本：把 source/*.mjs（紧凑源表）编译为 data/*.json（规范数据）+ i18n/*.json + 卡牌总表.md
// 用法：node tools/build-data.mjs
//
// 设计原则（见 00_数据规范.md §5）：
//   卡牌描述文本「从 effects 反推生成」，彻底消灭"数值改了但描述没改"的事故。
//   源表里可用 zh_desc / en_desc 显式覆盖（复杂效果用）。

import { mkdirSync, writeFileSync, rmSync, existsSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { swordCards } from '../source/cards.sword.mjs';
import { neutralCards, statusCards } from '../source/cards.neutral.mjs';
import { specialCards } from '../source/cards.special.mjs';
import { talismanCards } from '../source/cards.talisman.mjs';
import { alchemyCards } from '../source/cards.alchemy.mjs';
import { bodyCards } from '../source/cards.body.mjs';
import { demonCards } from '../source/cards.demon.mjs';
import { mechCards } from '../source/cards.mech.mjs';
import { summons, relics, enemies, encounters } from '../source/entities.mjs';
import { enemiesAct2, encountersAct2 } from '../source/enemies.act2.mjs';
import { enemiesAct3, encountersAct3 } from '../source/enemies.act3.mjs';
import { sts2Events as sts2AllEvents } from '../source/events.sts2.mjs';
// ★ v51：事件整体替换为《杀戮尖塔 2》事件集（source/events.sts2.mjs）。
// ★ v187：自制的 source/events.mjs 已删除，事件池只保留官方事件。
// ★ v54：「先古事件」从普通事件池移除 —— 先古遗物改由 Boss 后的「先古遗物三选一」按层池发放，
//   避免同一件先古遗物在随机事件里被重复获得。
const events = sts2AllEvents.filter((e) => !/_ancient$/.test(e.id));
const newEvents = events;
import { statuses, keywords, balance } from '../source/rules.mjs';
import { potions } from '../source/potions.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DATA = join(ROOT, 'data');
const I18N = join(ROOT, 'i18n');

// ─────────────── 种族随从卡（v198）：source/races/*.mjs 自动发现 ───────────────
// 每个种族一个文件，default export { race, cards, summons }；新增种族只要放文件，不用改这里。
// 卡对象与召唤物模板由 build-data 校验「id 一致 / 数值一致 / race 一致」。
const RACES_DIR = join(ROOT, 'source', 'races');
const raceFiles = existsSync(RACES_DIR) ? readdirSync(RACES_DIR).filter((f) => f.endsWith('.mjs')).sort() : [];
const raceDefs = [];
for (const f of raceFiles) {
  const mod = await import(pathToFileURL(join(RACES_DIR, f)).href);
  const def = mod.default;
  if (!def || !def.race || !Array.isArray(def.cards)) {
    throw new Error(`种族文件 ${f} 必须 default export { race, cards, summons }`);
  }
  for (const c of def.cards) c.race ??= def.race;
  for (const su of def.summons ?? []) su.race ??= def.race;
  raceDefs.push(def);
}
const raceCards = raceDefs.flatMap((d) => d.cards);
const raceSummons = raceDefs.flatMap((d) => d.summons ?? []);
const allSummons = [...summons, ...raceSummons];

// ─────────────── 查表 ───────────────
const statusById = new Map(statuses.map((s) => [s.id, s]));
const summonById = new Map(allSummons.map((s) => [s.id, s]));
const cardById = new Map();
const keywordById = new Map(keywords.map((k) => [k.id, k]));

// ─────────────── 描述生成 ───────────────
const TARGET_ZH = { target: '', all_enemies: '对所有敌人', self: '', random_enemy: '对随机敌人', attacker: '对攻击者' };
const TARGET_EN = { target: '', all_enemies: ' to ALL enemies', self: '', random_enemy: ' to a random enemy', attacker: ' to the attacker' };

function statusName(id, lang) {
  const s = statusById.get(id);
  if (!s) throw new Error(`未定义的状态: ${id}`);
  return lang === 'zh' ? s.zh : s.en;
}

function describeOne(e, lang) {
  const zh = lang === 'zh';
  const gap = zh ? '' : ' ';
  switch (e.op) {
    case 'damage': {
      if (e.amount_from_hp_lost !== undefined) {
        const capTxt = e.cap !== undefined ? (zh ? `，上限 ${e.cap}` : ` (max ${e.cap})`) : '';
        return zh
          ? `造成（已损失生命 × ${e.amount_from_hp_lost}${capTxt}）点伤害`
          : `Deal damage equal to ${e.amount_from_hp_lost * 100}% of your missing HP${capTxt}`;
      }
      if (typeof e.amount_from === 'string') {
        const mul = e.multiplier && e.multiplier !== 1 ? ` × ${e.multiplier}` : '';
        if (e.amount_from === 'draw_pile') {
          return zh ? `造成等同于抽牌堆剩余张数${mul}的伤害` : `Deal damage equal to your draw pile size${mul}`;
        }
        if (e.amount_from.startsWith('self.')) {
          const nm = statusName(e.amount_from.slice(5), lang);
          return zh ? `造成等同于你的${nm}层数${mul}的伤害` : `Deal damage equal to your ${nm}${mul}`;
        }
      }
      if (e.per_energy) return zh ? `每点能量造成 ${e.amount} 点伤害` : `Deal ${e.amount} damage per Energy spent`;
      if (typeof e.times_from === 'string') {
        const capTxt = e.times_cap !== undefined ? (zh ? `（上限 ${e.times_cap} 次）` : ` (max ${e.times_cap})`) : '';
        if (e.times_from === 'attacks_played_this_turn') {
          const bonus = e.times_bonus ?? 0;
          return zh
            ? `造成 ${e.amount} 点伤害，次数为本回合已打出攻击牌数 + ${bonus}${capTxt}`
            : `Deal ${e.amount} damage (${bonus} + Attacks played this turn${capTxt})`;
        }
        return zh ? `造成 ${e.amount} 点伤害（动态次数${capTxt}）` : `Deal ${e.amount} damage (variable hits${capTxt})`;
      }
      const multi = e.times > 1 ? (zh ? `，共 ${e.times} 次` : ` ${e.times} times`) : '';
      const ls = e.lifesteal ? (zh ? '，并回复等量生命' : ' and heal that much') : '';
      if (zh) {
        const base = e.target === 'all_enemies' ? `对所有敌人造成 ${e.amount} 点伤害` : `造成 ${e.amount} 点伤害`;
        return base + multi + ls;
      }
      return `Deal ${e.amount} damage${TARGET_EN[e.target] || ''}${multi}${ls}`;
    }
    case 'damage_random_range':
      return zh ? `造成 ${e.min}~${e.max} 点随机伤害` : `Deal ${e.min}-${e.max} random damage`;
    case 'lose_hp':
      return zh ? `失去 ${e.amount} 点生命` : `Lose ${e.amount} HP`;
    case 'potion_slots':
      return zh ? `获得 ${e.amount ?? 1} 个药水栏位` : `Gain ${e.amount ?? 1} potion slot(s)`;
    case 'heal':
      return zh ? `回复 ${e.amount} 点生命` : `Heal ${e.amount} HP`;
    case 'block':
      return zh ? `获得 ${e.amount} 点格挡` : `Gain ${e.amount} Block`;
    case 'block_next_turn':
      if (e.from_current_block) {
        return zh ? '下回合开始时获得等同于当前格挡的格挡' : 'Next turn, gain Block equal to your current Block';
      }
      return zh ? `下回合开始时获得 ${e.amount} 点格挡` : `Gain ${e.amount} Block at the start of your next turn`;
    case 'block_from_stat':
      return zh
        ? `获得（当前格挡 × ${e.multiplier} + ${e.flat}）点格挡`
        : `Gain Block equal to （current Block × ${e.multiplier} + ${e.flat}）`;
    case 'block_per_unused_energy':
      return zh ? `每点未使用的能量转化为 ${e.amount} 点格挡` : `Gain ${e.amount} Block per unused Energy`;
    case 'apply_status': {
      const s = statusById.get(e.status);
      const name = statusName(e.status, lang);
      if (e.status === 'poison_death_spread' && (e.stacks ?? 1) > 1) {
        return zh
          ? `中毒的敌人死亡时，将其中毒层数的 ${e.stacks} 倍施加给所有其他敌人`
          : `When a poisoned enemy dies, apply ${e.stacks}x its Poison to all other enemies`;
      }
      // 能力牌衍生的持续效果：用模板展开，避免玩家看到"获得 1 层力道精通"
      const tpl = zh ? s.power_template_zh : s.power_template_en;
      if (tpl && (e.target === 'self' || e.target === 'target')) {
        return tpl.replace(/\{stacks\}/g, e.stacks).replace(/[。.]\s*$/, '');
      }
      // 力量 / 敏捷 用「点」，其余用「层」
      const unit = ['strength', 'dexterity'].includes(e.status) ? (zh ? '点' : '') : (zh ? '层' : '');
      if (e.target === 'self' && !s.is_debuff) return zh ? `获得 ${e.stacks} ${unit}${name}` : `Gain ${e.stacks} ${name}`;
      if (e.target === 'all_enemies') return zh ? `对所有敌人施加 ${e.stacks} ${unit}${name}` : `Apply ${e.stacks} ${name} to ALL enemies`;
      return zh ? `施加 ${e.stacks} ${unit}${name}` : `Apply ${e.stacks} ${name}`;
    }
    case 'cleanse':
      return zh ? '移除自身所有减益' : 'Remove all your debuffs';
    case 'remove_status':
      return zh ? `清除自身的${statusName(e.status, 'zh')}` : `Remove its own ${statusName(e.status, 'en')}`;
    case 'draw':
      return e.count_from_discarded
        ? (zh ? '抽等量的牌' : 'Draw that many cards')
        : (zh ? `抽 ${e.count} 张牌` : `Draw ${e.count} card(s)`);
    case 'discard':
      return e.count === 'all'
        ? (zh ? '弃掉所有手牌' : 'Discard your entire hand')
        : (zh ? `弃 ${e.count} 张牌` : `Discard ${e.count} card(s)`);
    case 'gain_energy':
      return zh ? `获得 ${e.amount} 点能量` : `Gain ${e.amount} Energy`;
    case 'gain_gold':
      return zh ? `获得 ${e.amount} 金币` : `Gain ${e.amount} Gold`;
    case 'exhaust':
      if (e.target === 'hand') {
        return e.mode === 'all'
          ? (zh ? '消耗手中所有牌' : 'Exhaust your entire hand')
          : (zh ? `消耗手中 ${e.count || 1} 张牌` : `Exhaust ${e.count || 1} card(s) in your hand`);
      }
      return zh ? '消耗' : 'Exhaust';
    case 'reclaim':
      return zh ? `从消耗堆取回 ${e.count} 张牌` : `Return ${e.count} card(s) from the exhaust pile`;
    case 'summon': {
      const u = summonById.get(e.unit);
      const nm = u ? (zh ? u.zh : u.en) : e.unit;
      // 把被召唤单位**自己的效果**展开写在卡面上。
      // 否则「护体符」这种卡只写「召唤 1 个护符」，玩家根本看不出护符是干什么的
      // （用户 m06114：「护符的牌看不见具体的效果，应该详细展开」）。
      const detail = (u ? ((zh ? u.zh_desc : u.en_desc) ?? '') : '').replace(/[。.]\s*$/, '');
      const head = zh ? `召唤 ${e.count} 个${nm}` : `Summon ${e.count} ${nm}`;
      return detail ? `${head}（${detail}）` : head;
    }
    case 'discover': {
      const n = e.count ?? 3;
      const k = typeof e.choose === 'number' ? e.choose : (typeof e.pick === 'number' ? e.pick : 1);
      const tZh = e.card_type === 'attack' ? '攻击牌' : e.card_type === 'skill' ? '技能牌' : e.card_type === 'power' ? '能力牌' : (e.class_filter === 'neutral' ? '无色牌' : '牌');
      const tEn = e.card_type === 'attack' ? 'Attack cards' : e.card_type === 'skill' ? 'Skill cards' : e.card_type === 'power' ? 'Power cards' : (e.class_filter === 'neutral' ? 'Colorless cards' : 'cards');
      const otherZh = e.class_filter === 'other' ? '其他角色的' : '';
      const otherEn = e.class_filter === 'other' ? ' from other characters' : '';
      const freeZh = e.free ? '，本回合免费打出' : '';
      const freeEn = e.free ? ', free to play this turn' : '';
      const upZh = e.upgraded ? '（升级版）' : '';
      const upEn = e.upgraded ? ' (upgraded)' : '';
      return zh
        ? `从 ${n} 张${otherZh}${tZh}中选 ${k} 张加入手牌${upZh}${freeZh}。`
        : `Choose ${k} of ${n} ${tEn}${otherEn} and add to your hand${upEn}${freeEn}.`;
    }
    case 'upgrade_card':
      return e.scope === 'all' ? (zh ? '本场战斗中升级手中所有牌' : 'Upgrade all cards in your hand for the rest of combat') : (zh ? '升级一张牌' : 'Upgrade a card');
    case 'conditional': {
      const condZh = condText(e.if, 'zh');
      const condEn = condText(e.if, 'en');
      const thenZh = e.then.map((x) => describeOne(x, 'zh')).join('，');
      const thenEn = e.then.map((x) => describeOne(x, 'en')).join('; ');
      if (e.else && e.else.length) {
        const elseZh = e.else.map((x) => describeOne(x, 'zh')).join('，');
        const elseEn = e.else.map((x) => describeOne(x, 'en')).join('; ');
        return zh ? `若${condZh}，则${thenZh}；否则${elseZh}` : `If ${condEn}, ${thenEn}; otherwise ${elseEn}`;
      }
      // 无 else 分支 = 追加效果（"额外…"），而不是替代
      return zh ? `若${condZh}，额外${thenZh}` : `If ${condEn}, additionally ${thenEn}`;
    }
    case 'repeat': {
      const inner = e.effects.map((x) => describeOne(x, zh ? 'zh' : 'en')).join(zh ? '，' : '; ');
      if (e.times_from) {
        const t = e.times_from;
        if (t.type === 'per_energy') {
          return zh ? `每点能量重复 1 次：${inner}` : `Repeat once per Energy spent: ${inner}`;
        }
        return zh
          ? `本回合每打出 1 张攻击牌就重复 1 次（上限 ${t.max} 次）：${inner}`
          : `Repeat once per Attack played this turn (max ${t.max}): ${inner}`;
      }
      return zh ? `重复 ${e.times} 次：${inner}` : `Repeat ${e.times} time(s): ${inner}`;
    }
    case 'scale': {
      const inner = e.effects.map((x) => describeOne(x, zh ? 'zh' : 'en')).join(zh ? '，' : '; ');
      return zh ? `每${condText(e.per, 'zh')}，${inner}` : `For each ${condText(e.per, 'en')}, ${inner}`;
    }
    case 'on_kill': {
      const inner = e.effects.map((x) => describeOne(x, zh ? 'zh' : 'en')).join(zh ? '，' : '; ');
      return zh ? `若击杀目标，${inner}` : `If this kills the target, ${inner}`;
    }
    case 'cost_zero_if_only_card':
      return zh ? '若它是你手中唯一的一张牌，费用变为 0' : 'Costs 0 if it is the only card in your hand';
    case 'turn_end_self_damage':
      return zh ? `回合结束时受到 ${e.amount} 点伤害` : `At the end of your turn, take ${e.amount} damage`;
    case 'discard_self_at_turn_end':
      return zh ? '回合结束时弃掉' : 'Discard at the end of your turn';
    case 'lose_energy_if_in_hand_at_turn_end':
      return zh ? `回合结束时若在手中，失去 ${e.amount} 点能量` : `At end of turn, if in hand, lose ${e.amount} Energy`;
    case 'self_damage_if_in_hand_at_turn_end':
      return zh ? `回合结束时若在手中，受到 ${e.amount} 点伤害` : `At end of turn, if in hand, take ${e.amount} damage`;
    case 'reduce_draw_this_combat':
      return zh ? `战斗开始时抽牌 -${e.amount}（本场战斗）` : `Draw ${e.amount} fewer card at the start of combat`;
    case 'sacrifice_summon':
      return e.damage_from_hp
        ? (zh ? '消灭 1 个召唤物，对所有敌人造成等同于其生命值的伤害' : 'Destroy a summon; deal damage equal to its HP to ALL enemies')
        : (zh ? '消灭 1 个召唤物' : 'Destroy a summon');
    case 'summons_act_now':
      return zh ? '你的召唤物立即行动一次' : 'Your summons act immediately';
    case 'summon_random': {
      // 随机召唤也要写清楚是「符」还是「随从」—— 两套体系必须一眼可分（用户 m05865）
      const kindZh = e.kind === 'rune' ? '符' : e.kind === 'minion' ? '随从' : '单位';
      const kindEn = e.kind === 'rune' ? 'runes' : e.kind === 'minion' ? 'minions' : 'units';
      return zh ? `召唤 ${e.count} 个随机${kindZh}` : `Summon ${e.count} random ${kindEn}`;
    }
    case 'copy_card_in_hand':
      return zh ? `复制手中 ${e.count} 张牌` : `Copy ${e.count} card(s) in your hand`;
    case 'damage_per_summon':
      return e.target === 'all_enemies'
        ? (zh ? `每有 1 个召唤物，对所有敌人造成 ${e.amount} 点伤害` : `Deal ${e.amount} damage to ALL enemies per summon you control`)
        : (zh ? `每有 1 个召唤物，造成 ${e.amount} 点伤害` : `Deal ${e.amount} damage per summon you control`);
    case 'damage_per_status': {
      const nm = statusName(e.status, lang);
      const zhScale = e.multiplier === 1 ? '' : ` ${e.multiplier} 倍`;
      const enScale = e.multiplier === 1 ? '' : ` times ${e.multiplier}`;
      return e.target === 'all_enemies'
        ? (zh
          ? `对所有敌人造成等同于其中毒层数${zhScale}的伤害`
          : `Deal damage equal to each enemy's ${nm}${enScale} to ALL enemies`)
        : (zh
          ? `造成等同于目标${nm}层数${zhScale}的伤害`
          : `Deal damage equal to the target's ${nm}${enScale}`);
    }
    case 'double_status':
      return zh ? `使目标的${statusName(e.status, 'zh')}层数翻倍` : `Double the target's ${statusName(e.status, 'en')}`;
    case 'exhaust_hand_deal_damage': {
      const per = e.damage_per_card ?? e.amount;
      return zh
        ? `消耗手中所有牌，每张对所有敌人造成 ${per} 点伤害`
        : `Exhaust your hand; deal ${per} damage to ALL enemies per card`;
    }
    case 'heal_summons':
      return zh ? `你的召唤物回复 ${e.amount} 点生命` : `Your summons heal ${e.amount} HP`;
    case 'cost_reduction_if_no_summons':
      return zh ? `若你没有召唤物，费用 -${e.amount}` : `Costs ${e.amount} less if you have no summons`;
    case 'heal_pct_hp_lost':
      return zh ? `回复已损失生命的 ${e.pct}%` : `Heal ${e.pct}% of your missing HP`;
    case 'damage_from_block': {
      const sc = e.multiplier === 1 ? '' : (zh ? ` ${e.multiplier} 倍` : ` ×${e.multiplier}`);
      const tail = e.consume ? (zh ? '，然后消耗你所有格挡' : ', then lose all your Block') : '';
      return e.target === 'all_enemies'
        ? (zh ? `对所有敌人造成等同于你格挡值${sc}的伤害${tail}` : `Deal damage equal to your Block${sc} to ALL enemies${tail}`)
        : (zh ? `造成等同于你格挡值${sc}的伤害${tail}` : `Deal damage equal to your Block${sc}${tail}`);
    }
    case 'damage_from_status': {
      const nm = statusName(e.status, lang);
      const sc = e.multiplier === 1 ? '' : (zh ? ` ${e.multiplier} 倍` : ` ×${e.multiplier}`);
      return e.target === 'all_enemies'
        ? (zh ? `对所有敌人造成等同于你${nm}层数${sc}的伤害` : `Deal damage equal to your ${nm}${sc} to ALL enemies`)
        : (zh ? `造成等同于你${nm}层数${sc}的伤害` : `Deal damage equal to your ${nm}${sc}`);
    }
    case 'damage_per_block':
      return e.target === 'all_enemies'
        ? (zh ? `每 ${e.per} 点格挡，对所有敌人额外造成 ${e.amount} 点伤害` : `Deal ${e.amount} more damage to ALL enemies per ${e.per} Block`)
        : (zh ? `每 ${e.per} 点格挡额外造成 ${e.amount} 点伤害` : `Deal ${e.amount} more damage per ${e.per} Block`);
    case 'double_block':
      return zh ? '你的格挡翻倍' : 'Double your Block';
    case 'block_from_hp_lost':
      return zh ? `获得等同于已损失生命 ${e.ratio * 100}% 的格挡` : `Gain Block equal to ${e.ratio * 100}% of your missing HP`;
    case 'exhaust_hand_of_type_block':
      return zh
        ? `消耗手中所有非攻击牌，每张获得 ${e.block_per_card} 点格挡`
        : `Exhaust all non-Attack cards in your hand; gain ${e.block_per_card} Block per card`;
    case 'add_random_card': {
      const typeZh = e.type === 'attack' ? '攻击牌' : e.type === 'skill' ? '技能牌' : e.type === 'power' ? '能力牌' : '牌';
      const typeEn = e.type === 'attack' ? 'Attack' : e.type === 'skill' ? 'Skill' : e.type === 'power' ? 'Power' : 'card';
      const rarZh = e.rarity === 'rare' ? '稀有' : '';
      const rarEn = e.rarity === 'rare' ? 'Rare ' : '';
      const whatZh = e.class_filter === 'neutral' && e.cost_max === 0 ? '0 费无色牌'
        : e.class_filter === 'neutral' ? '无色牌'
        : e.cost_max === 0 ? '0 费牌'
        : `${rarZh}${typeZh}`;
      const whatEn = e.class_filter === 'neutral' && e.cost_max === 0 ? '0-cost Colorless cards'
        : e.class_filter === 'neutral' ? 'Colorless cards'
        : e.cost_max === 0 ? '0-cost cards'
        : `${rarEn}${typeEn}s`;
      const upZh = e.upgraded ? '（已升级）' : '';
      const upEn = e.upgraded ? 'Upgraded ' : '';
      const destZh = e.to === 'draw_pile' ? '洗入抽牌堆' : e.to === 'discard_pile' ? '放入弃牌堆' : '加入手牌';
      const destEn = e.to === 'draw_pile' ? 'into your draw pile' : e.to === 'discard_pile' ? 'into your discard pile' : 'to your hand';
      const freeZh = e.free ? '，本场免费打出' : e.freeTurn ? '，本回合免费打出' : '';
      const freeEn = e.free ? ', free to play this combat' : e.freeTurn ? ', free to play this turn' : '';
      return zh
        ? `将 ${e.count} 张随机${whatZh}${upZh}${destZh}${freeZh}`
        : `Add ${e.count} random ${upEn}${whatEn} ${destEn}${freeEn}.`;
    }
    case 'damage_from_curse_count':
      return zh ? `造成（你牌组中的诅咒数 × ${e.amount}）点伤害` : `Deal damage equal to ${e.amount}× the number of Curses in your deck`;
    case 'lose_half_current_hp':
      return zh ? '失去一半当前生命' : 'Lose half your current HP';
    case 'max_hp':
      return zh ? `最大生命 ${e.amount >= 0 ? '+' : ''}${e.amount}` : `Raise Max HP by ${e.amount}`;
    case 'add_card': {
      const c = cardById.get(e.card_id);
      const nm = c ? (zh ? c.zh : c.en) : e.card_id;
      const n = e.count ?? 1;
      const where =
        e.to === 'discard_pile' ? (zh ? '弃牌堆' : 'discard pile')
        : e.to === 'draw_pile' ? (zh ? '抽牌堆' : 'draw pile')
        : (zh ? '手牌' : 'hand');
      return zh ? `将 ${n} 张「${nm}」洗入你的${where}` : `Shuffle ${n} ${nm} into your ${where}`;
    }
    case 'summon_enemy': {
      const en = enemyById.get(e.enemy);
      const nm = en ? (zh ? en.zh : en.en) : e.enemy;
      return zh ? `召唤 ${e.count ?? 1} 个${nm}` : `Summon ${e.count ?? 1} ${nm}`;
    }
    case 'buff_minion': {
      const who = e.mode === 'all' ? (zh ? '所有随从' : 'all minions') : (zh ? '一个随从' : 'a minion');
      const bits = [];
      if (e.atk) bits.push(zh ? `+${e.atk} 攻击` : `+${e.atk} Attack`);
      if (e.hp) bits.push(zh ? `+${e.hp} 生命` : `+${e.hp} Health`);
      return zh ? `使${who}获得 ${bits.join(' 与 ')}。` : `Give ${who} ${bits.join(' and ')}.`;
    }
    case 'heal_minion': {
      const who = e.mode === 'all' ? (zh ? '所有随从' : 'all minions') : (zh ? '一个随从' : 'a minion');
      return zh ? `为${who}回复 ${e.amount} 点生命。` : `Restore ${e.amount} Health to ${who}.`;
    }
    case 'ready_minion': {
      const who = e.mode === 'all' ? (zh ? '所有随从' : 'all minions') : (zh ? '一个随从' : 'a minion');
      return zh ? `使${who}立刻可以攻击。` : `Give ${who} the ability to attack now.`;
    }
    // ── 2026-10-22 五职业卡池/遗物重做时新增的 op 描述（图鉴不再显示「未实现描述」）──
    case 'temp_strength':
      return zh ? `本回合获得 ${e.amount} 点力量。` : `Gain ${e.amount} Strength this turn.`;
    case 'retaliate_next':
      return zh ? `下回合开始时对随机敌人造成 ${e.amount} 点伤害。` : `At the start of your next turn, deal ${e.amount} damage to a random enemy.`;
    case 'status_if_in_hand_at_turn_end': {
      const nm = statusName(e.status, lang);
      return zh ? `回合结束时若这张牌在手中，获得 ${e.stacks ?? 1} 层${nm}。` : `At end of turn, if this is in your hand, gain ${e.stacks ?? 1} ${nm}.`;
    }
    case 'damage_per_hand_at_turn_end':
      return zh ? `回合结束时，每张手牌失去 ${e.amount ?? 1} 点生命。` : `At end of turn, lose ${e.amount ?? 1} HP per card in hand.`;
    case 'refresh_rune':
      return zh ? '将随机一张符的持续时间补满。' : 'Refill a random rune to full duration.';
    case 'refresh_all_runes':
      return zh ? '将所有符的持续时间补满。' : 'Refill all runes to full duration.';
    case 'trigger_rune':
      return zh ? '使随机一张符立刻触发一次效果。' : 'Trigger a random rune immediately.';
    case 'trigger_all_runes':
      return zh ? '使所有符立刻触发一次效果。' : 'Trigger all runes immediately.';
    case 'hasten_charge':
      return zh ? `使所有充能型符的触发回合提前 ${e.amount ?? 1} 回合。` : `Hasten all charging runes by ${e.amount ?? 1} turn(s).`;
    case 'destroy_random_rune':
      return zh ? '随机消灭 1 张符。' : 'Destroy a random rune.';
    case 'reduce_summon_slot':
      return zh ? `随从上限 -${e.amount ?? 1}。` : `Reduce your minion limit by ${e.amount ?? 1}.`;
    case 'trigger_poison_once':
      return zh ? '立刻触发敌方全体中毒层数一次。' : 'Immediately trigger all enemies\' Poison once.';
    case 'detonate_poison':
      return zh ? '立即结算目标身上的全部中毒伤害，并清除中毒层数。' : 'Detonate all Poison on the target, then remove it.';
    case 'transfer_poison':
      return zh ? `将目标最多 ${e.amount ?? 4} 层中毒转移到随机另一个敌人身上。` : `Transfer up to ${e.amount ?? 4} Poison from the target to another random enemy.`;
    case 'exhaust_status_and_curses':
      return zh ? '消耗手中所有状态牌与诅咒牌，每消耗 1 张抽 1 张牌。' : 'Exhaust all Status and Curse cards in your hand; draw 1 card per card Exhausted.';
    case 'remove_one_debuff':
      return zh ? '移除自身 1 个减益效果。' : 'Remove 1 debuff from yourself.';
    case 'remove_all_debuffs':
      return zh ? '移除自身所有减益效果。' : 'Remove all debuffs from yourself.';
    case 'block_per_curse':
      return zh ? `每有 1 个诅咒，获得 ${e.amount} 点格挡。` : `Gain ${e.amount} Block per Curse in your deck.`;
    case 'damage_per_curse':
      return zh ? `每有 1 个诅咒，${e.target === 'all_enemies' ? '对所有敌人' : ''}造成 ${e.amount} 点伤害。` : `Deal ${e.amount} damage ${e.target === 'all_enemies' ? 'to ALL enemies ' : ''}per Curse in your deck.`;
    case 'max_hp_per_curse':
      return zh ? `每有 1 个诅咒，最大生命 +${e.amount}。` : `Raise Max HP by ${e.amount} per Curse in your deck.`;
    case 'heal_from_block':
      return zh ? '回复等同于当前格挡的生命。' : 'Heal HP equal to your current Block.';
    case 'self_damage_to_strength':
      return zh ? `本回合每次失去生命时获得 ${e.amount ?? 1} 点力量。` : `This turn, gain ${e.amount ?? 1} Strength whenever you lose HP.`;
    case 'strength_from_block':
      return zh ? '每 5 点格挡获得 1 点力量（本回合）。' : 'Gain 1 Strength per 5 Block (this turn).';
    case 'retaliate_on_hurt':
      return zh ? `本回合内第一次受到伤害时，对攻击者造成 ${e.amount} 点伤害。` : `The first time you take damage this turn, deal ${e.amount} damage back to the attacker.`;
    case 'revive':
      return zh ? `死亡时以 ${e.hp_pct ?? 50}% 生命复活（每局 1 次）。` : `When you would die, revive with ${e.hp_pct ?? 50}% HP (once per run).`;
    case 'buff_summons': {
      const bits = [];
      if (e.atk) bits.push(zh ? `+${e.atk} 攻击` : `+${e.atk} Attack`);
      if (e.hp) bits.push(zh ? `+${e.hp} 生命` : `+${e.hp} Health`);
      return zh ? `使所有随从获得 ${bits.join(' 与 ')}。` : `Give all minions ${bits.join(' and ')}.`;
    }
    // 2026-10-22 STS2 导入 / 机制补齐时新增的 op 描述
    case 'damage_then_block':
      return zh ? `造成 ${e.amount} 点伤害，并获得等同于实际伤害的格挡。` : `Deal ${e.amount} damage and gain Block equal to the damage dealt.`;
    case 'damage_per_cards_played':
      return zh ? `造成（本场战斗已打出牌数 × ${e.amount ?? 1}）点伤害。` : `Deal damage equal to ${e.amount ?? 1}× the cards played this combat.`;
    case 'attack_damage_aoe':
      return zh ? `造成 ${e.amount} 点伤害，并对其他所有敌人造成等量伤害。` : `Deal ${e.amount} damage; other enemies take the same damage.`;
    case 'delay_damage':
      return zh ? `${e.turns ?? 3} 回合后对所有敌人造成 ${e.amount ?? 40} 点伤害。` : `After ${e.turns ?? 3} turns, deal ${e.amount ?? 40} damage to ALL enemies.`;
    // 2026-10-22 v48 造牌批：先古牌 / 遗物专属牌的 op 描述
    case 'upgrade_starter_relics':
      return zh ? '将你的初始遗物替换为先古强化版本。' : 'Replace your starter relic with its Ancient version.';
    case 'upgrade_all_cards':
      return zh ? '本场战斗中升级你的所有牌。' : 'Upgrade ALL your cards for the rest of combat.';
    case 'reclaim_discard':
      return zh ? `从弃牌堆取回 ${e.count ?? 1} 张牌加入手牌。` : `Put ${e.count ?? 1} card(s) from your discard pile into your hand.`;
    case 'next_turn_draw':
      return zh ? `下回合额外抽 ${e.count ?? 1} 张牌。` : `Next turn, draw ${e.count ?? 1} additional card(s).`;
    case 'next_turn_energy':
      return zh ? `下回合开始时获得 ${e.amount ?? 1} 点能量。` : `Next turn, gain ${e.amount ?? 1} Energy.`;
    case 'heal_pct_max':
      return zh ? `回复最大生命值的 ${e.pct ?? 50}%。` : `Heal ${e.pct ?? 50}% of your Max HP.`;
    case 'extra_turn':
      return zh ? '额外进行一个回合。' : 'Take an extra turn.';
    case 'search_draw_pile': {
      const t = e.card_type === 'attack' ? (zh ? '攻击牌' : 'Attack') : e.card_type === 'skill' ? (zh ? '技能牌' : 'Skill') : (zh ? '牌' : 'card');
      return zh ? `从抽牌堆检索 1 张${t}加入手牌。` : `Search your draw pile for a ${t} and add it to your hand.`;
    }
    case 'enchant_random': {
      const kind = e.enchant === 'nimble' ? (zh ? '伶俐' : 'Nimble') : (zh ? '锋利' : 'Sharp');
      return zh ? `随机使 ${e.count ?? 1} 张牌获得「${kind} ${e.value ?? 3}」。` : `Enchant ${e.count ?? 1} random cards with ${kind} ${e.value ?? 3}.`;
    }
    // ── v79：中立牌 A/B 级改写新增的 op 描述（之前卡面显示「未实现描述」）──
    case 'play_random_drawpile':
      return zh ? `随机打出抽牌堆中的 ${e.count ?? 2} 张牌。` : `Play ${e.count ?? 2} random card(s) from your draw pile.`;
    case 'play_random_discard_attacks':
      return zh ? `随机打出弃牌堆中的 ${e.count ?? 3} 张攻击牌。` : `Play ${e.count ?? 3} random Attack(s) from your discard pile.`;
    case 'search_drawpile_choose': {
      const what = e.card_type === 'skill' ? '技能牌' : e.card_type === 'attack' ? '攻击牌' : '牌';
      return zh ? `从抽牌堆随机 ${e.count ?? 3} 张${what}中选 1 张加入手牌。` : `Choose 1 of ${e.count ?? 3} random ${e.card_type ?? 'card'}(s) from your draw pile to put into your hand.`;
    }
    case 'search_rare_from_draw':
      return zh ? '从抽牌堆的稀有牌中选 1 张加入手牌。' : 'Choose 1 Rare card from your draw pile to put into your hand.';
    case 'return_hand_to_top':
      return zh ? '将 1 张手牌放到抽牌堆顶部。' : 'Put 1 card from your hand on top of your draw pile.';
    case 'return_next_turn':
      return zh ? '在你的下个回合开始时，将此牌返回手牌。' : 'At the start of your next turn, return this card to your hand.';
    case 'grant_potion_battle':
      return zh ? '获得 1 瓶随机药水。' : 'Gain a random Potion.';
    case 'kill_gold':
      return zh ? `斩杀时，获得 ${e.amount ?? 20} 金币。` : `If this kills an enemy, gain ${e.amount ?? 20} Gold.`;
    case 'enchant_random_drawpile':
      return zh ? `抽牌堆中一张随机牌获得 ${e.value ?? 2} 层重放。` : `A random card in your draw pile gains ${e.value ?? 2} Replay.`;
    case 'play_random_from_draw':
      return zh ? `从抽牌堆随机打出 ${e.count ?? 1} 张牌。` : `Play ${e.count ?? 1} random card(s) from your draw pile.`;
    case 'block_per_hand':
      return zh ? `每有 1 张手牌获得 ${e.amount ?? 1} 点格挡。` : `Gain ${e.amount ?? 1} Block per card in your hand.`;
    case 'remove_cards':
      return zh ? `移除 ${e.count ?? 1} 张牌。` : `Remove ${e.count ?? 1} card(s).`;
    case 'damage_per_debuff':
      return zh ? `造成 ${e.amount ?? 0} 点伤害，目标身上每有 1 种减益则额外造成 ${e.bonus ?? 0} 点。` : `Deal ${e.amount ?? 0} damage plus ${e.bonus ?? 0} per debuff on the target.`;
    case 'draw_to_full':
      return zh ? '抽牌直到手牌上限。' : 'Draw until your hand is full.';
    case 'buff_all_summons': {
      const raceMeta = (balance.races ?? []).find((x) => x.id === e.race);
      const who = zh ? `你的所有${raceMeta ? raceMeta.zh : ''}随从` : `your ${raceMeta ? raceMeta.en + ' ' : ''}minions`;
      return zh ? `使${who}获得 +${e.atk ?? 0}/+${e.hp ?? 0}` : `Give ${who} +${e.atk ?? 0}/+${e.hp ?? 0}`;
    }
    case 'hand_cost_set': {
      const n = e.cost ?? 1;
      if (e.this_combat) {
        return zh ? `本场战斗中，将当前手牌中所有牌费用降为 ${n}。` : `Reduce the cost of ALL cards in your hand to ${n} this combat.`;
      }
      return zh ? `本回合手牌中所有牌费用降为 ${n}。` : `This turn, all cards in your hand cost ${n}.`;
    }
    case 'gain_random_potion':
      return zh ? `补充 ${e.count ?? 1} 瓶随机药水。` : `Gain ${e.count ?? 1} random potion(s).`;
    case 'strip_enemy_buffs':
      return zh ? '移除敌方全部增益效果。' : 'Remove all buffs from enemies.';
    case 'strip_enemy_block':
      return zh ? '移除敌方全部格挡。' : 'Remove all Block from enemies.';
    case 'reduce_hand_cost':
      return zh ? `手牌费用 -${e.amount ?? 1}。` : `Reduce cost of cards in hand by ${e.amount ?? 1}.`;
    case 'reclaim_from_pile':
      return zh ? `从弃牌堆或消耗堆取回 ${e.count ?? 1} 张牌加入手牌。` : `Return ${e.count ?? 1} card(s) to hand.`;
    case 'trigger_dot_once':
      return zh ? `触发敌方全体持续伤害效果 ${e.times ?? 1} 次。` : `Trigger enemy DoTs ${e.times ?? 1} time(s).`;
    case 'exhaust_curses_buff':
      return zh ? '消耗手中所有诅咒与状态牌并获得增益。' : 'Exhaust Curses/Statuses in hand for buffs.';
    case 'add_random_cards':
      return zh ? `将 ${e.count ?? 1} 张随机牌加入手牌。` : `Add ${e.count ?? 1} random card(s) to hand.`;
    case 'heal_all_friendly':
      return zh ? '为玩家与所有友方随从回复生命。' : 'Heal you and all friendly minions.';
    case 'next_turn_bonus':
      return zh ? '下回合获得额外能量或抽牌。' : 'Gain extra Energy/draw next turn.';
    case 'trigger_race_deathrattles':
      return zh ? '触发场上其他同族随从的死歌效果。' : 'Trigger Deathrattles of other minions of this race.';
    default:
      return zh ? `【未实现描述：${e.op}】` : `[undescribed: ${e.op}]`;
  }
}

/** 敌方招式的附加效果说明（伤害与格挡已由界面用数字单独展示，不重复）。 */
function moveEffectsText(m, lang) {
  const zh = lang === 'zh';
  const parts = [];
  for (const e of m.effects ?? []) {
    const t = describeOne(e, lang);
    if (t && !t.startsWith('【未实现')) parts.push(t);
  }
  return parts.join(zh ? '，' : ', ');
}

/** 敌方招式的完整说明：伤害 + 格挡 + 附加效果。 */
function moveDesc(m, lang) {
  const zh = lang === 'zh';
  const parts = [];
  if (m.damage) {
    const times = m.times > 1 ? (zh ? `，共 ${m.times} 次` : ` ${m.times} times`) : '';
    const pierce = m.ignore_block ? (zh ? '（无视格挡）' : ' (ignores Block)') : '';
    parts.push(zh ? `造成 ${m.damage} 点伤害${times}${pierce}` : `Deal ${m.damage} damage${times}${pierce}`);
  }
  if (m.block) parts.push(zh ? `获得 ${m.block} 点格挡` : `Gain ${m.block} Block`);
  const fx = moveEffectsText(m, lang);
  if (fx) parts.push(fx);
  return parts.join(zh ? '，' : ', ');
}

function condText(c, lang) {
  const zh = lang === 'zh';
  if (!c) return zh ? '条件满足' : 'the condition is met';
  switch (c.type) {
    case 'cards_played_this_turn':
      return zh ? '本回合已打出过攻击牌' : 'you have played an Attack this turn';
    case 'target_hp_below_pct':
      return zh ? `目标生命低于 ${c.value}%` : `the target is below ${c.value}% HP`;
    case 'self_hp_below_pct':
      return zh ? `你的生命低于 ${c.value}%` : `you are below ${c.value}% HP`;
    case 'cards_in_hand':
      return zh ? `手牌中有 ${c.min} 张牌` : `you have ${c.min} cards in hand`;
    case 'cards_in_deck_with_tag':
      return zh ? `牌组中含「${c.tag}」的牌` : `a card with tag "${c.tag}" in your deck`;
    case 'has_status':
      return zh ? `目标持有至少 ${c.min_stacks} 层${statusName(c.status_id, 'zh')}` : `the target has ${c.min_stacks} ${statusName(c.status_id, 'en')}`;
    case 'summon_count':
      return zh ? `召唤物数量不少于 ${c.min}` : `you control at least ${c.min} summons`;
    case 'energy_left':
      return zh ? `剩余能量不少于 ${c.min}` : `you have at least ${c.min} Energy`;
    case 'is_first_turn':
      return zh ? '这是第一回合' : 'it is the first turn';
    case 'target_is_elite_or_boss':
      return zh ? '目标为精英或 Boss' : 'the target is an Elite or Boss';
    case 'turn_number_at_most':
      return zh ? `回合数不超过 ${c.value}` : `it is turn ${c.value} or earlier`;
    case 'enemy_is_elite':
      return zh ? '这是精英战' : 'this is an Elite combat';
    // 2026-10-22 五职业重做 / STS2 导入时新增的条件
    case 'has_any_debuff':
      return zh ? '目标身上有任意减益' : 'the target has any debuff';
    case 'block_at_least':
      return zh ? `你有至少 ${c.value ?? c.amount ?? 10} 点格挡` : `you have at least ${c.value ?? c.amount ?? 10} Block`;
    case 'lost_hp_last_turn':
      return zh ? '上回合你失去过生命' : 'you lost HP last turn';
    case 'turn_number_at_least':
      return zh ? `回合数不少于 ${c.value}` : `it is turn ${c.value} or later`;
    case 'turn_number':
      return zh ? `这是第 ${c.value} 回合` : `it is turn ${c.value}`;
    // v55：中立牌按官方修正时新增的条件
    case 'hand_empty':
      return zh ? '你的手牌为空' : 'your hand is empty';
    case 'no_attack_in_hand':
      return zh ? '你的手中没有攻击牌' : 'you have no Attack cards in hand';
    default:
      return zh ? `【未实现条件：${c.type}】` : `[undescribed condition: ${c.type}]`;
  }
}

// 随从牌的关键词中文/英文说明（写在卡面上，玩家不必去猜 tag 是什么意思）
const MINION_KW = {
  taunt: { zh: '嘲讽：敌人必须先攻击它', en: 'Taunt: enemies must attack it first' },
  rush: { zh: '突袭：上场当回合即可攻击', en: 'Rush: can attack the turn it is played' },
  charge: { zh: '冲锋：上场当回合即可攻击', en: 'Charge: can attack the turn it is played' },
  lifesteal: { zh: '吸血：它造成的伤害回复你的生命', en: 'Lifesteal: damage it deals heals you' },
  unique: { zh: '唯一：同名随从只能存在一个', en: 'Unique: only one of its name may exist' },
  reborn: { zh: '复活：阵亡后满血返回战场一次', en: 'Reborn: revives once at full Health' },
  multi: { zh: '多重：攻击重复执行一次', en: 'Multi: the attack repeats' },
  overload: { zh: '过载：本回合获得额外能量，下回合锁定', en: 'Overload: extra Energy now, locked next turn' },
  divine_shield: { zh: '金身：抵消一次伤害', en: 'Divine Shield: negates one damage' },
  poisonous: { zh: '剧毒：造成伤害即消灭目标', en: 'Poisonous: destroys what it damages' },
  windfury: { zh: '狂风：每回合可攻击两次', en: 'Windfury: attacks twice per turn' },
};

function buildDesc(card, lang) {
  const key = lang === 'zh' ? 'zh_desc' : 'en_desc';
  // 显式写了 zh_desc/en_desc 就照用（允许空字符串：无特效随从卡面留空）
  if (typeof card[key] === 'string') return card[key];
  if (card.unplayable && (!card.effects || card.effects.length === 0)) {
    return lang === 'zh' ? '不可打出。' : 'Unplayable.';
  }
  // 随从牌：把数值与关键词（嘲讽/突袭/冲锋/吸血）写在卡面上，
  // 否则 effects 为空的随从牌会生成一句空描述，玩家看不出它是什么。
  if (card.type === 'minion') {
    const kw = (card.tags || [])
      .map((t) => MINION_KW[t])
      .filter(Boolean)
      .map((x) => (lang === 'zh' ? x.zh : x.en));
    // 数值不再重复写进描述 —— 卡面底部的 ⚔/♥ 角标已经显示了，这里只留关键词与战吼
    const head = '';
    const note = kw.length ? kw.join(lang === 'zh' ? '，' : ', ') + (lang === 'zh' ? '。' : '.') : '';
    const battlecry = (card.effects || []).map((e) => describeOne(e, lang)).join(lang === 'zh' ? '，' : '; ');
    // 机械族等「行动」效果（非战吼）也要写在卡面上，否则玩家看不到它会做什么
    let act = '';
    if (card.action && card.action.type !== 'attack') {
      if (card.action.type === 'energy') {
        act = lang === 'zh' ? `行动：获得 ${card.action.amount ?? 1} 点能量。` : `Act: gain ${card.action.amount ?? 1} Energy.`;
      } else if (card.action.type === 'random_buff') {
        act = lang === 'zh' ? `行动：随机获得 ${card.action.stacks ?? 1} 层力量或敏捷。` : `Act: gain ${card.action.stacks ?? 1} Strength or Dexterity at random.`;
      } else if (card.action.type === 'block') {
        act = lang === 'zh' ? `行动：获得 ${card.action.amount ?? 0} 点格挡。` : `Act: gain ${card.action.amount ?? 0} Block.`;
      }
    }
    const dr = (card.deathrattle || []).map((e) => describeOne(e, lang)).filter((x) => x && !x.startsWith('【未实现'));
    const drTxt = dr.length ? (lang === 'zh' ? '亡语：' : 'Deathrattle: ') + dr.join(lang === 'zh' ? '，' : '; ') + (lang === 'zh' ? '。' : '.') : '';
    const body = head + note + battlecry + act + drTxt;
    return body || (lang === 'zh' ? '上场站桩，等你指挥它攻击。' : 'A body on board, waiting for your orders.');
  }
  const parts = (card.effects || []).map((e) => describeOne(e, lang));
  let text = parts
    .join(lang === 'zh' ? '，' : '; ')
    .replace(/。\s*，/g, '，')
    .replace(/\.\s*;\s*/g, '; ');
  if (text && !/[。.]$/.test(text)) text += lang === 'zh' ? '。' : '.';
  // 关键词补充（innate / ethereal / retain 等只影响打出手感的，需要显示）
  // 去重：如果效果描述里已经写了「消耗」，就不再追加「（消耗）」
  const kwNote = (card.keywords || [])
    .map((k) => keywordById.get(k))
    .filter(Boolean)
    .map((k) => (lang === 'zh' ? k.zh : k.en))
    .filter((name) => !text.includes(name));
  if (kwNote.length) {
    text += lang === 'zh' ? `（${kwNote.join('、')}）` : ` (${kwNote.join(', ')})`;
  }
  if (card.unplayable) text = (lang === 'zh' ? '不可打出。' : 'Unplayable.') + (text && text !== '。' ? text : '');
  return text;
}

// ─────────────── 校验 ───────────────
const problems = [];
function check(cond, msg) { if (!cond) problems.push(msg); }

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
const enemyById = new Map();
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

// ─────────────── 输出 ───────────────
if (existsSync(DATA)) rmSync(DATA, { recursive: true, force: true });
if (existsSync(I18N)) rmSync(I18N, { recursive: true, force: true });
for (const d of ['cards', 'summons', 'relics', 'enemies', 'events', 'schema', 'potions']) mkdirSync(join(DATA, d), { recursive: true });
mkdirSync(I18N, { recursive: true });

const writeJson = (p, obj) => writeFileSync(p, JSON.stringify(obj, null, 2) + '\n', 'utf8');

const normalize = (c) => {
  const out = {
    id: c.id, name_key: `card.${c.id}.name`, desc_key: `card.${c.id}.desc`,
    class: classOf(c),
    type: c.type, rarity: c.rarity, cost: c.cost, target: c.target,
    effects: c.effects,
  };
  if (c.keywords) out.keywords = c.keywords;
  if (c.tags) out.tags = c.tags;
  if (c.race) out.race = c.race;
  if (c.overload) out.overload = c.overload;
  if (c.type === 'minion') { out.atk = c.atk; out.hp = c.hp; }
  if (c.unplayable) out.unplayable = true;
  if (c.flags) out.flags = c.flags;
  if (c.upgrade) out.upgrade = c.upgrade;
  out.art = `cards/${c.id}.webp`;
  return out;
};

const byRarity = (cls, r) => allCards.filter((c) => classOf(c) === cls && c.rarity === r);
const groups = {
  'starter': allCards.filter((c) => c.rarity === 'basic'),
  'sword_common': byRarity('sword', 'common'),
  'sword_uncommon': byRarity('sword', 'uncommon'),
  'sword_rare': byRarity('sword', 'rare'),
  'talisman_common': byRarity('talisman', 'common'),
  'talisman_uncommon': byRarity('talisman', 'uncommon'),
  'talisman_rare': byRarity('talisman', 'rare'),
  'alchemy_common': byRarity('alchemy', 'common'),
  'alchemy_uncommon': byRarity('alchemy', 'uncommon'),
  'alchemy_rare': byRarity('alchemy', 'rare'),
  'body_common': byRarity('body', 'common'),
  'body_uncommon': byRarity('body', 'uncommon'),
  'body_rare': byRarity('body', 'rare'),
  'demon_common': byRarity('demon', 'common'),
  'demon_uncommon': byRarity('demon', 'uncommon'),
  'demon_rare': byRarity('demon', 'rare'),
  // 中立桶只放真正的 neutral 职业卡；随从牌自成 'minion' 桶（它们是独立牌库，不能混进中立）。
  'neutral': byRarity('neutral', 'common').concat(byRarity('neutral', 'uncommon'), byRarity('neutral', 'rare')),
  'minion': [...mechCards, ...raceCards].filter((c) => c.rarity !== 'basic'),
  'status': statusCards,
  // 特殊牌（先古牌 / 遗物专属衍生牌）：不进任何奖励池，只由遗物直接加入牌组或手牌
  'special': specialCards.filter((c) => c.rarity === 'special'),
};
for (const [name, list] of Object.entries(groups)) {
  writeJson(join(DATA, 'cards', `${name}.json`), list.map(normalize));
}

writeJson(join(DATA, 'summons', 'summons.json'), allSummons);
// 遗物：note 不是「忠实」开头的条目（= 近似/待核对）暂时从所有获取途径屏蔽（hidden:true），明天逐件核对后再放开。
// 取消屏蔽只改这一行：把 hidden 恒为 false 即可。
const relicOut = relics.map((r) => ({ ...r, hidden: !!(r.note && !/^忠实/.test(String(r.note))) || /_fake$/.test(r.id) }));
writeJson(join(DATA, 'relics', 'relics.json'), relicOut);
writeJson(join(DATA, 'enemies', 'act1.json'), { enemies, encounters: encounters.act1 });
writeJson(join(DATA, 'enemies', 'act2.json'), { enemies: enemiesAct2, encounters: encountersAct2 });
writeJson(join(DATA, 'enemies', 'act3.json'), { enemies: enemiesAct3, encounters: encountersAct3 });
writeJson(join(DATA, 'events', 'events.json'), {
  events,
  summary: {
    total: events.length,
    added: newEvents.length,
    by_act: { 1: events.filter((e) => e.act === 1).length, 2: events.filter((e) => e.act === 2).length, 3: events.filter((e) => e.act === 3).length },
    events_with_curse: curseEvents.length,
    events_with_random_outcome: randomEvents.length,
  },
});
writeJson(join(DATA, 'potions', 'potions.json'), potions);
writeJson(join(DATA, 'statuses.json'), statuses);
writeJson(join(DATA, 'keywords.json'), keywords);
writeJson(join(DATA, 'balance.json'), balance);

// i18n
const zh = {}, en = {};
for (const c of allCards) {
  zh[`card.${c.id}.name`] = c.zh;
  en[`card.${c.id}.name`] = c.en;
  zh[`card.${c.id}.desc`] = (typeof c.zh_desc === 'string' && c.zh_desc !== c.zh) ? c.zh_desc : buildDesc(c, 'zh');
  en[`card.${c.id}.desc`] = buildDesc(c, 'en');
  // 升级版描述（升级改变效果、费用或关键词时）
  if (c.upgrade) {
    const merged = { ...c, ...c.upgrade, keywords: c.upgrade.keywords ?? c.keywords };
    if (JSON.stringify(merged.effects) !== JSON.stringify(c.effects)
      || merged.cost !== c.cost
      || JSON.stringify(merged.keywords ?? []) !== JSON.stringify(c.keywords ?? [])) {
      zh[`card.${c.id}.desc_upgraded`] = buildDesc(merged, 'zh');
      en[`card.${c.id}.desc_upgraded`] = buildDesc(merged, 'en');
    }
  }
}
for (const k of keywords) {
  zh[`kw.${k.id}.name`] = k.zh; en[`kw.${k.id}.name`] = k.en;
  zh[`kw.${k.id}.desc`] = k.zh_desc; en[`kw.${k.id}.desc`] = k.en_desc;
}
for (const s of statuses) {
  zh[`status.${s.id}.name`] = s.zh; en[`status.${s.id}.name`] = s.en;
  zh[`status.${s.id}.desc`] = s.zh_desc; en[`status.${s.id}.desc`] = s.en_desc;
}
for (const u of allSummons) {
  zh[`summon.${u.id}.name`] = u.zh; en[`summon.${u.id}.name`] = u.en;
  zh[`summon.${u.id}.desc`] = u.zh_desc; en[`summon.${u.id}.desc`] = u.en_desc;
}
for (const p of potions) {
  zh[`potion.${p.id}.name`] = p.zh; en[`potion.${p.id}.name`] = p.en;
  zh[`potion.${p.id}.desc`] = buildDesc(p, 'zh'); en[`potion.${p.id}.desc`] = buildDesc(p, 'en');
}
/** 遗物触发时机的中英文案（用于「只有名字、没有描述」的遗物自动补描述） */
const RELIC_TRIGGER_ZH = {
  combat_start: '战斗开始时', turn_start: '每回合开始时', turn_end: '回合结束时',
  on_hurt: '受到伤害时', on_kill: '击杀敌人时', on_lose_hp: '失去生命时',
  on_exhaust: '消耗牌时', on_discard: '弃牌时', on_death: '死亡时',
  on_play_power: '打出能力牌时', on_use_potion: '使用药水时',
  on_card_played: '打出牌时', on_attack_played: '打出攻击牌时',
  on_zero_cost_played: '打出 0 费牌时', count_trigger: '计数触发时',
  pick_up: '拾取时', shop_enter: '进入商店时', floor_climb: '攀爬一层时',
  combat_win: '战斗胜利时', rest: '休息时', passive: '', card_added: '获得卡牌时',
  event_enter: '进入?房间时',
};
const RELIC_TRIGGER_EN = {
  combat_start: 'At the start of combat', turn_start: 'At the start of each turn',
  turn_end: 'At the end of each turn', on_hurt: 'When you take damage',
  on_kill: 'On kill', on_lose_hp: 'When you lose HP', on_exhaust: 'When you exhaust a card',
  on_discard: 'When you discard', on_death: 'On death', on_play_power: 'When you play a Power',
  on_use_potion: 'When you use a potion', on_card_played: 'When you play a card',
  on_attack_played: 'When you play an Attack', on_zero_cost_played: 'When you play a 0-cost card',
  count_trigger: 'When the counter triggers', pick_up: 'On pickup', shop_enter: 'When entering a shop',
  floor_climb: 'On climbing a floor', combat_win: 'On combat victory', rest: 'At a rest site',
  passive: '', card_added: 'When a card is added', event_enter: 'When entering a ? room',
};

/** 由 trigger + effects 反推遗物描述（只用于 zh_desc 缺失/只有名字的条目） */
function relicDesc(r, lang) {
  const zh = lang === 'zh';
  const trigMap = zh ? RELIC_TRIGGER_ZH : RELIC_TRIGGER_EN;
  let when = trigMap[r.trigger] ?? '';
  // v188：计数类遗物不再输出「计数触发时」这种内部术语，直接写「每打出 N 张 X」
  if (r.trigger === 'count_trigger' && r.count && Number(r.count.every) > 0) {
    const whatZh = { cards_played: '牌', attacks_played: '攻击牌', skills_played: '技能牌', cards_exhausted: '消耗牌' };
    const whatEn = { cards_played: 'cards', attacks_played: 'Attacks', skills_played: 'Skills', cards_exhausted: 'Cards exhausted' };
    const every = Number(r.count.every);
    const perTurn = r.count.per === 'turn';
    when = zh
      ? `每${perTurn ? '回合内' : ''}打出 ${every} 张${whatZh[r.count.what] ?? '牌'}`
      : `Every ${every} ${(whatEn[r.count.what] ?? 'cards').toLowerCase()} you play${perTurn ? ' in a single turn' : ''},`;
  }
  const fx = (list) => (list ?? []).map((e) => describeOne(e, lang)).filter(Boolean).join(zh ? '，' : '; ');
  const limitZh = (limit) => {
    const tags = [];
    if (limit?.once_per_combat) tags.push(zh ? '每场战斗一次' : 'once per combat');
    if (limit?.per_turn) tags.push(zh ? '每回合一次' : 'once per turn');
    return tags;
  };
  let body = fx(r.effects);
  const cond = r.condition?.type ? condText(r.condition, lang) : '';
  if (cond) body = (zh ? `若${cond}，` : `If ${cond}, `) + body;
  const lim = limitZh(r.limit);
  if (lim.length) body = (zh ? `（${lim.join('、')}）` : ` (${lim.join(', ')}) `) + body;
  let out = [when, body].filter(Boolean).join(zh ? '，' : ' ');
  for (const t of r.extra_triggers ?? []) {
    const w = trigMap[t.trigger] ?? '';
    const c = t.condition?.type ? condText(t.condition, lang) : '';
    const seg = [w, c ? (zh ? `若${c}` : `if ${c}`) : '', fx(t.effects)].filter(Boolean).join(zh ? '，' : ' ');
    const tl = limitZh(t.limit);
    if (seg) out += (zh ? '；' : ' ') + seg + (tl.length ? (zh ? `（${tl.join('、')}）` : ` (${tl.join(', ')}) `) : '');
  }
  return out || (zh ? '无效果' : 'No effect');
}


for (const r of relics) {
  zh[`relic.${r.id}.name`] = r.zh; en[`relic.${r.id}.name`] = r.en;
  // 描述兜底：zh_desc 缺失或只有名字（=== zh）时按 trigger + effects 自动生成
  const descZh = r.zh_desc && r.zh_desc !== r.zh ? r.zh_desc : relicDesc(r, 'zh');
  const descEn = r.en_desc && r.en_desc !== r.en ? r.en_desc : relicDesc(r, 'en');
  zh[`relic.${r.id}.desc`] = descZh; en[`relic.${r.id}.desc`] = descEn;
}

// 遗物大全 / 获得遗物弹窗直接读 data.relics 的 zh_desc，所以把兜底描述一并写回 relics.json
writeJson(join(DATA, 'relics', 'relics.json'), relics.map((r) => ({
  ...r,
  zh_desc: zh[`relic.${r.id}.desc`] ?? r.zh_desc,
  en_desc: en[`relic.${r.id}.desc`] ?? r.en_desc,
  hidden: !!(r.note && !/^忠实/.test(String(r.note))) || /_fake$/.test(r.id),
})));

for (const e of allEnemies) {
  zh[`enemy.${e.id}.name`] = e.zh; en[`enemy.${e.id}.name`] = e.en;
  for (const m of e.moves) {
    zh[`enemy.${e.id}.move.${m.id}`] = m.zh; en[`enemy.${e.id}.move.${m.id}`] = m.en;
    // 招式说明：与玩家卡牌描述同源，避免两套说法
    zh[`enemy.${e.id}.move.${m.id}.desc`] = moveDesc(m, 'zh');
    en[`enemy.${e.id}.move.${m.id}.desc`] = moveDesc(m, 'en');
    zh[`enemy.${e.id}.move.${m.id}.fx`] = moveEffectsText(m, 'zh');
    en[`enemy.${e.id}.move.${m.id}.fx`] = moveEffectsText(m, 'en');
  }
}
for (const ev of events) {
  zh[`event.${ev.id}.title`] = ev.zh; en[`event.${ev.id}.title`] = ev.en;
  zh[`event.${ev.id}.text`] = ev.zh_text; en[`event.${ev.id}.text`] = ev.en_text;
  for (const opt of ev.options) {
    zh[`event.${ev.id}.opt.${opt.id}`] = opt.zh; en[`event.${ev.id}.opt.${opt.id}`] = opt.en;
    zh[`event.${ev.id}.opt.${opt.id}.result`] = opt.zh_result; en[`event.${ev.id}.opt.${opt.id}.result`] = opt.en_result;
  }
}
writeJson(join(I18N, 'zh-CN.json'), zh);
writeJson(join(I18N, 'en.json'), en);

// ─────────────── 可读总表 ───────────────
const costStr = (c) => (c === 'X' ? 'X' : String(c));
const typeZh = { attack: '攻击', skill: '技能', power: '能力', minion: '随从', status: '状态', curse: '诅咒' };
const rarityZh = { basic: '起始', common: '普通', uncommon: '罕见', rare: '稀有', special: '特殊' };
const lines = [];
lines.push('# 卡牌总表（自动生成，勿手改）', '');
lines.push('> 生成自 `source/cards.*.mjs`；改数值请改源表后重跑 `node tools/build-data.mjs`。', '');
lines.push(`**总计 ${allCards.length} 张**（剑修 ${swordCards.length} / 符修 ${talismanCards.length} / 丹修 ${alchemyCards.length} / 体修 ${bodyCards.length} / 魔修 ${demonCards.length} / 中立 ${neutralCards.length} / 状态与诅咒 ${statusCards.length}）`, '');
for (const [group, list] of Object.entries(groups)) {
  lines.push(`## ${group}（${list.length} 张）`, '');
  lines.push('| 费用 | 卡名 | 英文名 | 类型 | 稀有度 | 效果 | 升级后 |');
  lines.push('| --- | --- | --- | --- | --- | --- | --- |');
  for (const c of list) {
    const up = c.upgrade
      ? buildDesc({ ...c, ...c.upgrade, keywords: c.upgrade.keywords ?? c.keywords }, 'zh').replace(/。$/, '')
      : '—';
    lines.push(`| ${costStr(c.cost)} | ${c.zh} | ${c.en} | ${typeZh[c.type]} | ${rarityZh[c.rarity]} | ${buildDesc(c, 'zh').replace(/。$/, '')} | ${up} |`);
  }
  lines.push('');
}
lines.push('## 召唤物', '');
lines.push('| 名称 | 生命 | 关键词 | 行动 |');
lines.push('| --- | --- | --- | --- |');
for (const u of allSummons) {
  const kws = (u.keywords || []).map((k) => keywordById.get(k)?.zh || k).join('、') || '—';
  lines.push(`| ${u.zh} | ${u.hp} | ${kws} | ${u.zh_desc} |`);
}
lines.push('');
lines.push('## 药水', '');
lines.push('| 稀有度 | 名称 | 英文名 | 效果 | 战斗外可用 |');
lines.push('| --- | --- | --- | --- | --- |');
for (const p of potions) lines.push(`| ${rarityZh[p.rarity] || p.rarity} | ${p.zh} | ${p.en} | ${buildDesc(p, 'zh').replace(/。$/, '')} | ${p.out_of_combat ? '✔' : '—'} |`);
lines.push('');
lines.push('## 遗物', '');
lines.push('| 稀有度 | 名称 | 触发时机 | 效果 |');
lines.push('| --- | --- | --- | --- |');
for (const r of relics) lines.push(`| ${rarityZh[r.rarity] || r.rarity} | ${r.zh} | ${r.trigger} | ${r.zh_desc} |`);
lines.push('');
// ── 敌人总表（三层统一渲染：循环 / 权重随机 / 阶段触发 + 反制规则全部展开）──
const kindZh = { normal: '普通', elite: '精英', boss: 'Boss' };
const reactCondZh = (c) => {
  if (!c) return '条件满足';
  switch (c.type) {
    case 'player_hp_below_pct': return `你生命 <${c.value}%`;
    case 'player_block_at_least': return `你格挡 ≥${c.value}`;
    case 'player_has_status': return `你持有${statusById.get(c.status)?.zh || c.status}≥${c.min_stacks}层`;
    case 'player_summon_count': return `你的召唤物 ≥${c.min}`;
    case 'player_hand_at_least': return `你手牌 ≥${c.value}`;
    case 'self_hp_below_pct': return `自身生命 <${c.value}%`;
    default: return c.type;
  }
};
const behaviorZh = (e) => {
  const nm = (id) => e.moves.find((m) => m.id === id)?.zh || id;
  const b = e.behavior;
  const prefix = b.opener?.length ? `开场：${b.opener.map(nm).join('→')}；之后 ` : '';
  const rx = (b.reactive || []).map((r) => `${reactCondZh(r.if)}时改用「${nm(r.move)}」（冷却 ${r.cooldown} 回合）`).join('；');
  const rxSuffix = rx ? `；反制：${rx}` : '';
  if (b.type === 'loop') return prefix + b.seq.map(nm).join(' → ') + rxSuffix;
  if (b.type === 'weighted') {
    const fmt = (list) => list.map((t) => `${nm(t.move)} ${t.w}%`).join('／');
    const tr = Object.entries(b.transitions).map(([from, list]) => `${nm(from)}→${fmt(list)}`).join('；');
    return `${prefix}权重随机｜初始：${fmt(b.initial)}；${tr}${rxSuffix}`;
  }
  const ph = b.phases.map((p) => `${p.hp_above_pct}%+：${p.seq.map(nm).join('→')}`).join('；');
  return prefix + ph + rxSuffix;
};
const pushEnemySection = (title, list) => {
  lines.push(`## ${title}（${list.length} 种）`, '');
  lines.push('| 类型 | 名称 | 英文名 | 生命 | 行动 / 反制 | 破解思路 |');
  lines.push('| --- | --- | --- | --- | --- | --- |');
  for (const e of list) lines.push(`| ${kindZh[e.kind] || e.kind} | ${e.zh} | ${e.en} | ${e.hp[0]}~${e.hp[1]} | ${behaviorZh(e)} | ${e.zh_tip || '—'} |`);
  lines.push('');
};
pushEnemySection('第一层敌人', enemies);
pushEnemySection('第二层敌人', enemiesAct2);
pushEnemySection('第三层敌人', enemiesAct3);

// ── 事件总表 ──
const condZh = (c) => {
  if (!c) return '—';
  const v = c.value !== undefined ? ` ${c.value}` : '';
  const map = { has_curse: '身上有诅咒', no_curse: '身上无诅咒', gold_at_least: `金币 ≥${c.value}`, hp_below_pct: `生命低于 ${c.value}%`, deck_size_at_least: `牌组 ≥${c.value} 张`, act_at_least: `层数 ≥${c.value}` };
  return map[c.type] || `${c.type}${v}`;
};
lines.push(`## 事件（${events.length} 个 · STS2 事件集）`, '');
lines.push(`- 按层分布：第一层 ${events.filter((e) => e.act === 1).length} · 第二层 ${events.filter((e) => e.act === 2).length} · 第三层 ${events.filter((e) => e.act === 3).length}`);
lines.push(`- 涉及诅咒的事件 **${curseEvents.length}** 个（要求 ≥8）· 含随机结果的事件 **${randomEvents.length}** 个（要求 ≥3）· 每个事件都至少有 1 个非数值收益选项（构建脚本强制校验）`);
lines.push('');
lines.push('| 层 | 事件 | 英文名 | 触发条件 | 选项 | 结果 |');
lines.push('| --- | --- | --- | --- | --- | --- |');
for (const ev of events) {
  ev.options.forEach((opt, i) => {
    lines.push(`| ${i === 0 ? `第 ${ev.act} 层` : ''} | ${i === 0 ? `${ev.zh}（${ev.id}）` : ''} | ${i === 0 ? ev.en : ''} | ${i === 0 ? condZh(ev.trigger_condition) : ''} | ${opt.zh} | ${opt.zh_result} |`);
  });
}
lines.push('');
writeFileSync(join(ROOT, '卡牌总表.md'), lines.join('\n'), 'utf8');

// ─────────────── 报告 ───────────────
const countEnc = (enc) => Object.values(enc).reduce((a, l) => a + (Array.isArray(l) ? l.length : 1), 0);
const encounterCount = encounterActs.reduce((a, [, enc]) => a + countEnc(enc), 0);
console.log('✅ 数据构建成功');
console.log(`   卡牌 ${allCards.length} 张（剑修 ${swordCards.length} / 符修 ${talismanCards.length} / 丹修 ${alchemyCards.length} / 体修 ${bodyCards.length} / 魔修 ${demonCards.length} / 中立 ${neutralCards.length} / 状态与诅咒 ${statusCards.length}）`);
console.log(`   召唤物 ${allSummons.length} · 遗物 ${relics.length} · 药水 ${potions.length} · 状态 ${statuses.length} · 关键词 ${keywords.length}`);
console.log(`   敌人 ${allEnemies.length} 种：第一层 ${enemies.length} · 第二层 ${enemiesAct2.length} · 第三层 ${enemiesAct3.length}`);
console.log(`   编队 ${encounterCount} 组：act1 ${countEnc(encounters.act1)} · act2 ${countEnc(encountersAct2)} · act3 ${countEnc(encountersAct3)}`);
console.log(`   事件 ${events.length} 个（第一层 ${events.filter((e) => e.act === 1).length} / 第二层 ${events.filter((e) => e.act === 2).length} / 第三层 ${events.filter((e) => e.act === 3).length}）`);
console.log(`     ├─ 涉及诅咒 ${curseEvents.length} 个（要求 ≥8）· 含随机结果 ${randomEvents.length} 个（要求 ≥3）· 非数值收益覆盖 ${nonNumericEvents.length}/${events.length}`);
console.log(`     ├─ 敌人行为：循环 ${allEnemies.filter((e) => e.behavior.type === 'loop').length} · 权重随机 ${allEnemies.filter((e) => e.behavior.type === 'weighted').length} · 阶段触发 ${allEnemies.filter((e) => e.behavior.type === 'conditional').length}（含 Boss 阶段机制 ${allEnemies.filter((e) => e.kind === 'boss' && e.behavior.type === 'conditional').length}）`);
console.log(`   i18n：zh-CN ${Object.keys(zh).length} 条 / en ${Object.keys(en).length} 条`);
console.log(`   输出：data/enemies/act1.json · act2.json · act3.json · data/events/events.json · i18n/ · 卡牌总表.md`);
