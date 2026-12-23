// 战斗内核类型定义
// 约束：本目录（src/core）不得引用 DOM / React / Node 专有 API，
//      以便同一套逻辑既能驱动游戏界面，也能在 Node 里跑百万局自动模拟。

// ─────────── 数据定义（来自 data/*.json） ───────────
export type CardClass = 'sword' | 'talisman' | 'alchemy' | 'body' | 'demon' | 'neutral' | 'special';
/**
 * 牌类。`minion` 是炉石式的「随从牌」：从手牌打出、站场、有攻/血、可手动攻击、**可被敌人攻击**。
 * 与它相对的是「符」（rune）—— 不是牌，而是符修卡牌生成的场外实体：不可被攻击、若干回合后自然消散。
 * 见 `SummonDef.kind` 与 `SummonInstance.kind`。
 */
export type CardType = 'attack' | 'skill' | 'power' | 'minion' | 'status' | 'curse';
export type Rarity = 'basic' | 'common' | 'uncommon' | 'rare' | 'special';
export type TargetKind =
  | 'self' | 'target' | 'all_enemies' | 'random_enemy' | 'attacker' | 'none' | 'hand';

/** 效果原语：op 决定语义，其余字段为参数 */
export interface Effect {
  op: string;
  [key: string]: unknown;
}

export interface CardUpgrade {
  cost?: number | 'X';
  effects?: Effect[];
  keywords?: string[];
  /** 随从牌升级后可改攻/血（缺省 = 沿用基础值） */
  atk?: number;
  hp?: number;
}

export interface CardDef {
  id: string;
  name_key: string;
  desc_key: string;
  class: CardClass;
  type: CardType;
  rarity: Rarity;
  cost: number | 'X';
  target: TargetKind;
  effects: Effect[];
  /** 随从牌的站场数值（type === 'minion' 时必填） */
  atk?: number;
  hp?: number;
  /** 随从所属种族（mech / nature / human / undead / dragon / elemental / demon / demongod） */
  race?: string;
  keywords?: string[];
  tags?: string[];
  /** 超限：打出后下回合开始锁定等量能量（如机械「战争机器」） */
  overload?: number;
  unplayable?: boolean;
  flags?: Record<string, boolean | number>;
  upgrade?: CardUpgrade;
  art?: string;
}

export interface StatusDef {
  id: string;
  zh: string;
  en: string;
  is_debuff: boolean;
  /** intensity_permanent | intensity_then_expire | duration_only | counter */
  stacking: string;
  /** none | turn_end_decrement | turn_end_clear | turn_start_clear | on_hit_decrement */
  decay: string;
  modifier?: Record<string, unknown>;
  trigger?: { on: string; effects: Effect[] };
  power_template_zh?: string;
  power_template_en?: string;
}

/**
 * 场外单位定义。两种 `kind`：
 *  · `minion` 随从 —— 由随从牌从手牌打出，有攻/血，可手动攻击，**敌人可以攻击它**（嘲讽优先）。
 *  · `rune`   符   —— 由符修卡牌生成，**不可被攻击**，每回合提供增益或攻击，`decay` 回合后自然消散。
 */
export interface SummonDef {
  id: string;
  zh: string;
  en: string;
  kind: 'minion' | 'rune';
  hp: number;
  /** 随从的攻击力（rune 通常为 0） */
  atk?: number;
  /** 符的自然消散回合数（仅 kind === 'rune'） */
  decay?: number;
  keywords?: string[];
  /** 种族（机械/妖兽/灵体/魔物）——v190 起用于族内联动（如「场上的机械牌 +4/+4」） */
  race?: string;
  /** 抽到机械随从时自身成长（战争机器 +3/+3） */
  on_draw_mech?: { atk: number; hp: number };
  /** 智慧(N)：在场时手牌减免费用 */
  wisdom?: number;
  /** 攻击命中附带流血/毒素/点燃层数 */
  on_hit_bleed?: number;
  on_hit_poison?: number;
  on_hit_burn?: number;
  /** 每回合开始/结束自动结算效果 */
  on_turn_start?: Effect[];
  on_turn_end?: Effect[];
  /** 阵亡时触发的死歌效果 */
  deathrattle?: Effect[];
  /** 在场被动光环 */
  passives?: Record<string, number | boolean>;
  action: {
    type: 'attack' | 'guard' | 'buff' | 'charge' | 'energy' | 'random_buff' | 'block';
    damage?: number;
    target?: string;
    absorb_pct?: number;
    status?: string;
    stacks?: number;
    turns?: number;
    effects?: Effect[];
  };
  zh_desc: string;
  en_desc: string;
}

