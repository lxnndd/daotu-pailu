// 修复交接文档第 95 条（反引号被 shell 解析导致文字丢失）
import { readFileSync, writeFileSync } from 'node:fs';
const p = 'C:/Users/10709/Desktop/AI/卡牌对战游戏/03_数据与原型/交接文档.md';
let s = readFileSync(p, 'utf8');
const bad = s.slice(s.indexOf('95. **v94'), s.length);
const good = '95. **v94 随从牌不可升级**：`04_M0原型/tools/_gen-minions.mjs` 不再输出 `upgrade: { atk, hp }`（78 张随从重生成）；`04_M0原型/src/core/run.ts` 的 `canUpgradeCard` 对 `def.type === \'minion\'` 直接返回 false；测试台「全部升级」过滤随从。随从说明文档改为 `03_数据与原型/参考/随从牌设定.txt`（78 行，仅「费用 名称 攻击/生命 —— 一行效果」，无标签）。强化牌（淬锋/固甲/灵犀/愈灵符/疾行符/双生符）是技能，仍可升级。\n';
if (bad.startsWith('95. ')) s = s.slice(0, s.indexOf('95. **v94')) + good;
writeFileSync(p, s, 'utf8');
console.log('fixed');
