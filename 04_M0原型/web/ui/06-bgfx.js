// ══════════ v207 Canvas2D 五职业背景动态特效引擎 ══════════
(function initBgFx() {
  const canvas = document.getElementById('bgFxCanvas');
  if (!canvas || !canvas.getContext) return;
  const ctx = canvas.getContext('2d');
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let w = 1280, h = 720, dpr = 1;
  let cls = '', raf = 0, lastTs = 0, elapsed = 0;
  let items = [];

  const rnd = (a, b) => a + Math.random() * (b - a);
  function pickSideX() {
    return Math.random() < 0.5 ? rnd(0.03, 0.31) : rnd(0.69, 0.97);
  }

  function buildParticles(kind) {
    items = [];
    if (kind === 'sword') {
      for (let i = 0; i < 32; i++) {
        items.push({
          t: 'mote', x: Math.random(), y: Math.random(),
          r: rnd(1.0, 2.5), vy: -rnd(0.012, 0.036), vx: rnd(-0.008, 0.012),
          a: rnd(0.28, 0.78), ph: rnd(0, 6.28),
          c: i % 3 === 0 ? '220,242,255' : '125,205,255',
        });
      }
      for (let i = 0; i < 6; i++) {
        items.push({
          t: 'slashWind', x: Math.random(), y: Math.random(),
          len: rnd(110, 230), sp: rnd(0.045, 0.09), a: rnd(0.05, 0.14), w: rnd(0.9, 1.8),
        });
      }
    } else if (kind === 'talisman') {
      for (let i = 0; i < 26; i++) {
        items.push({
          t: 'diamond', x: Math.random(), y: Math.random(),
          sz: rnd(2.2, 4.8), vy: rnd(0.008, 0.022), vx: rnd(-0.008, 0.008),
          rot: rnd(0, 3.14), vr: rnd(-0.8, 0.8), a: rnd(0.32, 0.75), ph: rnd(0, 6.28),
        });
      }
      for (let i = 0; i < 14; i++) {
        items.push({
          t: 'wisp', x: pickSideX(), y: rnd(0.2, 0.98),
          r: rnd(12, 28), vy: -rnd(0.01, 0.024), sw: rnd(0.008, 0.02),
          a: rnd(0.06, 0.16), ph: rnd(0, 6.28), c: '90,224,208',
        });
      }
    } else if (kind === 'alchemy') {
      for (let i = 0; i < 18; i++) {
        items.push({
          t: 'wisp', x: rnd(0.16, 0.34), y: rnd(0.24, 0.76),
          r: rnd(18, 42), vy: -rnd(0.016, 0.032), sw: rnd(0.012, 0.024),
          a: rnd(0.06, 0.15), ph: rnd(0, 6.28), c: '120,232,190',
        });
      }
      for (let i = 0; i < 24; i++) {
        items.push({
          t: 'mote', x: Math.random(), y: Math.random(),
          r: rnd(1.0, 2.3), vy: -rnd(0.008, 0.022), vx: rnd(-0.006, 0.01),
          a: rnd(0.28, 0.7), ph: rnd(0, 6.28), c: i % 2 === 0 ? '255,214,120' : '150,240,210',
        });
      }
    } else if (kind === 'body') {
      for (let i = 0; i < 3; i++) {
        items.push({ t: 'halo', age: i / 3 });
      }
      for (let i = 0; i < 36; i++) {
        items.push({
          t: 'mote', x: Math.random(), y: rnd(0.35, 1.0),
          r: rnd(1.1, 2.6), vy: -rnd(0.018, 0.044), vx: rnd(-0.008, 0.008),
          a: rnd(0.32, 0.82), ph: rnd(0, 6.28), c: i % 3 === 0 ? '255,234,170' : '255,186,74',
        });
      }
    } else if (kind === 'demon') {
      for (let i = 0; i < 40; i++) {
        items.push({
          t: 'mote', x: rnd(0.08, 0.92), y: rnd(0.5, 1.0),
          r: rnd(1.1, 2.8), vy: -rnd(0.024, 0.056), vx: rnd(-0.014, 0.014),
          a: rnd(0.35, 0.88), ph: rnd(0, 6.28), c: i % 4 === 0 ? '255,148,88' : '255,62,84',
        });
      }
      for (let i = 0; i < 14; i++) {
        items.push({
          t: 'wisp', x: pickSideX(), y: rnd(0.32, 0.98),
          r: rnd(16, 36), vy: -rnd(0.014, 0.028), sw: rnd(0.01, 0.022),
          a: rnd(0.07, 0.16), ph: rnd(0, 6.28), c: '215,32,58',
        });
      }
    }
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    w = Math.max(320, window.innerWidth);
    h = Math.max(320, window.innerHeight);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }

  function drawFrame(dt) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (!cls) return;

    // Subtle per-class center atmospheric breathing bloom
    const pulse = 0.5 + 0.5 * Math.sin(elapsed * 1.15);
    if (cls === 'sword') {
      const g = ctx.createRadialGradient(w * 0.5, h * 0.46, 0, w * 0.5, h * 0.46, Math.max(w, h) * 0.36);
      g.addColorStop(0, `rgba(110,195,255,${0.04 + pulse * 0.05})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    } else if (cls === 'alchemy') {
      const g = ctx.createRadialGradient(w * 0.25, h * 0.52, 0, w * 0.25, h * 0.52, Math.max(w, h) * 0.28);
      g.addColorStop(0, `rgba(110,230,190,${0.05 + pulse * 0.05})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    } else if (cls === 'demon') {
      const g = ctx.createRadialGradient(w * 0.5, h * 0.86, 0, w * 0.5, h * 0.86, Math.max(w, h) * 0.42);
      g.addColorStop(0, `rgba(235,40,68,${0.07 + pulse * 0.06})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }

    for (let i = 0; i < items.length; i++) {
      const p = items[i];
      if (p.t === 'halo') {
        p.age = (p.age + dt * 0.26) % 1;
        const rad = (0.12 + p.age * 0.34) * Math.min(w, h);
        const alpha = Math.sin(p.age * Math.PI) * 0.14;
        ctx.beginPath();
        ctx.arc(w * 0.5, h * 0.44, rad, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(255,212,118,${alpha.toFixed(3)})`;
        ctx.lineWidth = 2.2 - p.age * 1.2;
        ctx.stroke();
        continue;
      }
      if (p.t === 'slashWind') {
        p.x += p.sp * dt * 0.72;
        p.y -= p.sp * dt * 0.45;
        if (p.x > 1.25 || p.y < -0.25) { p.x = rnd(-0.2, 0.8); p.y = rnd(0.25, 1.15); }
        const px = p.x * w, py = p.y * h;
        const dx = Math.cos(-0.56) * p.len, dy = Math.sin(-0.56) * p.len;
        const g = ctx.createLinearGradient(px, py, px + dx, py + dy);
        g.addColorStop(0, 'rgba(180,230,255,0)');
        g.addColorStop(0.5, `rgba(200,238,255,${p.a})`);
        g.addColorStop(1, 'rgba(180,230,255,0)');
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px + dx, py + dy);
        ctx.strokeStyle = g;
        ctx.lineWidth = p.w;
        ctx.stroke();
        continue;
      }
      if (p.t === 'wisp') {
        p.y += p.vy * dt;
        const cx = (p.x + Math.sin(elapsed * 0.7 + p.ph) * p.sw) * w;
        const cy = p.y * h;
        if (p.y < -0.15) {
          p.y = 1.08;
          if (cls === 'alchemy') p.x = rnd(0.16, 0.34);
          else p.x = pickSideX();
        }
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, p.r);
        g.addColorStop(0, `rgba(${p.c},${p.a})`);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx, cy, p.r, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      if (p.t === 'diamond') {
        p.x += (p.vx + Math.sin(elapsed * 0.8 + p.ph) * 0.004) * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
        if (p.y > 1.06) { p.y = -0.05; p.x = Math.random(); }
        if (p.x < -0.05) p.x = 1.05; else if (p.x > 1.05) p.x = -0.05;
        const cx = p.x * w, cy = p.y * h, s = p.sz;
        const al = p.a * (0.65 + 0.35 * Math.sin(elapsed * 2.2 + p.ph));
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(p.rot);
        ctx.beginPath();
        ctx.moveTo(0, -s);
        ctx.lineTo(s * 0.65, 0);
        ctx.lineTo(0, s);
        ctx.lineTo(-s * 0.65, 0);
        ctx.closePath();
        ctx.fillStyle = `rgba(255,220,128,${al.toFixed(3)})`;
        ctx.fill();
        ctx.restore();
        continue;
      }
      // Default glowing mote
      p.x += (p.vx + Math.sin(elapsed * 1.1 + p.ph) * 0.006) * dt;
      p.y += p.vy * dt;
      if (p.y < -0.04) {
        p.y = cls === 'body' || cls === 'demon' ? rnd(0.85, 1.04) : 1.04;
        p.x = Math.random();
      }
      if (p.x < -0.04) p.x = 1.04; else if (p.x > 1.04) p.x = -0.04;
      const cx = p.x * w, cy = p.y * h;
      const al = p.a * (0.62 + 0.38 * Math.sin(elapsed * 2.4 + p.ph));
      ctx.beginPath();
      ctx.arc(cx, cy, p.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${p.c},${al.toFixed(3)})`;
      ctx.fill();
    }
  }

  function loop(ts) {
    if (!cls || document.hidden) { raf = 0; return; }
    const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
    lastTs = ts;
    elapsed += dt;
    drawFrame(dt);
    raf = requestAnimationFrame(loop);
  }

  function sync() {
    const next = document.body.dataset.cls || '';
    if (next !== cls) {
      cls = next;
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      lastTs = 0;
      if (cls) {
        resize();
        buildParticles(cls);
        drawFrame(0.016);
        if (!reduced && !document.hidden) raf = requestAnimationFrame(loop);
      } else {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    } else if (cls && !raf && !reduced && !document.hidden) {
      lastTs = 0;
      raf = requestAnimationFrame(loop);
    }
  }

  window.addEventListener('resize', () => { if (cls) resize(); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && raf) { cancelAnimationFrame(raf); raf = 0; lastTs = 0; }
    else if (!document.hidden && cls && !reduced && !raf) { lastTs = 0; raf = requestAnimationFrame(loop); }
  });
  new MutationObserver(sync).observe(document.body, { attributes: true, attributeFilter: ['data-cls'] });
  sync();
})();
