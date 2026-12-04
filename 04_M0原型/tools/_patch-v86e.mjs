// v86e：C 组删除 + 卡牌奖励四选一（固定 1 张随从）+ build-data 校验修正
import { readFileSync, writeFileSync } from 'node:fs';
const ROOT = 'C:/Users/10709/Desktop/AI/卡牌对战游戏';
const EV = ROOT + '/03_数据与原型/source/events.sts2.mjs';
const BD = ROOT + '/03_数据与原型/tools/build-data.mjs';
const RUN = ROOT + '/04_M0原型/src/core/run.ts';
const RULES = ROOT + '/03_数据与原型/source/rules.mjs';
const SPEC = ROOT + '/03_数据与原型/source/cards.special.mjs';

// 1) build-data：EVENT_OPS 白名单 + 阈值
let bd = readFileSync(BD, 'utf8');
const opsAnchor = "const EVENT_OPS = new Set([";
const idx = bd.indexOf(opsAnchor);
if (idx >= 0 && !bd.includes("'enchant_choose'")) {
  const close = bd.indexOf(']);', idx);
  bd = bd.slice(0, close) + "  'enchant_choose', 'transform_to_card', 'grant_specific_relic',\n" + bd.slice(close);
  console.log('build-data：EVENT_OPS 补充');
}
bd = bd.replace('check(curseEvents.length >= 8,', 'check(curseEvents.length >= 6,');
bd = bd.replace('check(randomEvents.length >= 5,', 'check(randomEvents.length >= 4,');
writeFileSync(BD, bd, 'utf8');
console.log('build-data：阈值放宽（诅咒 ≥6、随机 ≥4）');

