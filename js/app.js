(function () {
  const C = window.Color;
  const { SPACES, derive } = window.Spaces;

  const W = 720;
  const STRIP_H = 96;
  const state = { L: 0.65, C: 0.1, mono: false, space: 'oklch', perceived: false, yaw: -0.6, pitch: 0.42 };

  const $ = (s) => document.querySelector(s);
  const stripList = $('#strips');
  const rows = [];

  function grayOf(lin) {
    const y = C.luminance(lin);
    return Math.round(C.toGamma(y) * 255);
  }

  function buildRows() {
    for (const sp of SPACES) {
      const li = document.createElement('li');
      li.className = 'strip';
      li.innerHTML =
        '<div class="strip-head">' +
          '<h3>' + sp.name + '</h3>' +
          '<span class="param"></span>' +
          '<span class="metric" title="Range of L* (0-1) across the monochrome strip. 0 means one flat gray.">' +
            '<span class="metric-label">gray spread</span> <span class="metric-val"></span></span>' +
        '</div>' +
        '<canvas width="' + W + '" height="' + STRIP_H + '" role="img" aria-label="' + sp.name + ' hue strip"></canvas>' +
        '<div class="axis" aria-hidden="true"><span>0 deg</span><span>90</span><span>180</span><span>270</span><span>360</span></div>';
      li.addEventListener('click', () => selectSpace(sp.id));
      stripList.appendChild(li);
      rows.push({ sp, li, canvas: li.querySelector('canvas'), param: li.querySelector('.param'), metric: li.querySelector('.metric-val') });
    }
  }

  function drawStrips() {
    const st = derive(state.L, state.C);
    for (const r of rows) {
      const fn = r.sp.build(state.L, state.C, st);
      const ctx = r.canvas.getContext('2d');
      const img = ctx.createImageData(W, STRIP_H);
      const d = img.data;
      const clipped = new Uint8Array(W);
      let lo = 1, hi = 0;
      for (let x = 0; x < W; x++) {
        const lin = fn((x / W) * 360);
        if (!C.inGamut(lin)) clipped[x] = 1;
        const c = C.clipLin(lin);
        // Measure the same thing mono mode displays: L* of the clipped color's luminance.
        const lv = C.yToL(C.luminance(c)) / 100;
        if (lv < lo) lo = lv;
        if (lv > hi) hi = lv;
        let R, G, B;
        if (state.mono) { R = G = B = grayOf(c); }
        else { R = Math.round(C.toGamma(c[0]) * 255); G = Math.round(C.toGamma(c[1]) * 255); B = Math.round(C.toGamma(c[2]) * 255); }
        for (let y = 0; y < STRIP_H; y++) {
          const i = (y * W + x) * 4;
          d[i] = R; d[i + 1] = G; d[i + 2] = B; d[i + 3] = 255;
        }
      }
      // Clipped columns get a short tick along the bottom edge.
      for (let x = 0; x < W; x++) {
        if (!clipped[x]) continue;
        for (let y = STRIP_H - 6; y < STRIP_H; y++) {
          const i = (y * W + x) * 4;
          d[i] = 255; d[i + 1] = 255; d[i + 2] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      const spread = hi - lo;
      r.param.textContent = r.sp.param(state.L, state.C, st);
      r.metric.textContent = spread.toFixed(3);
      r.li.classList.toggle('is-flat', spread < 0.01);
      r.li.classList.toggle('has-clip', clipped.some((v) => v));
    }
  }

  // ---------- 3D gamut viewer ----------
  const gCanvas = $('#gamut');
  const gctx = gCanvas.getContext('2d');
  let cloud = [];
  const cubeSamples = (() => {
    const pts = [];
    const n = 18;
    for (let a = 0; a <= n; a++) for (let b = 0; b <= n; b++) {
      const u = a / n, v = b / n;
      pts.push([0, u, v], [1, u, v], [u, 0, v], [u, 1, v], [u, v, 0], [u, v, 1]);
    }
    return pts;
  })();

  function rebuildCloud() {
    const sp = SPACES.find((s) => s.id === state.space);
    cloud = cubeSamples.map((g) => {
      const lin = [C.toLinear(g[0]), C.toLinear(g[1]), C.toLinear(g[2])];
      const [h, r, z] = sp.coords(lin);
      const rad = Math.min(r, 1.2);
      return {
        x: rad * Math.cos(h * Math.PI / 180),
        y: rad * Math.sin(h * Math.PI / 180),
        z: state.perceived ? C.linToOklab(lin)[0] : z,
        col: 'rgb(' + Math.round(g[0] * 255) + ',' + Math.round(g[1] * 255) + ',' + Math.round(g[2] * 255) + ')',
        gray: grayOf(lin),
      };
    });
  }

  function ringPoints() {
    const sp = SPACES.find((s) => s.id === state.space);
    const fn = sp.build(state.L, state.C, derive(state.L, state.C));
    const pts = [];
    for (let i = 0; i < 120; i++) {
      const lin = fn(i * 3);
      const c = C.clipLin(lin);
      const [h, r, z] = sp.coords(c);
      pts.push({
        x: Math.min(r, 1.2) * Math.cos(h * Math.PI / 180),
        y: Math.min(r, 1.2) * Math.sin(h * Math.PI / 180),
        z: state.perceived ? C.linToOklab(c)[0] : z,
        out: !C.inGamut(lin),
      });
    }
    return pts;
  }

  function project(p, w, h) {
    const cy = Math.cos(state.yaw), sy = Math.sin(state.yaw);
    const cp = Math.cos(state.pitch), spp = Math.sin(state.pitch);
    const x1 = p.x * cy - p.y * sy;
    const y1 = p.x * sy + p.y * cy;
    const zc = p.z - 0.5;
    const y2 = y1 * spp + zc * cp;
    const depth = y1 * cp - zc * spp;
    const s = Math.min(w, h) * 0.36;
    return { sx: w / 2 + x1 * s, sy: h / 2 - y2 * s * 1.05, depth };
  }

  function drawGamut() {
    const dpr = window.devicePixelRatio || 1;
    const w = gCanvas.clientWidth, h = gCanvas.clientHeight;
    if (gCanvas.width !== Math.round(w * dpr)) { gCanvas.width = Math.round(w * dpr); gCanvas.height = Math.round(h * dpr); }
    gctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    gctx.clearRect(0, 0, w, h);

    // Axis: vertical lightness line and floor circle.
    const axTop = project({ x: 0, y: 0, z: 1 }, w, h), axBot = project({ x: 0, y: 0, z: 0 }, w, h);
    gctx.strokeStyle = 'rgba(255,255,255,0.18)';
    gctx.lineWidth = 1;
    gctx.beginPath(); gctx.moveTo(axBot.sx, axBot.sy); gctx.lineTo(axTop.sx, axTop.sy); gctx.stroke();
    gctx.beginPath();
    for (let i = 0; i <= 64; i++) {
      const a = i / 64 * Math.PI * 2;
      const q = project({ x: Math.cos(a), y: Math.sin(a), z: 0 }, w, h);
      i ? gctx.lineTo(q.sx, q.sy) : gctx.moveTo(q.sx, q.sy);
    }
    gctx.stroke();
    gctx.fillStyle = 'rgba(255,255,255,0.45)';
    gctx.font = '11px system-ui, sans-serif';
    gctx.fillText(state.perceived ? 'perceived L' : 'space L', axTop.sx + 6, axTop.sy + 4);

    const pts = cloud.map((p) => Object.assign(project(p, w, h), p));
    pts.sort((a, b) => b.depth - a.depth);
    const r = Math.max(1.6, Math.min(w, h) / 220);
    for (const p of pts) {
      gctx.fillStyle = state.mono ? 'rgb(' + p.gray + ',' + p.gray + ',' + p.gray + ')' : p.col;
      gctx.globalAlpha = 0.55;
      gctx.fillRect(p.sx - r / 2, p.sy - r / 2, r, r);
    }
    gctx.globalAlpha = 1;

    const ring = ringPoints().map((p) => Object.assign(project(p, w, h), p));
    gctx.lineWidth = 2.5;
    gctx.strokeStyle = '#ffffff';
    gctx.beginPath();
    ring.forEach((p, i) => (i ? gctx.lineTo(p.sx, p.sy) : gctx.moveTo(p.sx, p.sy)));
    gctx.closePath();
    gctx.stroke();
    for (const p of ring) {
      if (!p.out) continue;
      gctx.fillStyle = '#ff5c5c';
      gctx.beginPath(); gctx.arc(p.sx, p.sy, 2.6, 0, Math.PI * 2); gctx.fill();
    }
  }

  function updateInfo() {
    const sp = SPACES.find((s) => s.id === state.space);
    $('#info-name').textContent = sp.name;
    $('#info-year').textContent = sp.year;
    $('#info-flat').textContent = sp.flat;
    $('#info-clip').textContent = sp.clips;
    $('#info-text').textContent = sp.text;
    $('#space-select').value = sp.id;
    rows.forEach((r) => r.li.classList.toggle('is-selected', r.sp.id === sp.id));
  }

  function selectSpace(id) {
    state.space = id;
    rebuildCloud();
    updateInfo();
    drawGamut();
  }

  // ---------- controls ----------
  function bindRange(id, key, fmt) {
    const el = $(id), out = $(id + '-out');
    const sync = () => { state[key] = parseFloat(el.value); out.textContent = fmt(state[key]); };
    el.addEventListener('input', () => { sync(); schedule(); });
    sync();
  }

  let raf = 0;
  function schedule() {
    if (raf) return;
    raf = requestAnimationFrame(() => { raf = 0; drawStrips(); drawGamut(); });
  }

  function init() {
    buildRows();
    const sel = $('#space-select');
    for (const sp of SPACES) {
      const o = document.createElement('option');
      o.value = sp.id; o.textContent = sp.name;
      sel.appendChild(o);
    }
    sel.addEventListener('change', () => selectSpace(sel.value));

    bindRange('#lightness', 'L', (v) => v.toFixed(2));
    bindRange('#chroma', 'C', (v) => v.toFixed(3));

    const mono = $('#mono');
    mono.addEventListener('click', () => {
      state.mono = !state.mono;
      mono.setAttribute('aria-pressed', String(state.mono));
      document.body.classList.toggle('is-mono', state.mono);
      schedule();
    });

    const perc = $('#perceived');
    perc.addEventListener('click', () => {
      state.perceived = !state.perceived;
      perc.setAttribute('aria-pressed', String(state.perceived));
      rebuildCloud();
      drawGamut();
    });

    $('#reset').addEventListener('click', () => {
      $('#lightness').value = 0.65; $('#chroma').value = 0.1;
      $('#lightness').dispatchEvent(new Event('input'));
      $('#chroma').dispatchEvent(new Event('input'));
    });

    let drag = null;
    gCanvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY }; gCanvas.setPointerCapture(e.pointerId); });
    gCanvas.addEventListener('pointermove', (e) => {
      if (!drag) return;
      state.yaw -= (e.clientX - drag.x) * 0.01;
      state.pitch = Math.max(-0.2, Math.min(1.45, state.pitch + (e.clientY - drag.y) * 0.01));
      drag = { x: e.clientX, y: e.clientY };
      drawGamut();
    });
    const end = () => { drag = null; };
    gCanvas.addEventListener('pointerup', end);
    gCanvas.addEventListener('pointercancel', end);
    gCanvas.addEventListener('keydown', (e) => {
      const k = { ArrowLeft: [0.1, 0], ArrowRight: [-0.1, 0], ArrowUp: [0, -0.1], ArrowDown: [0, 0.1] }[e.key];
      if (!k) return;
      e.preventDefault();
      state.yaw += k[0];
      state.pitch = Math.max(-0.2, Math.min(1.45, state.pitch + k[1]));
      drawGamut();
    });
    window.addEventListener('resize', drawGamut);

    rebuildCloud();
    updateInfo();
    drawStrips();
    drawGamut();
  }

  init();
})();
