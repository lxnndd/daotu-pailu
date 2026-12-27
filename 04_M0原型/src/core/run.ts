// 局内爬塔逻辑统一导出入口（拆分于 ./run/ 子模块，对外保持零改动兼容）

export type { NodeType, MapNode, RunMap } from './run/map.ts';
export {
  ASCENSION_CURSE_ID,
  maxAscLevel,
  ascLevelMods,
  resolveAscension,
  ascensionLevels,
  MAP_WIDTH,
  MAP_PATHS,
  ROOM_ROWS,
  TREASURE_ROW,
  REST_ROW,
  NODES_PER_ACT,
  genActMap,
  reachableCols,
  chooseNode,
  nextRowHasBoss,
} from './run/map.ts';

export type {
  RunPhase, ShopItem, RunOptions, EventDef, EventOption, RunState, ClearArchiveSnapshot,
} from './run/state.ts';
export {
  canRemoveCard,
  removableIndexes,
  deckCount,
  upgradedCount,
  canUpgradeCard,
  deckEntries,
  gainGold,
  cardDef,
  deckSummary,
} from './run/state.ts';

export {
  upgradeRandomCards,
  grantRandomRelic,
  rollRelicChoices,
  takeRelicChoice,
} from './run/relics.ts';

export {
  hasAbsoluteUniqueInDeck,
  cardPoolOf,
  rollCardPool,
  rollCardChoices,
  addCardToRunDeck,
  takeReward,
  rollRareChoice,
  takeRareChoice,
  rollCardRewardChoices,
  takeCardRewardPick,
  takePackChoice,
  pendingCardRewardCount,
  sacrificeReward,
  rerollReward,
  rollPotionRarity,
  rollPotionDef,
  addPotionById,
  grantPotion,
  resolvePotionReplace,
  usePotionOutOfCombat,
  discardPotion,
  restHeal,
  cardValueOf,
  restUpgrade,
  restRefuelCandle,
  restCook,
} from './run/rewards.ts';

export {
  eventsForAct,
  canAfford,
  applyEventOption,
  resolveEventBattle,
  applyRunEffects,
} from './run/events.ts';

export {
  buildShop,
  refreshShopPrices,
  buyFromShop,
  resolveEnchantChoice,
  resolveRemove,
  resolveDuplicate,
  resolveUpgrade,
} from './run/shop.ts';

export {
  ENDLESS_ACT_NAMES,
  effectiveRunMods,
  pickEndlessEncounter,
  applyEndlessEnemyAffixes,
  createEndlessRunFromClear,
} from './run/endless.ts';

export {
  createRun,
  peekNode,
  enterNode,
  advanceNode,
  pickEncounter,
  finishBattle,
} from './run/progression.ts';
