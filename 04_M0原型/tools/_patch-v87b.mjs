// v87b：补顶栏测试台按钮 + onBattleEnd 测试模式分支（正则兼容 CRLF）
import { readFileSync, writeFileSync } from 'node:fs';
const WEB = 'C:/Users/10709/Desktop/AI/卡牌对战游戏/04_M0原型/web/template.html';
let html = readFileSync(WEB, 'utf8');
let n = 0;
// 1) 顶栏按钮
const re1 = /(  <button id="btnDeck">卡组<\/button>\r?\n)/;
if (re1.test(html) && !html.includes('id="btnTest"')) {
  html = html.replace(re1, (m) => '  <button id="btnTest">测试台</button>\n' + m);
  n++; console.log('顶栏按钮：已加测试台');
}
// 2) onBattleEnd 分支
const re2 = /function onBattleEnd\(\) \{\r?\n  const st = G\.state;\r?\n/;
if (re2.test(html) && !html.includes('if (G.testMode) {')) {
  html = html.replace(re2, (m) => m + `  // v87：测试平台 —— 战斗结束直接显示结果并返回测试台
  if (G.testMode) {
    const victory = st.phase === 'victory';
    showOverlay('<h2>测试结束</h2>'
      + '<p>' + (victory ? '✔ 木桩人被打倒（你赢了）' : '✘ 你倒下了') + ' · 第 ' + st.turn + ' 回合</p>'
      + '<p>生命 ' + st.player.hp + '/' + st.player.maxHp + ' · 格挡 ' + st.player.block + ' · 能量 ' + st.energy + '</p>'
      + '<p>牌堆：抽牌堆 ' + st.drawPile.length + ' · 弃牌堆 ' + st.discardPile.length + ' · 消耗堆 ' + st.exhaustPile.length + '</p>'
      + '<div style="margin-top:12px"><button class="primary" id="ovBackTest">返回测试台</button></div>');
    G.state = null;
    render();
    document.getElementById('ovBackTest').onclick = () => { G.testMode = false; hideOverlay(); showTestSetup(); };
    return;
  }
`);
  n++; console.log('onBattleEnd：测试模式分支');
}
writeFileSync(WEB, html, 'utf8');
console.log('替换', n, '处');