/**
 * 遗物「常驻被动」。STS2 里有大量遗物是「条条款款写在描述里、不是某个时机的触发」
 * （打击木偶 +3 伤害 / 添水不能获得药水 / 天鹅绒颈圈每回合最多 6 张牌 ……）。
 * 以前这些半句无法表达，只能退化成临时力量之类的近似。这里把它们收成显式字段：
 * 战斗层字段由 `startBattle` 合并进 `BattleState.relicPassives`，run 层字段在
 * run.ts 的金币/药水/商店/奖励入口处读取。
 */
export interface RelicPassives {
  // ── run 层（局外）──
  /** 金币获取倍率（圆顶礼帽 1.25） */
  gold_mul?: number;
  /** 不能再获得金币（灵体外质） */
  no_gold?: boolean;
  /** 不能再获得药水（添水） */
  no_potion?: boolean;
  /** 药水效果倍率（圣树皮 2） */
  potion_mul?: number;
  /** 商店折扣（会员卡 0.5 / 送货员 0.8） */
  shop_discount?: number;
  /** 购买后商店补货（送货员） */
  shop_restock?: boolean;
  /** 宝箱额外遗物数（宝箱类） */
  chest_extra_relic?: number;
  /** 卡牌奖励的候选全部已升级（熔岩灯 / 白银熔炉） */
  reward_upgrade?: boolean;
  /** 每次卡牌奖励额外多 N 张候选（白星 / 转经轮 / 玻璃眼） */
  reward_extra_cards?: number;
  /** 休息时额外回复的生命（皇家枕头 15 / 永恒羽毛按牌组） */
  rest_heal_bonus?: number;
  // ── 战斗层 ──
  /** 每回合最多打出 N 张牌（天鹅绒颈圈 6） */
  max_cards_per_turn?: number;
  /** 回合开始后不能再抽牌（小提琴） */
  no_draw_mid_turn?: boolean;
  /** 能力牌耗能 +N（带刺手甲 1） */
  power_cost_plus?: number;
  /** 混乱：每张抽到的牌费用随机（异蛇之眼） */
  confused?: boolean;
  /** 能量跨回合保留（冰淇淋） */
  energy_retain?: boolean;
  /** 回合结束保留最多 N 点格挡（坚固钳子 10 / 钻石头冠 20） */
  block_retain?: number;
  /** 第一回合被接管（跳过）—— 低语耳环 */
  first_turn_skip?: boolean;
  /** 攻击牌额外造成 N 点伤害（打击木偶/微型大炮） */
  attack_flat?: number;
  /** 已升级的攻击牌额外造成 N 点伤害（微型大炮） */
  attack_flat_upgraded?: number;
  /** 名称含「打击」的牌额外造成 N 点伤害（打击木偶，用 tag:strike 判定） */
  strike_flat?: number;
  /** 单次伤害低于 N 时提升到 N（发条靴 5） */
  boot_min?: number;
  /** 第 10 张攻击牌造成双倍伤害（钢笔尖） */
  pen_nib?: boolean;
  /** X 费牌的效果数值 +N（化学物 X 2） */
  x_cost_bonus?: number;
  /** 每次施加中毒时层数 +N（异蛇头骨 1） */
  envenom_bonus?: number;
  /** 每场战斗第一次通过卡牌获得格挡时数值翻倍（臂甲） */
  first_block_double?: boolean;
  /** 单回合内失去的生命值不超过 N（律动残余）—— 每次超出部分抵消 */
  hp_loss_cap_turn?: number;
}

