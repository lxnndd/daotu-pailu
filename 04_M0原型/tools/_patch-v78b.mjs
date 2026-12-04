// v78b：手牌与卡组面板的附魔标志（正则兼容 CRLF）
import { readFileSync, writeFileSync } from 'node:fs';
const WEB = 'C:/Users/10709/Desktop/AI/卡牌对战游戏/04_M0原型/web/template.html';
let html = readFileSync(WEB, 'utf8');

// 手牌：cardDesc(c.defId, c.upgraded) 后加 badge
const reHand = /(<div class="cd">\$\{cardDesc\(c\.defId, c\.upgraded\)\}<\/div>\r?\n)(\s*)(\$\{minionStats\(c\.defId, c\.upgraded\)\})/;
if (!reHand.test(html)) throw new Error('renderHand anchor not found');
if (!html.includes('enchantBadgeOf(c)')) {
  html = html.replace(reHand, (m, p1, p2, p3) => `${p1}${p2}\${enchantBadgeOf(c)}\n${p2}${p3}`);
  console.log('手牌卡面已加附魔标志');
}

// 卡组面板：cardDesc(d.id, up) 后加 badge
const reDeck = /(<div class="dd">\$\{cardDesc\(d\.id, up\)\}<\/div>\r?\n)(\s*)(\$\{minionStats\(d\.id, up\)\})/;
if (!reDeck.test(html)) throw new Error('deckListHtml anchor not found');
if (!html.includes('enchantBadgeOf(d.id)')) {
  html = html.replace(reDeck, (m, p1, p2, p3) => `${p1}${p2}\${enchantBadgeOf(d.id)}\n${p2}${p3}`);
  console.log('卡组面板已加附魔标志');
}
writeFileSync(WEB, html, 'utf8');
console.log('done');
