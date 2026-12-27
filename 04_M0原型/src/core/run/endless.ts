// 无尽模式核心逻辑：跨层混编敌人、轮次数值缩放、词缀强化与 N10 通关存档克隆

import type { GameData, AscMods, BattleState } from '../types.ts';
import type { Rng } from '../rng.ts';
import { maxAscLevel, resolveAscension, genActMap } from './map.ts';
import type { RunState, ClearArchiveSnapshot } from './state.ts';

export const ENDLESS_ACT_NAMES = ['妖域余劫', '深渊劫阵', '混沌天劫'] as const;

const ENDLESS_POOLS: Record<number, { normal: string[][]; elite: string[][]; boss1: string[]; boss2: string[][] }> = {
  1: {
    normal: [
      ['act1_wolf', 'act2_jade_wolf'],
      ['act1_spider', 'act2_plague_rat'],
      ['act2_blood_crow', 'act2_thunder_marten'],
      ['act1_gargoyle', 'act2_bronze_puppet'],
      ['act1_bandit_leader', 'act1_bandit'],
      ['act3_sword_slave', 'act3_star_wisp', 'act3_star_wisp'],
    ],
    elite: [
      ['act1_iron_guard', 'act2_blood_crow'],
      ['act2_iron_corpse', 'act2_bone_servant'],
      ['act2_array_master', 'act3_star_wisp'],
    ],
    boss1: ['act1_fallen_sword', 'act3_sword_slave'],
    boss2: [['act1_fallen_sword', 'act2_beast_king']],
  },
  2: {
    normal: [
      ['act3_thunder_tribulation', 'act2_thunder_marten'],
      ['act3_myriad_sword', 'act2_mirror_wraith'],
      ['act3_ancient_puppet', 'act2_puppet_shard'],
      ['act3_void_wraith', 'act3_plague_ancestor'],
      ['act3_demon_general', 'act2_blood_wisp'],
    ],
    elite: [
      ['act2_blood_asura', 'act2_blood_wisp'],
      ['act3_celestial_enforcer', 'act2_mirror_wraith'],
      ['act3_blood_ancestor', 'act2_bone_priest'],
      ['act3_sword_tomb_warden', 'act3_sword_slave'],
    ],
    boss1: ['act2_beast_king', 'act2_jade_wolf'],
    boss2: [['act2_beast_king', 'act3_celestial_enforcer']],
  },
  3: {
    normal: [
      ['act3_myriad_sword', 'act3_star_array'],
      ['act3_mirror_immortal', 'act3_void_wraith'],
      ['act3_demon_general', 'act3_thunder_tribulation'],
      ['act3_ancient_puppet', 'act3_plague_ancestor'],
    ],
    elite: [
      ['act3_celestial_enforcer', 'act3_blood_ancestor'],
      ['act3_sword_tomb_warden', 'act2_array_master'],
      ['act2_blood_asura', 'act3_demon_general'],
    ],
    boss1: ['act3_dao_incarnate', 'act3_dao_incarnate'],
    boss2: [
      ['act3_dao_incarnate', 'act1_fallen_sword'],
      ['act3_dao_incarnate', 'act2_beast_king'],
      ['act3_dao_incarnate', 'act3_celestial_enforcer'],
    ],
  },
};

/** 计算当前实际生效的难度修正（无尽模式叠加轮次生命/伤害成长） */
export function effectiveRunMods(run: RunState): AscMods {
  if (!run.endless) return run.mods;
  const loop = Math.max(1, Math.floor(run.endlessLoop ?? 1));
  const hpBonus = 0.45 * loop;
  const dmgBonus = 0.20 * loop;
  return {
    ...run.mods,
    enemy_hp: (run.mods.enemy_hp ?? 0) + hpBonus,
    elite_hp: (run.mods.elite_hp ?? 0) + hpBonus,
    boss_hp: (run.mods.boss_hp ?? 0) + hpBonus,
    enemy_dmg: (run.mods.enemy_dmg ?? 0) + dmgBonus,
    elite_dmg: (run.mods.elite_dmg ?? 0) + dmgBonus,
    boss_dmg: (run.mods.boss_dmg ?? 0) + dmgBonus,
  };
}

/** 无尽模式按当前层、节点类型与轮次抽取跨层混编敌人 */
export function pickEndlessEncounter(data: GameData, run: RunState, rng: Rng): string[] {
  const act = Math.max(1, Math.min(3, Math.floor(run.act || 1)));
  const loop = Math.max(1, Math.floor(run.endlessLoop ?? 1));
  const pool = ENDLESS_POOLS[act] ?? ENDLESS_POOLS[1];
  const type = run.currentType ?? 'battle';
  let chosen: string[];
  if (type === 'boss') {
    if (loop <= 1) chosen = pool.boss1;
    else chosen = pool.boss2[(loop - 2) % pool.boss2.length];
  } else if (type === 'elite') {
    chosen = rng.pick(pool.elite);
  } else {
    chosen = rng.pick(pool.normal);
  }
  const valid = chosen.filter((id) => data.enemies.has(id));
  if (valid.length) return [...valid];
  const enc = data.encounters.get(act);
  return enc ? [...enc.boss.enemies] : [];
}