/** 遗物的额外触发时机：一件遗物可以同时有多个「什么时候发生什么」 */
export interface RelicExtraTrigger {
  trigger: string;
  effects: Effect[];
  condition?: Record<string, unknown>;
  limit?: { per_turn?: boolean; once_per_combat?: boolean };
}

export interface RelicDef {
  id: string;
  zh: string;
  en: string;
  rarity: string;
  /** v76：官方品质（common/uncommon/rare/shop/event/starter/ancient/special） */
  rarity_key?: string;
  /** v76：获取池（shared=普通随机池 6:3:1 / shop / event / starter / ancient / special） */
  pool?: string;
  trigger: string;
  effects: Effect[];
  condition?: Record<string, unknown>;
  limit?: Record<string, unknown>;
  count?: Record<string, unknown>;
  /** 额外的触发时机（一件遗物可有多条） */
  extra_triggers?: RelicExtraTrigger[];
  /** 常驻被动（不依赖触发时机） */
  passives?: RelicPassives;
  zh_desc: string;
  en_desc: string;
  /** 暂未开放：note 以「近似」开头的遗物会被 build-data 标记 hidden，
   *  所有获取途径（奖励/商店/事件/宝箱）都过滤掉，等逐件核对后放开 */
  hidden?: boolean;
  /** 先古归属（v54）：先古遗物不进普通随机池，只能由对应层的「先古遗物三选一」获得 */
  ancient_group?: string;
  ancient_act?: number;
  /** 额外的药水栏（青囊丹炉 +1 / 青囊丹炉·灼心 +2） */
  extra_potion_slots?: number;
  /** 整局只触发一次（旺购神秘券） */
  once_per_run?: boolean;
}

export interface PotionDef {
  id: string;
  zh: string;
  en: string;
  rarity: 'common' | 'uncommon' | 'rare';
  /** 使用时是否需要选目标（决定 UI 交互） */
  target: 'none' | 'single_enemy' | 'all_enemies';
  effects: Effect[];
  /** 允许在非战斗节点使用（见 rules.balance.potions.usable_out_of_combat） */
  out_of_combat?: boolean;
}

export interface EnemyMoveDef {
  id: string;
  zh: string;
  en: string;
  intent: 'attack' | 'defend' | 'buff' | 'debuff' | 'unknown';
  damage?: number;
  times?: number;
  block?: number;
  effects?: Effect[];
}

export interface WeightedMove {
  move: string;
  w: number;
}

export interface EnemyReactiveRule {
  if: { type: string; value?: number; status?: string };
  move: string;
  cooldown?: number;
}

export interface EnemyBehavior {
  type: 'loop' | 'weighted' | 'conditional';
  /** 开场固定招式（按序各打一次，之后进入 seq / transitions / phases） */
  opener?: string[];
  seq?: string[];
  initial?: WeightedMove[];
  transitions?: Record<string, WeightedMove[]>;
  /** 兼容旧字段 */
  weights?: Record<string, Record<string, number>>;
  start?: string;
  /** 权重随机防连发上限（1 = STS2 CannotRepeat；2 = 最多连用 2 次） */
  max_consecutive?: number;
  /** 单场战斗某招最多使用次数（如分裂/呼喝限制 1 次） */
  max_uses?: Record<string, number>;
  phases?: { hp_above_pct: number; seq: string[] }[];
  reactive?: EnemyReactiveRule[];
}

export interface EnemyDef {
  id: string;
  zh: string;
  en: string;
  kind: 'normal' | 'elite' | 'boss';
  hp: [number, number];
  behavior: EnemyBehavior;
  moves: EnemyMoveDef[];
  zh_tip?: string;
  /** 开场自带的状态（用于"每回合累积强化"这类时间压力机制，惩罚拖时间的打法） */
  start_statuses?: { status: string; stacks: number }[];
}

// ─────────── 运行时状态 ───────────
let uidCounter = 0;
export const nextUid = (): number => ++uidCounter;

