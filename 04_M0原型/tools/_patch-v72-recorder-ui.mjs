// v72：战斗录制悬浮条不再挡「结束回合」——移到左下角、半透明、容器点击穿透（只有「导出」按钮可点）
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const WEB = join(ROOT, 'web', 'template.html');
let html = readFileSync(WEB, 'utf8');

const oldStyle = "bar.style.cssText = 'position:fixed;right:10px;bottom:10px;z-index:99999;background:#1c2030;color:#ffd479;padding:8px 12px;border:1px solid #8a6d2f;border-radius:8px;font-size:13px;display:flex;gap:8px;align-items:center;box-shadow:0 4px 16px rgba(0,0,0,.5)';";
const newStyle = "bar.style.cssText = 'position:fixed;left:10px;bottom:10px;z-index:99999;background:rgba(28,32,48,.85);color:#ffd479;padding:3px 8px;border:1px solid rgba(138,109,47,.7);border-radius:8px;font-size:12px;display:flex;gap:6px;align-items:center;pointer-events:none;opacity:.85';";
if (!html.includes(oldStyle)) throw new Error('recorder bar style anchor not found');
html = html.replace(oldStyle, newStyle);

const oldInner = "bar.innerHTML = '<span>● 战斗录制中</span>';";
const newInner = "bar.innerHTML = '<span>● 录制中</span>';";
if (!html.includes(oldInner)) throw new Error('recorder bar inner anchor not found');
html = html.replace(oldInner, newInner);

const oldBtn = "btn.textContent = '导出日志';";
const newBtn = "btn.textContent = '导出';";
if (!html.includes(oldBtn)) throw new Error('recorder button anchor not found');
html = html.replace(oldBtn, newBtn);

const oldBtnStyle = "btn.style.cssText = 'padding:4px 10px;border-radius:6px;border:1px solid #8a6d2f;background:#2a2f3f;color:#ffd479;cursor:pointer';";
const newBtnStyle = "btn.style.cssText = 'padding:2px 8px;border-radius:6px;border:1px solid #8a6d2f;background:#2a2f3f;color:#ffd479;cursor:pointer;pointer-events:auto;font-size:12px';";
if (!html.includes(oldBtnStyle)) throw new Error('recorder button style anchor not found');
html = html.replace(oldBtnStyle, newBtnStyle);

writeFileSync(WEB, html, 'utf8');
console.log('录制条已移到左下角、缩小、点击穿透（仅导出按钮可点）');
