#!/usr/bin/env node
// 零依赖极速 CDP 浏览器验收工具（单 Edge 实例，毫秒级切换桌面/手机视口，3~6 秒跑完全套检查）
// 用法：
//   node tools/verify-ui.mjs                                  # 本地三层试玩.html，默认跑 map,map-mobile,hand,shop
//   node tools/verify-ui.mjs --scenes map,map-mobile          # 按需只测指定场景
//   node tools/verify-ui.mjs --scenes map,map-mobile,hand,hand-mobile,shop,minions
//   node tools/verify-ui.mjs --url http://47.105.123.182:8728 --scenes map --no-shots

import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..'); // 04_M0原型
const PROJECT = path.resolve(ROOT, '..'); // 卡牌对战游戏
const DEFAULT_OUT = path.join(PROJECT, '_diag_icons', 'shots');

const VALID_SCENES = ['map', 'map-mobile', 'deck', 'deck-mobile', 'hand', 'hand-mobile', 'shop', 'minions', 'relics', 'relics-mobile', 'potions', 'potions-mobile', 'reward', 'reward-mobile', 'event', 'event-mobile'];

function parseArgs(argv) {
  const out = {
    url: '',
    scenes: ['map', 'map-mobile', 'hand', 'shop'],
    outDir: DEFAULT_OUT,
    shots: true,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--url' && argv[i + 1]) out.url = argv[++i].replace(/\/+$/, '');
    else if (a === '--scenes' && argv[i + 1]) {
      out.scenes = argv[++i].split(',').map((s) => s.trim()).filter(Boolean);
    } else if (a === '--out' && argv[i + 1]) {
      out.outDir = path.resolve(argv[++i]);
    } else if (a === '--no-shots') {
      out.shots = false;
    }
  }
  for (const s of out.scenes) {
    if (!VALID_SCENES.includes(s)) {
      throw new Error(`未知场景 "${s}"，可选：${VALID_SCENES.join(', ')}`);
    }
  }
  return out;
}

function findBrowserBin() {
  const cands = [
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  ];
  for (const p of cands) if (existsSync(p)) return p;
  throw new Error('未找到本地 Edge/Chrome 可执行文件');
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close(() => resolve(port));
    });
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const assert = (cond, msg) => { if (!cond) throw new Error('断言失败: ' + msg); };

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
};

function startStaticServer() {
  const indexHtml = readFileSync(path.join(ROOT, '三层试玩.html'));
  const assetsDir = path.join(ROOT, 'assets');
  return new Promise((resolve, reject) => {
    const srv = createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
      if (urlPath === '/' || urlPath === '/index.html') {
        res.writeHead(200, { 'Content-Type': MIME['.html'] });
        res.end(indexHtml);
        return;
      }
      if (urlPath.startsWith('/assets/')) {
        const rel = urlPath.slice('/assets/'.length);
        const full = path.resolve(assetsDir, rel);
        if (!full.startsWith(assetsDir) || !existsSync(full)) {
          res.writeHead(404);
          res.end('Not Found');
          return;
        }
        const ext = path.extname(full).toLowerCase();
        res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
        res.end(readFileSync(full));
        return;
      }
      res.writeHead(404);
      res.end('Not Found');
    });
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      resolve({ server: srv, url: `http://127.0.0.1:${addr.port}` });
    });
  });
}

class CdpSession {
  constructor(browserBin) {
    this.browserBin = browserBin;
    this.profileDir = path.join(os.tmpdir(), `daotu-cdp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
    this.proc = null;
    this.ws = null;
    this.nextId = 1;
    this.pending = new Map();
    this.consoleErrors = [];
    this.httpErrors = [];
  }

  async start(url) {
    mkdirSync(this.profileDir, { recursive: true });
    const debugPort = await getFreePort();
    this.proc = spawn(this.browserBin, [
      '--headless=new',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--disable-background-networking',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--mute-audio',
      '--remote-debugging-port=' + debugPort,
      '--user-data-dir=' + this.profileDir,
      'about:blank',
    ], { stdio: 'ignore', windowsHide: true });

    let wsUrl = '';
    const deadline = Date.now() + 12000;
    while (Date.now() < deadline) {
      try {
        const res = await fetch(`http://127.0.0.1:${debugPort}/json/list`);
        if (res.ok) {
          const list = await res.json();
          const page = Array.isArray(list) && list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
          if (page) { wsUrl = page.webSocketDebuggerUrl; break; }
        }
      } catch {}
      await sleep(80);
    }
    if (!wsUrl) throw new Error('Edge CDP 调试端口未能就绪');

    await new Promise((resolve, reject) => {
      const ws = new globalThis.WebSocket(wsUrl);
      this.ws = ws;
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', (ev) => reject(new Error('CDP WebSocket 连接失败')), { once: true });
      ws.addEventListener('message', (ev) => this._onMessage(ev.data));
    });

    await this.send('Page.enable');
    await this.send('Runtime.enable');
    await this.send('Network.enable');