export interface CardInstance {
  uid: number;
  defId: string;
  upgraded: boolean;
  /** 本回合费用被改写（如被状态改为 0）；null 表示使用 def 的费用 */
  costOverride: number | null;
  /** STS2 附魔（Enchant）：sharp=攻击牌额外伤害 / nimble=格挡牌额外格挡
   *  v58 新增：swift=第一次打出这张牌时抽 value 张牌 / glam=每场战斗可重放一次 */
  enchant?: { type: 'sharp' | 'nimble' | 'swift' | 'glam' | 'replay' | 'slither' | 'perfect_fit' | 'vigorous' | 'steady'; value: number };
  /** 迅捷：本场战斗是否已经触发过（每场新实例自动重置） */
  swiftUsed?: boolean;
  /** 华彩：本场战斗是否已经重放过 */
  glamUsed?: boolean;
  /** 本副本临时带「虚无」（音乐盒：本回合加入的复制品在回合末消耗） */
  ethereal?: boolean;
  /** 本回合免费（干瘪之手）：回合开始时清除该标记并恢复费用 */
  freeThisTurn?: boolean;
  /** 本回合被「开悟」类效果降到的费用（回合开始清空）；null=无 */
  turnCost?: number | null;
  /** 本副本带「保留」：回合结束时不弃掉（选择悖论等） */
  retain?: boolean;
  /** 本副本带「消耗」：鉴宝发现的卡牌打出后自动消耗 */
  exhaust?: boolean;
  /** 魔神保留降费：在手牌中每保留 1 回合费用 -1（最低 6 费） */
  retainCostDiscount?: number;
  /** 养剑流保留成长：手牌每保留 1 回合伤害/格挡永久加成 */
  retainDamageBonus?: number;
  retainBlockBonus?: number;
}

export interface Combatant {
  id: string;
  nameKey: string;
  hp: number;
  maxHp: number;
  block: number;
  statuses: Map<string, number>;
}

export interface EnemyInstance extends Combatant {
  defId: string;
  kind: 'normal' | 'elite' | 'boss';
  /** 下一回合将使用的招式 id（意图） */
  nextMoveId: string | null;
  seqIndex: number;
  /** 开场固定招式执行进度 */
  openerIndex?: number;
  /** conditional 阶段索引，跨阶段切换时重置 seqIndex */
  lastPhaseIdx?: number;
  /** 连续使用同一招式的次数（供 max_consecutive 判定） */
  consecutiveCount?: number;
  /** 单场战斗各招式已使用次数（供 max_uses 判定） */
  moveUseCounts?: Record<string, number>;
  /** 各 reactive 规则的剩余冷却回合 */
  reactiveCooldowns?: Record<number, number>;
  /**
   * 由谁召唤出来的（召唤者的实例 id，见 `summon_enemy`）。
   * 对齐《杀戮尖塔》：Boss 倒下时，它召唤的随从一起倒下。
   */
  summonedBy?: string;
}

/** 场上的随从 / 符（`state.summons` 同时承载两者，靠 `kind` 区分） */
export interface SummonInstance {
  uid: number;
  defId: string;
  kind: 'minion' | 'rune';
  hp: number;
  maxHp: number;
  /** 攻击力（符为 0） */
  atk: number;
  /** 本回合是否还能攻击（随从手动攻击用；符不使用） */
  canAttack: boolean;
  hasAttacked: boolean;
  statuses: Map<string, number>;
  chargeTurns: number | null;
  /** 符的自然消散倒计时（仅 rune） */
  decayTurns: number | null;
  /** 不可被敌人选中（符恒为 true） */
  untargetable: boolean;
  /** 上场时的基础攻击力（强化牌加攻后，用于界面上区分底色加成） */
  baseAtk?: number;
  /** 种族（从 SummonDef 复制，族内联动用） */
  race?: string;
  /** 复活已用（reborn 关键词，每场每个单位一次） */
  rebornUsed?: boolean;
  /** 金身已用（divine_shield 关键词，抵消一次伤害） */
  shieldUsed?: boolean;
  /** 遁形剩余免疫次数（默认 2 次常规物理攻击） */
  evadeCharges?: number;
  /** 运行时动态赋予的关键词（例如种族羁绊 / 战吼赋予突击或金身） */
  grantedKeywords?: string[];
}

