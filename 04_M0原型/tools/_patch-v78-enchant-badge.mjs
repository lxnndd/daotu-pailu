// v78：卡面显示附魔标志（锋利/伶俐/迅捷/华彩/重放），战斗手牌、卡组、奖励、选择、商店全覆盖
import { readFileSync, writeFileSync } from 'node:fs';
const WEB = 'C:/Users/10709/Desktop/AI/卡牌对战游戏/04_M0原型/web/template.html';
let html = readFileSync(WEB, 'utf8');

// 1) 常量 + helper（放在 RELIC_RARITY_ZH 定义后）
const anchor1 = "const RELIC_RARITY_ZH = { starter: '初始', relic: '遗物', basic: '初始', common: '普通', uncommon: '罕见', rare: '稀有', boss: 'Boss', shop: '商店', event: '事件', ancient: '先古', special: '特殊' };";
const helper = anchor1 + `
// v78：附魔标志（锋利/伶俐/迅捷/华彩/重放）—— 卡面右下角显示，战斗中读卡牌实例、卡组读 run.enchants
const ENCHANT_ZH = { sharp: '锋利', nimble: '伶俐', swift: '迅捷', glam: '华彩', replay: '重放' };
function enchantBadgeOf(cardOrId) {
  let list = [];
  if (cardOrId && typeof cardOrId === 'object') {
    if (cardOrId.enchant) list = [cardOrId.enchant];
  } else if (typeof cardOrId === 'string') {
    const all = (G.run && G.run.enchants) ? G.run.enchants : [];
    list = all.filter((e) => e.id === cardOrId);
  }
  if (!list.length) return '';
  return '<div class="enchBadge">' + list.map((e) =>
    '<span class="eb e-' + e.type + '">' + (ENCHANT_ZH[e.type] || e.type) + (e.value > 1 ? ' ' + e.value : '') + '</span>',
  ).join('') + '</div>';
}`;
if (!html.includes('ENCHANT_ZH')) {
  if (!html.includes(anchor1)) throw new Error('RELIC_RARITY_ZH anchor not found');
  html = html.replace(anchor1, helper);
  console.log('已加附魔常量与 enchantBadgeOf');
}

// 2) 手牌：在 cardDesc 之后插入 badge（用 c）
const handAnchor = `<div class="cd">\${cardDesc(c.defId, c.upgraded)}</div>
      \${minionStats(c.defId, c.upgraded)}`;
const handNew = `<div class="cd">\${cardDesc(c.defId, c.upgraded)}</div>
      \${enchantBadgeOf(c)}
      \${minionStats(c.defId, c.upgraded)}`;
if (html.includes(handAnchor)) { html = html.replace(handAnchor, handNew); console.log('手牌卡面已加附魔标志'); }

// 3) 通用 id 型卡面（奖励/选择/万宝囊/卡牌奖励组/商店）：在 minionStats 前插入 badge
const idCard = `<div class="cd">\${cardDesc(id, false)}</div>\${minionStats(id, false)}</div>`;
const idCardNew = `<div class="cd">\${cardDesc(id, false)}</div>\${enchantBadgeOf(id)}\${minionStats(id, false)}</div>`;
let cnt = 0;
while (html.includes(idCard)) { html = html.replace(idCard, idCardNew); cnt++; }
if (cnt) console.log(`id 型卡面已加附魔标志 ×${cnt}`);

// 商店卡（cardDesc(it.id,...) + 价格行）
const shopCard = `<div class="cd">\${cardDesc(it.id, false)}</div>\${minionStats(it.id, false)}`;
if (html.includes(shopCard)) { html = html.replace(shopCard, `<div class="cd">\${cardDesc(it.id, false)}</div>\${enchantBadgeOf(it.id)}\${minionStats(it.id, false)}`); console.log('商店卡面已加附魔标志'); }

// 4) 卡组面板 deckListHtml：在 cardDesc 后加 badge（用 d.id）
const deckCard = `<div class="dd">\${cardDesc(d.id, up)}</div>
      \${minionStats(d.id, up)}`;
const deckNew = `<div class="dd">\${cardDesc(d.id, up)}</div>
      \${enchantBadgeOf(d.id)}
      \${minionStats(d.id, up)}`;
if (html.includes(deckCard)) { html = html.replace(deckCard, deckNew); console.log('卡组面板已加附魔标志'); }

// 5) 事件结果「获得卡牌」卡面
const gainedCard = `<div class="cd">\${cardDesc(gainedCard, false)}</div>\${minionStats(gainedCard, false)}`;
if (html.includes(gainedCard)) { html = html.replace(gainedCard, `<div class="cd">\${cardDesc(gainedCard, false)}</div>\${enchantBadgeOf(gainedCard)}\${minionStats(gainedCard, false)}`); console.log('事件获得卡面已加附魔标志'); }

// 6) CSS
if (!html.includes('.enchBadge')) {
  const css = `
/* v78：附魔标志 */
.enchBadge { display: flex; gap: 3px; flex-wrap: wrap; margin-top: 3px; }
.enchBadge .eb { font-size: 11px; line-height: 16px; padding: 0 5px; border-radius: 6px; border: 1px solid rgba(200,110,224,.6); background: rgba(200,110,224,.2); color: #e7bdf7; }
.enchBadge .e-sharp { border-color: rgba(224,108,108,.65); background: rgba(224,108,108,.2); color: #f2b6b6; }
.enchBadge .e-nimble { border-color: rgba(95,179,224,.65); background: rgba(95,179,224,.2); color: #b6dcf2; }
.enchBadge .e-swift { border-color: rgba(224,192,96,.7); background: rgba(224,192,96,.2); color: #f2e0a8; }
.enchBadge .e-glam { border-color: rgba(200,110,224,.7); background: rgba(200,110,224,.2); color: #e7bdf7; }
.enchBadge .e-replay { border-color: rgba(96,192,138,.65); background: rgba(96,192,138,.2); color: #b2e8c8; }
</style>`;
  html = html.replace('</style>', css);
  console.log('已加附魔 CSS');
}
writeFileSync(WEB, html, 'utf8');
console.log('template 附魔标志完成');
