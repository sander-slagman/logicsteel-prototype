/*
 * Viewer3D: interactive stick-model viewer on a 2D canvas (no WebGL, no libraries, works from file://).
 *
 *   const v = Viewer3D.create(el, {
 *     members: [{ mark, phaseId, seg: [x1,y1,z1,x2,y2,z2] (mm, z up), w: px width }],
 *     context: [[x1,y1,z1,x2,y2,z2], …]  (grey lines: walls, slabs, ducts… as box edges),
 *     style(m) → { color, width, dim: bool, hidden: bool },   // called on every draw
 *     selected: 'B-401', hover: null,
 *     camera: {} (object that keeps yaw/pitch/zoom/pan between re-renders; pass the same object back),
 *     onPick(mark | null), onHover(mark | null, clientX, clientY), dims: bool,
 *   });
 *   v.update({ selected, hover, dims }) · v.redraw() · v.fit() · v.view('iso'|'top'|'front'|'side') · v.zoomBy(f) · v.turn(deg) · v.destroy()
 *
 * Mouse: drag = orbit · right-drag / shift-drag / middle-drag = pan · wheel = zoom to cursor · double-click = fit · click = select.
 * Keyboard (canvas focused): arrows orbit, +/- zoom, F fit, 1–4 view presets.
 */