export type Phase =
  | 'battle_start'
  | 'player_turn_start'
  | 'player_action'
  | 'player_turn_end'
  | 'summon_phase'
  | 'enemy_turn'
  | 'end_of_round'
  | 'victory'
  | 'defeat';

/**
 * 难度阶梯的实际修正值（**累积**后的结果，由 core/run.ts 的 resolveAscension 求和得出）。
 * 除 `boss_heal`、`start_curse` 外都是「加算比例」：生命/伤害按 `1 + x` 缩放。
 * `boss_heal` 是「击败 Boss 后回复已损失生命的比例」的**增量**，0 表示全额回复。
 */
export interface AscMods {
  elite_freq: number;
  enemy_dmg: number;
  elite_dmg: number;
  boss_dmg: number;
  boss_heal: number;
  start_hp_pct: number;
  /** v82：升天新修正（STS2 官方 10 档） */
  rest_heal_pct?: number;
  gold_pct?: number;
  potion_slots?: number;
  shop_removal_pct?: number;
  rare_card_pct?: number;
  double_boss?: number;
  enemy_hp: number;
  elite_hp: number;
  boss_hp: number;
  start_curse: number;
}

/** 无任何修正（= 未启用难度阶梯时的基准，也用于让测试与旧存档安全缺省） */
export const NO_ASC_MODS: AscMods = {
  elite_freq: 0, enemy_dmg: 0, elite_dmg: 0, boss_dmg: 0, boss_heal: 0,
  start_hp_pct: 0, enemy_hp: 0, elite_hp: 0, boss_hp: 0, start_curse: 0,
  rest_heal_pct: 0, gold_pct: 0, potion_slots: 0, shop_removal_pct: 0, rare_card_pct: 0, double_boss: 0,
};

