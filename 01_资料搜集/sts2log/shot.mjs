// 截取 sts2log 关键页面（图表只能靠截图看）
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const RAW = resolve(HERE, 'raw');
mkdirSync(RAW, { recursive: true });
const BSK = process.env.BSK_BIN || 'C:\\Users\\10709\\.local\\bin\\bsk.exe';
const env = { ...process.env, BSK_AUTO_START: '0', BSK_AUTO_UPDATE: 'off' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (m) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${m}`);
function bsk(args, timeout = 240000) {
  const r = spawnSync(BSK, args, { env, encoding: 'utf8', timeout });
  return ((r.stdout || '') + '\n' + (r.stderr || ''))
    .split(/\r?\n/).filter((l) => !/^A new bsk version/.test(l)).join('\n').trim();
}

const sj = bsk(['session', 'start', '--json']);
const sid = JSON.parse(sj).session_id;
log('session=' + sid);

bsk(['navigate', 'https://sts2log.com/overview', '--session', sid]);
await sleep(15000);
log('shot overview: ' + bsk(['screenshot', '--session', sid, '--full-page', '--scope', 'current', '--out', resolve(RAW, 'overview-full.png')]));

// 点卡牌并等表出现
bsk(['evaluate', "[...document.querySelectorAll('a')].find(a=>(a.textContent||'').trim()==='卡牌').click()", '--session', sid]);
await sleep(12000);
log('cards rows: ' + bsk(['evaluate', "document.querySelectorAll('tbody tr').length+'|'+document.body.innerText.length", '--session', sid]));
log('shot cards: ' + bsk(['screenshot', '--session', sid, '--full-page', '--scope', 'current', '--out', resolve(RAW, 'cards-full.png')]));

// 对局页
bsk(['evaluate', "[...document.querySelectorAll('a')].find(a=>(a.textContent||'').trim()==='对局').click()", '--session', sid]);
await sleep(12000);
log('shot runs: ' + bsk(['screenshot', '--session', sid, '--full-page', '--scope', 'current', '--out', resolve(RAW, 'runs-full.png')]));

bsk(['session', 'stop', sid]);
log('DONE');
