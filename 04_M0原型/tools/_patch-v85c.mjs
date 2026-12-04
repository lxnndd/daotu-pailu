// v85c：事件结果面板 / 获得遗物弹窗插入变化明细（正则兼容 CRLF）
import { readFileSync, writeFileSync } from 'node:fs';
const WEB = 'C:/Users/10709/Desktop/AI/卡牌对战游戏/04_M0原型/web/template.html';
let html = readFileSync(WEB, 'utf8');
let n = 0;
// 事件结果面板：${upgradedNoteHtml()} 下一行是 ${((G.run.pendingRelicShow ...)}
const reEvent = /(        \$\{upgradedNoteHtml\(\)\}\r?\n)(        \$\{\(\(G\.run\.pendingRelicShow)/;
if (reEvent.test(html) && !html.includes('${transformedHtml()}\n        ${((G.run.pendingRelicShow')) {
  html = html.replace(reEvent, (m, a, b) => a + '        ${transformedHtml()}\n' + b);
  n++;
  console.log('事件结果面板：变化明细');
}
// 获得遗物弹窗：${upgradedNoteHtml()} 下一行是 <button ... id="ovNext">收下
const reRelic = /(    \$\{upgradedNoteHtml\(\)\}\r?\n)(    <button class="primary" id="ovNext">收下<\/button>`\);)/;
if (reRelic.test(html) && !html.includes('${transformedHtml()}\n    <button class="primary" id="ovNext">收下')) {
  html = html.replace(reRelic, (m, a, b) => a + '    ${transformedHtml()}\n' + b);
  n++;
  console.log('获得遗物弹窗：变化明细');
}
writeFileSync(WEB, html, 'utf8');
console.log('插入处:', n);
