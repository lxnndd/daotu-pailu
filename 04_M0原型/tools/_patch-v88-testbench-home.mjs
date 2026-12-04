// v88：测试台入口移到首页 + 移除顶栏测试台按钮 + 导出按钮放回顶栏末尾
import { readFileSync, writeFileSync } from 'node:fs';
const WEB = 'C:/Users/10709/Desktop/AI/卡牌对战游戏/04_M0原型/web/template.html';
let html = readFileSync(WEB, 'utf8');
let n = 0;
const rep = (a, b, label) => {
  if (!html.includes(a)) { console.log('未命中:', label || a.slice(0, 60)); return; }
  html = html.split(a).join(b); n++;
};

// 1) 移除顶栏测试台按钮与绑定
rep('  <button id="btnTest">测试台</button>\n', '', '顶栏测试台按钮');
rep("\n  document.getElementById('btnTest').onclick = () => showTestSetup();", '', '顶栏测试台绑定');

// 2) 首页加「测试台」入口
rep('      <button class="btn" id="ovCards">卡牌大全（${data.cards.size} 张）</button>',
  '      <button class="btn" id="ovTestBench">测试台（木桩人 · 自定义卡组/遗物）</button>\n      <button class="btn" id="ovCards">卡牌大全（${data.cards.size} 张）</button>');
// 绑定：在 ovCards 绑定附近加
const cardsBind = "document.getElementById('ovCards').onclick = showCardCompendium;";
if (html.includes(cardsBind)) {
  html = html.replace(cardsBind, cardsBind + "\n  document.getElementById('ovTestBench').onclick = () => showTestSetup();");
  n++;
  console.log('首页测试台绑定');
}

// 3) 导出按钮：放回顶栏末尾（普通按钮，不 fixed）
rep("  btn.style.cssText = 'position:fixed;right:170px;top:8px;z-index:99999;color:#ffd479;border-color:#8a6d2f;background:#1c2030;padding:2px 8px;border-radius:6px;font-size:12px;cursor:pointer';",
  "  btn.style.cssText = 'color:#ffd479;border-color:#8a6d2f';", '导出按钮样式');
rep("  const restartBtn = document.getElementById('btnRestart');\n  if (restartBtn && restartBtn.parentElement) restartBtn.parentElement.insertBefore(btn, restartBtn);\n  else document.body.appendChild(btn);",
  "  // v88：放到顶栏按钮组末尾（不再用 fixed 定位挤掉别的按钮）\n  const topBar = document.getElementById('top');\n  if (topBar) topBar.appendChild(btn);\n  else document.body.appendChild(btn);", '导出按钮位置');

writeFileSync(WEB, html, 'utf8');
console.log('替换', n, '处');