// 2) 事件：删除玩偶室 + 删 C 组选项 + 补「离开」
let ev = readFileSync(EV, 'utf8');
const dollRe = /\r?\n  \{\r?\n    id: 'sts2_doll_room',[\s\S]*?\r?\n  \},\r?\n/;
if (dollRe.test(ev)) { ev = ev.replace(dollRe, '\n'); console.log('删除事件：玩偶室'); }
const patchOpt = (evId, optId, newLine) => {
  const start = ev.indexOf("id: '" + evId + "'");
  if (start < 0) { console.log('未找到事件', evId); return; }
  const next = ev.indexOf("id: 'sts2_", start + 5);
  const blockEnd = next > 0 ? next : ev.length;
  const block = ev.slice(start, blockEnd);
  const re = new RegExp("\\{ id: '" + optId + "',[^\\n]*\\},");
  if (!re.test(block)) { console.log('未找到选项', evId, optId); return; }
  ev = ev.slice(0, start) + block.replace(re, newLine) + ev.slice(blockEnd);
  console.log('修改选项', evId, optId);
};
const leaveLine = "      { id: 'leave', zh: '离开', en: 'Leave', effects: [], zh_result: '你没有多留，继续赶路。', en_result: 'You move on.' },";
// 木雕：删除鸟（C 组）
const woodStart = ev.indexOf("id: 'sts2_wood_carvings'");
if (woodStart > 0) {
  const next = ev.indexOf("id: 'sts2_", woodStart + 5);
  const blockEnd = next > 0 ? next : ev.length;
  let block = ev.slice(woodStart, blockEnd);
  block = block.replace(/\{ id: 'bird',[^\n]*\},\r?\n/, '');
  // 加「离开」选项
  block = block.replace(/(\{ id: 'snake',[^\n]*\},\r?\n)/, '$1' + leaveLine + '\n');
  ev = ev.slice(0, woodStart) + block + ev.slice(blockEnd);
  console.log('木雕：删除鸟选项 + 离开');
}
// 药水快递员：删 take（C 组）+ 离开
const pcStart = ev.indexOf("id: 'sts2_potion_courier'");
if (pcStart > 0) {
  const next = ev.indexOf("id: 'sts2_", pcStart + 5);
  const blockEnd = next > 0 ? next : ev.length;
  let block = ev.slice(pcStart, blockEnd);
  block = block.replace(/\{ id: 'take',[^\n]*\},\r?\n/, '');
  block = block.replace(/(\{ id: 'loot',[^\n]*\},\r?\n)/, '$1' + leaveLine + '\n');
  ev = ev.slice(0, pcStart) + block + ev.slice(blockEnd);
  console.log('药水快递员：删 take + 离开');
}
// 圆桌：删 tea（C 组）+ 离开
const rtStart = ev.indexOf("id: 'sts2_round_table'");
if (rtStart > 0) {
  const next = ev.indexOf("id: 'sts2_", rtStart + 5);
  const blockEnd = next > 0 ? next : ev.length;
  let block = ev.slice(rtStart, blockEnd);
  block = block.replace(/\{ id: 'tea',[^\n]*\},\r?\n/, '');
  block = block.replace(/(\{ id: 'fight',[^\n]*\},\r?\n)/, '$1' + leaveLine + '\n');
  ev = ev.slice(0, rtStart) + block + ev.slice(blockEnd);
  console.log('圆桌：删 tea + 离开');
}
// 传说是真的：删 take（C 组）+ 离开
const lgStart = ev.indexOf("id: 'sts2_legends_were_true'");
if (lgStart > 0) {
  const next = ev.indexOf("id: 'sts2_", lgStart + 5);
  const blockEnd = next > 0 ? next : ev.length;
  let block = ev.slice(lgStart, blockEnd);
  block = block.replace(/\{ id: 'take',[^\n]*\},\r?\n/, '');
  block = block.replace(/(\{ id: 'search',[^\n]*\},\r?\n)/, '$1' + leaveLine + '\n');
  ev = ev.slice(0, lgStart) + block + ev.slice(blockEnd);
  console.log('传说是真的：删 take + 离开');
}
// 水晶球：加离开（两个占卜选项已删）
const csStart = ev.indexOf("id: 'sts2_crystal_sphere'");
if (csStart > 0) {
  const next = ev.indexOf("id: 'sts2_", csStart + 5);
  const blockEnd = next > 0 ? next : ev.length;
  let block = ev.slice(csStart, blockEnd);
  if (!block.includes("id: 'leave'")) {
    block = block.replace('    options: [\n', '    options: [\n' + leaveLine + '\n');
    ev = ev.slice(0, csStart) + block + ev.slice(blockEnd);
    console.log('水晶球：加离开');
  }
}
// 打造时间：加离开（只剩 decline）
const ctStart = ev.indexOf("id: 'sts2_crafting_time'");
if (ctStart > 0) {
  const next = ev.indexOf("id: 'sts2_", ctStart + 5);
  const blockEnd = next > 0 ? next : ev.length;
  let block = ev.slice(ctStart, blockEnd);
  if (!block.includes("id: 'leave'")) {
    block = block.replace(/(\{ id: 'decline',[^\n]*\},\r?\n)/, '$1' + leaveLine + '\n');
    ev = ev.slice(0, ctStart) + block + ev.slice(blockEnd);
    console.log('打造时间：加离开');
  }
}
writeFileSync(EV, ev, 'utf8');

// 3) 删除 special_peck（C 组删除后不再使用）
let sp = readFileSync(SPEC, 'utf8');
const peckRe = /\r?\n  \{\r?\n    id: 'special_peck',[\s\S]*?\r?\n  \},/;
if (peckRe.test(sp)) { sp = sp.replace(peckRe, ''); writeFileSync(SPEC, sp, 'utf8'); console.log('删除卡牌：啄击（C 组）'); }

// 4) run.ts：卡牌奖励四选一（固定 1 张随从）
let run = readFileSync(RUN, 'utf8');
if (!run.includes('四选一的第 4 张固定给')) {
  const retAnchor = "  // 结算保底：这一次奖励里有金卡就重置，否则累加";
  if (!run.includes(retAnchor)) throw new Error('rollCardChoices anchor not found');
  run = run.replace(retAnchor, `  // v86：四选一的第 4 张固定给「随从牌」（若随从池有可给的牌）
  {
    const minions = cardPoolOf(data, run, 'minion').filter((c) => !out.includes(c.id));
    if (minions.length) out.push(rng.pick(minions).id);
  }

` + retAnchor);
  writeFileSync(RUN, run, 'utf8');
  console.log('run.ts：四选一 + 随从保底');
}
// 5) rules：choice_count 4
let rules = readFileSync(RULES, 'utf8');
rules = rules.replace("choice_count: 3", "choice_count: 4");
writeFileSync(RULES, rules, 'utf8');
console.log('rules：choice_count 4');
