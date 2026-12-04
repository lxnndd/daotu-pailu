// 修复交接文档第 90 条（v87 测试平台）的残缺文本
import { readFileSync, writeFileSync } from 'node:fs';
const P = 'C:/Users/10709/Desktop/AI/卡牌对战游戏/03_数据与原型/交接文档.md';
let s = readFileSync(P, 'utf8');
const lines = s.split('\n');
const idx = lines.findIndex((l) => l.startsWith('90. **测试平台（v87）**'));
if (idx < 0) { console.log('未找到第 90 条'); process.exit(0); }
lines[idx] = '90. **测试平台（v87）**：顶栏新增「测试台」按钮。面板可：选职业（决定卡池筛选）、按「本职业/中立/特殊/状态诅咒/全部」+ 搜索挑牌（＋/－ 调整数量，上限 60 张）、点选遗物（全部遗物含先古/隐藏，测试用）、「全部升级」开关；开始测试后对面是**木桩人**（test_dummy，9999 血、不会攻击，加在 source/entities.mjs）。战斗结束显示结果（胜负/回合/生命/牌堆）并可「返回测试台」继续调整。实现：template 的 showTestSetup / startTestBattle（用 createRun 构造伪 run + pendingEventBattle 复用 beginBattle 的敌人注入），onBattleEnd 开头加 G.testMode 分支。';
writeFileSync(P, lines.join('\n'), 'utf8');
console.log('已修复第 90 条');
