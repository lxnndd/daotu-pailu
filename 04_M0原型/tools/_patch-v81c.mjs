// v81c：死亡界面去战绩复制（正则）
import { readFileSync, writeFileSync } from 'node:fs';
const WEB = 'C:/Users/10709/Desktop/AI/卡牌对战游戏/04_M0原型/web/template.html';
let html = readFileSync(WEB, 'utf8');
const re = /    \$\{traceHtml\(\)\}\r?\n    <div style="margin-top:16px"><button class="primary" id="ovAgain">再来一局<\/button><\/div>`\);\r?\n  wireTrace\(\);/;
if (!re.test(html)) throw new Error('defeat trace anchor not found');
html = html.replace(re, '    <div style="margin-top:16px"><button class="primary" id="ovAgain">再来一局</button></div>`);');
// 死亡界面不再需要 wireTrace；保留函数定义（胜利界面可能仍用）
writeFileSync(WEB, html, 'utf8');
console.log('死亡界面已去掉战绩复制');
