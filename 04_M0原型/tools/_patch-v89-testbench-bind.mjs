// v89：修复首页测试台按钮没有绑定（v88 锚点写错，未命中）
import { readFileSync, writeFileSync } from 'node:fs';
const WEB = 'C:/Users/10709/Desktop/AI/卡牌对战游戏/04_M0原型/web/template.html';
let html = readFileSync(WEB, 'utf8');
// 确认按钮存在
if (!html.includes('id="ovTestBench"')) {
  html = html.replace('<button class="btn" id="ovCards">卡牌大全（${data.cards.size} 张）</button>',
    '<button class="btn" id="ovTestBench">测试台（木桩人 · 自定义卡组/遗物）</button>\n      <button class="btn" id="ovCards">卡牌大全（${data.cards.size} 张）</button>');
  console.log('已插入测试台按钮');
}
// 绑定
if (!html.includes("getElementById('ovTestBench').onclick")) {
  const anchor = "document.getElementById('ovCards').onclick = () => showCompendium();";
  if (!html.includes(anchor)) throw new Error('ovCards bind anchor not found');
  html = html.replace(anchor, anchor + "\n  document.getElementById('ovTestBench').onclick = () => showTestSetup();");
  console.log('已加测试台绑定');
}
writeFileSync(WEB, html, 'utf8');
const checks = {
  btn: html.includes('id="ovTestBench"'),
  bind: html.includes("getElementById('ovTestBench').onclick"),
  setupFn: html.includes('function showTestSetup'),
  startFn: html.includes('function startTestBattle'),
};
console.log(JSON.stringify(checks));
