// 一次性：更新交接文档到 v49 最终状态（造牌批 + 第七/十节补充）
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const p = join(ROOT, '03_数据与原型', '交接文档.md');
let s = readFileSync(p, 'utf8');

// 第七节：补造牌批 3 条
const anchor = '26. **测试数（v43）**：`tests/` 共 **477 项**，其中 `relicFaithful.test.ts` 27 条覆盖 v35–v43 的新机制；测试**不要与部署并行跑**（曾出现 smoke 偶发失败，单独/重跑均通过）。';
const add = [
  '27. **★ v48 造牌批（special 牌）**：新牌放在 `source/cards.special.mjs`（12 张），id 前缀 `special_` → build-data 的 `classOf` 会判成 `special` 类，**不进任何奖励/商店/发现池**（cardPoolOf / discover / add_random_card 都按 class 过滤），只能由遗物直接加入牌组或手牌；它们单独输出到 `data/cards/special.json`。新加 special 牌时同步保留 build-data 的 `special` 桶。',
  '28. **新状态「无相」intangible（v48）**：定义在 `rules.mjs`，`decay: \'turn_end_clear\'`；减伤结算在 `damage.ts applyDamage`（对所有伤害来源生效）。新加「本回合受伤降低」类状态优先复用它。',
  '29. **新 op（v48）**：`upgrade_all_cards`（神化）/ `reclaim_discard`（涅奥之怒）/ `next_turn_draw`（放松）/ 条件 `card_id`（螺线飞镖·小刀）/ run 层 `grant_specific_potion`（石化蟾蜍/涅奥的牺牲）。**新增 op 必须同时补 build-data 的 describeOne case**，否则卡面显示「未实现描述」。',
].join('\n');
if (s.includes(anchor)) s = s.replace(anchor, anchor + '\n' + add);

// 第十节：更新阶段成果数字
s = s.replace(
  '- **忠实 246 / 279（88.2%）**，近似 33 件；v35–v47 共 13 个版本，累计 **132 件**从近似改为忠实（114 → 246）',
  '- **忠实 258 / 279（92.5%）**，近似 21 件；v35–v49 共 15 个版本，累计 **144 件**从近似改为忠实（114 → 258）',
);
s = s.replace('新增回归测试 `tests/relicFaithful.test.ts`（34 条），全量测试 484 项', '新增回归测试 `tests/relicFaithful.test.ts`（39 条），全量测试 501 项');
s = s.replace(
  '1. **14 件卡池缺 STS2 专有牌**（神化/探寻/先古牌/至亮之焰/吹哨/放松/许愿/小刀/冷光/龙涎香/石头药水…）—— 需要**新造约 12 张牌**，属产品级决策；做一次可再 +12~14 忠实',
  '1. ~~14 件卡池缺 STS2 专有牌~~ —— **v48 已完成**：新造 12 张 special 牌 + 2 瓶药水，其中 12 件遗物改忠实（寻龙尺的任务牌变身、异鸟宝宝的陪伴、吹哨的眩晕仍为近似）',
);
s = s.replace(
  '**结论**：在不新造卡牌、不引入颜色/任务牌体系的前提下，遗物忠实化已推进到可自动实现的边界（88%）。继续提升需要产品决策（造牌/新体系）。',
  '**结论**：造牌批完成后忠实度 92.5%。剩余 21 件均为「本作没有对应系统 / 语义差异 / 数值推测」类（附魔名称、颜色体系、任务牌变身、蜡制属性、瓦库接管等），再提升需要引入新系统，已逐条写明原因。',
);
writeFileSync(p, s, 'utf8');
console.log('doc final updated');
