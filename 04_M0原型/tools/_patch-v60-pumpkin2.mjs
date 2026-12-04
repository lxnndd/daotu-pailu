// v60 续：template 用正则（兼容 CRLF）注入 + 遗物数据改判忠实
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const WEB = join(ROOT, '04_M0原型', 'web', 'template.html');
const REF = join(ROOT, '03_数据与原型', '参考');

let html = readFileSync(WEB, 'utf8');

// 1) beginBattle 注入
const a7 = /  G\.state\.potionCount = \(run\.potions \|\| \[\]\)\.length;\r?\n/;
if (!html.match(a7)) throw new Error('beginBattle anchor not found');
if (!html.includes('pumpkinExpired')) {
  html = html.replace(a7, (m) => m + '  if (rf.pumpkinExpired) G.state.__run = { ...(G.state.__run || {}), pumpkinExpired: true };\n');
  console.log('template：beginBattle 注入 pumpkinExpired');
} else console.log('template：已含 pumpkinExpired');

// 2) 休息面板添火按钮（正则兼容 CRLF）
const a8 = /  const leave = document\.getElementById\('ovLeave'\);\r?\n  if \(leave\) leave\.onclick = \(\) => afterNode\(\);\r?\n/;
if (!html.match(a8)) throw new Error('rest leave anchor not found');
if (!html.includes('ovRefuel')) {
  html = html.replace(a8, (m) => m + [
    '  // 南瓜蜡烛：添火按钮（熄灭时显示，休息处限一次）',
    "  const canRefuel = run.relics.includes('relic_pumpkin_candle') && !!(run.flags && run.flags.pumpkinExpired);",
    '  if (canRefuel) {',
    "    const row = document.querySelector('#ovBox .optRow');",
    '    if (row) {',
    "      const el = document.createElement('button');",
    "      el.className = 'optBtn';",
    "      el.id = 'ovRefuel';",
    "      el.innerHTML = '<b>添火</b><span>重新点燃南瓜蜡烛（5 场）</span>';",
    '      row.appendChild(el);',
    '    }',
    "    const refuel = document.getElementById('ovRefuel');",
    '    if (refuel) refuel.onclick = () => {',
    "      if (restRefuelCandle(G.run)) { flash('南瓜蜡烛重新点燃'); showRest(); }",
    '    };',
    '  }',
    '',
  ].join('\n'));
  console.log('template：休息面板已加「添火」按钮');
} else console.log('template：已含添火按钮');
writeFileSync(WEB, html, 'utf8');

// 3) 遗物数据
const rp = join(REF, 'STS2_遗物_映射.json');
const relics = JSON.parse(readFileSync(rp, 'utf8'));
const candle = relics.find((r) => r.id === 'relic_pumpkin_candle');
if (candle) {
  candle.note = '忠实：每回合 +1 能量，5 场战斗后熄灭，可在休息处添火重新点燃';
  candle.zh_desc = '每回合开始时获得 1 点能量；5 场战斗后熄灭，可以在休息处添火。';
  candle.hidden = false;
  console.log('遗物数据：南瓜蜡烛改判忠实');
}
writeFileSync(rp, JSON.stringify(relics, null, 2) + '\n', 'utf8');