    await this.setViewport(1280, 860, 1, false);
    await this.send('Page.navigate', { url });
    await this.waitFor('typeof data !== "undefined" && typeof showMap === "function" && typeof createRun === "function"', 12000);
  }

  _onMessage(raw) {
    let msg;
    try { msg = JSON.parse(String(raw)); } catch { return; }
    if (msg.id) {
      const p = this.pending.get(msg.id);
      if (!p) return;
      this.pending.delete(msg.id);
      if (msg.error) p.reject(new Error(`CDP ${p.method}: ${msg.error.message}`));
      else p.resolve(msg.result);
    } else if (msg.method === 'Runtime.consoleAPICalled') {
      const p = msg.params;
      if (p && p.type === 'error') {
        const txt = (p.args || []).map((a) => (a.value !== undefined ? String(a.value) : (a.description || ''))).join(' ');
        this.consoleErrors.push(txt || 'console.error');
      }
    } else if (msg.method === 'Runtime.exceptionThrown') {
      const ex = msg.params && msg.params.exceptionDetails;
      const txt = (ex && ((ex.exception && ex.exception.description) || ex.text)) || 'Uncaught exception';
      this.consoleErrors.push(txt);
    } else if (msg.method === 'Network.responseReceived') {
      const r = msg.params && msg.params.response;
      if (!r || r.status < 400) return;
      if (r.status === 404 && r.url && r.url.endsWith('/favicon.ico')) return;
      this.httpErrors.push(`${r.status} ${r.url}`);
    }
  }

  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, method });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async evalJs(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      const msg = (res.exceptionDetails.exception && res.exceptionDetails.exception.description) || res.exceptionDetails.text || 'JS eval error';
      throw new Error('页面执行异常: ' + msg);
    }
    return res.result ? res.result.value : undefined;
  }

  async waitFor(fnOrExpr, timeoutMs = 8000) {
    const deadline = Date.now() + timeoutMs;
    const expr = fnOrExpr.trim().startsWith('(') ? `(${fnOrExpr})()` : `!!(${fnOrExpr})`;
    while (Date.now() < deadline) {
      if (await this.evalJs(expr).catch(() => false)) return;
      await sleep(50);
    }
    throw new Error('等待超时: ' + fnOrExpr);
  }

  async setViewport(width, height, deviceScaleFactor = 1, mobile = false) {
    await this.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor,
      mobile,
    });
    await this.send('Emulation.setTouchEmulationEnabled', {
      enabled: mobile,
      maxTouchPoints: mobile ? 5 : 1,
    });
  }

  async waitPaint() {
    await this.evalJs('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))');
  }

  async shot(filePath) {
    mkdirSync(path.dirname(filePath), { recursive: true });
    const res = await this.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(filePath, Buffer.from(res.data, 'base64'));
  }

  async close() {
    try { if (this.ws && this.ws.readyState === 1) this.ws.close(); } catch {}
    if (this.proc && !this.proc.killed) {
      try { this.proc.kill('SIGKILL'); } catch {}
    }
    await sleep(120);
    try { rmSync(this.profileDir, { recursive: true, force: true }); } catch {}
  }
}

async function prepareRun(cdp) {
  await cdp.evalJs(`(() => {
    localStorage.clear();
    G.rng = newRng();
    G.ascension = 0;
    G.run = createRun(data, { classId: 'sword', seed: 202612, rng: G.rng, ascension: 0 });
    G.state = null;
    G.sel = null;
    G.busy = false;
    G.battleMapOpen = false;
    G.classId = 'sword';
    G.trace = [];
    G.run.relicChoices = [];
    G.run.pendingRelicShow = [];
    G.run.hp = 65;
    G.run.gold = 184;
    G.run.potions = ['potion_fire', 'potion_fairy'];
    // 加入机械 / 龙族随从与 1 柱魔神，验收地图/卡组内的种族羁绊条渲染
    const dgFirst = [...data.cards.values()].find((c) => c.race === 'demongod')?.id;
    const drgFirst = [...data.cards.values()].find((c) => c.race === 'dragon')?.id;
    const drgSecond = [...data.cards.values()].filter((c) => c.race === 'dragon')[1]?.id;
    if (drgFirst) G.run.deck.push(drgFirst);
    if (drgSecond) G.run.deck.push(drgSecond);
    if (dgFirst) G.run.deck.push(dgFirst);
    const extraRelics = [...data.relics.keys()].filter((r) => data.relics.get(r).rarity !== 'basic').slice(0, 6);
    for (const r of extraRelics) {
      if (!G.run.relics.includes(r)) G.run.relics.push(r);
    }
    hideOverlay();
    renderTop();
  })()`);
}

