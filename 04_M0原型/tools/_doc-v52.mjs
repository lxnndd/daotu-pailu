// 一次性：交接文档记录「近似遗物屏蔽」开关（v52）
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const p = join(ROOT, '03_数据与原型', '交接文档.md');
let s = readFileSync(p, 'utf8');
const rep = (a, b) => { s = s.split(a).join(b); };

rep('v51 部署后', 'v52 部署后');
rep('当前版本：**v51**', '当前版本：**v52**');
rep('## 四、当前数据规模（v51）', '## 四、当前数据规模（v52）');
rep('中文提交信息**，版本号每次 +1（当前 v51）', '中文提交信息**，版本号每次 +1（当前 v52）');
rep('| 遗物 | **279 件** | 5 初始 + 274 STS2；**忠实 258 / 近似 21（92.5%）** |',
  '| 遗物 | **279 件** | 5 初始 + 274 STS2；**忠实 260 / 近似 19（93.2%）**；近似 19 件已临时屏蔽（hidden） |');

// 第七节追加第 33 条
const anchor = '32. **事件系统（v51）**';
const idx = s.indexOf(anchor);
if (idx >= 0) {
  // 找到该条结束（下一个编号行或空行+标题）
  const rest = s.slice(idx);
  const endMatch = rest.match(/\n(?=\d+\. \*\*|## )/);
  const insertAt = endMatch ? idx + endMatch.index : s.length;
  const add = '\n33. **近似遗物临时屏蔽（v52）**：`build-data.mjs` 输出 `data/relics/relics.json` 时给 note 不是「忠实」开头的遗物加 `hidden: true`；`run.ts` 的 `grantRandomRelic` / `rollRelicChoices` / 商店 `relicPool` / 商店补货 / `addRelic` 全部过滤 `hidden`。**取消屏蔽只改 build-data 里那一行**（`hidden: false` 或注释掉），再 build + 部署即可。当前屏蔽 19 件（羽翼护符/异鸟宝宝/捕梦网/石之剑/大～抱抱/寻龙尺/亮片/万花筒/巨大卷轴/涅奥骨骰/棱彩宝石/南瓜蜡烛/卷轴箱/海玻璃/华美发束/欧洛巴斯之触/玩具盒/低语耳环/恶魔玻璃）。';
  s = s.slice(0, insertAt) + add + s.slice(insertAt);
}

rep('（待提交）v51：STS2 事件集替换（50 个）+ 眩晕状态 / 切肉刀 / 龙涎香 / 遗物描述兜底',
  '（待提交）v52：把 19 件近似遗物从所有获取途径临时屏蔽（明天逐件核对）\n（v51 已提交：STS2 事件集替换 + 眩晕 / 切肉刀 / 龙涎香 / 描述兜底）');
writeFileSync(p, s, 'utf8');
console.log('doc v52 updated');