export interface BattleState {
  seed: number;
  /** 本场职业（飞溅「其他职业」过滤等需要） */
  classId?: string;
  turn: number;
  phase: Phase;
  player: Combatant;
  enemies: EnemyInstance[];
  summons: SummonInstance[];
  energy: number;
  /** 本回合的法力上限（每个回合开始按下面的曲线重算） */
  energyMax: number;
  /**
   * 炉石式法力曲线：第 1 回合 `energyStart` 点，每回合 +`energyGrowth`，上限 `energyCap`。
   * 例：3 / 1 / 10 → 3,4,5,…,10,10,…
   * （字段名沿用 energy 是为了不牵动 240 张卡与几十处状态引用；界面上叫「法力」。）
   */
  energyStart: number;
  energyGrowth: number;
  energyCap: number;
  drawPerTurn: number;
  handLimit: number;
  /** 随从站场上限 */
  summonLimit: number;
  /** 符的站场上限（符修专属） */
  runeLimit: number;
  hand: CardInstance[];
  drawPile: CardInstance[];
  discardPile: CardInstance[];
  exhaustPile: CardInstance[];
  relics: string[];
  /** 本回合统计（供条件判断） */
  cardsPlayedThisTurn: number;
  attacksPlayedThisTurn: number;
  skillsPlayedThisTurn: number;
  /** 本回合打出的能力牌数（彩虹戒指：每回合首次各类型牌） */
  powersPlayedThisTurn?: number;
  gainedBlockThisTurn: number;
  /** 上回合失去的生命（剑修「逆鳞」的打出条件） */
  lostHpLastTurn: number;
  /** 本回合累计失去的生命（回合开始时结算到 lostHpLastTurn） */
  lostHpThisTurn: number;
  /** 本回合阵亡、等待结算亡语的随从（defId 列表，由 damage.ts 收集、effects.ts 统一结算） */
  pendingDeathrattles: string[];
  /** 冰淇淋：上回合结束时未用掉的能量（下回合继承） */
  carryEnergy: number;
  /** 延迟伤害（STS2 爆弹/滚石）：turns 回合后对全体造成 amount 伤害 */
  delayed: { turns: number; amount: number }[];
  /** 战斗内可用的金币（v41：黄金印「花 5 金币获得 1 能量」；由 run 层注入，战斗结束回写） */
  gold?: number;
  /** 战斗构建时玩家持有的药水数量（腰带扣：没有药水时 +2 敏捷） */
  potionCount?: number;
  /** 战斗中持有的药水 ID 列表（用于瓶中仙致死自动复活） */
  potions?: string[];
  /** 战斗中自动消耗的药水（如瓶中仙），战后同步回 run.potions */
  potionsAutoUsed?: string[];
  /** 本回合通过「无尽丹」等获得的能量（上限 2） */
  exhaustEnergyThisTurn?: number;
  /** 自动化（Automation）：本局已抽牌数计数（每 10 张 +1 能量） */
  automationDrawCount?: number;
  /** 待派发的「玩家失去生命」次数（血溅等 owner_loses_hp 状态）：applyDamage 里攒，
   *  由 engine 在敌人行动/回合结束等安全时机 flush，避免 damage↔effects 循环依赖 */
  pendingHpLossTriggers?: number;
  /** 敌人实际掉痛次数（id 列表）—— 用于派发 owner_hurt（血怒等） */
  pendingEnemyHurt?: string[];
  /** 玩家受到攻击的次数（与是否掉血无关）：荆棘 / 反震等「受到攻击时」效果用 */
  pendingAttackTriggers?: number;
  /** 最近一次攻击玩家的敌人（供 owner_attacked 触发解析 attacker） */
  pendingAttacker?: Combatant | null;
  /** STS2 状态牌「心灵腐化」：本回合少抽 N 张 */
  statusDrawPenalty: number;
  /** STS2 状态牌「懒惰」：本回合最多出 N 张牌（0 = 不限） */
  cardPlayLimit: number;
  /** 本场统计 */
  killsThisCombat: number;
  /** 本场累计出牌数（供 count_trigger 类遗物使用，每场战斗重置） */
  cardsPlayedThisCombat: number;
  attacksPlayedThisCombat: number;
  skillsPlayedThisCombat: number;
  /** 本场累计消耗的牌数（金纸 Joss Paper：每消耗 5 张抽 1 张） */
  cardsExhaustedThisCombat?: number;
  /** 最近一张打出的牌实际耗能（骇人头盔：耗能 ≥2 的牌给 4 格挡） */
  lastPlayedCost?: number;
  /** 最近一张打出的牌 id（历史课：复制上回合最后打出的牌） */
  lastPlayedCardId?: string | null;
  /** 最近一张被消耗的牌 id（燃烧木棍：复制消耗的技能牌） */
  lastExhaustedCardId?: string | null;
  /** 下回合开始时获得的格挡（自成型黏土：失血后下回合格挡） */
  nextTurnBlock?: number;
  /** 战斗内获得的药水（炼制药水）：战斗结束回写 run.potions */
  potionsGranted?: string[];
  /** 下一回合开始时回到手牌（无休手斧/流星锤；存完整实例以保留升级与附魔） */
  returnToHandNextTurn?: (CardInstance | string)[];
  /** 怀旧：本回合是否已经触发过 */
  nostalgiaUsedThisTurn?: boolean;
  /** 下回合额外抽牌（放松 Relax） */
  nextTurnDrawBonus?: number;
  /** 下回合额外能量（放松 Relax） */
  nextTurnEnergyBonus?: number;
  /** 待结算的「额外回合」（龙涎香：本回合结束后再来一个玩家回合） */
  pendingExtraTurn?: boolean;
  /** 佩尔的士兵：格挡翻倍是否就绪 / 休眠剩余回合 */
  legionReady?: boolean;
  legionSleep?: number;
  /** 本场已打出过的机械蹦蹦兔张数（之后每张蹦蹦兔获得 +2/+2） */
  mechBunniesPlayed?: number;
  /** 开场卡组统计的种族数量（用于 2/3/5 档种族羁绊结算） */
  raceCounts?: Record<string, number>;
  /** 亡灵 3 张羁绊：每场首个阵亡亡灵自动复活一次 */
  undeadRebornUsed?: boolean;
  /** 人类英雄 5 张羁绊：每回合首次触发标志 */
  humanSynergyUsedTurn?: boolean;
  /** 元素 3 张羁绊：每回合首张技能/能力牌减费是否已用 */
  elementalDiscountUsedTurn?: boolean;
  /** 上回合打出的牌数（怀表：本回合开始检查「上回合 ≤3 张」） */
  /** 超限：下回合开始要锁定的能量（战争机器） */
  overloadNextTurn?: number;
  lastTurnCardsPlayed?: number;
  /** 上回合打出的攻击牌数（孙子兵法：上回合未出攻击才在下一回合 +1 能量） */
  lastTurnAttacksPlayed?: number;
  /** 上回合结束时剩余的能量（佩尔之泪：有未花费能量才在下一回合 +2） */
  lastTurnEnergyLeft?: number;
  /** 遗物计数器：key = 遗物 id，value = 上次触发时的累计数 */
  relicCounters: Map<string, number>;
  /** 本场生效的遗物常驻被动（由 startBattle 从遗物表合并；缺省 = 无） */
  relicPassives?: RelicPassives;
  /** 本回合已触发过的「每回合 N 次」遗物 */
  relicUsedThisTurn: Set<string>;
  /** 本场是否已触发过复活类遗物 */
  reviveUsed: boolean;
  /** 本场是否允许复活（由 run 层传入，实现「每局 1 次」） */
  reviveAllowed: boolean;
  /**
   * 待玩家从手牌中选择的牌数（null = 无待办）。
   * 打出「抽 2 弃 1」「消耗 1 张手牌」这类牌时置位，界面据此进入选牌模式；
   * 两个计数都清零前不能再出牌、也不能结束回合。
   * v45：`anyDiscard` = 「弃任意张，弃几张抽几张」（赌博筹码），`drawAfter` 为已弃张数。
   */
  pendingPick: { discard: number; exhaust: number; anyDiscard?: number; drawAfter?: number; returnTop?: number } | null;
  /**
   * 待玩家从「候选牌」里选 1 张加入手牌（v41：工具箱 / 选择悖论）。
   * 与 pendingPick 不同，它不是从手牌里挑，而是从面板里挑 —— 选完之前不能出牌/结束回合。
   */
  pendingCardChoose?: { choices: string[]; free?: boolean; freeTurn?: boolean; retain?: boolean; upgraded?: boolean; exhaustOnPlay?: boolean; fromDrawPile?: boolean } | null;
  /** 结算队列深度保护 */
  effectDepth: number;
  /** 难度阶梯修正（敌人伤害与生命都读这里；缺省视为无修正） */
  mods: AscMods;
  log: string[];
}

