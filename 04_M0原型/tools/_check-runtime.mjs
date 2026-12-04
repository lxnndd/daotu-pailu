// 把打包产物的内联脚本包一层 try/catch，再让无头 Edge dump DOM，
// 从 <body data-err="..."> 里读出真实报错。无头模式拿不到 console，这是最快的抓错方式。
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const root = resolve(import.meta.dirname, '..');
const html = readFileSync(resolve(root, '三层试玩.html'), 'utf8');
const start = html.indexOf('<script>');
const end = html.indexOf('</script>', start);
const body = html.slice(start + '<script>'.length, end);
const wrapped = html.slice(0, start)
  + '<script>window.__err="";window.onerror=(m,s,l,c)=>{window.__err=m+" @line "+l;document.documentElement.setAttribute("data-err",window.__err);};try{'
  + body
  + '}catch(e){document.documentElement.setAttribute("data-err",e.message+" | "+(e.stack||"").split("\\n").slice(0,3).join(" << "));}</script>'
  + html.slice(end + '</script>'.length);
const tmp = resolve(root, 'web/_err.html');
writeFileSync(tmp, wrapped);

const r = spawnSync(EDGE, [
  '--headless=new', '--disable-gpu', '--no-sandbox', '--virtual-time-budget=3000', '--dump-dom',
  'file:///' + tmp.replace(/\\/g, '/'),
], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const out = r.stdout ?? '';
const m = out.match(/data-err="([^"]*)"/);
console.log(m ? 'ERR: ' + m[1] : '（没有捕获到错误）');
rmSync(tmp, { force: true });
