// v85b：template —— 商店布局（6 职业 + 中立左下 + 3 遗物 + 3 药水 + 删牌）+ 变化结果弹窗明细
import { readFileSync, writeFileSync } from 'node:fs';
const WEB = 'C:/Users/10709/Desktop/AI/卡牌对战游戏/04_M0原型/web/template.html';
let html = readFileSync(WEB, 'utf8');

// ───────── 1) transformedHtml helper（放在 upgradedNoteHtml 附近） ─────────
if (!html.includes('function transformedHtml')) {
  const anchor = 'function showRelicGained(id, next) {';
  if (!html.includes(anchor)) throw new Error('showRelicGained anchor not found');
  html = html.replace(anchor, `/** v85：「变化卡牌」结果明细（事件/遗物大量使用 transform，之前玩家看不到发生了什么） */
function transformedHtml() {
  const list = (G.run && G.run.lastTransformed) || [];
  if (!list.length) return '';
  return '<div style="margin-top:10px;padding:8px 10px;border:1px solid #3a3550;border-radius:8px;background:rgba(120,90,200,.12)">'
    + '<div style="color:#c8b0ff;font-weight:700;margin-bottom:4px">变化结果</div>'
    + list.map((t) => \`<div style="font-size:13.5px">「\${cardName(t.from)}」 → 「\${cardName(t.to)}」</div>\`).join('')
    + '</div>';
}

function showRelicGained(id, next) {`);
  console.log('已加 transformedHtml');
}
// 事件结果面板显示变化明细
if (html.includes('        ${upgradedNoteHtml()}\n')) {
  html = html.replace('        ${upgradedNoteHtml()}\n', '        ${upgradedNoteHtml()}\n        ${transformedHtml()}\n');
  console.log('事件结果面板：变化明细');
}
// 遗物获得弹窗显示
if (html.includes('    ${upgradedNoteHtml()}\n    <button class="primary" id="ovNext">收下</button>`);')) {
  html = html.replace('    ${upgradedNoteHtml()}\n    <button class="primary" id="ovNext">收下</button>`);',
    '    ${upgradedNoteHtml()}\n    ${transformedHtml()}\n    <button class="primary" id="ovNext">收下</button>`);');
  console.log('获得遗物弹窗：变化明细');
}

// ───────── 2) showShop 布局：职业牌 6 / 中立左下 / 遗物 / 药水 / 删牌 ─────────
const oldStart = html.indexOf('  const cardBoxes = idx(\'card\')');
const oldEnd = html.indexOf('  const buy = (i) => {', oldStart);
if (oldStart < 0 || oldEnd < 0) throw new Error('showShop body anchor not found');
const newBody = `  const isNeutral = (id) => data.cards.get(id)?.class === 'neutral';
  const cardShell = (c, it, i, extraCls = '') => {
    const cost = c.cost === 'X' ? 'X' : c.cost;
    return \`<div class="card shopCard\${extraCls}\${rarityClass(it.id)}\${it.sold ? ' sold' : ''}" data-i="\${i}">
      <div class="cost">\${cost}</div>
      <div class="cn">\${cardName(it.id)}\${it.sold ? '（已售）' : ''}</div>
      <div class="ct">\${TYPE_ZH[c.type] || c.type}\${c.rarity !== 'basic' ? ' · ' + rarityZh(it.id) : ''}</div>
      <div class="cd">\${cardDesc(it.id, false)}</div>\${enchantBadgeOf(it.id)}\${innateBadgeOf(it.id)}\${minionStats(it.id, false)}
      <div class="shopPrice">\${it.sold ? '已售出' : it.price + ' 金'}</div>
    </div>\`;
  };
  // v85：6 张职业牌（上排）
  const classCards = idx('card').filter(({ it }) => !isNeutral(it.id));
  const classBoxes = classCards.map(({ it, i }) => cardShell(data.cards.get(it.id), it, i)).join('')
    || '<span style="color:var(--fg3)">（今日无职业牌）</span>';
  // v85：3 张中立牌（左下角）
  const neutralCards = idx('card').filter(({ it }) => isNeutral(it.id));
  const neutralBoxes = neutralCards.map(({ it, i }) => cardShell(data.cards.get(it.id), it, i, ' shopNeutralCard')).join('')
    || '<span style="color:var(--fg3)">（今日无色牌）</span>';

  const cell = (label, { it, i }) => {
    let name = '', desc = '';
    if (it.kind === 'potion') {
      name = potionName(it.id);
      desc = potionDesc(it.id) + (data.potions.get(it.id)?.out_of_combat ? '（战斗外可用）' : '');
    } else if (it.kind === 'relic') {
      name = relicName(it.id);
      desc = relicDesc(it.id);
    } else {
      name = '移除一张卡';
      desc = '从卡组中移除一张牌（由你选择）';
    }
    return \`<div class="shopCell\${it.sold ? ' sold' : ''}" data-i="\${i}">
      <div class="scTitle">\${label}</div>
      <div class="scName">\${name}</div>
      <div class="scDesc">\${desc}</div>
      <div class="shopPrice">\${it.sold ? '已售出' : it.price + ' 金'}</div>
    </div>\`;
  };
  const potionCells = idx('potion').map((x) => cell('丹药', x)).join('') || '<div class="shopCell sold"><div class="scTitle">丹药</div><div class="scDesc">（已售空）</div></div>';
  const relicCells = idx('relic').map((x) => cell('遗物', x)).join('') || '<div class="shopCell sold"><div class="scTitle">遗物</div><div class="scDesc">（已售空）</div></div>';
  const removalCells = idx('removal').map((x) => cell('删牌', x)).join('') || '<div class="shopCell sold"><div class="scTitle">删牌</div><div class="scDesc">（已售空）</div></div>';

  showOverlay(\`<h2>商店</h2>
    <p>金币 \${run.gold} · 生命 \${run.hp}/\${run.maxHp}</p>
    <div class="shopCards">\${classBoxes}</div>
    <div class="shopBottom">
      <div class="shopCol shopNeutralZone">
        <div class="shopZoneTitle">中立牌</div>
        <div class="shopNeutralCards">\${neutralBoxes}</div>
      </div>
      <div class="shopCol">\${relicCells}</div>
      <div class="shopCol">\${potionCells}\${removalCells}</div>
    </div>
    <div style="margin-top:16px"><button class="primary" id="ovLeave">离开商店</button></div>\`);
  `;
html = html.slice(0, oldStart) + newBody + html.slice(oldEnd);
console.log('showShop：新布局（职业 6 / 中立左下 / 遗物 / 药水 / 删牌）');

// CSS：中立牌区样式
if (!html.includes('.shopNeutralZone')) {
  const cssAnchor = '/* v78：附魔标志 */';
  if (html.includes(cssAnchor)) {
    html = html.replace(cssAnchor, `/* v85：商店中立牌区（左下角） */
.shopNeutralZone{min-width:340px}
.shopZoneTitle{font-size:13px;color:var(--fg3);margin-bottom:6px;text-align:left}
.shopNeutralCards{display:flex;gap:8px;flex-wrap:wrap}
.shopNeutralCard{transform:scale(.92);transform-origin:top left}
${cssAnchor}`);
    console.log('CSS：商店中立牌区');
  }
}
writeFileSync(WEB, html, 'utf8');
console.log('template 完成');
