// v86f：删除水晶球事件 + 随机事件阈值放宽到 ≥3
import { readFileSync, writeFileSync } from 'node:fs';
const ROOT = 'C:/Users/10709/Desktop/AI/卡牌对战游戏';
const EV = ROOT + '/03_数据与原型/source/events.sts2.mjs';
const BD = ROOT + '/03_数据与原型/tools/build-data.mjs';

let ev = readFileSync(EV, 'utf8');
const re = /\r?\n  \{\r?\n    id: 'sts2_crystal_sphere',[\s\S]*?\r?\n  \},\r?\n/;
if (re.test(ev)) { ev = ev.replace(re, '\n'); writeFileSync(EV, ev, 'utf8'); console.log('删除事件：水晶球'); }
else console.log('未找到水晶球事件');

let bd = readFileSync(BD, 'utf8');
const m = bd.match(/check\(randomEvents\.length >= \d+,[^\n]*\n/);
if (m) {
  bd = bd.replace(m[0], m[0].replace(/>= \d+/, '>= 3'));
  writeFileSync(BD, bd, 'utf8');
  console.log('随机事件阈值 → 3');
  console.log('当前行:', m[0].trim().slice(0, 80));
} else console.log('未找到 randomEvents 阈值行');