async function runScene(cdp, scene, opts) {
  const isMobile = scene.endsWith('-mobile');
  if (isMobile) await cdp.setViewport(360, 700, 2, true);
  else await cdp.setViewport(1280, 860, 1, false);

  await prepareRun(cdp);

  if (scene === 'map' || scene === 'map-mobile') {
    const info = await cdp.evalJs(`(async () => {
      document.getElementById('ov')?.classList.remove('on');
      G.run.phase = 'map';
      G.run.nodeCol = -1;
      G.run.nodeIndex = 1;
      G.run.fromCol = 0;
      G.run.path = [{ act: 1, row: 0, col: 0, type: 'battle' }];
      showMap();
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const panel = document.getElementById('mapPanel');
      const bar = document.getElementById('mapTopBar');
      const stats = document.getElementById('mapStats');
      const actions = document.getElementById('mapActions');
      const relicBar = document.getElementById('mapRelicBar');
      const pill = stats.querySelector('.mPill');
      const pots = stats.querySelector('.mPotions');
      const deckBtn = actions.querySelector('[data-a="deck"]');
      const barRect = bar.getBoundingClientRect();
      return {
        panelOn: panel.classList.contains('on'),
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
        barH: Math.round(barRect.height),
        barRightOverflow: Math.round(barRect.right - window.innerWidth),
        pillH: pill ? Math.round(pill.getBoundingClientRect().height) : 0,
        potsH: pots ? Math.round(pots.getBoundingClientRect().height) : 0,
        deckOk: !!deckBtn && deckBtn.getBoundingClientRect().height > 0,
        relicCount: relicBar ? relicBar.querySelectorAll('.relicChip').length : 0,
        reachCount: document.querySelectorAll('#mapRows .mNode.reach').length,
        edgeCount: document.querySelectorAll('#mapSvg line, #mapSvg path').length,
        raceChipCount: document.querySelectorAll('#mapRaceBar .raceChip').length,
        raceActiveCount: document.querySelectorAll('#mapRaceBar .raceChip.on').length,
      };
    })()`);
    assert(info.panelOn, `${scene}: mapPanel 未打开`);
    assert(info.scrollW <= info.innerW + 1, `${scene}: 横向溢出 scrollWidth=${info.scrollW} > innerWidth=${info.innerW}`);
    assert(info.barRightOverflow <= 1, `${scene}: #mapTopBar 超出视口右边界 (${info.barRightOverflow}px)`);
    assert(Math.abs(info.potsH - info.pillH) <= 2, `${scene}: 药水胶囊高度异常 (${info.potsH} vs ${info.pillH})`);
    assert(info.deckOk, `${scene}: 卡组按钮不可见`);
    assert(info.relicCount >= 6, `${scene}: 遗物图标数不足 (${info.relicCount})`);
    assert(info.raceChipCount >= 2 && info.raceActiveCount >= 1, `${scene}: 种族羁绊 HUD 未正常激活`);
    assert(info.reachCount > 0, `${scene}: 无可达地图节点`);
    assert(info.edgeCount > 0, `${scene}: 地图连线未渲染`);
  } else if (scene === 'deck' || scene === 'deck-mobile') {
    const info = await cdp.evalJs(`(async () => {
      document.getElementById('mapPanel')?.classList.remove('on');
      deckShowUpgrade = false;
      const costDownId = [...data.cards.values()].find((c) => c.upgrade && typeof c.cost === 'number' && typeof c.upgrade.cost === 'number' && c.upgrade.cost < c.cost)?.id;
      const curseId = [...data.cards.values()].find((c) => c.type === 'curse')?.id;
      const firstStrike = G.run.deck[0];
      if (costDownId) G.run.deck.push(costDownId);
      if (curseId) G.run.deck.push(curseId);
      G.run.upgraded = firstStrike ? [firstStrike] : [];
      G.run.relics = ['basic_sword_manual', 'basic_talisman_pouch', 'basic_alchemy_cauldron', 'basic_body_mirror', 'basic_demon_seal', 'relic_sword_manual_plus', 'relic_talisman_pouch_plus', 'relic_alchemy_cauldron_plus', 'relic_body_mirror_plus', 'relic_demon_seal_plus'];
      renderRelics();
      showDeck();
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const box = document.getElementById('ovBox');
      const txt = box ? box.textContent : '';
      const upCard = document.querySelector('#deckBody .card.up');
      const upShadow = upCard ? getComputedStyle(upCard).boxShadow : '';
      const upBorder = upCard ? getComputedStyle(upCard).borderColor : '';
      const cntTexts = [...document.querySelectorAll('#deckBody .deckCount')].map((e) => e.textContent.trim());
      const starterIds = G.run.relics;
      const missingRelicIcons = starterIds.filter((id) => !(data.relicIcons && typeof data.relicIcons[id] === 'string' && data.relicIcons[id].startsWith('data:image/webp')));
      const barImgs = [...document.querySelectorAll('#relicBar .relicChip img.ri')];
      const brokenRelicImgs = barImgs.filter((i) => !i.complete || i.naturalWidth === 0).length;
      return {
        deckMode: !!box && box.classList.contains('deckMode'),
        hasIrrelevantText: /生命\\s*\\d+\\/\\d+|金币\\s*\\d+/.test(txt),
        hasTitleCountDup: (txt.match(/卡组/g) || []).length > 1,
        hasUpCard: !!upCard,
        hasGreenHalo: /118,\\s*214,\\s*150|108,\\s*218,\\s*148|96,\\s*214,\\s*136|90,\\s*190,\\s*120/.test(upShadow + ' ' + upBorder),
        cntTexts,
        missingRelicIcons,
        barImgCount: barImgs.length,
        brokenRelicImgs,
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
      };
    })()`);
    assert(info.deckMode, `${scene}: #ovBox 未挂 deckMode`);
    assert(!info.hasIrrelevantText, `${scene}: 仍存在生命/金币等无关信息`);
    assert(!info.hasTitleCountDup, `${scene}: 存在重复「卡组」标题`);
    assert(info.hasUpCard, `${scene}: 未渲染已升级卡`);
    assert(!info.hasGreenHalo, `${scene}: 升级卡仍残留绿色光环/绿框`);
    assert(!info.cntTexts.includes('×1') && info.cntTexts.some((t) => /^×[2-9]\d*$/.test(t)), `${scene}: 数量角标规则异常 ${JSON.stringify(info.cntTexts)}`);
    assert(info.missingRelicIcons.length === 0, `${scene}: 缺少初始遗物原画图标 ${JSON.stringify(info.missingRelicIcons)}`);
    assert(info.barImgCount === 10 && info.brokenRelicImgs === 0, `${scene}: 顶栏遗物原画异常 bar=${info.barImgCount} broken=${info.brokenRelicImgs}`);
    assert(info.scrollW <= info.innerW + 1, `${scene}: 横向溢出 ${info.scrollW} > ${info.innerW}`);

    let shotPath = '';
    if (opts.shots) {
      shotPath = path.join(opts.outDir, `${scene}.png`);
      await cdp.shot(shotPath);
    }

    const upRes = await cdp.evalJs(`(async () => {
      document.getElementById('ovUpToggle')?.click();
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const upVals = document.querySelectorAll('#deckBody .upVal').length;
      const prevTags = document.querySelectorAll('#deckBody .deckTag.isPrev').length;
      const faded = document.querySelectorAll('#deckBody .deckCardWrap.noUpgrade').length;
      return {
        toggleOn: !!document.getElementById('ovUpToggle')?.classList.contains('on'),
        upVals,
        prevTags,
        faded,
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
      };
    })()`);
    assert(upRes.toggleOn && upRes.upVals >= 3 && upRes.prevTags >= 4 && upRes.faded >= 1, `${scene}: 切换查看升级后渲染异常 ${JSON.stringify(upRes)}`);
    assert(upRes.scrollW <= upRes.innerW + 1, `${scene}: 升级预览横向溢出`);
    if (opts.shots) {
      await cdp.shot(path.join(opts.outDir, `${scene}-upgrade.png`));
    }

    const cmpRes = await cdp.evalJs(`(async () => {
      document.querySelector('#deckBody .deckCardWrap.canCmp[data-up="0"]')?.click();
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const pop = document.getElementById('deckCmpPop');
      const cards = pop ? pop.querySelectorAll('.card').length : 0;
      const upVals = pop ? pop.querySelectorAll('.upVal').length : 0;
      return { hasPop: !!pop, cards, upVals, scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth };
    })()`);
    assert(cmpRes.hasPop && cmpRes.cards === 2 && cmpRes.upVals >= 1, `${scene}: 双卡对比弹层异常 ${JSON.stringify(cmpRes)}`);
    assert(cmpRes.scrollW <= cmpRes.innerW + 1, `${scene}: 对比弹层横向溢出`);
    if (opts.shots) {
      await cdp.shot(path.join(opts.outDir, `${scene}-compare.png`));
    }
    return shotPath;
  } else if (scene === 'hand' || scene === 'hand-mobile') {
    const info = await cdp.evalJs(`(async () => {
      document.getElementById('mapPanel')?.classList.remove('on');
      G.run.phase = 'battle';
      G.run.nodeCol = 0;
      beginBattle();
      hideOverlay();
      const kwSumDef = [...data.summons.values()].find((s) => (s.keywords || []).some((k) => ['evade', 'confuse', 'shield_break', 'appraise', 'brew'].includes(k)) || (s.wisdom || 0) > 0);
      if (kwSumDef && G.state) {
        G.state.summons.push(makeSummon(data, kwSumDef.id));
        render();
      }
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const handCards = document.querySelectorAll('#hand .card');
      const orb = document.querySelector('#manaRow .mOrb');
      const pips = document.querySelectorAll('#manaRow .manaPips i.on');
      const guideBar = document.getElementById('guideBar');
      const badgeEl = document.querySelector('.unit.minion .ukwRow .ukw');
      return {
        handCount: handCards.length,
        orbVisible: !!orb && orb.getBoundingClientRect().width > 0,
        pipsOn: pips.length,
        guideVisible: !!guideBar && guideBar.getBoundingClientRect().height > 0,
        badgeCount: document.querySelectorAll('.unit.minion .ukwRow .ukw').length,
        badgeText: badgeEl ? badgeEl.textContent : '',
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
      };
    })()`);
    assert(info.handCount >= 4, `${scene}: 手牌数不足 (${info.handCount})`);
    assert(info.orbVisible && info.pipsOn >= 3, `${scene}: 法力匣或灵珠未正常渲染`);
    assert(info.guideVisible, `${scene}: 首次战斗引导条 #guideBar 未显示`);
    assert(info.badgeCount >= 1, `${scene}: 场上随从词条角标 .ukw 未渲染`);
    assert(info.scrollW <= info.innerW + 1, `${scene}: 横向溢出 ${info.scrollW} > ${info.innerW}`);

    let shotPath = '';
    if (opts.shots) {
      shotPath = path.join(opts.outDir, `${scene}.png`);
      await cdp.shot(shotPath);
    }

    const guideState = await cdp.evalJs(`(() => {
      document.getElementById('btnGuideNext')?.click();
      const step2 = document.querySelector('#guideBar .gStep')?.textContent || '';
      document.getElementById('btnGuideSkip')?.click();
      const gone = !document.getElementById('guideBar');
      return { step2, gone };
    })()`);
    assert(/2\/3/.test(guideState.step2) && guideState.gone, `${scene}: 引导条下一步/跳过异常 (${JSON.stringify(guideState)})`);
    return shotPath;
  } else if (scene === 'shop') {
    const info = await cdp.evalJs(`(async () => {
      document.getElementById('mapPanel')?.classList.remove('on');
      G.run.gold = 299;
      G.run.shop = buildShop(data, G.run, G.rng);
      G.run.phase = 'shop';
      showShop();
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const cards = document.querySelectorAll('#ovBox .shopCard');
      return {
        cardCount: cards.length,
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
      };
    })()`);
    assert(info.cardCount >= 5, `shop: 商品卡牌不足 (${info.cardCount})`);
    assert(info.scrollW <= info.innerW + 1, `shop: 横向溢出 ${info.scrollW} > ${info.innerW}`);
  } else if (scene === 'minions') {
    const info = await cdp.evalJs(`(async () => {
      document.getElementById('mapPanel')?.classList.remove('on');
      showCompendium();
      const tab = [...document.querySelectorAll('#cmpTabs .cmpTab')].find((e) => /随从/.test(e.textContent));
      if (tab) tab.click();
      await new Promise((r) => setTimeout(r, 80));
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const cards = [...document.querySelectorAll('#cmpBody .card.t-minion')];
      const imgs = cards.map((c) => c.querySelector('img.mfigImg')).filter(Boolean);
      const allLazy = imgs.length === 142 && imgs.every((i) => i.getAttribute('loading') === 'lazy');
      const firstIconVal = Object.values(data.minionIcons || {})[0] || '';
      const externalUrlOk = typeof firstIconVal === 'string' && firstIconVal.length > 0 && !firstIconVal.startsWith('data:');
      await Promise.all(imgs.map((img) => new Promise((resolve) => {
        img.loading = 'eager';
        if (img.complete && img.naturalWidth > 0) return resolve();
        const done = () => resolve();
        img.addEventListener('load', done, { once: true });
        img.addEventListener('error', done, { once: true });
        setTimeout(done, 5000);
      })));
      const broken = imgs.filter((i) => !i.complete || i.naturalWidth === 0).length;
      const colPillText = document.querySelector('.cmpColPill')?.textContent || '';
      const hasColBtn = !!document.getElementById('cmpColOnly');
      const dgBtn = document.querySelector('#cmpRaceTabs .cmpSubTab[data-r="demongod"]');
      if (dgBtn) dgBtn.click();
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const dgCount = document.querySelectorAll('#cmpBody .card.t-minion.race-demongod').length;
      const drgBtn = document.querySelector('#cmpRaceTabs .cmpSubTab[data-r="dragon"]');
      if (drgBtn) drgBtn.click();
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const drgCount = document.querySelectorAll('#cmpBody .card.t-minion.race-dragon').length;
      const allBtn = document.querySelector('#cmpRaceTabs .cmpSubTab[data-r="all"]');
      if (allBtn) allBtn.click();
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const races = ['mech', 'nature', 'human', 'undead', 'dragon', 'elemental', 'demon', 'demongod'];
      const ringImgs = races.map((r) => {
        const ring = document.querySelector('#cmpBody .card.t-minion.race-' + r + ' .mfigRing');
        return ring ? getComputedStyle(ring).backgroundImage : '';
      });
      const uniqueRings = new Set(ringImgs.filter((x) => x && x !== 'none')).size;
      return { count: cards.length, imgCount: imgs.length, allLazy, externalUrlOk, broken, colPillText, hasColBtn, dgCount, drgCount, uniqueRings };
    })()`);
    assert(info.count === 142, `minions: 随从数应为 142，实际 ${info.count}`);
    assert(info.allLazy && info.externalUrlOk, `minions: 随从图未正确外置懒加载 lazy=${info.allLazy} ext=${info.externalUrlOk}`);
    assert(info.imgCount === 142 && info.broken === 0, `minions: 存在未加载图片 img=${info.imgCount} broken=${info.broken}`);
    assert(/已收录/.test(info.colPillText) && info.hasColBtn, `minions: 图鉴收集计数或筛选按钮缺失 (${JSON.stringify(info)})`);
    assert(info.dgCount === 72, `minions: 魔神筛选数量应为 72，实际 ${info.dgCount}`);
    assert(info.drgCount === 10, `minions: 龙族筛选数量应为 10，实际 ${info.drgCount}`);
    assert(info.uniqueRings === 8, `minions: 八大种族头像边框未全部区分（仅 ${info.uniqueRings}/8 种）`);
  } else if (scene === 'relics' || scene === 'relics-mobile') {
    const info = await cdp.evalJs(`(async () => {
      document.getElementById('mapPanel')?.classList.remove('on');
      CMP.relicTab = 'ancient';
      CMP.relicSub = 'all';
      showRelicCompendium();
      await new Promise((r) => setTimeout(r, 80));
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const cards = [...document.querySelectorAll('#relicBody .relicCmpCard')];
      const imgs = cards.map((c) => c.querySelector('img.ri')).filter(Boolean);
      await Promise.all(imgs.map((img) => new Promise((resolve) => {
        img.loading = 'eager';
        if (img.complete && img.naturalWidth > 0) return resolve();
        const done = () => resolve();
        img.addEventListener('load', done, { once: true });
        img.addEventListener('error', done, { once: true });
        setTimeout(done, 4000);
      })));
      const broken = imgs.filter((i) => !i.complete || i.naturalWidth === 0).length;
      return {
        cmpMode: document.getElementById('ovBox')?.classList.contains('cmpMode'),
        count: cards.length,
        imgCount: imgs.length,
        broken,
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
      };
    })()`);
    assert(info.cmpMode, `${scene}: #ovBox 未挂 cmpMode`);
    assert(info.count === 93, `${scene}: 先古遗物数应为 93，实际 ${info.count}`);
    assert(info.broken === 0, `${scene}: 存在未加载遗物图标 broken=${info.broken}`);
    assert(info.scrollW <= info.innerW + 1, `${scene}: 横向溢出 ${info.scrollW} > ${info.innerW}`);

    let shotPath = '';
    if (opts.shots) {
      shotPath = path.join(opts.outDir, `${scene}.png`);
      await cdp.shot(shotPath);
    }

    const inter = await cdp.evalJs(`(async () => {
      const r1 = document.getElementById('ovBox')?.getBoundingClientRect();
      document.querySelector('#relicTabs .cmpTab[data-rtab="starter"]')?.click();
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const r2 = document.getElementById('ovBox')?.getBoundingClientRect();
      const starterCnt = document.querySelectorAll('#relicBody .relicCmpCard').length;
      document.querySelector('#relicTabs .cmpTab[data-rtab="basic"]')?.click();
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const subCnt = document.querySelectorAll('#relicSubTabs .cmpSubTab').length;
      const basicCnt = document.querySelectorAll('#relicBody .relicCmpCard').length;
      document.querySelector('#relicBody .relicCmpCard')?.click();
      const detOpen = !!document.getElementById('cmpDetailPop');
      document.getElementById('cmpDetClose')?.click();
      const detClosed = !document.getElementById('cmpDetailPop');
      document.querySelector('.cmpSwBtn[data-cmpmode="potions"]')?.click();
      const switchedToPotions = !!document.getElementById('potionBody');
      document.getElementById('cmpBack')?.click();
      const titleEncyc = !!document.getElementById('ovEncyclopedia')
        && !document.getElementById('ovCards')
        && !document.getElementById('ovRelics')
        && !document.getElementById('ovPotions');
      return {
        topDelta: r1 && r2 ? Math.abs(r1.top - r2.top) : 999,
        heightDelta: r1 && r2 ? Math.abs(r1.height - r2.height) : 999,
        starterCnt, subCnt, basicCnt, detOpen, detClosed, switchedToPotions, titleEncyc,
      };
    })()`);
    assert(inter.topDelta <= 1 && inter.heightDelta <= 1, `${scene}: 切换至短分类框体下沉/位移 topDelta=${inter.topDelta} heightDelta=${inter.heightDelta}`);
    assert(inter.starterCnt === 10 && inter.subCnt === 4 && inter.basicCnt === 101, `${scene}: 遗物子筛选异常 (${JSON.stringify(inter)})`);
    assert(inter.detOpen && inter.detClosed, `${scene}: 遗物详情弹层开关异常`);
    assert(inter.switchedToPotions, `${scene}: 顶栏一键切换至药水图鉴失败`);
    assert(inter.titleEncyc, `${scene}: 首页三入口未合并为单一「百科」按钮`);
    return shotPath;
  } else if (scene === 'potions' || scene === 'potions-mobile') {
    const info = await cdp.evalJs(`(async () => {
      document.getElementById('mapPanel')?.classList.remove('on');
      CMP.potionTab = 'all';
      showPotionCompendium();
      await new Promise((r) => setTimeout(r, 80));
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const cards = [...document.querySelectorAll('#potionBody .potionCmp')];
      const imgs = cards.map((c) => c.querySelector('img.piImg')).filter(Boolean);
      await Promise.all(imgs.map((img) => new Promise((resolve) => {
        img.loading = 'eager';
        if (img.complete && img.naturalWidth > 0) return resolve();
        const done = () => resolve();
        img.addEventListener('load', done, { once: true });
        img.addEventListener('error', done, { once: true });
        setTimeout(done, 4000);
      })));
      const broken = imgs.filter((i) => !i.complete || i.naturalWidth === 0).length;
      const txtAll = document.getElementById('potionBody')?.textContent || '';
      return {
        cmpMode: document.getElementById('ovBox')?.classList.contains('cmpMode'),
        count: cards.length,
        imgCount: imgs.length,
        broken,
        hasXianxiaNames: /离火丹液/.test(txtAll) && /气血琼露/.test(txtAll) && /蟠桃仙酿/.test(txtAll),
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
      };
    })()`);
    assert(info.cmpMode, `${scene}: #ovBox 未挂 cmpMode`);
    assert(info.count === 43, `${scene}: 药水总数应为 43，实际 ${info.count}`);
    assert(info.hasXianxiaNames, `${scene}: 药水未切换为修仙特色名称`);
    assert(info.broken === 0, `${scene}: 存在未加载药水图标 broken=${info.broken}`);
    assert(info.scrollW <= info.innerW + 1, `${scene}: 横向溢出 ${info.scrollW} > ${info.innerW}`);

    let shotPath = '';
    if (opts.shots) {
      shotPath = path.join(opts.outDir, `${scene}.png`);
      await cdp.shot(shotPath);
    }

    const inter = await cdp.evalJs(`(async () => {
      document.querySelector('#potionTabs .cmpTab[data-ptab="common"]')?.click();
      const cCnt = document.querySelectorAll('#potionBody .potionCmp').length;
      document.querySelector('#potionTabs .cmpTab[data-ptab="rare"]')?.click();
      const rCnt = document.querySelectorAll('#potionBody .potionCmp').length;
      document.querySelector('#potionBody .potionCmp')?.click();
      const detOpen = !!document.getElementById('cmpDetailPop');
      document.getElementById('cmpDetClose')?.click();
      const detClosed = !document.getElementById('cmpDetailPop');
      return { cCnt, rCnt, detOpen, detClosed };
    })()`);
    assert(inter.cCnt === 17 && inter.rCnt === 13, `${scene}: 药水稀有度筛选数量异常 (${JSON.stringify(inter)})`);
    assert(inter.detOpen && inter.detClosed, `${scene}: 药水详情弹层开关异常`);
    return shotPath;
  } else if (scene === 'reward' || scene === 'reward-mobile') {
    const setupExpr = `(() => {
      document.getElementById('mapPanel')?.classList.remove('on');
      G.run.phase = 'reward';
      G.run.currentType = 'battle';
      G.run.nodeCol = 0;
      G.run.nodeIndex = 0;
      G.run.potions = ['potion_fire'];
      G.run.lastPotion = 'potion_fairy';
      G.run.relicChoices = [];
      G.run.pendingRelicShow = [];
      G.run.pendingCardRewards = [];
      G.run.pendingPacks = null;
      G.run.pendingRareChoice = [];
      const clsCards = [...data.cards.values()].filter((c) => c.class === 'sword' && c.rarity !== 'basic' && c.type !== 'status' && c.type !== 'curse').slice(0, 3).map((c) => c.id);
      G.run.rewardChoices = [...clsCards, 'summon_wally'];
      showReward();
    })()`;
    const info = await cdp.evalJs(`(async () => {
      ${setupExpr};
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const box = document.getElementById('ovBox');
      const cards = [...document.querySelectorAll('#ovCards .card')];
      const potImg = document.querySelector('.rwPotCard img');
      return {
        rewardMode: !!box && box.classList.contains('rewardMode'),
        cardCount: cards.length,
        potImgOk: !potImg || (potImg.complete && potImg.naturalWidth > 0),
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
      };
    })()`);
    assert(info.rewardMode, `${scene}: #ovBox 未挂 rewardMode`);
    assert(info.cardCount === 4, `${scene}: 奖励卡牌应为 4 张，实际 ${info.cardCount}`);
    assert(info.potImgOk, `${scene}: 药水图片未加载完成`);
    assert(info.scrollW <= info.innerW + 1, `${scene}: 横向溢出 ${info.scrollW} > ${info.innerW}`);

    let shotPath = '';
    if (opts.shots) {
      shotPath = path.join(opts.outDir, `${scene}.png`);
      await cdp.shot(shotPath);
    }

    // 回归 A：先选卡 → 仅剩药水 → 领药水 → 自动关闭奖励并进入地图（绝无空壳奖励弹窗）
    const regA = await cdp.evalJs(`(() => {
      document.querySelector('#ovCards .card')?.click();
      const midCards = document.querySelectorAll('#ovCards .card').length;
      const midPot = !!document.getElementById('ovTakePotion');
      const midOvOn = document.getElementById('ov').classList.contains('on');
      document.getElementById('ovTakePotion')?.click();
      return {
        midCards,
        midPot,
        midOvOn,
        endOvOn: document.getElementById('ov').classList.contains('on'),
        endMapOn: document.getElementById('mapPanel').classList.contains('on'),
      };
    })()`);
    assert(regA.midOvOn && regA.midCards === 0 && regA.midPot, `${scene} 回归A中段异常: ${JSON.stringify(regA)}`);
    assert(!regA.endOvOn && regA.endMapOn, `${scene} 回归A结束后出现滞留空弹窗或未回地图: ${JSON.stringify(regA)}`);

    // 回归 B：先领药水 → 仅剩卡牌 → 选卡 → 自动关闭奖励并进入地图
    await prepareRun(cdp);
    const regB = await cdp.evalJs(`(() => {
      ${setupExpr};
      document.getElementById('ovTakePotion')?.click();
      const midCards = document.querySelectorAll('#ovCards .card').length;
      const midPot = !!document.getElementById('ovTakePotion');
      const midOvOn = document.getElementById('ov').classList.contains('on');
      document.querySelector('#ovCards .card')?.click();
      return {
        midCards,
        midPot,
        midOvOn,
        endOvOn: document.getElementById('ov').classList.contains('on'),
        endMapOn: document.getElementById('mapPanel').classList.contains('on'),
      };
    })()`);
    assert(regB.midOvOn && !regB.midPot && regB.midCards === 4, `${scene} 回归B中段异常: ${JSON.stringify(regB)}`);
    assert(!regB.endOvOn && regB.endMapOn, `${scene} 回归B结束后出现滞留空弹窗或未回地图: ${JSON.stringify(regB)}`);

    return shotPath;
  } else if (scene === 'event' || scene === 'event-mobile') {
    const info = await cdp.evalJs(`(async () => {
      document.getElementById('mapPanel')?.classList.remove('on');
      G.run.phase = 'event';
      G.run.act = 1;
      G.run.eventId = 'sts2_unrest_site';
      G.run.seenEvents = [];
      showEvent();
      await new Promise((r) => setTimeout(r, 80));
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const box = document.getElementById('ovBox');
      const img = document.querySelector('.evArtCol img');
      const opts = document.querySelectorAll('#ovOpts .evOpt');
      const negs = document.querySelectorAll('.evNeg');
      const poss = document.querySelectorAll('.evPos');
      return {
        eventMode: !!box && box.classList.contains('eventMode'),
        imgOk: !!img && img.complete && img.naturalWidth > 0,
        optCount: opts.length,
        negCount: negs.length,
        posCount: poss.length,
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
      };
    })()`);
    assert(info.eventMode, `${scene}: #ovBox 未挂 eventMode`);
    assert(info.imgOk, `${scene}: 奇遇插画未加载完成`);
    assert(info.optCount >= 2, `${scene}: 选项不足 (${info.optCount})`);
    assert(info.negCount >= 1 && info.posCount >= 1, `${scene}: 语义分色未命中 neg=${info.negCount} pos=${info.posCount}`);
    assert(info.scrollW <= info.innerW + 1, `${scene}: 横向溢出 ${info.scrollW} > ${info.innerW}`);

    let shotPath = '';
    if (opts.shots) {
      shotPath = path.join(opts.outDir, `${scene}.png`);
      await cdp.shot(shotPath);
    }

    const resOk = await cdp.evalJs(`(() => {
      document.querySelector('#ovOpts .evOpt:not(:disabled)')?.click();
      const box = document.getElementById('ovBox');
      return !!box && box.classList.contains('eventResMode') && !!document.querySelector('.evResStatus');
    })()`);
    assert(resOk, `${scene}: 点击事件选项后结算页异常`);
    return shotPath;
  }

  let shotPath = '';
  if (opts.shots) {
    shotPath = path.join(opts.outDir, `${scene}.png`);
    await cdp.shot(shotPath);
  }
  return shotPath;
}

