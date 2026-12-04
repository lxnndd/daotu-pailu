// 用本机 Edge 的无头模式给打包产物截图，绕过 bsk 浏览器扩展。
// 用法：node tools/_shot.mjs <场景> <输出png>
//   场景：class(选职业) | battle(战斗) | hand(战斗+药水+升级牌) | upgrade(参悟有成)
//         map(路线地图+信息条) | deck(卡组) | reward(战后三选一) | bossreward(Boss 保底金卡)
//         event(事件) | shop(商店) | rest(休息) | pick(删卡选牌) | intent(敌人意图)
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const root = resolve(import.meta.dirname, '..');
const action = process.argv[2] ?? 'class';
const out = resolve(root, process.argv[3] ?? 'web/_shot.png');
// 手机验收：SHOT_SIZE=780x1688 SHOT_DSF=2 node tools/_shot.mjs battle web/_m.png
// **为什么要这么写**：Windows 上窗口有最小宽度（约 500px），`--window-size=390,844`
// 会被系统顶到 492，于是 CSS 视口变成 492 而不是 390，媒体查询根本进不去。
// 所以改成「窗口开 780 物理像素 + devicePixelRatio=2」，CSS 视口才是真正的 390。
const SIZE = process.env.SHOT_SIZE ?? '1028,940';
// SHOT_FRESH=1：每次用全新的浏览器 profile（localStorage 干净，避免上次存档把场景顶掉）
const FRESH = process.env.SHOT_FRESH;
const DSF = process.env.SHOT_DSF ?? '1';

const CLS_IDX = Number(process.env.SHOT_CLS || 0);
const START = `document.querySelectorAll('.classCard')[${CLS_IDX}].click();
    setTimeout(()=>{ const b=document.querySelector('#ovStartRelics .relicPick'); if(b) b.click(); },150);
    setTimeout(()=>{ const p=document.querySelector('#ovBox button.primary'); if(p) p.click(); },280);
    setTimeout(()=>{ const p2=document.querySelector('#ovBox button.primary'); if(p2) p2.click(); },400);
    setTimeout(()=>{ const r=document.querySelector('.mNode.reach'); if(r) r.click(); },640);
    setTimeout(()=>{ const r=document.querySelector('.mNode.reach'); if(r) r.click(); },920);`;
