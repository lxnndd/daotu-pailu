// v90：测试台加「随从」分类 + 修复开始测试时 G.rng 为 null 的报错
import { readFileSync, writeFileSync } from 'node:fs';
const WEB = 'C:/Users/10709/Desktop/AI/卡牌对战游戏/04_M0原型/web/template.html';
let html = readFileSync(WEB, 'utf8');
let n = 0;
const rep = (a, b, label) => { if (!html.includes(a)) { console.log('未命中:', label || a.slice(0, 50)); return; } html = html.split(a).join(b); n++; };

// 1) 随从分类 tab
rep("    if (s.filter === 'status') return c.type === 'status' || c.type === 'curse';",
  "    if (s.filter === 'status') return c.type === 'status' || c.type === 'curse';\n    if (s.filter === 'minion') return c.class === 'minion';", 'inFilter minion');
rep("      ${tabBtn('neutral', '中立')}${tabBtn('special', '特殊')}${tabBtn('status', '状态诅咒')}${tabBtn('all', '全部')}",
  "      ${tabBtn('class', '本职业')}${tabBtn('neutral', '中立')}${tabBtn('minion', '随从')}${tabBtn('special', '特殊')}${tabBtn('status', '状态诅咒')}${tabBtn('all', '全部')}", 'tabs');
// 原 tabs 已含 class，避免重复：把首位多余的本职业去掉
html = html.replace("${tabBtn('class', '本职业')}${tabBtn('class', '本职业')}", "${tabBtn('class', '本职业')}");

// 2) startTestBattle 设置 G.rng（beginBattle 会用 G.rng.int）
rep("  G.run = run;\n  G.testMode = true;\n  hideOverlay();\n  beginBattle();",
  "  G.run = run;\n  // v90：beginBattle 内部用 G.rng，首页进入测试时必须先赋值（否则 Cannot read properties of null (reading 'int')）\n  G.rng = rng;\n  G.testMode = true;\n  hideOverlay();\n  beginBattle();", 'G.rng');

// 3) 也兜底：beginBattle 里若 G.rng 为空则新建
rep("function beginBattle() {\n  const run = G.run;",
  "function beginBattle() {\n  const run = G.run;\n  // v90：兜底 —— 没有 rng 时新建（测试台/异常路径）\n  if (!G.rng) G.rng = new Rng((Math.random() * 1e9) >>> 0);", 'beginBattle 兜底');
writeFileSync(WEB, html, 'utf8');
console.log('替换', n, '处');
