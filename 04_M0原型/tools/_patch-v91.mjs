// v91：按行插入随从 tab + beginBattle 的 rng 兜底
import { readFileSync, writeFileSync } from 'node:fs';
const WEB = 'C:/Users/10709/Desktop/AI/卡牌对战游戏/04_M0原型/web/template.html';
const lines = readFileSync(WEB, 'utf8').split('\n');
let done = 0;
for (let i = 0; i < lines.length; i++) {
  const l = lines[i];
  if (l.includes("tabBtn('neutral'") && !l.includes("tabBtn('minion'")) {
    lines[i] = l.replace("${tabBtn('special'", "${tabBtn('minion', '随从')}${tabBtn('special'");
    done++;
    console.log('已加随从 tab（行', i + 1, '）');
  }
  if (l.trim() === 'function beginBattle() {' && !lines[i + 1]?.includes('G.rng')) {
    lines.splice(i + 1, 0, '  // v91：兜底 —— 没有 rng 时新建（测试台/异常路径）', '  if (!G.rng) G.rng = new Rng((Math.random() * 1e9) >>> 0);');
    done++;
    console.log('已加 beginBattle rng 兜底（行', i + 1, '）');
    break;
  }
}
writeFileSync(WEB, lines.join('\n'), 'utf8');
console.log('完成', done, '处');
