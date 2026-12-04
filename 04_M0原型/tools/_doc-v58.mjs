// 一次性：交接文档更新到 v58
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const p = join(ROOT, '03_数据与原型', '交接文档.md');
let s = readFileSync(p, 'utf8');
const rep = (a, b, label) => {
  if (!s.includes(a)) { console.log(`⚠ 未命中: ${label}`); return; }
  s = s.split(a).join(b);
};

rep('当前版本：**v56**', '当前版本：**v58**', 'version');
rep('2026-10-23 13:2x（**v56 部署后**）', '2026-10-23 13:5x（**v58 部署后**）', 'date');
rep(
  '| 遗物 | **275 件** | 5 初始 + 270 STS2（含 5 件强化初始遗物）；**先古遗物 93 件按 9 池分类**（不进普通随机池）；普通池 182 件；**忠实 267 / 近似 8（97%）**；hidden 18 件（8 近似 + 10 件「？？？」假遗物，仅商人事件可买）；v55 删除 10 件跨职业/多人遗物、v56 删除忍术卷轴 |',
  '| 遗物 | **271 件** | 5 初始 + 266 STS2（含 5 件强化初始遗物）；**先古遗物 91 件按 9 池分类**（不进普通随机池）；普通池 180 件；**忠实 270 / 近似 1（99.6%）**（唯一近似：南瓜蜡烛，待做休息处添火）；hidden 10 件（全部是「？？？」假遗物，仅商人事件可买）；v55 删除 10 件跨职业遗物、v56 删忍术卷轴、v57 删异鸟宝宝/皮草大衣/黄金罗盘/螺线飞镖与小刀 |',
  'relic row',
);
rep('## 六、剩余待办（遗物忠实度 267 / 275，8 件近似）', '## 六、剩余待办（遗物忠实度 270 / 271，1 件近似）', 'section six');
rep('（遗物忠实度 267/275，8 件近似）', '（遗物忠实度 270/271，1 件近似）', 'migrate');
rep('应为 **505 项全过**、审计 0 问题、忠实 267', '应为 **504 项全过**、审计 0 问题、忠实 270', 'baseline');

rep(
  '（待提交）v56：删除忍术卷轴；新增战斗录制器（浏览器 console 自动抓取每场战斗细节 + 无限循环检测）与录制回放工具',
  '（待提交）v58：官方附魔「迅捷/华彩」接入（羽翼护符/亮片/华美发束 改忠实）；遗物大全与获得弹窗的描述兜底修复\n（v57 已提交：按选择题删除异鸟宝宝/皮草大衣/黄金罗盘/螺线飞镖与小刀；捕梦网改判忠实；遗物描述写入 data）\n（v56 已提交：删除忍术卷轴；战斗录制器与回放工具）',
  'commit log',
);

// 第七节追加
const anchor = '43. **录制回放工具（v56）**';
const idx = s.indexOf(anchor);
if (idx >= 0) {
  const rest = s.slice(idx);
  const endMatch = rest.match(/\n(?=\d+\. \*\*|## )/);
  const at = endMatch ? idx + endMatch.index : s.length;
  const add = [
    '',
    '44. **官方附魔「迅捷 / 华彩」（v58）**：`CardInstance.enchant` 扩展为 `sharp | nimble | swift | glam`；`effects.ts playCard` 里：swift = **第一次打出这张牌时抽 value 张**（`swiftUsed` 每场实例重置）；glam = **每场战斗可重放一次**（再 `runEffects` 一次，不重复扣费/消耗，`glamUsed`）。数据：羽翼护符 → 每次奖励随机 1 张「迅捷 1」；亮片 → 之后所有卡牌奖励附魔「华彩」（`run.flags.rewardEnchant`，`takeReward` 时写入 `run.enchants`）；华美发束 → 失去全部金币 + 第一次奖励附魔「华彩」（`flags.glamFirstReward`）。',
    '45. **遗物描述兜底修复（v58）**：`data/relics/relics.json` 现在也写兜底描述（原来只有 i18n 有，遗物大全/获得弹窗读的是 `r.zh_desc`，所以会出现「只有名字」）；`showRelicCompendium` 改用 `relicDesc(id)`。**新增遗物时确保 note 或 zh_desc 至少一个非空**，否则兜底会按 trigger+effects 生成。',
    '46. **v57 按用户选择题删除**：异鸟宝宝、皮草大衣、黄金罗盘、螺线飞镖、小刀（special_shiv）与异鸟扑击（special_byrd_swoop）；捕梦网保持「休息三选一」并改判忠实。剩余的「做机制」决定（南瓜蜡烛添火、中立牌 A/B 级逐张还原、事件触发战斗系统）列在交接文档与用户选择题答复里，按轮次推进。',
  ].join('\n');
  s = s.slice(0, at) + add + s.slice(at);
}

// 第十节
s = s.split('- **忠实 267 / 275（97%）**，近似 8 件；v35–v56 共 22 个版本；')
  .join('- **忠实 270 / 271（99.6%）**，近似 1 件；v35–v58 共 24 个版本；');

writeFileSync(p, s, 'utf8');
console.log('doc v58 updated');