(function () {
  'use strict';
  const PRESETS = { iso: { yaw: -35, pitch: 28 }, top: { yaw: 0, pitch: 89.9 }, front: { yaw: 0, pitch: 0 }, side: { yaw: -90, pitch: 0 } };
  const rad = (d) => (d * Math.PI) / 180;

  function create(host, opts) {
    const o = Object.assign({ members: [], context: [], style: () => ({}), camera: {}, dims: false }, opts);
    const cam = o.camera;
    const canvas = document.createElement('canvas');
    canvas.className = 'v3d-canvas';
    canvas.tabIndex = 0;
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', '3D stick model. Drag to rotate, right-drag to pan, scroll to zoom, click a member to select it.');
    host.appendChild(canvas);
    const ctx = canvas.getContext('2d');

    /* bounds → centre + radius (model units mm) */
    let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    const grow = (s) => { for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], s[k], s[k + 3]); hi[k] = Math.max(hi[k], s[k], s[k + 3]); } };
    o.members.forEach((m) => grow(m.seg));
    if (!o.members.length) o.context.forEach(grow);
    if (!isFinite(lo[0])) { lo = [0, 0, 0]; hi = [1000, 1000, 1000]; }
    const centre = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
    const radius = Math.max(1, Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2);

    if (cam.yaw == null) Object.assign(cam, PRESETS.iso, { zoom: 1, panX: 0, panY: 0 });
    let W = 0, H = 0, dpr = 1, proj = [], anim = null, raf = 0;

    /* camera: orthographic, yaw around z, pitch above the horizon */
    function basis() {
      const y = rad(cam.yaw), p = rad(cam.pitch);
      const right = [Math.cos(y), Math.sin(y), 0];
      const fwd = [-Math.sin(y) * Math.cos(p), Math.cos(y) * Math.cos(p), -Math.sin(p)]; // view direction (into the screen)
      const up = [right[1] * fwd[2] - right[2] * fwd[1], right[2] * fwd[0] - right[0] * fwd[2], right[0] * fwd[1] - right[1] * fwd[0]]; // right × forward = screen up
      return { right, up, fwd };
    }
    function scale() { return (Math.min(W, H) / (2.15 * radius)) * cam.zoom; }
    function project(B, k, x, y, z) {
      const dx = x - centre[0], dy = y - centre[1], dz = z - centre[2];
      return [W / 2 + cam.panX + (dx * B.right[0] + dy * B.right[1] + dz * B.right[2]) * k,
        H / 2 + cam.panY - (dx * B.up[0] + dy * B.up[1] + dz * B.up[2]) * k,
        dx * B.fwd[0] + dy * B.fwd[1] + dz * B.fwd[2]];
    }

    function resize() {
      const r = host.getBoundingClientRect();
      dpr = window.devicePixelRatio || 1;
      W = Math.max(50, r.width); H = Math.max(50, r.height);
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
      draw();
    }

    function draw() {
      const B = basis(), k = scale();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.lineCap = 'round';

      // floor (bounding rectangle at the lowest level) + light grid
      const z0 = lo[2];
      const fl = [[lo[0], lo[1]], [hi[0], lo[1]], [hi[0], hi[1]], [lo[0], hi[1]]].map(([x, y]) => project(B, k, x, y, z0));
      ctx.fillStyle = '#eceff2'; ctx.strokeStyle = '#d9dde2'; ctx.lineWidth = 1;
      ctx.beginPath(); fl.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.closePath(); ctx.fill(); ctx.stroke();
      const step = niceStep((hi[0] - lo[0] + hi[1] - lo[1]) / 16);
      ctx.strokeStyle = 'rgba(160,168,178,.18)';
      ctx.beginPath();
      for (let x = Math.ceil(lo[0] / step) * step; x < hi[0]; x += step) { const a = project(B, k, x, lo[1], z0), b = project(B, k, x, hi[1], z0); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); }
      for (let y = Math.ceil(lo[1] / step) * step; y < hi[1]; y += step) { const a = project(B, k, lo[0], y, z0), b = project(B, k, hi[0], y, z0); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); }
      ctx.stroke();

      // context (walls, slabs, ducts…)
      if (o.context.length) {
        ctx.strokeStyle = o.members.length ? 'rgba(150,158,168,.35)' : 'rgba(110,118,128,.7)';
        ctx.lineWidth = o.members.length ? 0.8 : 1.1;
        ctx.beginPath();
        o.context.forEach((s) => { const a = project(B, k, s[0], s[1], s[2]), b = project(B, k, s[3], s[4], s[5]); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); });
        ctx.stroke();
      }

      // members, far → near, dimmed first, selected/hovered last
      proj = [];
      o.members.forEach((m, i) => {
        const st = o.style(m) || {};
        if (st.hidden) return;
        const a = project(B, k, m.seg[0], m.seg[1], m.seg[2]), b = project(B, k, m.seg[3], m.seg[4], m.seg[5]);
        proj.push({ m, i, a, b, d: (a[2] + b[2]) / 2, st, top: m.mark === o.selected ? 2 : m.mark === o.hover ? 1 : 0 });
      });
      proj.sort((p, q) => (p.st.dim !== q.st.dim ? (p.st.dim ? -1 : 1) : p.top !== q.top ? p.top - q.top : q.d - p.d));
      const dMin = Math.min(...proj.map((p) => p.d)), dMax = Math.max(...proj.map((p) => p.d));
      const zoomW = Math.max(0.7, Math.min(1.8, Math.sqrt(cam.zoom)));
      proj.forEach((p) => {
        const isSel = p.top === 2, isHov = p.top === 1;
        const depth = dMax > dMin ? (p.d - dMin) / (dMax - dMin) : 0; // 0 near … 1 far
        ctx.globalAlpha = p.st.dim ? 0.18 : isSel || isHov ? 1 : 1 - depth * 0.35;
        ctx.strokeStyle = isSel ? '#b1051d' : p.st.color || '#2f80ed';
        ctx.lineWidth = ((p.m.w || 2) + (isSel ? 2.5 : isHov ? 1.5 : 0)) * zoomW;
        ctx.beginPath(); ctx.moveTo(p.a[0], p.a[1]); ctx.lineTo(p.b[0], p.b[1]); ctx.stroke();
      });
      ctx.globalAlpha = 1;

      if (o.dims) drawDims(B, k, z0);
      drawGizmo(B);
      if (o.onDraw) o.onDraw();
    }

    function drawDims(B, k, z0) {
      ctx.font = '600 12px Inter, system-ui, sans-serif'; ctx.fillStyle = '#4d5560'; ctx.strokeStyle = '#8a929c'; ctx.lineWidth = 1;
      const off = radius * 0.08;
      [[[lo[0], lo[1] - off], [hi[0], lo[1] - off], hi[0] - lo[0]], [[hi[0] + off, lo[1]], [hi[0] + off, hi[1]], hi[1] - lo[1]]].forEach(([p1, p2, len]) => {
        const a = project(B, k, p1[0], p1[1], z0), b = project(B, k, p2[0], p2[1], z0);
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
        const t = Math.round(len).toLocaleString('en-US');
        const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
        const w = ctx.measureText(t).width + 8;
        ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.fillRect(mx - w / 2, my - 9, w, 18);
        ctx.fillStyle = '#4d5560'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(t, mx, my);
      });
      const zt = project(B, k, lo[0], lo[1], hi[2]), zb = project(B, k, lo[0], lo[1], lo[2]);
      ctx.textAlign = 'right'; ctx.fillText('h ' + Math.round(hi[2] - lo[2]).toLocaleString('en-US'), Math.min(zt[0], zb[0]) - 8, (zt[1] + zb[1]) / 2);
    }

    function drawGizmo(B) {
      const ox = 36, oy = H - 84, L = 20;
      [[[1, 0, 0], '#d64545', 'X'], [[0, 1, 0], '#2e9e5b', 'Y'], [[0, 0, 1], '#2f6fd6', 'Z']].forEach(([v, c, t]) => {
        const sx = (v[0] * B.right[0] + v[1] * B.right[1] + v[2] * B.right[2]) * L, sy = -(v[0] * B.up[0] + v[1] * B.up[1] + v[2] * B.up[2]) * L;
        ctx.strokeStyle = c; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(ox + sx, oy + sy); ctx.stroke();
        ctx.fillStyle = c; ctx.font = '700 10px Inter, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(t, ox + sx * 1.35, oy + sy * 1.35);
      });
    }

    function niceStep(v) { const p = Math.pow(10, Math.floor(Math.log10(Math.max(v, 1)))); return [1, 2, 5, 10].map((m) => m * p).find((s) => s >= v) || 10 * p; }

    /* picking in screen space */
    function pick(cx, cy) {
      const r = canvas.getBoundingClientRect(), x = cx - r.left, y = cy - r.top;
      let best = null, bd = 8;
      for (let i = proj.length - 1; i >= 0; i--) {
        const p = proj[i]; if (p.st.dim) continue;
        const d = segDist(x, y, p.a, p.b);
        if (d < bd) { bd = d; best = p.m.mark; }
      }
      return best;
    }
    function segDist(x, y, a, b) {
      const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy;
      const t = L ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / L)) : 0;
      return Math.hypot(x - (a[0] + t * dx), y - (a[1] + t * dy));
    }

    /* smooth camera moves */
    function animateTo(target, ms = 320) {
      const from = { yaw: cam.yaw, pitch: cam.pitch, zoom: cam.zoom, panX: cam.panX, panY: cam.panY };
      let dyaw = ((target.yaw != null ? target.yaw : cam.yaw) - from.yaw) % 360; if (dyaw > 180) dyaw -= 360; if (dyaw < -180) dyaw += 360;
      const t0 = performance.now();
      cancelAnimationFrame(anim);
      const tick = (now) => {
        const t = Math.min(1, (now - t0) / ms), e = 1 - Math.pow(1 - t, 3);
        cam.yaw = from.yaw + dyaw * e;
        ['pitch', 'zoom', 'panX', 'panY'].forEach((key) => { if (target[key] != null) cam[key] = from[key] + (target[key] - from[key]) * e; });
        draw();
        if (t < 1) anim = requestAnimationFrame(tick);
      };
      anim = requestAnimationFrame(tick);
    }
    const schedule = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; draw(); }); };

    /* input */
    let drag = null, moved = false;
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('mousedown', (e) => {
      canvas.focus({ preventScroll: true });
      drag = { x: e.clientX, y: e.clientY, pan: e.button === 2 || e.button === 1 || e.shiftKey, yaw: cam.yaw, pitch: cam.pitch, px: cam.panX, py: cam.panY };
      moved = false; e.preventDefault();
    });
    const onMove = (e) => {
      if (drag) {
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (!moved && Math.abs(dx) + Math.abs(dy) < 4) return;
        moved = true; canvas.classList.add(drag.pan ? 'is-panning' : 'is-orbiting');
        if (drag.pan) { cam.panX = drag.px + dx; cam.panY = drag.py + dy; }
        else { cam.yaw = drag.yaw - dx * 0.4; cam.pitch = Math.max(-5, Math.min(89.9, drag.pitch + dy * 0.3)); }
        schedule();
        return;
      }
      if (e.target !== canvas) return;
      const m = pick(e.clientX, e.clientY);
      canvas.style.cursor = m ? 'pointer' : 'grab';
      if (m !== o.hover) { o.hover = m; schedule(); }
      o.onHover && o.onHover(m, e.clientX, e.clientY);
    };
    const onUp = (e) => {
      if (!drag) return;
      const wasDrag = moved; drag = null; canvas.classList.remove('is-panning', 'is-orbiting');
      if (!wasDrag && e.target === canvas && o.onPick) o.onPick(pick(e.clientX, e.clientY));
    };
    canvas.addEventListener('mouseleave', () => { if (o.hover) { o.hover = null; schedule(); } o.onHover && o.onHover(null); });
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const r = canvas.getBoundingClientRect();
      const f = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      const nz = Math.max(0.3, Math.min(25, cam.zoom * f)), real = nz / cam.zoom;
      // zoom towards the cursor
      const mx = e.clientX - r.left - W / 2, my = e.clientY - r.top - H / 2;
      cam.panX = mx - (mx - cam.panX) * real; cam.panY = my - (my - cam.panY) * real; cam.zoom = nz;
      schedule();
    }, { passive: false });
    canvas.addEventListener('dblclick', () => api.fit());
    canvas.addEventListener('keydown', (e) => {
      const keys = { ArrowLeft: () => (cam.yaw += 10), ArrowRight: () => (cam.yaw -= 10), ArrowUp: () => (cam.pitch = Math.min(89.9, cam.pitch + 8)), ArrowDown: () => (cam.pitch = Math.max(-5, cam.pitch - 8)),
        '+': () => (cam.zoom = Math.min(25, cam.zoom * 1.2)), '=': () => (cam.zoom = Math.min(25, cam.zoom * 1.2)), '-': () => (cam.zoom = Math.max(0.3, cam.zoom / 1.2)) };
      if (keys[e.key]) { e.preventDefault(); keys[e.key](); schedule(); return; }
      if (e.key === 'f' || e.key === 'F') api.fit();
      const v = { 1: 'iso', 2: 'top', 3: 'front', 4: 'side' }[e.key]; if (v) api.view(v);
    });
    const ro = window.ResizeObserver ? new ResizeObserver(resize) : null;
    if (ro) ro.observe(host); else window.addEventListener('resize', resize);

    const api = {
      canvas,
      update(next) { Object.assign(o, next); schedule(); },
      redraw: draw,
      fit() { animateTo({ zoom: 1, panX: 0, panY: 0 }); },
      view(name) { const p = PRESETS[name]; if (p) animateTo(Object.assign({ zoom: 1, panX: 0, panY: 0 }, p)); },
      zoomBy(f) { animateTo({ zoom: Math.max(0.3, Math.min(25, cam.zoom * f)) }, 180); },
      turn(deg) { animateTo({ yaw: cam.yaw + deg }); },
      /** screen position of a member's midpoint (for labels), or null */
      anchor(mark) {
        const p = proj.find((q) => q.m.mark === mark && !q.st.dim);
        return p ? { x: (p.a[0] + p.b[0]) / 2, y: Math.min(p.a[1], p.b[1]) } : null;
      },
      destroy() {
        cancelAnimationFrame(anim); cancelAnimationFrame(raf);
        window.removeEventListener('mousemove', onMove); window.removeEventListener('mouseup', onUp);
        if (ro) ro.disconnect(); else window.removeEventListener('resize', resize);
        canvas.remove();
      },
    };
    resize();
    return api;
  }

  /* ================================================================== solid bar (nesting preview) */
  /**
   * Viewer3D.bar(el, { stockMm, profile: { type: 'I'|'U'|'RHS'|'O', h, b }, segments: [{ x0, x1, kind: 'part'|'rest', mark, label, color }],
   *                    selected, camera, onPick(mark|null) })  → { view(name), zoomBy(f), fit(), update({selected}), destroy() }
   * A steel bar drawn as extruded profile solids (flat shaded, back faces culled, painter's sort), one solid per part.
   */
  const BAR_PRESETS = { iso: { yaw: -28, pitch: 24 }, top: { yaw: 0, pitch: 89.9 }, side: { yaw: 0, pitch: 0 }, end: { yaw: -90, pitch: 0 } };
  function profilePoly(pr) {
    const h = pr.h || 300, b = pr.b || 150, tf = Math.max(8, h * 0.035), tw = Math.max(6, h * 0.022);
    // (y = width, z = height), counter-clockwise seen from +x
    if (pr.type === 'RHS') return [[-b / 2, -h / 2], [b / 2, -h / 2], [b / 2, h / 2], [-b / 2, h / 2]];
    if (pr.type === 'O') return Array.from({ length: 20 }, (_, i) => [Math.cos(i / 20 * 2 * Math.PI) * h / 2, Math.sin(i / 20 * 2 * Math.PI) * h / 2]);
    if (pr.type === 'U') return [[-b / 2, -h / 2], [b / 2, -h / 2], [b / 2, -h / 2 + tf], [-b / 2 + tw, -h / 2 + tf], [-b / 2 + tw, h / 2 - tf], [b / 2, h / 2 - tf], [b / 2, h / 2], [-b / 2, h / 2]];
    return [[-b / 2, -h / 2], [b / 2, -h / 2], [b / 2, -h / 2 + tf], [tw / 2, -h / 2 + tf], [tw / 2, h / 2 - tf], [b / 2, h / 2 - tf], [b / 2, h / 2],
      [-b / 2, h / 2], [-b / 2, h / 2 - tf], [-tw / 2, h / 2 - tf], [-tw / 2, -h / 2 + tf], [-b / 2, -h / 2 + tf]];
  }
  function shade(hex, f) {
    const v = parseInt(hex.slice(1), 16);
    const c = [v >> 16, (v >> 8) & 255, v & 255].map((x) => Math.max(0, Math.min(255, Math.round(x * f))));
    return `rgb(${c[0]},${c[1]},${c[2]})`;
  }

  function bar(host, opts) {
    const o = Object.assign({ segments: [], camera: {} }, opts);
    const cam = o.camera;
    if (cam.yaw == null) Object.assign(cam, BAR_PRESETS.iso, { zoom: 1, panX: 0, panY: 0 });
    const canvas = document.createElement('canvas');
    canvas.className = 'v3d-canvas'; canvas.tabIndex = 0;
    canvas.setAttribute('aria-label', '3D bar. Drag to orbit, right-drag to pan, scroll to zoom, click a part to select it.');
    host.appendChild(canvas);
    const ctx = canvas.getContext('2d');
    const poly = profilePoly(o.profile || {});
    const L = o.stockMm || 12000, H = (o.profile && o.profile.h) || 300;
    const centre = [L / 2, 0, 0], radius = Math.hypot(L, H, (o.profile && o.profile.b) || 150) / 2;
    // faces: [{ pts: [[x,y,z]…], n: [nx,ny,nz], seg }]
    const faces = [];
    const area = poly.reduce((s, q, i) => { const r = poly[(i + 1) % poly.length]; return s + q[0] * r[1] - r[0] * q[1]; }, 0);
    const ccw = area > 0 ? 1 : -1;
    o.segments.forEach((sg, si) => {
      const P = (x, q) => [x, q[0], q[1]];
      poly.forEach((q, i) => {
        const r = poly[(i + 1) % poly.length];
        const ey = r[0] - q[0], ez = r[1] - q[1], len = Math.hypot(ey, ez) || 1;
        faces.push({ pts: [P(sg.x0, q), P(sg.x1, q), P(sg.x1, r), P(sg.x0, r)], n: [0, ez / len * ccw, -ey / len * ccw], seg: si });
      });
      faces.push({ pts: poly.map((q) => P(sg.x1, q)), n: [1, 0, 0], seg: si, cap: true });
      faces.push({ pts: poly.slice().reverse().map((q) => P(sg.x0, q)), n: [-1, 0, 0], seg: si, cap: true });
    });
    let W = 0, Hc = 0, dpr = 1, drawn = [], raf = 0, anim = 0;
    function basis() {
      const y = rad(cam.yaw), p = rad(cam.pitch);
      const right = [Math.cos(y), Math.sin(y), 0];
      const fwd = [-Math.sin(y) * Math.cos(p), Math.cos(y) * Math.cos(p), -Math.sin(p)];
      const up = [right[1] * fwd[2] - right[2] * fwd[1], right[2] * fwd[0] - right[0] * fwd[2], right[0] * fwd[1] - right[1] * fwd[0]];
      return { right, up, fwd };
    }
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    function draw() {
      const B = basis();
      // fit the bar's box for the current angle, so orbiting never throws it off screen
      const bw = (o.profile && o.profile.b) || 150;
      let ex = 0, ey = 0;
      [0, L].forEach((x) => [-bw / 2, bw / 2].forEach((y) => [-H / 2, H / 2].forEach((z) => { const d = [x - centre[0], y, z]; ex = Math.max(ex, Math.abs(dot(d, B.right))); ey = Math.max(ey, Math.abs(dot(d, B.up))); })));
      const k = Math.min((W * 0.44) / (ex || 1), (Hc * 0.36) / (ey || 1)) * cam.zoom;
      const pr = (q) => { const d = [q[0] - centre[0], q[1] - centre[1], q[2] - centre[2]]; return [W / 2 + cam.panX + dot(d, B.right) * k, Hc / 2 + cam.panY - dot(d, B.up) * k, dot(d, B.fwd)]; };
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, Hc);
      // ground shadow
      const g0 = pr([0, 0, -H / 2 - 2]), g1 = pr([L, 0, -H / 2 - 2]);
      ctx.strokeStyle = 'rgba(0,0,0,.07)'; ctx.lineWidth = Math.max(6, H * k * 0.5); ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(g0[0], g0[1] + 6); ctx.lineTo(g1[0], g1[1] + 6); ctx.stroke();
      const light = [-0.35, -0.45, 0.82];
      drawn = [];
      faces.forEach((f) => {
        if (dot(f.n, B.fwd) >= 0) return; // facing away
        const pts = f.pts.map(pr);
        drawn.push({ f, pts, d: pts.reduce((s, q) => s + q[2], 0) / pts.length - (f.cap ? 1e-3 : 0) });
      });
      drawn.sort((a, b) => b.d - a.d);
      drawn.forEach(({ f, pts }) => {
        const sg = o.segments[f.seg], sel = sg.mark && sg.mark === o.selected, hov = sg.mark && sg.mark === o.hover;
        const base = sel ? '#e3a3ab' : sg.color || '#c9ced4';
        const lum = 0.62 + 0.38 * Math.max(0, dot(f.n, light) * -1 * -1);
        ctx.fillStyle = shade(base, hov && !sel ? lum * 1.08 : lum);
        ctx.strokeStyle = sel ? '#b1051d' : f.cap ? 'rgba(60,66,74,.55)' : 'rgba(60,66,74,.22)';
        ctx.lineWidth = sel ? 1.4 : 0.8; ctx.lineJoin = 'round';
        ctx.beginPath(); pts.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.closePath(); ctx.fill(); ctx.stroke();
      });
      // saw cuts: red outline of the profile at each cut
      ctx.strokeStyle = '#b1051d'; ctx.lineWidth = 1.6;
      (o.cuts || []).forEach((x) => { const pts = poly.map((q) => pr([x, q[0], q[1]])); ctx.beginPath(); pts.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.closePath(); ctx.stroke(); });
      // labels above each segment when there is room
      ctx.font = '600 12px Noto Sans, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
      o.segments.forEach((sg) => {
        if (!sg.label) return;
        const a = pr([sg.x0, 0, H / 2]), b = pr([sg.x1, 0, H / 2]), t = pr([(sg.x0 + sg.x1) / 2, 0, H / 2]);
        const room = Math.hypot(b[0] - a[0], b[1] - a[1]), w = ctx.measureText(sg.label).width;
        if (room < Math.min(w, 60) && sg.mark !== o.selected) return;
        const y = Math.min(a[1], b[1], t[1]) - 10;
        ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.fillRect(t[0] - w / 2 - 4, y - 17, w + 8, 18);
        ctx.fillStyle = sg.mark && sg.mark === o.selected ? '#b1051d' : sg.kind === 'rest' ? '#6b7280' : sg.textColor || '#333';
        ctx.fillText(sg.label, t[0], y);
      });
      // axis gizmo
      const ox = 34, oy = Hc - 30;
      [[[1, 0, 0], '#d64545', 'X'], [[0, 1, 0], '#2e9e5b', 'Y'], [[0, 0, 1], '#2f6fd6', 'Z']].forEach(([v, c, t]) => {
        const sx = dot(v, B.right) * 18, sy = -dot(v, B.up) * 18;
        ctx.strokeStyle = c; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(ox + sx, oy + sy); ctx.stroke();
        ctx.fillStyle = c; ctx.font = '700 10px system-ui'; ctx.textBaseline = 'middle'; ctx.fillText(t, ox + sx * 1.4, oy + sy * 1.4);
      });
    }
    function inside(x, y, pts) { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const a = pts[i], b = pts[j]; if ((a[1] > y) !== (b[1] > y) && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) c = !c; } return c; }
    function pick(cx, cy) {
      const r = canvas.getBoundingClientRect(), x = cx - r.left, y = cy - r.top;
      for (let i = drawn.length - 1; i >= 0; i--) if (inside(x, y, drawn[i].pts)) return o.segments[drawn[i].f.seg].mark || null;
      return null;
    }
    function resize() {
      const r = host.getBoundingClientRect(); dpr = window.devicePixelRatio || 1;
      W = Math.max(50, r.width); Hc = Math.max(50, r.height);
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(Hc * dpr); canvas.style.width = W + 'px'; canvas.style.height = Hc + 'px';
      draw();
    }
    const schedule = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; draw(); }); };
    function animateTo(t, ms = 320) {
      const from = { ...cam }; let dy = ((t.yaw != null ? t.yaw : cam.yaw) - from.yaw) % 360; if (dy > 180) dy -= 360; if (dy < -180) dy += 360;
      const t0 = performance.now(); cancelAnimationFrame(anim);
      const tick = (now) => { const u = Math.min(1, (now - t0) / ms), e = 1 - Math.pow(1 - u, 3); cam.yaw = from.yaw + dy * e;
        ['pitch', 'zoom', 'panX', 'panY'].forEach((key) => { if (t[key] != null) cam[key] = from[key] + (t[key] - from[key]) * e; }); draw(); if (u < 1) anim = requestAnimationFrame(tick); };
      anim = requestAnimationFrame(tick);
    }
    let drag = null, moved = false;
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('mousedown', (e) => { canvas.focus({ preventScroll: true }); drag = { x: e.clientX, y: e.clientY, pan: e.button !== 0 || e.shiftKey || o.panMode, yaw: cam.yaw, pitch: cam.pitch, px: cam.panX, py: cam.panY }; moved = false; e.preventDefault(); });
    const onMove = (e) => {
      if (drag) {
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (!moved && Math.abs(dx) + Math.abs(dy) < 4) return;
        moved = true; canvas.classList.add(drag.pan ? 'is-panning' : 'is-orbiting');
        if (drag.pan) { cam.panX = drag.px + dx; cam.panY = drag.py + dy; } else { cam.yaw = drag.yaw - dx * 0.4; cam.pitch = Math.max(-89.9, Math.min(89.9, drag.pitch + dy * 0.3)); }
        return schedule();
      }
      if (e.target !== canvas) return;
      const m = pick(e.clientX, e.clientY); canvas.style.cursor = m ? 'pointer' : 'grab';
      if (m !== o.hover) { o.hover = m; schedule(); }
    };
    const onUp = (e) => { if (!drag) return; const was = moved; drag = null; canvas.classList.remove('is-panning', 'is-orbiting'); if (!was && e.target === canvas && o.onPick) o.onPick(pick(e.clientX, e.clientY)); };
    window.addEventListener('mousemove', onMove); window.addEventListener('mouseup', onUp);
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault(); const r = canvas.getBoundingClientRect(); const f = e.deltaY < 0 ? 1.15 : 1 / 1.15;
      const nz = Math.max(0.5, Math.min(60, cam.zoom * f)), real = nz / cam.zoom, mx = e.clientX - r.left - W / 2, my = e.clientY - r.top - Hc / 2;
      cam.panX = mx - (mx - cam.panX) * real; cam.panY = my - (my - cam.panY) * real; cam.zoom = nz; schedule();
    }, { passive: false });
    canvas.addEventListener('dblclick', () => api.fit());
    canvas.addEventListener('keydown', (e) => {
      const keys = { ArrowLeft: () => (cam.yaw += 10), ArrowRight: () => (cam.yaw -= 10), ArrowUp: () => (cam.pitch = Math.min(89.9, cam.pitch + 8)), ArrowDown: () => (cam.pitch = Math.max(-89.9, cam.pitch - 8)) };
      if (keys[e.key]) { e.preventDefault(); keys[e.key](); schedule(); }
    });
    const ro = window.ResizeObserver ? new ResizeObserver(resize) : null;
    if (ro) ro.observe(host); else window.addEventListener('resize', resize);
    const api = {
      canvas,
      update(next) { Object.assign(o, next); schedule(); },
      view(name) { const p = BAR_PRESETS[name]; if (p) animateTo(Object.assign({ zoom: 1, panX: 0, panY: 0 }, p)); },
      zoomBy(f) { animateTo({ zoom: Math.max(0.5, Math.min(60, cam.zoom * f)) }, 180); },
      fit() { animateTo({ zoom: 1, panX: 0, panY: 0 }); },
      destroy() { cancelAnimationFrame(anim); cancelAnimationFrame(raf); window.removeEventListener('mousemove', onMove); window.removeEventListener('mouseup', onUp); if (ro) ro.disconnect(); else window.removeEventListener('resize', resize); canvas.remove(); },
    };
    resize();
    return api;
  }

  window.Viewer3D = { create, bar, PRESETS, BAR_PRESETS };
})();
