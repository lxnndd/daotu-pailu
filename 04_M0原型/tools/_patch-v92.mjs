// v92：按行号替换测试台 tabs 行（补「随从」分类）
import { readFileSync, writeFileSync } from 'node:fs';
const WEB = 'C:/Users/10709/Desktop/AI/卡牌对战游戏/04_M0原型/web/template.html';
const lines = readFileSync(WEB, 'utf8').split('\n');
const idx = lines.findIndex((l) => l.includes("tabBtn('neutral'"));
if (idx < 0) { console.log('未找到 tabs 行'); process.exit(1); }
lines[idx] = "      ${tabBtn('class', '本职业')}${tabBtn('neutral', '中立')}${tabBtn('minion', '随从')}${tabBtn('special', '特殊')}${tabBtn('status', '状态诅咒')}${tabBtn('all', '全部')}";
writeFileSync(WEB, lines.join('\n'), 'utf8');
console.log('已替换第', idx + 1, '行（tabs 含随从）');
