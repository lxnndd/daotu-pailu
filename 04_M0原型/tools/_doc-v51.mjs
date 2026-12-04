// 一次性：交接文档更新到 v51（造牌批 + 事件替换 + 眩晕/切肉刀/龙涎香 + 遗物描述兜底）
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const p = join(ROOT, '03_数据与原型', '交接文档.md');
let s = readFileSync(p, 'utf8');
const rep = (a, b) => { s = s.split(a).join(b); };

rep('v49 部署后', 'v51 部署后');
rep('当前版本：**v49**', '当前版本：**v51**');
rep('## 四、当前数据规模（v49）', '## 四、当前数据规模（v51）');
rep('| 状态（buff/debuff） | **93 个** | v48 新增「无相」（intangible） |', '| 状态（buff/debuff） | **94 个** | v48 新增「无相」（intangible）；v50 新增「眩晕」（stun） |');
rep('| 测试 | **501 项** | 全过 |', '| 测试 | **505 项** | 全过 |');
rep('中文提交信息**，版本号每次 +1（当前 v49）', '中文提交信息**，版本号每次 +1（当前 v51）');

// 数据规模表补「事件」一行（若尚无）
if (!s.includes('| 事件 |')) {
  rep('| 药水 | **20 种** |', '| 事件 | **50 个** | **v51 起整体替换为《杀戮尖塔 2》事件集**（密林/巢穴/荣耀三层，来源 Spire Codex） |\n| 药水 | **20 种** |');
}

// 第六节简介补一句
rep(
  '；v48 造牌批（12 张 special 牌 + 2 瓶药水）让 12 件遗物改忠实。',
  '；v48 造牌批（12 张 special 牌 + 2 瓶药水）让 12 件遗物改忠实；v50 按用户口径修正眩晕/切肉刀/龙涎香并给 58 件「只有名字」的遗物自动补描述；v51 把全部事件替换为 STS2 事件集（50 个）。',
);

// 第七节追加
const anchor = '29. **新 op（v48）**：`upgrade_all_cards`（神化）/ `reclaim_discard`（涅奥之怒）/ `next_turn_draw`（放松）/ 条件 `card_id`（螺线飞镖·小刀）/ run 层 `grant_specific_potion`（石化蟾蜍/涅奥的牺牲）。**新增 op 必须同时补 build-data 的 describeOne case**，否则卡面显示「未实现描述」。';
const add = [
  '30. **遗物描述兜底（v50）**：`build-data.mjs` 的 `relicDesc()` 会为 `zh_desc` 缺失或只有名字的遗物，按 `trigger + effects + condition + limit + extra_triggers` 自动生成中英文描述（58 件一次性补齐）。新增遗物只要写 effects 就会自动有描述；「只有名字」的回归由 `relicFaithful.test.ts` 的最后一条测试守护。',
  '31. **眩晕状态（v50）**：`rules.mjs` 的 `stun`（跳过下一次行动），结算在 `engine.enemyTurn`——敌人若有眩晕则跳过本次行动并 -1 层。吹哨（special_whistle）用它，不再用虚弱近似。',
  '32. **事件系统（v51）**：事件数据改为 `source/events.sts2.mjs`（50 个 STS2 事件），旧 `source/events.mjs` 不再参与构建。事件 op 白名单在 `build-data.mjs` 的 `EVENT_OPS`；新增事件 op 必须同时补：`EVENT_OPS`、`NON_NUMERIC_OPS`（若算长期收益）、`run.ts applyRunEffects` 的 case。当前约定：附魔→`upgrade_random_cards`、变化→`transform_cards`、战斗→`lose_hp + 奖励`（简化，文案已注明）。',
].join('\n');
if (s.includes(anchor)) s = s.replace(anchor, anchor + '\n' + add);

// 提交记录
rep(
  '（待提交）v49：造牌批收尾（吹哨映射修正）',
  '（待提交）v51：STS2 事件集替换（50 个）+ 眩晕状态 / 切肉刀 / 龙涎香 / 遗物描述兜底\n（v50 已部署：v50 用户口径修正）\n（v49 造牌批收尾：吹哨映射修正）',
);

// 第十节
rep(
  '**忠实 258 / 279（92.5%）**，近似 21 件；v35–v49 共 15 个版本，累计 **144 件**从近似改为忠实（114 → 258）',
  '**忠实 258 / 279（92.5%）**，近似 21 件；v35–v51 共 17 个版本，累计 **144 件**从近似改为忠实（114 → 258）；事件系统在 v51 整体替换为 50 个 STS2 事件',
);
rep('新增回归测试 `tests/relicFaithful.test.ts`（39 条），全量测试 501 项', '新增回归测试 `tests/relicFaithful.test.ts`（43 条），全量测试 505 项');
writeFileSync(p, s, 'utf8');
console.log('doc v51 updated');
