/*!
 * steel-loaders-3d.js — progress-driven SVG loaders for steel MRP (v5)
 * Assembly + beam nesting in 3D, plate nesting in 2D (parts drawn on the plate).
 * No dependencies. Tiny orthographic 3D engine rendered to SVG with face shading
 * and a slow camera sway.
 *
 *   const l = SteelLoaders3D.create(el, 'assembly' | 'plate' | 'beam', { label, sway: 8 });
 *   l.setProgress(42);                      // 0–100, tweens smoothly
 *   l.setProgress(0, { immediate: true });
 *   l.setLabel('Nesting 12 plates');
 *   l.destroy();
 *
 *   <steel-loader-3d type="beam" progress="42"></steel-loader-3d>
 *
 * Options: label, smoothing (default 4.5), sway (deg, default 7; 0 = static camera),
 *          shadeDark / shadeLight (face shading range, hex).
 *
 * Prototype note: copied unchanged from the "Steel loaders · v5" demo. The prototype wraps it in
 * UI.loader (js/core.js), which destroys loaders whose element has left the page.
 * Prototype changes: opts.caption overrides the beam/plate caption (default text kept); --sl-text/--sl-strong darkened for contrast.
 */
(function (root) {
  'use strict';

  var NS = 'http://www.w3.org/2000/svg', D2R = Math.PI / 180, uid = 0;

  /* ---------------------------------------------------------------- utils */
  function s(tag, attrs, parent) {
    var e = document.createElementNS(NS, tag);
    if (attrs) for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  function clamp(v, a, b) { a = a == null ? 0 : a; b = b == null ? 1 : b; return Math.min(b, Math.max(a, v)); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function easeOut(t) { return 1 - Math.pow(1 - t, 3); }
  function easeIn(t) { return t * t * t; }
  function easeInOut(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
  function mul(a, k) { return [a[0] * k, a[1] * k, a[2] * k]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function norm(a) { var m = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / m, a[1] / m, a[2] / m]; }
  function hex(c) { c = c.replace('#', ''); if (c.length === 3) c = c[0] + c[0] + c[1] + c[1] + c[2] + c[2]; return [parseInt(c.substr(0, 2), 16), parseInt(c.substr(2, 2), 16), parseInt(c.substr(4, 2), 16)]; }
  function f1(v) { return (Math.round(v * 10) / 10).toString(); }

  /* 2D polyline helpers (closed loops repeat their first point at the end) */
  function arc(out, cx, cy, r, a0, a1, n) { for (var i = 0; i <= n; i++) { var a = lerp(a0, a1, i / n); out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); } }
  function circlePts(cx, cy, r, n) { var o = []; arc(o, cx, cy, r, 0, Math.PI * 2, n || Math.max(18, Math.round(r * 2.4))); return o; }
  function rrectPts(x, y, w, h, r) {
    var o = [], n = 6, P = Math.PI;
    o.push([x + r, y]); o.push([x + w - r, y]); arc(o, x + w - r, y + r, r, -P / 2, 0, n);
    o.push([x + w, y + h - r]); arc(o, x + w - r, y + h - r, r, 0, P / 2, n);
    o.push([x + r, y + h]); arc(o, x + r, y + h - r, r, P / 2, P, n);
    o.push([x, y + r]); arc(o, x + r, y + r, r, P, P * 1.5, n);
    return o;
  }
  function closed(list) { var o = list.slice(); o.push(list[0].slice()); return o; }
  function area2(pts) { var a = 0; for (var i = 0; i < pts.length - 1; i++) a += pts[i][0] * pts[i + 1][1] - pts[i + 1][0] * pts[i][1]; return a; }
  function centroid2(pts) { var x = 0, y = 0, n = pts.length - 1; for (var i = 0; i < n; i++) { x += pts[i][0]; y += pts[i][1]; } return [x / n, y / n]; }

  /* polyline length table, works for 2D or 3D points */
  function measure(pts) {
    var cum = [0], L = 0;
    for (var i = 1; i < pts.length; i++) {
      var a = pts[i - 1], b = pts[i];
      L += Math.hypot(b[0] - a[0], b[1] - a[1], (b[2] || 0) - (a[2] || 0));
      cum.push(L);
    }
    return { pts: pts, cum: cum, len: L };
  }
  function pointAt(m, d) {
    var c = m.cum, i = 1;
    while (i < c.length - 1 && c[i] < d) i++;
    var t = c[i] === c[i - 1] ? 0 : clamp((d - c[i - 1]) / (c[i] - c[i - 1]));
    var a = m.pts[i - 1], b = m.pts[i];
    return a.length === 3 ? [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)] : [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
  }
  function partial(m, t) {
    var d = t * m.len, out = [m.pts[0]];
    for (var i = 1; i < m.pts.length; i++) {
      if (m.cum[i] <= d) out.push(m.pts[i]);
      else { out.push(pointAt(m, d)); break; }
    }
    return out;
  }

  /* -------------------------------------------------------------- camera */
  function Cam(o) { this.s = o.scale; this.cx = o.cx; this.cy = o.cy; this.o = o.origin || [0, 0, 0]; this.set(o.yaw, o.pitch); }
  Cam.prototype.set = function (yaw, pitch) {
    var a = yaw * D2R, b = pitch * D2R;
    this.ca = Math.cos(a); this.sa = Math.sin(a); this.cb = Math.cos(b); this.sb = Math.sin(b);
  };
  Cam.prototype.p = function (v) {
    var x = v[0] - this.o[0], y = v[1] - this.o[1], z = v[2] - this.o[2];
    var x1 = x * this.ca + z * this.sa, z1 = -x * this.sa + z * this.ca;
    return [this.cx + this.s * x1, this.cy - this.s * (y * this.cb - z1 * this.sb), y * this.sb + z1 * this.cb];
  };
  Cam.prototype.vis = function (n) { return n[1] * this.sb + (-n[0] * this.sa + n[2] * this.ca) * this.cb; };
  Cam.prototype.path = function (pts, close) {
    var d = '';
    for (var i = 0; i < pts.length; i++) { var q = this.p(pts[i]); d += (i ? 'L' : 'M') + f1(q[0]) + ',' + f1(q[1]); }
    return close === false ? d : d + 'Z';
  };

  /* -------------------------------------------------------------- shader */
  function Shader(dark, light) {
    this.d = hex(dark); this.l = hex(light);
    this.L = norm([-0.45, 0.82, 0.55]);
  }
  Shader.prototype.c = function (n, k) {
    var d = Math.max(0, n[0] * this.L[0] + n[1] * this.L[1] + n[2] * this.L[2]);
    var t = clamp(0.12 + 0.88 * d);
    if (k != null) t = k >= 0 ? t + (1 - t) * k : t * (1 + k);
    t = clamp(t);
    return 'rgb(' + Math.round(lerp(this.d[0], this.l[0], t)) + ',' + Math.round(lerp(this.d[1], this.l[1], t)) + ',' + Math.round(lerp(this.d[2], this.l[2], t)) + ')';
  };
  function face(d, fill, edge) { return '<path d="' + d + '" fill="' + fill + '" stroke="' + (edge || fill) + '" stroke-width="' + (edge ? '.6' : '.45') + '" stroke-linejoin="round"/>'; }
  var EDGE = 'rgba(120,128,138,.28)';

  /* axis-aligned box: visible faces of a convex box never overlap, so no sort needed */
  function box(cam, sh, out, x0, x1, y0, y1, z0, z1, k) {
    var F = [
      [[1, 0, 0], [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]]],
      [[-1, 0, 0], [[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]]],
      [[0, 1, 0], [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]]],
      [[0, -1, 0], [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]]],
      [[0, 0, 1], [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]],
      [[0, 0, -1], [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]]]
    ];
    for (var i = 0; i < 6; i++) if (cam.vis(F[i][0]) > 0.001) out.push(face(cam.path(F[i][1]), sh.c(F[i][0], k), EDGE));
  }

  /* ------------------------------------------------------------------ CSS */
  var CSS =
    '.sl3-root{' +
    '--sl-ghost:#e3e6ea;--sl-subtle:#d3d7dc;--sl-line:#b3b9c1;--sl-strong:#6b727b;--sl-text:#737a83;--sl-cavity:#e4e7eb;' +
    'display:flex;flex-direction:column;align-items:center;width:100%;max-width:360px;margin:0 auto;' +
    'font-family:Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:var(--sl-text);-webkit-user-select:none;user-select:none}' +
    '.sl3-root svg{display:block;width:100%;height:auto;overflow:hidden}' +
    '.sl3-pct{margin-top:6px;font-size:30px;font-weight:300;letter-spacing:-.02em;line-height:1;font-variant-numeric:tabular-nums;color:var(--sl-strong)}' +
    '.sl3-pct small{font-size:.5em;font-weight:400;margin-left:2px;vertical-align:.55em;color:var(--sl-text)}' +
    '.sl3-label{margin-top:8px;font-size:10px;font-weight:500;letter-spacing:.16em;text-transform:uppercase;white-space:nowrap}' +
    '.sl3-label span{color:var(--sl-subtle)}' +
    '.sl3-cap{font:600 6.5px/1 Inter,ui-sans-serif,system-ui,sans-serif;letter-spacing:.14em;fill:var(--sl-subtle)}' +
    '.sl3-ghost{fill:none;stroke:var(--sl-ghost);stroke-width:.9;stroke-dasharray:2 2.5}' +
    '.sl3-axis{fill:none;stroke:var(--sl-ghost);stroke-width:.7;stroke-dasharray:6 2 1 2}' +
    '.sl3-cut{fill:none;stroke:var(--sl-line);stroke-width:1.1;stroke-linecap:round;stroke-linejoin:round}' +
    '.sl3-rim{fill:none;stroke:var(--sl-subtle);stroke-width:.6}' +
    '.sl3-cavity{fill:var(--sl-cavity)}' +
    '.sl3-dim{fill:none;stroke:var(--sl-ghost);stroke-width:1}' +
    '.sl3-tick{stroke:var(--sl-strong);stroke-width:1}' +
    '.sl3-dot{fill:var(--sl-strong)}' +
    '.sl3-plane{fill:var(--sl-strong);fill-opacity:.14;stroke:none}' +
    '.sl3-front{stroke:var(--sl-strong);stroke-width:1.3;stroke-linecap:round}' +
    '.sl3-cable{stroke:var(--sl-line);stroke-width:.7}' +
    '.sl3-hook{fill:none;stroke:var(--sl-strong);stroke-width:1;stroke-linecap:round}' +
    '.sl3-ring{fill:none;stroke:var(--sl-strong);stroke-width:.7}' +
    '.sl3-x{stroke:var(--sl-strong);stroke-width:.8}' +
    '.sl3-spindle{stroke:var(--sl-subtle);stroke-width:4;stroke-linecap:round}' +
    '.sl3-tip{stroke:var(--sl-strong);stroke-width:1.2;stroke-linecap:round}';

  function injectCSS() {
    if (document.getElementById('steel-loaders-3d-css')) return;
    var st = document.createElement('style'); st.id = 'steel-loaders-3d-css'; st.textContent = CSS;
    (document.head || document.documentElement).appendChild(st);
  }
  var reduceMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ----------------------------------------------------------- BaseLoader */
  function BaseLoader(container, opts) {
    injectCSS();
    this.opts = opts || {};
    this.id = 'sl3_' + (++uid);
    this.target = 0; this.value = 0; this.time = 0; this._last = null;
    this.sway = this.opts.sway != null ? this.opts.sway : 7;
    if (reduceMotion) this.sway = 0;
    this.sh = new Shader(this.opts.shadeDark || '#aab1b9', this.opts.shadeLight || '#ffffff');

    var r = this.root = document.createElement('div');
    r.className = 'sl3-root';
    r.setAttribute('role', 'progressbar'); r.setAttribute('aria-valuemin', '0'); r.setAttribute('aria-valuemax', '100'); r.setAttribute('aria-valuenow', '0');
    this.svg = s('svg', { viewBox: '0 0 360 210', 'aria-hidden': 'true', focusable: 'false' });
    var defs = s('defs', null, this.svg);
    var fl = s('filter', { id: this.id + 'b', x: '-20%', y: '-50%', width: '140%', height: '200%' }, defs);
    s('feGaussianBlur', { stdDeviation: 3 }, fl);
    this.blur = 'url(#' + this.id + 'b)';
    this.scene = s('g', null, this.svg);
    r.appendChild(this.svg);

    var pct = document.createElement('div'); pct.className = 'sl3-pct';
    this.pctNum = document.createElement('span'); this.pctNum.textContent = '0';
    var u = document.createElement('small'); u.textContent = '%';
    pct.appendChild(this.pctNum); pct.appendChild(u); r.appendChild(pct);
    this.labelEl = document.createElement('div'); this.labelEl.className = 'sl3-label'; r.appendChild(this.labelEl);

    this.build();
    container.appendChild(r);
    this._frame = this._frame.bind(this);
    this._raf = requestAnimationFrame(this._frame);
  }
  BaseLoader.prototype.defaultLabel = function () { return 'Loading'; };
  BaseLoader.prototype.detail = function () { return ''; };
  BaseLoader.prototype.caption = function (txt, y) { s('text', { x: 20, y: y, class: 'sl3-cap' }, this.svg).textContent = txt; };
  BaseLoader.prototype.setProgress = function (p, o) {
    this.target = clamp(+p || 0, 0, 100);
    if ((o && o.immediate) || reduceMotion) this.value = this.target;
    this.root.setAttribute('aria-valuenow', String(Math.round(this.target)));
    return this;
  };
  BaseLoader.prototype.reset = function () { return this.setProgress(0, { immediate: true }); };
  BaseLoader.prototype.setLabel = function (t) { this.opts.label = t; return this; };
  BaseLoader.prototype.destroy = function () { cancelAnimationFrame(this._raf); if (this.root.parentNode) this.root.parentNode.removeChild(this.root); };
  BaseLoader.prototype._frame = function (ts) {
    var dt = this._last == null ? 0.016 : Math.min(0.1, (ts - this._last) / 1000);
    this._last = ts; this.time += dt;
    var k = this.opts.smoothing != null ? this.opts.smoothing : 4.5, d = this.target - this.value;
    this.value = Math.abs(d) < 0.03 ? this.target : this.value + d * (1 - Math.exp(-k * dt));
    if (this.cam) this.cam.set(this.yaw0 + Math.sin(this.time * 0.35) * this.sway, this.pitch0 + Math.sin(this.time * 0.23) * this.sway * 0.15);
    this.scene.innerHTML = this.render(this.value / 100, this.time, dt);
    var pv = String(Math.round(this.value));
    if (this.pctNum.textContent !== pv) this.pctNum.textContent = pv;
    var det = this.detail(), html = (this.opts.label || this.defaultLabel()) + (det ? ' <span>·</span> ' + det : '');
    if (this._lbl !== html) { this.labelEl.innerHTML = html; this._lbl = html; }
    this._raf = requestAnimationFrame(this._frame);
  };
  function inherit(C, P) { C.prototype = Object.create(P.prototype); C.prototype.constructor = C; }

  /* shared sequencing (strokes / moves / custom items), weights → start offsets */
  function sequence(items, endOf, startOf) {
    var out = [], prev = null;
    items.forEach(function (it) {
      var a = startOf(it);
      if (a && prev) {
        var dist = Math.hypot(a[0] - prev[0], a[1] - prev[1], (a[2] || 0) - (prev[2] || 0));
        if (dist > 0.5) out.push({ kind: 'move', from: prev, to: a, w: dist * 0.22 });
      }
      out.push(it);
      var b = endOf(it); if (b) prev = b;
    });
    var acc = 0; out.forEach(function (it) { it.start = acc; acc += it.w; it.t = 0; });
    return { items: out, total: acc };
  }
  function advance(seq, p) {
    var T = p * seq.total, tool = null, active = null;
    for (var i = 0; i < seq.items.length; i++) {
      var it = seq.items[i]; it.t = clamp((T - it.start) / it.w);
      if (it.t > 0 && it.t < 1 && !active) active = it;
    }
    return active;
  }
  function lerpPt(a, b, t) { return a.length === 3 ? [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)] : [lerp(a[0], b[0], t), lerp(a[1], b[1], t)]; }

  /* ===================================================== ASSEMBLY (general) */
  function AssemblyLoader(c, o) { BaseLoader.call(this, c, o); }
  inherit(AssemblyLoader, BaseLoader);

  function memberFaces(p1, p2, w, h, maxSeg) {
    var d = sub(p2, p1), L = Math.hypot(d[0], d[1], d[2]); d = mul(d, 1 / L);
    var up = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    var a = norm(cross(up, d)), b = cross(d, a);
    function c(t, sa, sb) { return add(add(add(p1, mul(d, t)), mul(a, sa * w / 2)), mul(b, sb * h / 2)); }
    var n = Math.max(1, Math.ceil(L / maxSeg)), F = [];
    for (var i = 0; i < n; i++) {
      var t0 = L * i / n, t1 = L * (i + 1) / n;
      F.push({ n: a, v: [c(t0, 1, -1), c(t1, 1, -1), c(t1, 1, 1), c(t0, 1, 1)] });
      F.push({ n: mul(a, -1), v: [c(t0, -1, -1), c(t1, -1, -1), c(t1, -1, 1), c(t0, -1, 1)] });
      F.push({ n: b, v: [c(t0, -1, 1), c(t1, -1, 1), c(t1, 1, 1), c(t0, 1, 1)] });
      F.push({ n: mul(b, -1), v: [c(t0, -1, -1), c(t1, -1, -1), c(t1, 1, -1), c(t0, 1, -1)] });
    }
    F.push({ n: mul(d, -1), v: [c(0, -1, -1), c(0, 1, -1), c(0, 1, 1), c(0, -1, 1)] });
    F.push({ n: d, v: [c(L, -1, -1), c(L, 1, -1), c(L, 1, 1), c(L, -1, 1)] });
    return F;
  }

  AssemblyLoader.prototype.build = function () {
    this.yaw0 = 32; this.pitch0 = 21;
    this.cam = new Cam({ scale: 15.5, cx: 180, cy: 108, origin: [6, 4.2, 2.5], yaw: this.yaw0, pitch: this.pitch0 });
    var M = [], X = [0, 4, 8, 12], Zs = [0, 5], self = this, stage = 0;
    function m(p1, p2, w, h) { M.push({ p1: p1, p2: p2, w: w, h: h || w, stage: stage }); }
    var lv = [3.5, 7];

    // Members are erected in stages; every member in a stage goes up together (slightly staggered),
    // so short loading times stay calm instead of racing through 60 single lifts.
    Zs.forEach(function (z) { X.forEach(function (x) { m([x, 0, z], [x, 0.07, z], 0.75); }); });           // 0 base plates
    for (var L = 0; L < 2; L++) {
      var y0 = L ? lv[0] : 0.07, y1 = lv[L], yb = lv[L] - 0.18;
      stage++; Zs.forEach(function (z) { X.forEach(function (x) { m([x, y0, z], [x, y1, z], 0.32); }); });  // columns
      stage++;
      Zs.forEach(function (z) { for (var i = 0; i < 3; i++) m([X[i] + 0.16, yb, z], [X[i + 1] - 0.16, yb, z], 0.2, 0.36); }); // beams x
      X.forEach(function (x) { m([x, yb, 0.16], [x, yb, 4.84], 0.18, 0.3); });                         // beams z
      var bays = L ? [1] : [0, 2], b0 = L ? lv[0] + 0.25 : 0.3, b1 = lv[L] - 0.4;
      bays.forEach(function (i) {                                                                  // bracing, back frame
        m([X[i] + 0.25, b0, 0], [X[i + 1] - 0.25, b1, 0], 0.07);
        m([X[i] + 0.25, b1, 0], [X[i + 1] - 0.25, b0, 0], 0.07);
      });
    }
    stage++; X.forEach(function (x) { m([x, 7, 0], [x, 8.6, 2.5], 0.22, 0.32); m([x, 8.6, 2.5], [x, 7, 5], 0.22, 0.32); }); // rafters
    m([-0.15, 8.78, 2.5], [12.15, 8.78, 2.5], 0.16, 0.18);                                         // ridge
    m([-0.15, 8.06, 1.25], [12.15, 8.06, 1.25], 0.14, 0.16);                                       // purlins
    m([-0.15, 8.06, 3.75], [12.15, 8.06, 3.75], 0.14, 0.16);
    this.stages = stage + 1;

    var count = [], seen = [];
    M.forEach(function (mm) { count[mm.stage] = (count[mm.stage] || 0) + 1; });
    M.forEach(function (mm) {
      seen[mm.stage] = (seen[mm.stage] || 0) + 1;
      mm.slot = count[mm.stage] > 1 ? (seen[mm.stage] - 1) / (count[mm.stage] - 1) : 0;   // 0..1 order within stage
      mm.faces = memberFaces(mm.p1, mm.p2, mm.w, mm.h, 1.1);
      mm.faces.forEach(function (f) { f.c = self.sh.c(f.n); f.ca = self.sh.c(f.n, 0.55); });
      mm.anchor = [(mm.p1[0] + mm.p2[0]) / 2, Math.max(mm.p1[1], mm.p2[1]) + mm.h / 2 + 0.05, (mm.p1[2] + mm.p2[2]) / 2];
    });
    this.members = M;
  };

  AssemblyLoader.prototype.render = function (p, time) {
    var cam = this.cam, sh = this.sh, M = this.members, out = [], S = this.stages;
    var f = p * S, si = Math.min(S, Math.floor(f)), t = f - si; if (p >= 1) { si = S; t = 0; }
    var STAGGER = 0.4, DROP = 3.2;

    // slab + grid axes
    box(cam, sh, out, -1.3, 13.3, -0.32, 0, -1.3, 6.3, 0.15);
    var ax = '';
    [0, 4, 8, 12].forEach(function (x) { ax += cam.path([[x, 0.01, -1.1], [x, 0.01, 6.1]], false); });
    [0, 5].forEach(function (z) { ax += cam.path([[-1.1, 0.01, z], [13.1, 0.01, z]], false); });
    out.push('<path class="sl3-axis" d="' + ax + '"/>');

    // per-member local progress
    M.forEach(function (mm) {
      mm.t = mm.stage < si ? 1 : mm.stage > si ? 0 : clamp((t - mm.slot * STAGGER) / (1 - STAGGER));
    });

    // ghost centrelines for members not yet placed
    var gh = '';
    M.forEach(function (mm) { if (mm.t < 1) gh += cam.path([mm.p1, mm.p2], false); });
    if (gh) out.push('<path class="sl3-ghost" d="' + gh + '"/>');

    // faces, painter-sorted
    var faces = [];
    M.forEach(function (mm) {
      if (mm.t <= 0) return;
      var moving = mm.t < 1, e = easeInOut(mm.t), off = moving ? [0, DROP * (1 - e), 0] : null;
      var op = moving ? clamp(mm.t * 4) : 1;
      for (var i = 0; i < mm.faces.length; i++) {
        var F = mm.faces[i]; if (cam.vis(F.n) <= 0.001) continue;
        var pts = off ? F.v.map(function (v) { return add(v, off); }) : F.v, z = 0, d = '';
        for (var j = 0; j < 4; j++) { var q = cam.p(pts[j]); z += q[2]; d += (j ? 'L' : 'M') + f1(q[0]) + ',' + f1(q[1]); }
        var c = moving ? F.ca : F.c;
        faces.push({ z: z / 4, s: '<path d="' + d + 'Z" fill="' + c + '" stroke="' + c + '" stroke-width=".45" stroke-linejoin="round"' + (op < 1 ? ' opacity="' + op.toFixed(2) + '"' : '') + '/>' });
      }
    });
    faces.sort(function (A, B) { return A.z - B.z; });
    for (var q = 0; q < faces.length; q++) out.push(faces[q].s);
    return out.join('');
  };

  /* ==================================================== PLATE NESTING (2D) */
  /* Parts are drawn onto the plate one contour at a time; a finished part
     turns from grey to white. Flat, no lifting. */
  function PlateNestingLoader(c, o) { BaseLoader.call(this, c, o); }
  inherit(PlateNestingLoader, BaseLoader);
  PlateNestingLoader.prototype.defaultLabel = function () { return 'Nesting plates'; };

  function d2(pts, close) { var d = ''; for (var i = 0; i < pts.length; i++) d += (i ? 'L' : 'M') + f1(pts[i][0]) + ',' + f1(pts[i][1]); return close === false ? d : d + 'Z'; }
  function mix(a, b, t) { var A = hex(a), B = hex(b); return 'rgb(' + Math.round(lerp(A[0], B[0], t)) + ',' + Math.round(lerp(A[1], B[1], t)) + ',' + Math.round(lerp(A[2], B[2], t)) + ')'; }

  PlateNestingLoader.prototype.build = function () {
    var C = function (x, y, r) { return circlePts(x, y, r); };
    var bolt = [];
    for (var k = 0; k < 6; k++) { var a = -Math.PI / 2 + k * Math.PI / 3; bolt.push(C(175 + 24 * Math.cos(a), 65 + 24 * Math.sin(a), 3)); }
    var parts = [
      { o: rrectPts(30, 30, 100, 70, 6), h: [C(42, 42, 4), C(118, 42, 4), C(118, 88, 4), C(42, 88, 4), closed(rrectPts(66, 58, 28, 14, 7).slice(0, -1))] },
      { o: C(175, 65, 35), h: [C(175, 65, 13)].concat(bolt) },
      { o: closed([[220, 30], [330, 30], [330, 60], [250, 60], [250, 100], [220, 100]]), h: [C(235, 45, 4), C(315, 45, 4), C(235, 85, 4)] },
      { o: closed([[30, 110], [110, 110], [30, 180]]), h: [C(46, 126, 4)] },
      { o: rrectPts(120, 110, 80, 70, 3), h: [C(130, 120, 3.5), C(190, 120, 3.5), C(190, 170, 3.5), C(130, 170, 3.5), C(160, 145, 11)] },
      { o: rrectPts(210, 110, 120, 30, 15), h: [C(225, 125, 6), C(315, 125, 6)] },
      { o: closed([[210, 150], [260, 150], [260, 180], [210, 180]]), h: [C(235, 165, 5)] },
      { o: closed([[266, 150], [322, 150], [330, 158], [330, 180], [266, 180]]), h: [C(281, 165, 3), C(297, 165, 3), C(313, 168, 3)] }
    ];
    var items = [], acc = 0, plateArea = 320 * 170;
    parts.forEach(function (pt) {
      if (Math.hypot(pt.o[0][0] - pt.o[pt.o.length - 1][0], pt.o[0][1] - pt.o[pt.o.length - 1][1]) > 0.01) pt.o.push(pt.o[0].slice());
      pt.d = [pt.o].concat(pt.h).map(function (l) { return d2(l); }).join('');
      var A = Math.abs(area2(pt.o)) / 2; pt.h.forEach(function (h) { A -= Math.abs(area2(h)) / 2; });
      acc += A; pt.util = acc / plateArea;
      [pt.o].concat(pt.h).forEach(function (l, j) { var m = measure(l); items.push({ kind: 'draw', m: m, w: m.len / (j ? 0.8 : 1) }); });
      pt.fill = { kind: 'fill', w: 34 }; items.push(pt.fill);
    });
    this.parts = parts;
    this.seq = sequence(items, function (it) { return it.m ? it.m.pts[it.m.pts.length - 1] : null; },
      function (it) { return it.m ? it.m.pts[0] : null; });
    this.tool = this.seq.items[0].m.pts[0];
  };

  PlateNestingLoader.prototype.detail = function () {
    var n = this.parts.length, d = 0; this.parts.forEach(function (p) { if (p.fill.t >= 1) d++; });
    return 'Part ' + Math.min(n, d + 1) + ' / ' + n;
  };

  PlateNestingLoader.prototype.render = function (p) {
    var out = [], act = advance(this.seq, p);
    if (act) {
      if (act.kind === 'draw') this.tool = pointAt(act.m, act.t * act.m.len);
      else if (act.kind === 'move') this.tool = lerpPt(act.from, act.to, easeInOut(act.t));
    }
    var util = 0;
    this.parts.forEach(function (pt, i) { if (pt.fill.t > 0) util = lerp(i ? this.parts[i - 1].util : 0, pt.util, easeOut(pt.fill.t)); }, this);

    out.push('<text x="20" y="16" class="sl3-cap">' + String(this.opts.caption || 'PLATE  3000 × 1500  ·  S355  ·  12 MM').replace(/[&<>]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]; }) + '</text>');
    out.push('<text x="340" y="16" text-anchor="end" class="sl3-cap">UTILIZATION  ' + Math.round(util * 100) + '%</text>');
    out.push('<rect x="20" y="24" width="320" height="170" rx="2" fill="#f2f3f5" stroke="#e2e5e9"/>');

    var lines = '';
    out.push('<g transform="translate(0,4)">');
    // part fills: plate grey → white once the part is fully drawn
    this.parts.forEach(function (pt) {
      if (pt.fill.t > 0) out.push('<path d="' + pt.d + '" fill-rule="evenodd" fill="' + mix('#f2f3f5', '#ffffff', easeOut(pt.fill.t)) + '"/>');
    });
    this.seq.items.forEach(function (it) { if (it.kind === 'draw' && it.t > 0) lines += d2(partial(it.m, it.t), false); });
    if (lines) out.push('<path class="sl3-cut" d="' + lines + '"/>');

    // pen
    this._ta = this._ta == null ? 0 : this._ta + ((p > 0 && p < 1 ? 1 : 0) - this._ta) * 0.12;
    if (this._ta > 0.01) {
      out.push('<g opacity="' + this._ta.toFixed(3) + '" transform="translate(' + f1(this.tool[0]) + ',' + f1(this.tool[1]) + ')">' +
        '<circle class="sl3-ring" r="4.5" opacity=".7"/><path class="sl3-x" d="M-8,0 H-5.5 M5.5,0 H8 M0,-8 V-5.5 M0,5.5 V8"/><circle class="sl3-dot" r="1.4"/></g>');
    }
    out.push('</g>');
    return out.join('');
  };

  /* ========================================================== BEAM NESTING */
  function BeamNestingLoader(c, o) { BaseLoader.call(this, c, o); }
  inherit(BeamNestingLoader, BaseLoader);
  BeamNestingLoader.prototype.defaultLabel = function () { return 'Nesting beams'; };

  function bx(x) { return x - 180; }
  function by(y) { return 115 - y; }
  function mx(Y) { return bx(40 - ((115 - Y) - 90) / 50 * 16); }   // mitre line: world X at world Y
  var FW = 18, TW = 1.5;                                            // half flange width, half web thickness

  BeamNestingLoader.prototype.build = function () {
    this.yaw0 = 17; this.pitch0 = 24;
    this.cam = new Cam({ scale: 0.97, cx: 180, cy: 104, yaw: this.yaw0, pitch: this.pitch0 });
    this.caption(this.opts.caption || 'HEA 300  ·  L 6000  ·  S355', 12);
    var self = this, items = [];

    // ---- geometry: web = extrusion along z of elevation polygon (X,Y); flanges = extrusion along y of plan polygon (X,Z)
    function P(list) { return closed(list); }
    this.dropL = { kind: 'drop', w: 45, dir: -1 };
    this.dropC = { kind: 'drop', w: 45, dir: 1 };
    this.webHoles = []; this.topHoles = [];
    var body = {
      web: { poly: P([[mx(19), 19], [bx(300), 19], [bx(300), 9], [bx(340), 9], [bx(340), -19], [mx(-19), -19]]), flags: ['A', 'C', 'C', '', 'A', 'L'] },
      top: { poly: P([[mx(22), -FW], [bx(300), -FW], [bx(300), FW], [mx(22), FW]]), flags: ['', 'C', '', 'L'] },
      bot: { poly: P([[mx(-22), -FW], [bx(340), -FW], [bx(340), FW], [mx(-22), FW]]), flags: ['', '', '', 'L'] }
    };
    var scrapL = {
      drop: this.dropL, pivot: [bx(28), 0, 0],
      web: { poly: P([[bx(20), 19], [mx(19), 19], [mx(-19), -19], [bx(20), -19]]), flags: ['L', 'L', 'L', ''] },
      top: { poly: P([[bx(20), -FW], [mx(22), -FW], [mx(22), FW], [bx(20), FW]]), flags: ['', 'L', '', ''] },
      bot: { poly: P([[bx(20), -FW], [mx(-22), -FW], [mx(-22), FW], [bx(20), FW]]), flags: ['', 'L', '', ''] }
    };
    var scrapC = {
      drop: this.dropC, pivot: [bx(320), 17, 0],
      web: { poly: P([[bx(300), 19], [bx(340), 19], [bx(340), 9], [bx(300), 9]]), flags: ['C', '', 'C', 'C'] },
      top: { poly: P([[bx(300), -FW], [bx(340), -FW], [bx(340), FW], [bx(300), FW]]), flags: ['', '', '', 'C'] }
    };
    this.body = body; this.scrapL = scrapL; this.scrapC = scrapC;

    // ---- features
    this.ticks = [];
    function tick(x) { var t = { kind: 'tick', w: 10, x: bx(x) }; items.push(t); self.ticks.push(t); }
    function hole(cx, cy, local, onTop) {
      var h = { cx: cx, cy: cy, loc: local, k: 0 };
      var rim = local.map(function (q) { return onTop ? [cx + q[0], 25.1, cy + q[1]] : [cx + q[0], cy + q[1], TW + 0.1]; });
      var m = measure(rim);
      (onTop ? self.topHoles : self.webHoles).push(h);
      items.push({ kind: 'hole', m: m, h: h, layer: onTop ? 'top' : 'web', w: m.len / 0.55 + 6 });
    }
    function webHoles(list) { list.forEach(function (c) { hole(bx(c[0]), by(c[1]), circlePts(0, 0, 3.5, 22), false); }); }
    function line(pts, layer) { var m = measure(pts); items.push({ kind: 'line', m: m, layer: layer, w: m.len }); }

    // 1 mitre cut
    items.push({ kind: 'sweep', w: 80, a: [mx(25), 25, FW + 2], b: [mx(-25), -25, FW + 2], draw: function (cam, t) {
      var Y = lerp(25, -25, t);
      var pl = [[mx(25), 25, -FW - 2], [mx(25), 25, FW + 2], [mx(Y), Y, FW + 2], [mx(Y), Y, -FW - 2]];
      return '<path class="sl3-plane" d="' + cam.path(pl) + '"/><path class="sl3-front" d="' + cam.path([pl[3], pl[2]], false) + '"/>';
    } });
    items.push(this.dropL); tick(32);
    // 2 bolt group
    webHoles([[58, 108], [72, 108], [72, 122], [58, 122]]); tick(65);
    // 3 scribe mark
    line([[bx(110), by(100), TW + 0.1], [bx(110), by(130), TW + 0.1]], 'web');
    line([[bx(104), 0, TW + 0.1], [bx(116), 0, TW + 0.1]], 'web'); tick(110);
    // 4 slot
    var slot = []; slot.push([-9, -4]); slot.push([9, -4]); arc(slot, 9, 0, 4, -Math.PI / 2, Math.PI / 2, 8); slot.push([-9, 4]); arc(slot, -9, 0, 4, Math.PI / 2, Math.PI * 1.5, 8);
    hole(bx(160), 0, slot, false); tick(160);
    // 5 hole row
    webHoles([[215, 103], [215, 115], [215, 127]]); tick(215);
    // 6 flange holes (top flange, drilled vertically)
    hole(bx(255), -10, circlePts(0, 0, 3.5, 22), true); hole(bx(255), 10, circlePts(0, 0, 3.5, 22), true); tick(255);
    // 7 cope
    items.push({ kind: 'sweep', w: 90, a: [bx(300), 25, FW + 2], b: [bx(340), 9, FW + 2], draw: function (cam, t) {
      var s1 = clamp(t / 0.45), s2 = clamp((t - 0.45) / 0.55), o = '';
      var Y = lerp(25, 9, s1);
      var a = [[bx(300), 25, -FW - 2], [bx(300), 25, FW + 2], [bx(300), Y, FW + 2], [bx(300), Y, -FW - 2]];
      o += '<path class="sl3-plane" d="' + cam.path(a) + '"/>';
      if (s2 > 0) {
        var X = lerp(bx(300), bx(340), s2);
        var b = [[bx(300), 9, -FW - 2], [X, 9, -FW - 2], [X, 9, FW + 2], [bx(300), 9, FW + 2]];
        o += '<path class="sl3-plane" d="' + cam.path(b) + '"/><path class="sl3-front" d="' + cam.path([b[1], b[2]], false) + '"/>';
      } else o += '<path class="sl3-front" d="' + cam.path([a[3], a[2]], false) + '"/>';
      return o;
    } });
    items.push(this.dropC); tick(300);
    // 8 end bolt group
    webHoles([[312, 114], [326, 114], [326, 127], [312, 127]]); tick(319);

    this.seq = sequence(items,
      function (it) { return it.m ? it.m.pts[it.m.pts.length - 1] : it.b || null; },
      function (it) { return it.m ? it.m.pts[0] : it.a || null; });
    this.tool = this.seq.items[0].a; this.toolLayer = 'web';
  };

  BeamNestingLoader.prototype.detail = function () {
    var n = this.ticks.length, d = 0; this.ticks.forEach(function (t) { if (t.t >= 1) d++; });
    return 'Feature ' + Math.min(n, d + 1) + ' / ' + n;
  };

  /* extrusion renderer. axis 'z': poly in (X,Y), w = z. axis 'y': poly in (X,Z), w = y. */
  BeamNestingLoader.prototype.extrude = function (out, comp, axis, w0, w1, holes, hidden, tf) {
    var cam = this.cam, sh = this.sh;
    function P3(u, v, w) { var p = axis === 'z' ? [u, v, w] : [u, w, v]; return tf ? tf.p(p) : p; }
    function N3(nu, nv) { var n = axis === 'z' ? [nu, nv, 0] : [nu, 0, nv]; return tf ? tf.n(n) : n; }
    var capN = tf ? tf.n(axis === 'z' ? [0, 0, 1] : [0, 1, 0]) : (axis === 'z' ? [0, 0, 1] : [0, 1, 0]);
    var poly = comp.poly, sg = area2(poly) > 0 ? 1 : -1, faces = [], i;
    // hole walls
    (holes || []).forEach(function (h) {
      if (h.k <= 0.02) return;
      var L = h.loc;
      for (var j = 0; j < L.length - 1; j++) {
        var a = L[j], b = L[j + 1], mxx = (a[0] + b[0]) / 2, myy = (a[1] + b[1]) / 2, mm = Math.hypot(mxx, myy) || 1;
        var n = N3(-mxx / mm, -myy / mm);
        if (cam.vis(n) <= 0.001) continue;
        var A = [h.cx + a[0] * h.k, h.cy + a[1] * h.k], B = [h.cx + b[0] * h.k, h.cy + b[1] * h.k];
        out.push(face(cam.path([P3(A[0], A[1], w0), P3(B[0], B[1], w0), P3(B[0], B[1], w1), P3(A[0], A[1], w1)]), sh.c(n, -0.15)));
      }
    });
    // side walls
    for (i = 0; i < poly.length - 1; i++) {
      if (hidden(comp.flags[i])) continue;
      var a = poly[i], b = poly[i + 1], du = b[0] - a[0], dv = b[1] - a[1], l = Math.hypot(du, dv) || 1;
      var n = sg > 0 ? N3(dv / l, -du / l) : N3(-dv / l, du / l);
      if (cam.vis(n) <= 0.001) continue;
      var v = [P3(a[0], a[1], w0), P3(b[0], b[1], w0), P3(b[0], b[1], w1), P3(a[0], a[1], w1)];
      faces.push({ z: cam.p(P3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (w0 + w1) / 2))[2], s: face(cam.path(v), sh.c(n), EDGE) });
    }
    faces.sort(function (A, B) { return A.z - B.z; }).forEach(function (f) { out.push(f.s); });
    // cap with holes
    if (cam.vis(capN) > 0.001) {
      var d = cam.path(poly.map(function (q) { return P3(q[0], q[1], w1); }));
      (holes || []).forEach(function (h) {
        if (h.k <= 0.02) return;
        d += cam.path(h.loc.map(function (q) { return P3(h.cx + q[0] * h.k, h.cy + q[1] * h.k, w1); }));
      });
      out.push('<path d="' + d + '" fill-rule="evenodd" fill="' + sh.c(capN, axis === 'y' ? 0.25 : 0.1) + '" stroke="' + EDGE + '" stroke-width=".6" stroke-linejoin="round"/>');
    }
  };

  BeamNestingLoader.prototype.render = function (p, time) {
    var cam = this.cam, out = [], self = this;
    var act = advance(this.seq, p);
    if (act) {
      if (act.kind === 'move') this.tool = lerpPt(act.from, act.to, easeInOut(act.t));
      else if (act.m) { this.tool = pointAt(act.m, clamp(act.t / (act.kind === 'hole' ? 0.6 : 1)) * act.m.len); this.toolLayer = act.layer; }
      else if (act.kind === 'sweep') { this.tool = null; }
    }
    // hole opening
    this.seq.items.forEach(function (it) { if (it.kind === 'hole') it.h.k = easeOut(clamp((it.t - 0.6) / 0.4)); });

    var dL = this.dropL.t, dC = this.dropC.t;
    function hiddenFor(flag) { return flag === 'A' || (flag === 'L' && dL <= 0) || (flag === 'C' && dC <= 0); }
    function scrapHidden(drop) { return function (flag) { return drop.t <= 0 && flag !== ''; }; }
    function tfFor(sc) {
      var t = easeIn(sc.drop.t), dir = sc.drop.dir, ang = dir * t * 0.6, ca = Math.cos(ang), sa = Math.sin(ang), pv = sc.pivot;
      var tr = [dir * t * 16, -t * 46, t * 26];
      return {
        p: function (v) { var x = v[0] - pv[0], y = v[1] - pv[1]; return [pv[0] + x * ca - y * sa + tr[0], pv[1] + x * sa + y * ca + tr[1], v[2] + tr[2]]; },
        n: function (n) { return [n[0] * ca - n[1] * sa, n[0] * sa + n[1] * ca, n[2]]; }
      };
    }
    function drawScrap(sc) {
      if (sc.drop.t >= 1) return;
      var o = [], tf = sc.drop.t > 0 ? tfFor(sc) : null, hid = scrapHidden(sc.drop);
      if (sc.bot) self.extrude(o, sc.bot, 'y', -25, -19, null, hid, tf);
      self.extrude(o, sc.web, 'z', -TW, TW, null, hid, tf);
      self.extrude(o, sc.top, 'y', 19, 25, null, hid, tf);
      out.push('<g opacity="' + (1 - easeIn(sc.drop.t)).toFixed(3) + '">' + o.join('') + '</g>');
    }
    function overlays(layer) {
      var d = '';
      self.seq.items.forEach(function (it) {
        if (it.layer !== layer || it.t <= 0) return;
        if (it.kind === 'line') d += cam.path(partial(it.m, it.t), false);
        else if (it.kind === 'hole') {
          var dt = clamp(it.t / 0.6);
          if (it.h.k < 0.98) d += cam.path(partial(it.m, dt), false);
        }
      });
      if (d) out.push('<path class="sl3-cut" d="' + d + '"/>');
      if (layer === 'web' || layer === 'top') {
        var rim = '';
        (layer === 'web' ? self.webHoles : self.topHoles).forEach(function (h) {
          if (h.k > 0.9) rim += cam.path(h.loc.map(function (q) { return layer === 'web' ? [h.cx + q[0] * h.k, h.cy + q[1] * h.k, TW] : [h.cx + q[0] * h.k, 25, h.cy + q[1] * h.k]; }));
        });
        if (rim) out.push('<path class="sl3-rim" d="' + rim + '"/>');
      }
    }

    // ground shadow + dimension line
    out.push('<path d="' + cam.path([[bx(18), -25.5, -FW - 4], [bx(344), -25.5, -FW - 4], [bx(344), -25.5, FW + 4], [bx(18), -25.5, FW + 4]]) + '" fill="#000" fill-opacity=".06" filter="' + this.blur + '"/>');
    var DZ = FW + 16, dim = cam.path([[bx(24), -25, DZ], [bx(340), -25, DZ]], false) +
      cam.path([[bx(24), -25, DZ - 4], [bx(24), -25, DZ + 4]], false) + cam.path([[bx(340), -25, DZ - 4], [bx(340), -25, DZ + 4]], false);
    out.push('<path class="sl3-dim" d="' + dim + '"/>');
    this.ticks.forEach(function (t) {
      if (t.t <= 0) return;
      var a = cam.p([t.x, -25, DZ - 4]), b = cam.p([t.x, -25, DZ + 4]), c = cam.p([t.x, -25, DZ]);
      out.push('<g opacity="' + easeOut(t.t).toFixed(2) + '"><line class="sl3-tick" x1="' + f1(a[0]) + '" y1="' + f1(a[1]) + '" x2="' + f1(b[0]) + '" y2="' + f1(b[1]) + '"/><circle class="sl3-dot" cx="' + f1(c[0]) + '" cy="' + f1(c[1]) + '" r="1.3"/></g>');
    });

    var leftFront = cam.vis([-1, 0, 0]) > 0;
    if (!leftFront) drawScrap(this.scrapL);
    var B = this.body;
    this.extrude(out, B.bot, 'y', -25, -19, null, hiddenFor);
    this.extrude(out, B.web, 'z', -TW, TW, this.webHoles, hiddenFor);
    overlays('web');
    this.extrude(out, B.top, 'y', 19, 25, this.topHoles, hiddenFor);
    overlays('top');
    if (leftFront) drawScrap(this.scrapL);
    drawScrap(this.scrapC);

    // active cut planes
    this.seq.items.forEach(function (it) { if (it.kind === 'sweep' && it.t > 0 && it.t < 1) out.push(it.draw(cam, easeInOut(it.t))); });

    // tool head
    this._ta = this._ta == null ? 0 : this._ta + ((p > 0 && p < 1 && this.tool ? 1 : 0) - this._ta) * 0.12;
    if (this._ta > 0.01 && this.tool) {
      var tp = cam.p(this.tool), ph = (time * 1.3) % 1, g = '<g opacity="' + this._ta.toFixed(3) + '">';
      if (this.toolLayer === 'top') {
        var s0 = cam.p(add(this.tool, [0, 5, 0])), s1 = cam.p(add(this.tool, [0, 34, 0]));
        g += '<line class="sl3-spindle" x1="' + f1(s0[0]) + '" y1="' + f1(s0[1]) + '" x2="' + f1(s1[0]) + '" y2="' + f1(s1[1]) + '"/>' +
          '<line class="sl3-tip" x1="' + f1(tp[0]) + '" y1="' + f1(tp[1]) + '" x2="' + f1(s0[0]) + '" y2="' + f1(s0[1]) + '"/>';
      }
      g += '<g transform="translate(' + f1(tp[0]) + ',' + f1(tp[1]) + ')"><circle class="sl3-ring" r="' + (2.2 + ph * 6).toFixed(2) + '" opacity="' + ((1 - ph) * 0.8).toFixed(2) + '"/>' +
        '<circle class="sl3-ring" r="5" opacity=".6"/><path class="sl3-x" d="M-9,0 H-6 M6,0 H9 M0,-9 V-6 M0,6 V9"/><circle class="sl3-dot" r="1.5"/></g></g>';
      out.push(g);
    }
    return out.join('');
  };

  /* -------------------------------------------------------------- factory */
  var TYPES = { assembly: AssemblyLoader, general: AssemblyLoader, loading: AssemblyLoader, plate: PlateNestingLoader, plates: PlateNestingLoader, beam: BeamNestingLoader, beams: BeamNestingLoader };
  function create(container, type, opts) {
    var Ctor = TYPES[(type || 'assembly').toLowerCase()];
    if (!Ctor) throw new Error('SteelLoaders3D: unknown type "' + type + '"');
    return new Ctor(container, opts);
  }

  if (typeof customElements !== 'undefined' && typeof HTMLElement !== 'undefined' && !customElements.get('steel-loader-3d')) {
    var El = function () { return Reflect.construct(HTMLElement, [], El); };
    El.prototype = Object.create(HTMLElement.prototype); El.prototype.constructor = El; Object.setPrototypeOf(El, HTMLElement);
    Object.defineProperty(El, 'observedAttributes', { get: function () { return ['type', 'progress', 'label', 'sway']; } });
    El.prototype._make = function () {
      var sw = this.getAttribute('sway');
      this.loader = create(this, this.getAttribute('type') || 'assembly', { label: this.getAttribute('label') || undefined, sway: sw != null ? +sw : undefined });
      this.loader.setProgress(this.getAttribute('progress') || 0, { immediate: true });
    };
    El.prototype.connectedCallback = function () { if (!this.style.display) this.style.display = 'block'; if (!this.loader) this._make(); };
    El.prototype.disconnectedCallback = function () { if (this.loader) { this.loader.destroy(); this.loader = null; } };
    El.prototype.attributeChangedCallback = function (n, o, v) {
      if (!this.loader || o === v) return;
      if (n === 'progress') this.loader.setProgress(v);
      else if (n === 'label') this.loader.setLabel(v || undefined);
      else { this.loader.destroy(); this.loader = null; this._make(); }
    };
    Object.defineProperty(El.prototype, 'progress', { get: function () { return +this.getAttribute('progress') || 0; }, set: function (v) { this.setAttribute('progress', v); } });
    customElements.define('steel-loader-3d', El);
  }

  var api = { create: create, AssemblyLoader: AssemblyLoader, PlateNestingLoader: PlateNestingLoader, BeamNestingLoader: BeamNestingLoader };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.SteelLoaders3D = api;
})(typeof window !== 'undefined' ? window : this);