const SCENES = {
  potions: `setTimeout(()=>{ showPotionCompendium(); }, 400);`,
  potionsbottom: `setTimeout(()=>{ showPotionCompendium(); setTimeout(()=>{ const b=document.getElementById('ovBox'); if(b) b.scrollTop=b.scrollHeight; }, 400); }, 400);`,
  // ── v181 手机点选查看（SHOT_FRAME=390x844 才是真手机视口；iframe 里初始化慢，各步从 300ms 起）──
  mfight: `setTimeout(()=>{
    const tap2=(el)=>{ if(el){ el.click(); el.click(); } };
    tap2(document.querySelector('.classCard'));
    setTimeout(()=>{ tap2(document.querySelector('#ovStartRelics .relicPick')); },450);
    setTimeout(()=>{ const p=document.querySelector('#ovBox button.primary'); if(p) p.click(); },750);
    const go=()=>{
      if(G.state) return;
      // 只点战斗节点：随机点到事件/奖励会把战斗界面顶掉
      const n=document.querySelector('.mNode.t-battle.reach');
      if(n) n.click();
    };
    setTimeout(go,900);
    setTimeout(go,1150);
    setTimeout(go,1400);
    setTimeout(go,1650);
    setTimeout(go,1900);
    setTimeout(go,2150);
    setTimeout(go,2400);
    setTimeout(go,2650);
    setTimeout(()=>{ const b=[...document.querySelectorAll("#ovBox button")].find(e=>/收下|继续|离开/.test(e.textContent)); if(b) b.click(); },2450); }, 300);`,
  // 只验证奖励面板卡尺寸（手机压缩档），不依赖真实流程
  // v187：测试台进战斗后点开「抽牌堆」按钮，验证牌堆查看面板
  pileopen: `(function(){ const cls=__CLS__;
    const open=()=>{ if (typeof showTestSetup==='function') showTestSetup(); };
    setTimeout(open, 120);
    setTimeout(()=>{ const b=document.querySelectorAll('#ovBox [data-cls]')[cls]; if(b) b.click(); }, 320);
    setTimeout(()=>{ const b=document.getElementById('testStart'); if(b) b.click(); }, 640);
    setTimeout(()=>{ const st=G.state; if(st){ if (typeof hideOverlay==='function') hideOverlay(); render(); } }, 1600);
    setTimeout(()=>{ document.querySelectorAll('[data-pile="draw"]')[0]?.click(); }, 2200); })();`,
  unitattack: `(function(){
    setTimeout(()=>{ if(typeof showTestSetup==='function') showTestSetup(); }, 120);
    setTimeout(()=>{ const b=document.querySelectorAll('#ovBox [data-cls]')[0]; if(b) b.click(); }, 320);
    setTimeout(()=>{ const b=document.getElementById('testStart'); if(b) b.click(); }, 640);
    setTimeout(()=>{
      const st=G.state; if(!st) return; hideOverlay();
      st.summons=[{uid:901,defId:'summon_wally',kind:'minion',atk:3,hp:1,maxHp:1,canAttack:true,hasAttacked:false,statuses:new Map(),buffs:[],decayTurns:0,summonedThisTurn:false,race:'mech'}];
      render();
      const show=(t)=>{ const el=document.createElement('div'); el.style.cssText='position:fixed;left:10px;top:110px;z-index:99999;background:#5a1010;color:#fff;font-size:14px;line-height:1.4;padding:10px;max-width:1000px;white-space:pre-wrap;border:1px solid #c33'; el.id='dbg'; el.textContent=t; document.body.appendChild(el); };
      setTimeout(()=>{
        const g=()=>window.G;
        try {
          const before={hp:G.state.enemies[0].hp};
          doMinionAttack(901, G.state.enemies[0]);
          const after={hp:G.state.enemies[0].hp, atk:G.state.summons[0] && G.state.summons[0].hasAttacked};
          show('RES hp '+before.hp+'->'+after.hp+' used='+after.atk);
        } catch(e){ show('ERR '+e.message+String.fromCharCode(10)+e.stack); }
      }, 400);
    }, 1600); })();`,
  layoutprobe: `(function(){
    const log=[];
    const mk=(t,x,y)=>new PointerEvent(t,{bubbles:true,cancelable:true,clientX:x,clientY:y,pointerId:1,pointerType:'mouse',button:0,buttons:1});
    const rect=(sel)=>{const e=document.querySelector(sel); if(!e) return null; const r=e.getBoundingClientRect(); return [Math.round(r.left),Math.round(r.top),Math.round(r.width),Math.round(r.height)];};
    const snap=()=>({hand:rect('#handRow'),sum:rect('#summons'),en:rect('#enemies'),bw:document.body.clientWidth,vw:innerWidth,sw:document.documentElement.scrollWidth,sh:document.documentElement.scrollHeight,ch:document.documentElement.clientHeight});
    const show=(t)=>{ let el=document.getElementById('dbg'); if(!el){el=document.createElement('div'); el.id='dbg'; el.style.cssText='position:fixed;left:8px;top:100px;z-index:99999;background:#101418;color:#dfe;font:12px/1.45 monospace;padding:8px;white-space:pre-wrap;max-width:1000px;border:1px solid #456'; document.body.appendChild(el);} el.textContent=t; };
    setTimeout(()=>{ if(typeof showTestSetup==='function') showTestSetup(); }, 120);
    setTimeout(()=>{ const b=document.querySelectorAll('#ovBox [data-cls]')[0]; if(b) b.click(); }, 320);
    setTimeout(()=>{ const b=document.getElementById('testStart'); if(b) b.click(); }, 640);
    setTimeout(()=>{
      const st=G.state; if(!st){ document.title='NOSTATE'; return; }
      hideOverlay();
      st.summons=[{uid:901,defId:'summon_wally',kind:'minion',atk:3,hp:1,maxHp:1,canAttack:true,hasAttacked:false,statuses:new Map(),buffs:[],decayTurns:0,summonedThisTurn:false,race:'mech'}];
      render();
      setTimeout(()=>{
        const unit=document.querySelector('#summons .unit[data-uid]');
        const enemy=document.querySelector('#enemies .enemy');
        if(!unit||!enemy){ show('NO unit/enemy'); return; }
        const ur=unit.getBoundingClientRect(), er=enemy.getBoundingClientRect();
        const s0=snap();
        unit.dispatchEvent(mk('pointerdown',ur.left+ur.width/2,ur.top+ur.height/2));
        const g0=document.getElementById('handRow')?null:null;
        unit.dispatchEvent(mk('pointermove',er.left+er.width/2,er.top+er.height/2));
        const s1=snap();
        const ghost=document.querySelector('.unit.ghost');
        const gr=ghost?[Math.round(ghost.getBoundingClientRect().left),Math.round(ghost.getBoundingClientRect().top)]:null;
        log.push('UNIT before '+JSON.stringify(s0));
        log.push('UNIT  after '+JSON.stringify(s1));
        log.push('ghost='+JSON.stringify(gr)+' scrollbarsH='+(document.documentElement.scrollHeight>document.documentElement.clientHeight));
        cancelDrag(); render();
        setTimeout(()=>{
          const st2=G.state;
          st2.hand=[{uid:9500,defId:'summon_wally',upgraded:false,costOverride:null}];
          st2.energy=9; st2.energyMax=9; render();
          setTimeout(()=>{
            const card=document.querySelector('#hand .card');
            if(!card){ log.push('NO hand card'); show(log.join(String.fromCharCode(10))); return; }
            const cr=card.getBoundingClientRect();
            const h0=snap();
            card.dispatchEvent(mk('pointerdown',cr.left+cr.width/2,cr.top+cr.height/2));
            card.dispatchEvent(mk('pointermove',cr.left+cr.width/2,cr.top-140));
            const h1=snap();
            log.push('HAND before '+JSON.stringify(h0));
            log.push('HAND  after '+JSON.stringify(h1));
            show(log.join(String.fromCharCode(10)));
            cancelDrag();
          },350);
        },350);
      },350);
    }, 1600);
  })();`,
  unitdrag: `(function(){
    const D=[]; window.__drag=D;
    setTimeout(()=>{ if(typeof showTestSetup==='function') showTestSetup(); }, 120);
    setTimeout(()=>{ const b=document.querySelectorAll('#ovBox [data-cls]')[0]; if(b) b.click(); }, 320);
    setTimeout(()=>{ const b=document.getElementById('testStart'); if(b) b.click(); }, 640);
    setTimeout(()=>{
      const st=G.state; if(!st){ document.title='NOSTATE'; return; }
      hideOverlay();
      st.summons=[{uid:901,defId:'summon_wally',kind:'minion',atk:3,hp:1,maxHp:1,canAttack:true,hasAttacked:false,statuses:new Map(),buffs:[],decayTurns:0,summonedThisTurn:false,race:'mech'}];
      render();
      setTimeout(()=>{
        const unit=document.querySelector('#summons .unit[data-uid]');
        const enemy=document.querySelector('#enemies .enemy');
        if(!unit||!enemy){ document.title='NOEL'; return; }
        const ur=unit.getBoundingClientRect(), er=enemy.getBoundingClientRect();
        const ux=ur.left+ur.width/2, uy=ur.top+ur.height/2, ex=er.left+er.width/2, ey=er.top+er.height/2;
        const mk=(t,x,y)=>new PointerEvent(t,{bubbles:true,cancelable:true,clientX:x,clientY:y,pointerId:1,pointerType:'mouse',button:0,buttons:1});
        const hp0=st.enemies[0].hp;
        unit.dispatchEvent(mk('pointerdown',ux,uy));
        unit.dispatchEvent(mk('pointermove',ux,uy-30));
        unit.dispatchEvent(mk('pointermove',ex,ey));
        unit.dispatchEvent(mk('pointerup',ex,ey));
        setTimeout(()=>{
          const s2=G.state; const hp1=s2?s2.enemies[0].hp:hp0;
          const f=document.getElementById('flash')||document.getElementById('toast');
          if(f) f.textContent='drag:'+(hp1<hp0?'OK':'FAIL')+' '+hp0+'->'+hp1+' atk='+(s2&&s2.summons[0]?s2.summons[0].hasAttacked:'gone');
          document.title='drag '+(hp1<hp0?'OK':'FAIL');
        }, 250);
      }, 350);
    }, 1600); })();`,
  // 按 SHOT_CLS 选职业进测试台战斗，用来看五个职业的战斗背景
  clsbg: `(function(){ const cls=__CLS__;
    setTimeout(()=>{ if(typeof showTestSetup==='function') showTestSetup(); }, 120);
    setTimeout(()=>{ const b=document.querySelectorAll('#ovBox [data-cls]')[cls]; if(b) b.click(); }, 320);
    setTimeout(()=>{ const b=document.getElementById('testStart'); if(b) b.click(); }, 640);
    setTimeout(()=>{ hideOverlay(); }, 1600); })();`,
  unitmin: `(function(){ setTimeout(()=>{ if(typeof showTestSetup==='function') showTestSetup(); }, 120); setTimeout(()=>{ const b=document.querySelectorAll('#ovBox [data-cls]')[0]; if(b) b.click(); }, 320); setTimeout(()=>{ const b=document.getElementById('testStart'); if(b) b.click(); }, 640); setTimeout(()=>{ const st=G.state; if(!st) return; hideOverlay(); st.summons=[{uid:901,defId:'summon_wally',kind:'minion',atk:1,hp:1,maxHp:1,canAttack:true,hasAttacked:false},{uid:902,defId:'summon_mark999',kind:'minion',atk:8,hp:12,maxHp:12,canAttack:false,hasAttacked:true}]; render(); }, 1600); })();`,
  benchscroll: `setTimeout(()=>{ showTestSetup(); setTimeout(()=>{ const l=document.querySelector('.testList[data-list="cards"]'); if(l) l.scrollTop=l.scrollHeight; setTimeout(()=>{ const bs=[...document.querySelectorAll('.testList[data-list="cards"] [data-add]')]; const last=bs[bs.length-1]; if(last) last.click(); }, 500); }, 500); }, 300);`,
  cardsminion: `setTimeout(()=>{ showCompendium(); setTimeout(()=>{ const t=[...document.querySelectorAll('.cmpTab')].find(e=>/随从/.test(e.textContent)); if(t) t.click(); setTimeout(()=>{ const b=document.getElementById('ovBox'); if(b) b.scrollTop=0; },700); },300); },300);`,
  mechfight: `setTimeout(()=>{
    const tap2=(el)=>{ if(el){ el.click(); el.click(); } };
    tap2(document.querySelector('.classCard'));
    setTimeout(()=>{ tap2(document.querySelector('#ovStartRelics .relicPick')); },450);
    setTimeout(()=>{ const p=document.querySelector('#ovBox button.primary'); if(p) p.click(); },750);
    setTimeout(()=>{ const r=document.querySelector('.mNode.t-battle.reach'); if(r) r.click(); },1100);
    setTimeout(()=>{
      if (!G.state) return;
      const ids=['summon_wally','summon_eve','summon_chaos_smith','summon_holy_water','summon_alphago'];
      G.state.hand = ids.map((id,i)=>({ uid: 9500+i, defId: id, upgraded: false, costOverride: null }));
      G.state.energy = 9; G.state.energyMax = 9;
      G.state.summons.push(makeSummon(data, 'summon_wally'));
      G.state.summons.push(makeSummon(data, 'summon_wally'));
      render();
    }, 1900);
  }, 300);`,
  mreward: `setTimeout(()=>{
    const mk=(id)=>{ const d=data.cards.get(id);
      return '<div class="card"><div class="cost">'+d.cost+'</div><div class="cn">'+cardName(id)+'</div>'
        +'<div class="ct">'+(TYPE_ZH[d.type]||d.type)+'</div><div class="cd">'+cardDesc(id)+'</div></div>'; };
    showOverlay('<h2>战斗胜利</h2><p class="rwTitle">选择一张卡加入卡组</p>'
      +'<div class="choiceRow" id="ovCards">'+[...data.cards.keys()].slice(0,3).map(mk).join('')+'</div>');
  }, 700);`,
  tapclass: `setTimeout(()=>{ const c=document.querySelector('.classCard'); if(c) c.click(); }, 700);`,
  // tap2：可操作元素在触屏模式下第一下被拦截，连点两下才生效
  tapshop: `setTimeout(()=>{
    const tap2=(el)=>{ if(el){ el.click(); el.click(); } };
    tap2(document.querySelector('.classCard'));
    setTimeout(()=>{ tap2(document.querySelector('#ovStartRelics .relicPick')); },450);
    setTimeout(()=>{ const p=document.querySelector('#ovBox button.primary'); if(p) p.click(); },750);
    setTimeout(()=>{ if(!G.run) return; G.busy=false; G.run.phase='map'; G.run.gold=299;
      G.run.potionSlots=2; G.run.potions=['potion_fire','potion_fairy'];
      G.run.relics.push('relic_membership_card');
      G.run.shop = buildShop(data, G.run, G.rng);
      showShop(); },1100);
    setTimeout(()=>{ const c=[...document.querySelectorAll('.shopIconCard')].find(e=>!e.classList.contains('sold')); if(c) c.click(); },1800); }, 300);`,
  tappotion: `setTimeout(()=>{
    const tap2=(el)=>{ if(el){ el.click(); el.click(); } };
    tap2(document.querySelector('.classCard'));
    setTimeout(()=>{ tap2(document.querySelector('#ovStartRelics .relicPick')); },450);
    setTimeout(()=>{ const p=document.querySelector('#ovBox button.primary'); if(p) p.click(); },750);
    setTimeout(()=>{ const r=document.querySelector('.mNode.reach'); if(r) r.click(); },1100);
    setTimeout(()=>{ if(!G.run) return; G.run.potions.push('potion_fire','potion_fairy'); render(); },1500);
    setTimeout(()=>{ const p=document.querySelector('.potion[data-id]'); if(p) p.click(); },1900); }, 300);`,
  tapdrop: `setTimeout(()=>{
    const tap2=(el)=>{ if(el){ el.click(); el.click(); } };
    tap2(document.querySelector('.classCard'));
    setTimeout(()=>{ tap2(document.querySelector('#ovStartRelics .relicPick')); },450);
    setTimeout(()=>{ const p=document.querySelector('#ovBox button.primary'); if(p) p.click(); },750);
    setTimeout(()=>{ const r=document.querySelector('.mNode.reach'); if(r) r.click(); },1100);
    setTimeout(()=>{ if(!G.run) return; G.run.potions.push('potion_fire','potion_fairy'); render(); },1500);
    setTimeout(()=>{ const p=document.querySelector('.potion[data-id]'); if(p) p.click(); },1800);
    setTimeout(()=>{ const b=document.querySelector('#tip [data-discard]'); if(b) b.click(); },1800); }, 300);`,
  tapdropok: `setTimeout(()=>{
    const tap2=(el)=>{ if(el){ el.click(); el.click(); } };
    tap2(document.querySelector('.classCard'));
    setTimeout(()=>{ tap2(document.querySelector('#ovStartRelics .relicPick')); },450);
    setTimeout(()=>{ const p=document.querySelector('#ovBox button.primary'); if(p) p.click(); },750);
    setTimeout(()=>{ const r=document.querySelector('.mNode.reach'); if(r) r.click(); },1100);
    setTimeout(()=>{ if(!G.run) return; G.run.potions.push('potion_fire','potion_fairy'); render(); },1500);
    setTimeout(()=>{ const p=document.querySelector('.potion[data-id]'); if(p) p.click(); },1750);
    setTimeout(()=>{ const b=document.querySelector('#tip [data-discard]'); if(b) b.click(); },2000);
    setTimeout(()=>{ const b=document.getElementById('ovDropYes'); if(b) b.click(); },2350); }, 300);`,
  // 桌面回归：mouseover 仍弹气泡（下方定位）
  hovertip: `setTimeout(()=>{${START}
    setTimeout(()=>{ G.busy=false; G.run.phase='map'; G.run.gold=299;
      G.run.potionSlots=2; G.run.potions=['potion_fire'];
      G.run.shop = buildShop(data, G.run, G.rng);
      showShop(); },1200);
    setTimeout(()=>{ const c=document.querySelector('.shopIconCard'); if(c) c.dispatchEvent(new MouseEvent('mouseover',{bubbles:true})); },1700); },80);`,
  battlemap: `setTimeout(()=>{ document.querySelectorAll('.classCard')[__CLS__].click();
    setTimeout(()=>{ const r=document.querySelector('.mNode.reach'); if(r) r.click(); }, 320);
    setTimeout(()=>{ const b=document.getElementById('btnMap'); if (b) b.click(); }, 1700); }, 80);`,
  mechhand: `(function(){ const cls=__CLS__;
    const open=()=>{ if (typeof showTestSetup==='function') showTestSetup(); };
    setTimeout(open, 120);
    setTimeout(()=>{ const b=document.querySelectorAll('#ovBox [data-cls]')[cls]; if(b) b.click(); }, 320);
    setTimeout(()=>{ const b=document.getElementById('testStart'); if(b) b.click(); }, 640);
    setTimeout(()=>{ const st=G.state; if(!st) return;
      if (typeof hideOverlay==='function') hideOverlay();
      st.hand=[{uid:9001,defId:'summon_wally'},{uid:9002,defId:'summon_eve'},{uid:9003,defId:'summon_alphago'},{uid:9004,defId:'summon_mark999'},{uid:9005,defId:'summon_rusty_shield'}];
      st.energy=10; render(); }, 1600); })();`,
  bench: `(function(){ const cls=__CLS__;
    const open=()=>{ if (typeof showTestSetup==='function') showTestSetup(); };
    setTimeout(open, 120);
    setTimeout(()=>{ const b=document.querySelectorAll('#ovBox [data-cls]')[cls]; if(b) b.click(); }, 320);
    setTimeout(()=>{ const b=document.getElementById('testStart'); if(b) b.click(); }, 640);
    setTimeout(()=>{ const st=G.state; if(st){ if (typeof hideOverlay==='function') hideOverlay(); render(); } }, 1600); })();`,
  // 手牌尺寸体检：随从牌 vs 普通牌同屏对比，并把 getBoundingClientRect 写到顶部条
  minionfit: `(function(){ const cls=__CLS__;
    const open=()=>{ if (typeof showTestSetup==='function') showTestSetup(); };
    setTimeout(open, 120);
    setTimeout(()=>{ const b=document.querySelectorAll('#ovBox [data-cls]')[cls]; if(b) b.click(); }, 320);
    setTimeout(()=>{ const b=document.getElementById('testStart'); if(b) b.click(); }, 640);
    setTimeout(()=>{ const st=G.state; if(!st) return;
      if (typeof hideOverlay==='function') hideOverlay();
      st.hand=[{uid:9001,defId:'summon_wally'},{uid:9002,defId:'sword_guard'},{uid:9003,defId:'summon_eve'},{uid:9004,defId:'sword_strike'},{uid:9005,defId:'summon_mark999'}];
      st.energy=10; render();
      const cards=[...document.querySelectorAll('#hand .card')];
      const rows=cards.map((c)=>{ const r=c.getBoundingClientRect();
        return (c.classList.contains('t-minion')?'M:':'N:')+Math.round(r.width)+'x'+Math.round(r.height)+'@'+Math.round(r.top); });
      const d=document.createElement('div');
      d.style.cssText='position:fixed;left:0;top:0;right:0;z-index:9999;background:#000;color:#0f0;font:12px/1.4 monospace;padding:6px;white-space:pre-wrap';
      d.textContent='FIT '+rows.join(' | ')+' | handH='+document.getElementById('hand').offsetHeight;
      document.body.appendChild(d);
    }, 1600); })();`,
  // 同 minionfit，但不打印尺寸浮层（用于给用户看的干净截图）
  minionmix: `(function(){ const cls=__CLS__;
    const open=()=>{ if (typeof showTestSetup==='function') showTestSetup(); };
    setTimeout(open, 120);
    setTimeout(()=>{ const b=document.querySelectorAll('#ovBox [data-cls]')[cls]; if(b) b.click(); }, 320);
    setTimeout(()=>{ const b=document.getElementById('testStart'); if(b) b.click(); }, 640);
    setTimeout(()=>{ const st=G.state; if(!st) return;
      if (typeof hideOverlay==='function') hideOverlay();
      st.hand=[{uid:9001,defId:'summon_wally'},{uid:9002,defId:'sword_guard'},{uid:9003,defId:'summon_eve'},{uid:9004,defId:'sword_strike'},{uid:9005,defId:'summon_mark999'}];
      st.energy=10; render();
    }, 1600); })();`,
  rune2: `setTimeout(()=>{ document.querySelectorAll('.classCard')[__CLS__].click();
    setTimeout(()=>{ const b=document.querySelector('#ovStartRelics .relicPick'); if(b)b.click(); },150);
    setTimeout(()=>{ const p=document.querySelector('#ovBox button.primary'); if(p)p.click(); },300);
    setTimeout(()=>{ const p2=document.querySelector('#ovBox button.primary'); if(p2)p2.click(); },460);
    setTimeout(()=>{ const r=document.querySelector('.mNode.reach'); if(r)r.click(); },680);
    setTimeout(()=>{ const r=document.querySelector('.mNode.reach'); if(r)r.click(); },940);
    setTimeout(()=>{ let n=0; const t=setInterval(()=>{ n++;
      if (G.state) { clearInterval(t);
        const st=G.state;
        st.summons.push({uid:9001,defId:'summon_rune_totem',kind:'rune',hp:1,maxHp:1,atk:0,canAttack:false,hasAttacked:false,statuses:new Map(),decayTurns:2});
        st.summons.push({uid:9002,defId:'summon_frost_rune',kind:'rune',hp:1,maxHp:1,atk:0,canAttack:false,hasAttacked:false,statuses:new Map(),decayTurns:1});
        st.summons.push({uid:9003,defId:'summon_mini_slime',kind:'minion',hp:2,maxHp:2,atk:2,canAttack:true,hasAttacked:false,statuses:new Map()});
        if (typeof hideOverlay==='function') hideOverlay(); render(); return; }
      const r=document.querySelector('.mNode.reach'); if(r) r.click();
      if (n>40) clearInterval(t);
    }, 140); }, 1600); }, 80);`,
  // 奖励三选一里混入随从牌：验证 180px 卡位里随从卡不再比其它卡窄/高
  minionreward: `setTimeout(()=>{ document.querySelectorAll('.classCard')[0].click();
    setTimeout(()=>{ hideOverlay();
      G.run.rewardChoices=['summon_wally','summon_eve','sword_strike'];
      G.run.lastPotion='potion_heal_small';
      showReward(); }, 320); }, 80);`,
  reward2: `setTimeout(()=>{ document.querySelectorAll('.classCard')[0].click();
    setTimeout(()=>{ hideOverlay();
      G.run.rewardChoices=['sword_strike','sword_guard','sword_thrust'];
      G.run.lastPotion='potion_heal_small';
      showReward(); }, 320); }, 80);`,
  resumefixed: `setTimeout(()=>{ resumeTip = { run: { classId:'sword', act:1, nodeIndex:3, hp:80, maxHp:90, gold:120, deck:[], ascension:0 } }; showClassSelect(); },120);`,
  scissors: `setTimeout(()=>{ document.querySelectorAll('.classCard')[0].click();
    setTimeout(()=>{ hideOverlay(); G.run.relicChoices=['relic_precise_scissors'];
      showRelicPick(()=>playerStartPending(()=>step()));
      setTimeout(()=>{ const b=document.querySelector('#ovStartRelics .relicPick'); if(b) b.click(); },200);
      setTimeout(()=>{ const b=document.querySelector('#ovBox button.primary'); if(b) b.click(); },600); },220); },80);`,
  scrollbox: `setTimeout(()=>{ document.querySelectorAll('.classCard')[0].click();
    setTimeout(()=>{ hideOverlay(); G.run.relicChoices=['relic_scroll_boxes'];
      showRelicPick(()=>playerStartPending(()=>step()));
      setTimeout(()=>{ const b=document.querySelector('#ovStartRelics .relicPick'); if(b) b.click(); },200);
      setTimeout(()=>{ const b=document.querySelector('#ovBox button.primary'); if(b) b.click(); },650);
      setTimeout(()=>{ const b=document.querySelector('#ovBox .packCol'); if(b) b.click(); },1100); },220); },80);`,
  startpending: `setTimeout(()=>{ document.querySelectorAll('.classCard')[0].click();
    setTimeout(()=>{ hideOverlay(); G.run.relicChoices=['relic_hefty_tablet'];
      showRelicPick(()=>playerStartPending(()=>step()));
      setTimeout(()=>{ const b=document.querySelector('#ovStartRelics .relicPick'); if(b) b.click(); },200);
      setTimeout(()=>{ const b=document.querySelector('#ovBox button.primary'); if(b) b.click(); },700);
      setTimeout(()=>{ const b=document.querySelector('#ovRare .card'); if(b) b.click(); },1100); },220); },80);`,
  class: '',
  classasc: `setTimeout(()=>{ const d=document.querySelector('.titleAsc'); if(d) d.open=true; },260);`,
  cards: `setTimeout(()=>{ document.getElementById('ovCards').click(); },120);`,
  relics: `setTimeout(()=>{ document.getElementById('ovRelics').click(); },120);`,
  cardsneutral: `setTimeout(()=>{ document.getElementById('ovCards').click();
    setTimeout(()=>{ const t=[...document.querySelectorAll('#cmpTabs .cmpTab')].find((e)=>/中立/.test(e.textContent)); if(t) t.click(); setTimeout(()=>{ const b=document.getElementById('ovBox'); if(b) b.scrollTop=0; },600); },90); },120);`,
  cardsneutralbottom: `setTimeout(()=>{ document.getElementById('ovCards').click();
    setTimeout(()=>{ const t=[...document.querySelectorAll('#cmpTabs .cmpTab')].find((e)=>/中立/.test(e.textContent)); if(t) t.click(); setTimeout(()=>{ const b=document.getElementById('ovBox'); if(b) b.scrollTop=b.scrollHeight; },600); },90); },120);`,
  cardsneutralrare: `setTimeout(()=>{ document.getElementById('ovCards').click();
    setTimeout(()=>{ const t=[...document.querySelectorAll('#cmpTabs .cmpTab')].find((e)=>/中立/.test(e.textContent)); if(t) t.click(); setTimeout(()=>{ const b=document.getElementById('ovBox'); if(b) b.scrollTop=Math.max(0,b.scrollHeight-2400); },600); },90); },120);`,
  relicsbasic: `setTimeout(()=>{ document.getElementById('ovRelics').click();
    setTimeout(()=>{ const t=document.querySelector('#relicTabs [data-rtab="basic"]'); if(t) t.click(); },200); },120);`,
  relicsbasicmid: `setTimeout(()=>{ document.getElementById('ovRelics').click();
    setTimeout(()=>{ const t=document.querySelector('#relicTabs [data-rtab="basic"]'); if(t) t.click(); setTimeout(()=>{ const b=document.getElementById('ovBox'); if(b) b.scrollTop=1100; },400); },200); },120);`,
  relicsstarter: `setTimeout(()=>{ document.getElementById('ovRelics').click();
    setTimeout(()=>{ const t=document.querySelector('#relicTabs [data-rtab="starter"]'); if(t) t.click(); },200); },120);`,
  testpotion: `setTimeout(()=>{ showTestSetup(); setTimeout(()=>{ TEST_SETUP.potions=['potion_heal_small','potion_strength','potion_energy']; showTestSetup(); },400); },300);`,
  testpotionfight: `setTimeout(()=>{ showTestSetup(); setTimeout(()=>{ TEST_SETUP.potions=['potion_heal_small','potion_strength','potion_energy']; const b=document.getElementById('testStart'); if(b) b.click(); },700); },300);`,
  cardcls: `setTimeout(()=>{ document.getElementById('ovCards').click();
    setTimeout(()=>{ const t=[...document.querySelectorAll('#cmpTabs .cmpTab')].find((e)=>e.dataset.t==='talisman'); if(t) t.click(); setTimeout(()=>{ const b=document.getElementById('ovBox'); if(b) b.scrollTop=b.scrollHeight; },600); },90); },120);`,
  cardfind: `setTimeout(()=>{ document.getElementById('ovCards').click();
    setTimeout(()=>{ const b=document.getElementById('cmpSearch'); b.value='格挡'; b.oninput(); },90); },120);`,
  shields: `setTimeout(()=>{${START}
    setTimeout(()=>{ if (G.state) { G.state.player.block = 7; G.state.enemies.forEach((e)=>{ if(e.hp>0) e.block = 5; }); render(); } },1200);},80);`,

  battle: `setTimeout(()=>{${START}
    setTimeout(()=>{ const r=document.querySelector('.mNode.reach'); if(r) r.click(); },620);
    setTimeout(()=>{ const r=document.querySelector('.mNode.reach'); if(r) r.click(); },900);
    setTimeout(()=>{ const r=document.querySelector('.mNode.reach'); if(r) r.click(); },90);
    setTimeout(()=>{ G.run.potions.push('potion_fire','potion_fairy'); G.run.gold=184; render(); },200);},80);`,
  mhand: `setTimeout(()=>{${START}
    setTimeout(()=>{ const r=document.querySelector('.mNode.reach'); if(r) r.click(); },90);
    setTimeout(()=>{
      if (!G.state) return;
      const ids=['summon_voidwalker','summon_goldshire_footman','summon_argent_squire','summon_stonetusk_boar','summon_young_dragonhawk'];
      G.state.hand = ids.map((id)=>({ uid: 9000+ids.indexOf(id), defId: id, upgraded: false, costOverride: null }));
      G.state.energy = 9; G.state.energyMax = 9;
      render();
    },700);
    setTimeout(()=>{
      if (!G.state) return;
      const ids=['summon_voidwalker','summon_mogushan_warden','summon_argent_squire','summon_stonetusk_boar','summon_young_dragonhawk'];
      G.state.hand = ids.map((id)=>({ uid: 9100+ids.indexOf(id), defId: id, upgraded: false, costOverride: null }));
      G.state.energy = 9; G.state.energyMax = 9;
      render();
    },1000);},80);`,
  minions: `setTimeout(()=>{${START}
    setTimeout(()=>{ const r=document.querySelector('.mNode.reach'); if(r) r.click(); },90);
    setTimeout(()=>{
      if (!G.state) return;
      ['summon_guardian_lion','summon_sword_servant','summon_spirit_fox'].forEach((id)=>{
        const s = makeSummon(data, id); G.state.summons.push(s);
      });
      ['summon_rune_totem','summon_thunder_seal'].forEach((id)=>{
        const s = makeSummon(data, id); G.state.summons.push(s);
      });
      G.state.summons[0].canAttack = true;
      G.state.summons[1].canAttack = true;
      G.atkMinion = G.state.summons[1].uid;
      render();
    },220);},80);`,
  hand: `setTimeout(()=>{${START}
    setTimeout(()=>{ const r=document.querySelector('.mNode.reach'); if(r) r.click(); },90);
    setTimeout(()=>{ G.run.potions.push('potion_fire','potion_fairy'); G.run.gold=184;
      if (G.state) { G.state.hand[0] && (G.state.hand[0].upgraded=true);
                     G.state.hand[2] && (G.state.hand[2].upgraded=true);
                     G.state.hand[4] && (G.state.hand[4].upgraded=true); }
      render(); },200);},80);`,
  upgrade: `setTimeout(()=>{${START}
    setTimeout(()=>{ G.run.upgraded.push('sword_strike'); showUpgraded('sword_strike'); },90);},80);`,
  potionbag: `setTimeout(()=>{${START}
    setTimeout(()=>{ G.busy=false; G.run.phase='map'; G.run.nodeCol=-1; G.run.nodeIndex=1;
      G.run.potionSlots=3; G.run.potions=['potion_heal_small','potion_fire','potion_fairy'];
      showPotionBag(); },1200);},80);`,

  map: `setTimeout(()=>{${START}
    setTimeout(()=>{ G.busy=false; G.run.phase='map'; G.run.nodeCol=-1; G.run.nodeIndex=1;
      G.run.fromCol=0; G.run.hp=Math.round(G.run.maxHp*0.72); G.run.gold=184;
      G.run.potions.push('potion_fire','potion_fairy');
      G.run.relics.push(...[...data.relics.keys()].filter((r)=>data.relics.get(r).rarity!=='basic').slice(0,5));
      G.run.path=[{act:1,row:0,col:0,type:'battle'}]; step(); },1200);},80);`,
  relicpick: `setTimeout(()=>{
    document.querySelectorAll('.classCard')[0].click();
    setTimeout(()=>{ G.run.relicChoices=['relic_akabeko','relic_anchor','relic_lantern']; showRelicPick(()=>{}); },420);
  },80);`,
  relicpickclick: `setTimeout(()=>{
    document.querySelectorAll('.classCard')[0].click();
    setTimeout(()=>{ G.run.relicChoices=['relic_akabeko','relic_anchor','relic_lantern']; showRelicPick(()=>{}); },420);
    setTimeout(()=>{ const b=document.querySelector('#ovStartRelics .relicPick'); if(b) b.click(); },1100);
  },80);`,
  relicgained: `setTimeout(()=>{
    document.querySelectorAll('.classCard')[0].click();
    setTimeout(()=>{ showRelicGained('relic_akabeko', ()=>{}); },420);
  },80);`,
  pick: `setTimeout(()=>{${START}
    setTimeout(()=>{ G.run.gold=300;
      G.run.pendingChoice={kind:'remove',count:2};
      const pool=[...data.cards.values()].filter(c=>c.type!=='status').map(c=>c.id);
      for(let i=0;i<5;i++) G.run.deck.push(pool[(i*13+2)%pool.length]);
      showRemovalPick(()=>{}); },110);},80);`,
  bossreward: `setTimeout(()=>{${START}
    setTimeout(()=>{ const r=document.querySelector('.mNode.reach'); if(r) r.click(); },90);
    setTimeout(()=>{ G.run.gold=300; G.run.currentType='boss';
      G.run.relics.push([...data.relics.keys()].filter((x)=>data.relics.get(x).rarity!=='basic')[1]);
      G.state.enemies.forEach(e=>{e.hp=0;}); G.state.phase='victory'; onBattleEnd(); },200);},80);`,
  deck: `setTimeout(()=>{${START}
    setTimeout(()=>{
      G.run.gold=184;
      const pool=[...data.cards.values()].filter(c=>c.type!=='status'&&c.type!=='curse').map(c=>c.id);
      for(let i=0;i<18;i++) G.run.deck.push(pool[(i*17+3)%pool.length]);
      showDeck();
    },1700);},80);`,
  reward: `setTimeout(()=>{${START}
    setTimeout(()=>{ const r=document.querySelector('.mNode.reach'); if(r) r.click(); },90);
    setTimeout(()=>{ G.run.gold=184; G.state.enemies.forEach(e=>{e.hp=0;}); G.state.phase='victory'; onBattleEnd(); },200);},80);`,
  event: `setTimeout(()=>{${START}
    setTimeout(()=>{ G.run.gold=184; G.run.hp=Math.round(G.run.maxHp*0.66); showEvent(); },110);},80);`,
  shop: `setTimeout(()=>{${START}
    setTimeout(()=>{ G.busy=false; G.run.phase='map'; G.run.gold=299;
      G.run.potionSlots=2; G.run.potions=['potion_fire','potion_fairy'];
      G.run.relics.push('relic_membership_card');
      G.run.shop = buildShop(data, G.run, G.rng);
      showShop(); },1200);},80);`,
  rest: `setTimeout(()=>{${START}
    setTimeout(()=>{ G.run.hp=Math.round(G.run.maxHp*0.52); showRest(); },110);},80);`,
  // 强制出现带附加效果的招式，检查意图文本是否说清效果
  intent: `setTimeout(()=>{${START}
    setTimeout(()=>{ const r=document.querySelector('.mNode.reach'); if(r) r.click(); },90);
    setTimeout(()=>{
      const b = G.state.enemies[0];
      const mk = (defId, mid, hp) => Object.assign({}, b, { defId, nextMoveId: mid, hp, maxHp: hp, block: 0 });
      G.state.enemies = [
        mk('act1_skeleton', 'clutter', 30),
        mk('act1_bat', 'bite_daze', 22),
        mk('act1_ooze', 'split', 26),
      ];
      render();
    },240);},80);`,
  // 手机适配的体检：把各块的 offsetWidth / scrollWidth 打出来，直接看出是谁把页面撑破了
  mfit: `setTimeout(()=>{${START}
    setTimeout(()=>{
      const W=(id)=>{const e=document.getElementById(id);return e?e.offsetWidth+'/'+e.scrollWidth:'-';};
      const rows=[
        'inner='+window.innerWidth,
        'html='+document.documentElement.scrollWidth+' body='+document.body.scrollWidth,
        'top='+W('top'), 'relic='+W('relicStrip'), 'board='+W('board'),
        'enemies='+W('enemies'), 'playerRow='+W('playerRow'), 'player='+W('player'),
        'summons='+W('summons'), 'handArea='+W('handArea'), 'handRow='+W('handRow'),
        'hand='+W('hand'), 'potionBar='+W('potionBar'), 'handSide='+W('handSide'),
        'enemy='+((document.querySelector('.enemy')||{}).offsetWidth),
        'card='+((document.querySelector('#hand .card')||{}).offsetWidth),
      ];
      const d=document.createElement('div');
      d.style.cssText='position:fixed;left:0;top:0;right:0;z-index:9999;background:#000;color:#0f0;font:11px/1.35 monospace;padding:5px;white-space:pre-wrap';
      d.textContent='MFIT '+rows.join(' | ');
      document.body.appendChild(d);
    },200);},80);`,
  // 手机「点选 → 点目标」的验收：注入真的 PointerEvent 走一遍
  // ①点牌（不移动）②点敌人，把结果写到顶部条里靠截图读。
  mtap: `setTimeout(()=>{${START}
    setTimeout(()=>{
      const node=document.querySelector('.mNode.reach'); if(node) node.click();
    },90);
    setTimeout(()=>{
      const bar=document.createElement('div');
      bar.style.cssText='position:fixed;left:0;top:0;right:0;z-index:9999;background:#000;color:#0f0;font:12px/1.4 monospace;padding:4px;white-space:pre-wrap';
      bar.textContent='MTAP 等待…';
      document.body.appendChild(bar);
      try {
        const st=G.state;
        st.hand=[{uid:9301,defId:'sword_strike',upgraded:false,costOverride:null},
                 {uid:9302,defId:'sword_guard',upgraded:false,costOverride:null}];
        st.energy=9; render();
        const fire=(el,type,x,y)=>el.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,composed:true,clientX:x,clientY:y,button:0,buttons:type==='pointerup'?0:1,pointerId:1,pointerType:'touch',isPrimary:true}));
        const mid=(el)=>{const b=el.getBoundingClientRect();return [b.left+b.width/2,b.top+b.height/2];};
        const c0=document.querySelectorAll('#hand .card')[0];
        const [cx,cy]=mid(c0);
        fire(c0,'pointerdown',cx,cy); fire(c0,'pointerup',cx,cy);          // ① 点一下牌 = 选中
        const selName = G.sel ? G.sel.defId : '(无)';
        const barOn = document.getElementById('pickBar').classList.contains('on');
        const en=document.querySelector('#enemies .enemy');
        const [ex,ey]=mid(en); const hp0=G.state.enemies[0].hp;
        en.dispatchEvent(new MouseEvent('click',{bubbles:true}));           // ② 点敌人 = 打出
        bar.textContent='MTAP ①点牌选中='+selName+' 提示条='+(barOn?'开':'关')
          +' | ②点敌人 敌HP '+hp0+'→'+G.state.enemies[0].hp
          +' | 剩余手牌='+G.state.hand.length+' 法力='+G.state.energy
          +' | 判定：'+((selName==='sword_strike'&&G.state.enemies[0].hp<hp0)?'点选出牌✓':'点选出牌✗');
        render();
      } catch(e){ bar.textContent='MTAP 抛错：'+e.message; }
    },300);},80);`,
  // 手机上的随从：点随从选中、点敌人攻击
  mtapunit: `setTimeout(()=>{${START}
    setTimeout(()=>{
      const node=document.querySelector('.mNode.reach'); if(node) node.click();
    },90);
    setTimeout(()=>{
      const bar=document.createElement('div');
      bar.style.cssText='position:fixed;left:0;top:0;right:0;z-index:9999;background:#000;color:#0f0;font:12px/1.4 monospace;padding:4px;white-space:pre-wrap';
      bar.textContent='MTAPUNIT 等待…';
      document.body.appendChild(bar);
      // ★ 监听器里抛的异常不会传回 dispatchEvent，必须自己抓
      let errText='无';
      window.addEventListener('error', (ev) => { errText = (ev.message||'') + ' @' + (ev.lineno||'?'); });
      try {
        const st=G.state;
        // ★ statuses 必须是 Map —— getStatus() 会直接 .get()，漏了就会在监听器里静默抛异常
        st.summons=[{uid:9401,defId:'summon_sword_servant',kind:'minion',hp:8,maxHp:8,atk:4,canAttack:true,hasAttacked:false,decayTurns:null,untargetable:false,statuses:new Map()},
                    {uid:9402,defId:'summon_frost_rune',kind:'rune',hp:99,maxHp:99,atk:0,canAttack:false,hasAttacked:false,decayTurns:4,untargetable:true,statuses:new Map()}];
        render();
        const u=document.querySelector('#summons .unit[data-uid]');
        const b=u.getBoundingClientRect();
        // 埋点：看 onEnemyClick 到底有没有被调到
        let clicked=0, snapArgs=null; const origEnemyClick=window.onEnemyClick;
        window.onEnemyClick=(i)=>{clicked++; snapArgs={i,potionSel:G.potionSel,atkMinion:G.atkMinion,touch:touchMode(),n:G.state?G.state.enemies.length:-1}; return origEnemyClick(i);};
        u.dispatchEvent(new MouseEvent('click',{bubbles:true}));            // ① 点随从 = 选中
        const sel=G.atkMinion;
        const en=document.querySelector('#enemies .enemy');
        const hp0=G.state.enemies[0].hp;
        en.dispatchEvent(new MouseEvent('click',{bubbles:true}));           // ② 点敌人 = 攻击
        bar.textContent='MTAPUNIT ①点随从 sel='+sel+' | ②点敌人 敌HP '+hp0+'→'+G.state.enemies[0].hp
          +' | 随从已攻击='+G.state.summons[0].hasAttacked+' | 报错='+errText
          +' | 判定：'+((sel===9401&&G.state.enemies[0].hp<hp0&&errText==='无')?'点选随从攻击✓':'点选随从攻击✗');
      } catch(e){ bar.textContent='MTAPUNIT 抛错：'+e.message; }
    },300);},80);`,
  // 战场高度体检：随从在场时，#board 需不需要滚动？
  mfitb: `setTimeout(()=>{${START}
    setTimeout(()=>{ const n=document.querySelector('.mNode.reach'); if(n) n.click(); },90);
    setTimeout(()=>{
      const st=G.state;
      st.summons=[{uid:9401,defId:'summon_guardian_lion',kind:'minion',hp:18,maxHp:18,atk:2,canAttack:true,hasAttacked:false,decayTurns:null,untargetable:false,statuses:new Map()},
                  {uid:9402,defId:'summon_spirit_fox',kind:'minion',hp:9,maxHp:9,atk:5,canAttack:true,hasAttacked:false,decayTurns:null,untargetable:false,statuses:new Map()},
                  {uid:9403,defId:'summon_frost_rune',kind:'rune',hp:99,maxHp:99,atk:0,canAttack:false,hasAttacked:false,decayTurns:4,untargetable:true,statuses:new Map()}];
      render();
      const b=document.getElementById('board'), ha=document.getElementById('handArea');
      const d=document.createElement('div');
      d.style.cssText='position:fixed;left:0;top:0;right:0;z-index:9999;background:#000;color:#0f0;font:11px/1.35 monospace;padding:4px;white-space:pre-wrap';
      const kids=[...b.children].map(k=>k.id+':'+k.offsetHeight).join(' ');
      d.textContent='MFITB board 可见'+b.clientHeight+' 需要'+b.scrollHeight
        +' | 块高 '+kids
        +' | handArea='+ha.offsetHeight+' 视口='+window.innerHeight
        +' | 结束回合底边='+Math.round(document.getElementById('btnEnd').getBoundingClientRect().bottom)
      document.body.appendChild(d);
    },300);},80);`,
  measure: `setTimeout(()=>{${START}    setTimeout(()=>{ G.busy=false; G.run.phase='map'; G.run.nodeCol=-1; G.run.nodeIndex=1; G.run.fromCol=0;
      G.run.potions.push('potion_fire','potion_fairy');
      step();
      setTimeout(()=>{
        const s=document.getElementById('mapStats');
        const el=s.children[3], cs=getComputedStyle(el);
        const own=['width','maxWidth','minWidth','flexBasis','display','whiteSpace','overflow','paddingLeft','paddingRight'].map(k=>k+'='+cs[k]).join(' ');
        const kids=[...el.childNodes].map((n)=>n.nodeType===3?('TEXT('+JSON.stringify(n.nodeValue)+')'):(n.nodeName+'.'+(n.className||'')+' disp='+getComputedStyle(n).display+' w='+n.offsetWidth)).join(' | ');
        const pre='stats w='+s.offsetWidth+' sw='+s.scrollWidth+' head w='+document.getElementById('mapHead').offsetWidth
          +'\\npotion '+own+'\\nkids '+kids;
        s.innerHTML='<pre style="font-size:11px;color:#fff;text-align:left;white-space:pre-wrap;line-height:1.3">'+pre+'</pre>';
      },80);
    },90);},80);`,
  relic: `setTimeout(()=>{${START}
    setTimeout(()=>{ G.run.lastRelic='uncommon_scroll'; showRelicGained('uncommon_scroll'); },140);},80);`,
  relicrare: `setTimeout(()=>{${START}
    setTimeout(()=>{ G.run.lastRelic='rare_treasure_bag'; showRelicGained('rare_treasure_bag'); },140);},80);`,
  // 拖动出牌的自动化验收：用真的 PointerEvent 走一遍「攻击牌拖到敌人」与「技能牌向上拖出」，
  // 把结果写进一个固定条，靠截图读取（无头模式拿不到 console）。
  reltip: `setTimeout(()=>{${START}
    setTimeout(()=>{ const c=document.querySelector('.relicChip');
      if(c) c.dispatchEvent(new MouseEvent('mouseover',{bubbles:true})); },200);},80);`,
  statustip: `setTimeout(()=>{${START}
    setTimeout(()=>{ const r=document.querySelector('.mNode.reach'); if(r) r.click(); },90);
    setTimeout(()=>{
      if(!G.state) return;
      G.state.player.statuses.set('vulnerable',3);
      G.state.player.statuses.set('strength',2);
      G.state.player.statuses.set('weak',2);
      render();
      const c=document.querySelector('#playerArea .chip') || document.querySelector('.chip');
      if(c) c.dispatchEvent(new MouseEvent('mouseover',{bubbles:true}));
    },260);},80);`,
  dragprobe: `setTimeout(()=>{${START}
    setTimeout(()=>{ const r=document.querySelector('.mNode.reach'); if(r) r.click(); },90);
    setTimeout(()=>{
      const say=(t,c)=>{ const d=document.createElement('div');
        d.style.cssText='position:fixed;left:0;right:0;top:0;z-index:9999;background:#0b0d13;color:'+(c||'#7fd6a0')
          +';font:17px/1.7 monospace;padding:12px;text-align:center;white-space:pre-wrap';
        d.textContent=t; document.body.appendChild(d); };
      try {
      if(!G.state){ say('DRAG-PROBE 失败：没进入战斗','#ff8080'); return; }
      G.state.hand=[{uid:9101,defId:'sword_strike',upgraded:false,costOverride:null},
                    {uid:9102,defId:'sword_guard',upgraded:false,costOverride:null}];
      G.state.energy=9; G.state.energyMax=9; render();
      const fire=(el,type,x,y)=>el.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,
        composed:true,clientX:x,clientY:y,button:0,buttons:type==='pointerup'?0:1,pointerId:1,
        pointerType:'mouse',isPrimary:true}));
      const mid=(el)=>{ const b=el.getBoundingClientRect(); return [b.left+b.width/2,b.top+b.height/2]; };
      // ① 攻击牌 → 拖到敌人身上
      let atk=document.querySelectorAll('#hand .card')[0];
      const enemy=document.querySelector('#enemies .enemy');
      const hp0=G.state.enemies[0].hp, [ax,ay]=mid(atk), [ex,ey]=mid(enemy);
      fire(atk,'pointerdown',ax,ay); fire(atk,'pointermove',ax+30,ay-70);
      fire(atk,'pointermove',ex,ey); fire(atk,'pointerup',ex,ey);
      const dmg=hp0-(G.state.enemies[0]?G.state.enemies[0].hp:0);
      // ② 技能牌 → 向上拖出（render 换过 DOM，必须重新取节点）
      const skill=document.querySelectorAll('#hand .card')[0];
      const [sx,sy]=mid(skill);
      const line=document.getElementById('handRow').getBoundingClientRect().top-40;
      fire(skill,'pointerdown',sx,sy); fire(skill,'pointermove',sx,line-60);
      fire(skill,'pointerup',sx,line);
      const blk=G.state.player.block, left=G.state.hand.length;
      say('DRAG-PROBE  攻击牌伤害=' + dmg + '  技能牌格挡=' + blk + '  剩余手牌=' + left
        + '\\n判定：' + ((dmg>0?'攻击拖动✓':'攻击拖动✗') + ' ' + (blk>0?'技能上拖✓':'技能上拖✗')));
      } catch (err) { say('DRAG-PROBE 抛错：' + (err && err.message), '#ff8080'); }
    },260);},80);`,
  // 用户 m06682：随从攻击也要能拖动；只剩一个敌人时不用瞄准、向上拖出即可。
  // 这个场景真拖两次随从：①拖到敌人身上 ②直接向上拖出（场上只剩一个敌人）。
  miniondrag: `setTimeout(()=>{${START}
    setTimeout(()=>{ const r=document.querySelector('.mNode.reach'); if(r) r.click(); },90);
    setTimeout(()=>{
      const say=(t,c)=>{ const d=document.createElement('div');
        d.style.cssText='position:fixed;left:0;right:0;top:0;z-index:9999;background:#0b0d13;color:'+(c||'#7fd6a0')
          +';font:17px/1.7 monospace;padding:12px;text-align:center;white-space:pre-wrap';
        d.textContent=t; document.body.appendChild(d); };
      const fire=(el,type,x,y)=>el.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,
        composed:true,clientX:x,clientY:y,button:0,buttons:type==='pointerup'?0:1,pointerId:1,
        pointerType:'mouse',isPrimary:true}));
      const mid=(el)=>{ const b=el.getBoundingClientRect(); return [b.left+b.width/2,b.top+b.height/2]; };
      let ERR='';
      window.addEventListener('error',(e)=>{ ERR += (e.message||e.error)+' | '; });
      try {
        if(!G.state){ say('MINION-DRAG 失败：没进入战斗','#ff8080'); return; }
        ['summon_sword_servant','summon_spirit_fox'].forEach((id)=>{
          const s=makeSummon(data,id); s.canAttack=true; s.hasAttacked=false; G.state.summons.push(s);
        });
        render();
        const enemy=document.querySelector('#enemies .enemy');
        const [ex,ey]=mid(enemy);
        const hp0=G.state.enemies[0].hp;
        // ① 随从拖到敌人身上发起攻击
        let u=document.querySelector('#summons .unit[data-uid]');
        let [ux,uy]=mid(u);
        fire(u,'pointerdown',ux,uy); fire(u,'pointermove',ux+24,uy-64);
        fire(u,'pointermove',ex,ey); fire(u,'pointerup',ex,ey);
        const d1=hp0-(G.state.enemies[0]?G.state.enemies[0].hp:0);
        // ② 第二个随从：场上只剩一个敌人 → 不用瞄准，直接向上拖出
        u=document.querySelectorAll('#summons .unit[data-uid]')[1];
        [ux,uy]=mid(u);
        const line=document.getElementById('handRow').getBoundingClientRect().top-30;
        fire(u,'pointerdown',ux,uy);
        // 位移必须明显大于 DRAG_MIN=7 —— 太小会被当成「点击」而什么都不做（第一版只移动 5px，
        // 结果探针时通时不通，查了很久才发现是探针自己的问题）
        fire(u,'pointermove',ux,uy-180); fire(u,'pointerup',ux,line);
        const d2=hp0-d1-(G.state.enemies[0]?G.state.enemies[0].hp:0);
        const left=G.state.enemies.filter((e)=>e.hp>0).length;
        say('MINION-DRAG  ①拖到敌人 伤害='+d1+'  ②向上拖出(单敌人) 伤害='+d2
          +'\\n场上存活敌人='+left+'  ②第二次攻击记录='+JSON.stringify(G.lastAtk)
          +'\\n判定：'+(d1>0?'随从瞄准拖动✓':'随从瞄准拖动✗')
          +' '+(d2>0?'单敌人上拖✓':'单敌人上拖✗'));
      } catch (err) { say('MINION-DRAG 抛错：' + (err && err.message), '#ff8080'); }
    },280);},80);`,
  // 反面验证：场上有**两个**敌人时，攻击牌与随从都必须真的拖到敌人身上；
  // 向上拖出应当什么都不做（牌还在手里）。
  multidrag: `setTimeout(()=>{${START}
    setTimeout(()=>{ const r=document.querySelector('.mNode.reach'); if(r) r.click(); },90);
    setTimeout(()=>{
      const say=(t,c)=>{ const d=document.createElement('div');
        d.style.cssText='position:fixed;left:0;right:0;top:0;z-index:9999;background:#0b0d13;color:'+(c||'#7fd6a0')
          +';font:17px/1.7 monospace;padding:12px;text-align:center;white-space:pre-wrap';
        d.textContent=t; document.body.appendChild(d); };
      const fire=(el,type,x,y)=>el.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,
        composed:true,clientX:x,clientY:y,button:0,buttons:type==='pointerup'?0:1,pointerId:1,
        pointerType:'mouse',isPrimary:true}));
      const mid=(el)=>{ const b=el.getBoundingClientRect(); return [b.left+b.width/2,b.top+b.height/2]; };
      try {
        if(!G.state){ say('MULTI-DRAG 失败：没进入战斗','#ff8080'); return; }
        // 再放一个同样的敌人，凑成两个
        const e0=G.state.enemies[0];
        const clone=JSON.parse(JSON.stringify(e0));
        clone.id=e0.id+'#b'; clone.hp=e0.maxHp;
        clone.statuses=new Map(e0.statuses);   // Map 过不了 JSON，必须手动补回来
        G.state.enemies.push(clone);
        G.state.hand=[{uid:9201,defId:'sword_strike',upgraded:false,costOverride:null}];
        G.state.energy=9; G.state.energyMax=9;
        render();
        const line=document.getElementById('handRow').getBoundingClientRect().top-40;
        // ① 两个敌人时向上拖出 → 不该出牌
        let c=document.querySelectorAll('#hand .card')[0];
        let [cx,cy]=mid(c);
        fire(c,'pointerdown',cx,cy); fire(c,'pointermove',cx,cy-200); fire(c,'pointerup',cx,line);
        const stillHand=G.state.hand.length;
        // ② 两个敌人时拖到敌人身上 → 该出牌
        c=document.querySelectorAll('#hand .card')[0];
        [cx,cy]=mid(c);
        const e1=document.querySelectorAll('#enemies .enemy')[0];
        const [ex,ey]=mid(e1);
        const hp0=G.state.enemies[0].hp;
        fire(c,'pointerdown',cx,cy); fire(c,'pointermove',cx+20,cy-70);
        fire(c,'pointermove',ex,ey); fire(c,'pointerup',ex,ey);
        const dmg=hp0-(G.state.enemies[0]?G.state.enemies[0].hp:0);
        say('MULTI-DRAG  场上敌人='+G.state.enemies.filter((e)=>e.hp>0).length
          +'\\n①向上拖出后手牌='+stillHand+'（应为 1）  ②拖到敌人伤害='+dmg+'  剩余手牌='+G.state.hand.length
          +'\\n判定：'+(stillHand===1?'双敌人上拖被拒✓':'双敌人上拖被拒✗')
          +' '+(dmg>0?'双敌人瞄准拖动✓':'双敌人瞄准拖动✗'));
      } catch (err) { say('MULTI-DRAG 抛错：' + (err && err.message), '#ff8080'); }
    },280);},80);`,
};

