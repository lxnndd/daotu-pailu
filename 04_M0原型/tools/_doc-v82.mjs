// 一次性：交接文档更新到 v82（升天 STS2 官方 10 档 + 伤害顺序 + 修复）
import { readFileSync, writeFileSync } from 'node:fs';
const P = 'C:/Users/10709/Desktop/AI/卡牌对战游戏/03_数据与原型/交接文档.md';
let s = readFileSync(P, 'utf8');
const rep = (a, b, label) => {
  if (!s.includes(a)) { console.log(`⚠ 未命中: ${label}`); return; }
  s = s.split(a).join(b);
};
rep('当前版本：**v81**', '当前版本：**v82**', 'version');
rep('2026-10-24 03:2x（**v81 部署后**）', '2026-10-24 04:1x（**v82 部署后**）', 'date');
rep(
  '（待提交）v81：中立卡对照官方修正',
  '（待提交）v82：升天 N1–N10 按 STS2 官方 10 档重做；难度缩放改为「先乘基础伤害」（力量按真值加减，显示=结算）\n（v81 已提交：中立卡对照修正）',
  'commit log',
);
const anchor = '76. **中立卡对照官方（v81）**';
const idx = s.indexOf(anchor);
if (idx >= 0) {
  const rest = s.slice(idx);
  const endMatch = rest.match(/\n(?=\d+\. \*\*|## )/);
  const at = endMatch ? idx + endMatch.index : s.length;
  const add = [
    '',
    '79. **升天 N1–N10 按 STS2 官方重做（v82）**：数据源 `https://spire-codex.com/api/ascensions`（Beta 官方 10 档描述）。新表（累积式）：1 精英更常出现、2 治疗 -20%、3 金币 -25%、4 药水栏位 -1、5 开局诅咒、6 删牌费用 +50%、7 稀有/升级牌更少、8 所有敌人生命 +10%、9 所有敌人伤害 +10%、10 第三层结尾双 Boss。AscMods 新增字段（rest_heal_pct/gold_pct/potion_slots/shop_removal_pct/rare_card_pct/double_boss）并接入 run 层（restHeal/gainGold/cardRemovalCost/createRun/rollCardRewardChoices/pickEncounter）；`build-data` 的 AscMods 白名单同步。测试：`ascension.test.ts` 断言更新为官方表（第 5 档 = 诅咒、敌伤在 N9）。',
    '80. **难度缩放与力量结算（v82）**：`computeAttackDamage` 新增 `difficultyPct`（**先乘基础伤害**），`pctBonus` 仅用于狂战/魔化等「敌方额外百分比」。效果：`base_difficulty` 的敌人伤害 +35% 不再乘在力量之后 → 「力量 -9 让 11 点攻击归零」的问题消失（力量按真值加减，意图显示与实际结算完全一致）。平衡基线重标定：talisman 0.64→0.76、body 0.66→0.775（伤害顺序变化带来的自然漂移）。',
    '81. **修复（v82）**：稀有牌降级逻辑（升天 7）初版误插入 `finishBattle` 的额外奖励循环导致 `out is not defined` 崩溃，已移入 `rollCardRewardChoices` 正确位置。',
  ].join('\n');
  s = s.slice(0, at) + add + s.slice(at);
}
s = s.split('- **忠实 268 / 268（100%）**，近似 0 件；v35–v81 共 47 个版本；')
  .join('- **忠实 268 / 268（100%）**，近似 0 件；v35–v82 共 48 个版本；');
writeFileSync(P, s, 'utf8');
console.log('doc v82 updated');
