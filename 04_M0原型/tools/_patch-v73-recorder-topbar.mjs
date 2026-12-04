// v73：录制器不再用悬浮条（会挡药水/结束回合），改成顶栏里的「● 导出」按钮
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const WEB = join(ROOT, 'web', 'template.html');
let html = readFileSync(WEB, 'utf8');

const re = /  const bar = document\.createElement\('div'\);\r?\n[\s\S]*?  document\.body\.appendChild\(bar\);\r?\n/;
if (!html.match(re)) throw new Error('recorder bar block not found');
html = html.replace(re, `  // v73：不再用悬浮条（会挡住药水/结束回合），改为顶栏里的「● 导出」小按钮
  const btn = document.createElement('button');
  btn.id = 'btnRecExport';
  btn.textContent = '● 导出';
  btn.title = '战斗录制中：点击导出 JSON 日志';
  btn.style.cssText = 'color:#ffd479;border-color:#8a6d2f';
  btn.onclick = () => REC.download();
  const restartBtn = document.getElementById('btnRestart');
  if (restartBtn && restartBtn.parentElement) restartBtn.parentElement.insertBefore(btn, restartBtn);
  else document.body.appendChild(btn);
`);
html = html.replace("console.log('[录制器] 已启动（?rec=1）：右下角「导出日志」下载 JSON');",
  "console.log('[录制器] 已启动（?rec=1）：点顶栏「● 导出」下载 JSON，或 console 执行 __REC.download()');");
writeFileSync(WEB, html, 'utf8');
console.log('录制器 UI：悬浮条 → 顶栏「● 导出」按钮');