let html = readFileSync(resolve(root, '三层试玩.html'), 'utf8');
const inject = (SCENES[action] ?? '').replace(/__CLS__/g, String(process.env.SHOT_CLS || 1));
if (inject) html = html.replace('</body>', `<script>${inject}</script></body>`);
const tmp = resolve(root, '_shot.html');
writeFileSync(tmp, html, 'utf8');

// ── 手机视口 ──
// Windows 的窗口有最小宽度（约 492px），`--window-size=390,844` 会被系统顶回去，
// CSS 视口因此永远到不了手机宽度，媒体查询根本进不去。
// 绕开的办法：把游戏塞进一个 390×844 的 **iframe** —— iframe 里的媒体查询
// 是按 iframe 自己的视口算的，所以真正的手机排版就出来了。
// 用法：SHOT_FRAME=390x844 SHOT_SIZE=1028,940 node tools/_shot.mjs battle web/_m.png
const frame = process.env.SHOT_FRAME;
if (frame) {
  const [fw, fh] = frame.split('x');
  writeFileSync(resolve(root, '_shotframe.html'),
    `<!DOCTYPE html><meta charset="utf-8"><style>html,body{margin:0;background:#000}` +
    `iframe{width:${fw}px;height:${fh}px;border:0;display:block}</style>` +
    `<iframe src="_shot.html"></iframe>`, 'utf8');
}
const target = frame ? resolve(root, '_shotframe.html') : tmp;
const freshProfile = resolve(root, '_edgeprofile_' + action);
if (FRESH) { try { rmSync(freshProfile, { recursive: true, force: true }); } catch {} }

const r = spawnSync(EDGE, [
  '--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
  `--force-device-scale-factor=${DSF}`,
  `--user-data-dir=${FRESH ? freshProfile : resolve(root, '_edgeprofile')}`,
  '--window-size=' + (SIZE.includes('x') ? SIZE.replace('x', ',') : SIZE), '--virtual-time-budget=3000',
  `--screenshot=${out}`,
  'file:///' + target.replace(/\\/g, '/'),
], { stdio: 'ignore' });

console.log(r.error ? 'edge error: ' + r.error.message : `shot[${action}] -> ${out}`);