/** 给无尽模式敌人施加开场轮次词缀强化 */
export function applyEndlessEnemyAffixes(state: BattleState, loopIn: number): void {
  const loop = Math.max(1, Math.floor(loopIn || 1));
  const addStatus = (st: Map<string, number>, id: string, n: number) => {
    if (n <= 0) return;
    st.set(id, (st.get(id) ?? 0) + n);
  };
  const notes: string[] = [`全体敌人力量 +${loop}`];
  for (const e of state.enemies) {
    addStatus(e.statuses, 'strength', loop);
    if (loop >= 2 && (e.kind === 'elite' || e.kind === 'boss')) {
      addStatus(e.statuses, 'artifact', Math.min(3, loop - 1));
      addStatus(e.statuses, 'metallicize', loop * 2);
    }
    if (loop >= 3 && e.kind === 'boss') {
      addStatus(e.statuses, 'ritual', 1);
    }
  }
  if (loop >= 2 && state.enemies.some((e) => e.kind === 'elite' || e.kind === 'boss')) {
    notes.push(`精英/首领人工制品 +${Math.min(3, loop - 1)}、铁血 +${loop * 2}`);
  }
  if (loop >= 3 && state.enemies.some((e) => e.kind === 'boss')) {
    notes.push('首领仪式 +1');
  }
  state.log.push(`♾ 无尽第 ${loop} 轮强化：${notes.join(' · ')}`);
}

/** 从 N10 通关存档快照克隆出全新的无尽模式局内状态 */
export function createEndlessRunFromClear(
  data: GameData,
  snap: ClearArchiveSnapshot,
  rng: Rng,
  sourceId?: string,
): RunState {
  const asc = Math.min(10, maxAscLevel(data));
  const mods = resolveAscension(data, asc);
  const seed = rng.int(1, 1e9);
  const maxHp = Math.max(1, Math.floor(snap.maxHp || data.balance.player.starting_hp));
  const clonedFlags: Record<string, any> = snap.flags ? JSON.parse(JSON.stringify(snap.flags)) : {};
  delete clonedFlags.restedLastNode;
  delete clonedFlags.lastBattleTookDamage;
  delete clonedFlags.teaDiscourtesy;
  delete clonedFlags.boneTea;
  delete clonedFlags.ancientGroup;
  delete clonedFlags.ancientGroupAct;
  clonedFlags.eliteBuffStrength = 0;

  return {
    classId: snap.classId,
    seed,
    act: 1,
    nodeIndex: 0,
    ascension: asc,
    endless: true,
    endlessLoop: 1,
    endlessSourceId: sourceId,
    mods,
    maps: [1, 2, 3].map((a) => genActMap(a, rng, mods)),
    nodeCol: -1,
    fromCol: -1,
    path: [],
    hp: maxHp,
    maxHp,
    gold: Math.max(0, Math.floor(snap.gold || 0)),
    deck: [...(snap.deck || [])],
    upgraded: [...(snap.upgraded || [])],
    lastUpgraded: [],
    lastRelic: null,
    pendingRareChoice: [],
    pendingCardRewards: [],
    pendingPacks: null,
    enchants: snap.enchants ? snap.enchants.map((e) => ({ ...e })) : [],
    relics: [...(snap.relics || [])],
    potions: [...(snap.potions || [])],
    potionSlots: Math.max(0, Math.floor(snap.potionSlots ?? 3)),
    potionDropChance: Number((data.balance.potions as { drop_chance_base?: number } | undefined)?.drop_chance_base ?? 40),
    unknownOdds: { battle: 10, shop: 3, treasure: 2 },
    rareOffset: -(((data.balance.card_rewards?.rare_offset as Record<string, unknown> | undefined)?.start_minus as number) ?? 5),
    phase: 'map',
    rewardChoices: [],
    currentType: null,
    eventId: null,
    shop: [],
    cardRemovalCost: Math.max(0, Math.floor(snap.cardRemovalCost ?? 75)),
    log: [`♾ 无尽启程（第 1 轮）：${snap.classId} · 生命 ${maxHp} · 卡组 ${(snap.deck || []).length} 张 · 遗物 ${(snap.relics || []).length} 件`],
    battlesWon: 0,
    elitesWon: 0,
    floorsCleared: 0,
    reviveUsed: false,
    pendingBattleStartDamage: 0,
    relicChoices: [],
    lastPotion: null,
    seenEvents: [],
    lastCardGained: null,
    cardAddedCount: 0,
    flags: clonedFlags,
    moneyPouchSpent: false,
    pendingChoice: null,
  };
}
