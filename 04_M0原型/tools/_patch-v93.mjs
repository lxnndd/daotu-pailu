// v93：修复测试台「关闭」后卡住（首页进入时没有界面可恢复 → 重新打开职业选择）
import { readFileSync, writeFileSync } from 'node:fs';
const WEB = 'C:/Users/10709/Desktop/AI/卡牌对战游戏/04_M0原型/web/template.html';
let html = readFileSync(WEB, 'utf8');
const old = "  document.getElementById('testClose').onclick = () => { hideOverlay(); if (G.run && G.run.phase !== 'battle') step(); };";
const neu = `  document.getElementById('testClose').onclick = () => {
    hideOverlay();
    // v93：从首页进入测试台时没有 run → 重新打开职业选择；游戏中则回到原界面
    if (!G.run) { showClassSelect(); return; }
    if (G.run.phase === 'battle') { render(); return; }
    step();
  };`;
if (!html.includes(old)) throw new Error('testClose anchor not found');
html = html.replace(old, neu);
writeFileSync(WEB, html, 'utf8');
console.log('testClose 已修复');