async function main() {
  const t0 = Date.now();
  const opts = parseArgs(process.argv.slice(2));
  let srvWrap = null;
  const cdp = new CdpSession(findBrowserBin());

  try {
    let targetUrl = opts.url;
    if (!targetUrl) {
      srvWrap = await startStaticServer();
      targetUrl = srvWrap.url;
    }
    await cdp.start(targetUrl);

    for (const sc of opts.scenes) {
      const ts = Date.now();
      const shotPath = await runScene(cdp, sc, opts);
      const dt = ((Date.now() - ts) / 1000).toFixed(2);
      console.log(`✔ [${sc}] PASS (${dt}s)${shotPath ? ' -> ' + shotPath : ''}`);
    }

    assert(cdp.consoleErrors.length === 0, `控制台/JS 异常 (${cdp.consoleErrors.length}): ${cdp.consoleErrors.join(' | ')}`);
    assert(cdp.httpErrors.length === 0, `HTTP 错误 (${cdp.httpErrors.length}): ${cdp.httpErrors.join(' | ')}`);

    const total = ((Date.now() - t0) / 1000).toFixed(2);
    console.log(`\n✅ 全部 ${opts.scenes.length} 个场景验收通过（总耗时 ${total}s，控制台异常 0，HTTP 异常 0）`);
  } finally {
    await cdp.close();
    if (srvWrap) srvWrap.server.close();
  }
}

main().catch((err) => {
  console.error('❌ 验收失败:', err && err.message ? err.message : err);
  process.exit(1);
});