/** 执行一次效果后返回的结果 */
export interface EffectResult {
  ok: boolean;
  error?: string;
}

/** 数据包（由 data.ts 加载） */
export interface GameData {
  cards: Map<string, CardDef>;
  statuses: Map<string, StatusDef>;
  summons: Map<string, SummonDef>;
  relics: Map<string, RelicDef>;
  potions: Map<string, PotionDef>;
  enemies: Map<string, EnemyDef>;
  keywords: Map<string, KeywordDef>;
  balance: Record<string, any>;
  i18n: Record<string, string>;
  /** 各层战斗编队（key = 层号 1/2/3） */
  encounters: Map<number, ActEncounters>;
  /** 事件（结构见 core/run.ts 的 EventDef） */
  events: unknown[];
  /** 遗物图标（id → data URI），可选；缺失时前端回退文字 */
  relicIcons?: Record<string, string>;
  /** 药水图标（v175）：本地药水 id → data:image/webp;base64 内联图 */
  potionIcons?: Record<string, string>;
  minionIcons?: Record<string, string>;
}

/** 单条战斗编队 */
export interface EncounterDef {
  id: string;
  enemies: string[];
  threat: number;
}

/** 一层的编队集合 */
export interface ActEncounters {
  easy_pool: EncounterDef[];
  hard_pool: EncounterDef[];
  elites: EncounterDef[];
  boss: EncounterDef;
}

export interface KeywordDef {
  id: string;
  zh: string;
  en: string;
  zh_desc: string;
  en_desc: string;
}
