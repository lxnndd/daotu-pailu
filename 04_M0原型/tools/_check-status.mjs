// 检查卡数据里 apply_status / double_status / 条件引用的 status 是否有 undefined
import { alchemyCards } from '../../03_数据与原型/source/cards.alchemy.mjs';
import { bodyCards } from '../../03_数据与原型/source/cards.body.mjs';
import { demonCards } from '../../03_数据与原型/source/cards.demon.mjs';
import { swordCards } from '../../03_数据与原型/source/cards.sword.mjs';
import { talismanCards } from '../../03_数据与原型/source/cards.talisman.mjs';

const files = { alchemyCards, bodyCards, demonCards, swordCards, talismanCards };
const bad = [];
function walk(effs, where, depth = 0) {
  if (!Array.isArray(effs) || depth > 6) return;
  for (const e of effs) {
    if (!e || typeof e !== 'object') continue;
    if (e.op === 'apply_status' || e.op === 'double_status' || e.op === 'remove_status') {
      if (!e.status) bad.push(`${where}: ${e.op} status=${JSON.stringify(e.status)}`);
    }
    if (e.if && e.if.type === 'has_status' && !(e.if.status_id || e.if.status)) bad.push(`${where}: 条件 has_status 缺 status`);
    if (e.then) walk(e.then, where, depth + 1);
    if (e.else) walk(e.else, where, depth + 1);
    if (e.effects) walk(e.effects, where, depth + 1);
  }
}
for (const [file, cards] of Object.entries(files)) {
  for (const c of cards) {
    walk(c.effects, `${file}/${c.id}`);
    if (c.upgrade?.effects) walk(c.upgrade.effects, `${file}/${c.id}(升级)`);
  }
}
if (bad.length) { console.log('发现 ' + bad.length + ' 处缺失：'); for (const b of bad) console.log('  ' + b); }
else console.log('OK：没有缺失 status 的卡');
