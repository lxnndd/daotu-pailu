// v86g：删除剩余 2 条近似（灵魂嫁接者·羽化 / 遗忘之墓·真相），并保证事件选项 2~3 个
import { readFileSync, writeFileSync } from 'node:fs';
const EV = 'C:/Users/10709/Desktop/AI/卡牌对战游戏/03_数据与原型/source/events.sts2.mjs';
let ev = readFileSync(EV, 'utf8');
const LEAVE = "      { id: 'leave', zh: '离开', en: 'Leave', effects: [], zh_result: '你没有多留，继续赶路。', en_result: 'You move on.' },";
const delOpt = (evId, optId) => {
  let changed = false;
  const start = ev.indexOf("id: '" + evId + "'");
  if (start < 0) { console.log('未找到事件', evId); return; }
  const next = ev.indexOf("id: 'sts2_", start + 5);
  const blockEnd = next > 0 ? next : ev.length;
  let block = ev.slice(start, blockEnd);
  const re = new RegExp("\\{ id: '" + optId + "',[^\\n]*\\},\\r?\\n?");
  if (re.test(block)) { block = block.replace(re, ''); changed = true; }
  // 选项数不足 2 → 补「离开」
  const optCount = (block.match(/\{ id: '/g) || []).length;
  if (optCount < 2) {
    block = block.replace(/    options: \[\r?\n/, '    options: [\n' + LEAVE + '\n');
    changed = true;
  }
  ev = ev.slice(0, start) + block + ev.slice(blockEnd);
  console.log('处理', evId, optId, changed ? '✓' : '(未改动)');
};
delOpt('sts2_soul_grafter', 'accept');
delOpt('sts2_forgotten_tomb', 'truth');
writeFileSync(EV, ev, 'utf8');
console.log('done');
