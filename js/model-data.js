/*
 * Real-file data for the prototype (phase 2): turns an IFC.parse() result into project phases, BOM rows and
 * wireframe geometry, and renders model previews for projects that came from an uploaded file.
 *
 *   Data.fromIFC(parsed)            → { phases, bom, geometry, counts, warnings }   (pure, nothing stored)
 *   Data.geometry(pid)              → { groups: [{ mark, phaseId, segs }] } | null
 *   Data.modelSVG(pid, opts)        → SVG string (phase colours, or grey) | null when the project has no geometry
 *   Data.modelThumb(project, mode)  → <img> or inline SVG for cards/rows ('color' | 'grey')
 *
 * Storage: everything lives in localStorage via Store (Store.db.bom[pid], Store.db.geometry[pid]).
 * localStorage holds ~5 MB, so very large models are capped (MAX_ASSEMBLY_ROWS) and segments are rounded to cm.
 */
(function (Data) {
  'use strict';
  const PHASE_COLORS = ['#00ab74', '#7a5ac8', '#eab308', '#0070ce', '#e0526a', '#35a3ff', '#ff9900', '#0f7a4a', '#6b7280']; // phases 1–4: green, purple, yellow, blue
  const MAX_ASSEMBLY_ROWS = 2500;
  const MAX_SEGMENTS = 20000;

  Data.PHASE_COLORS = PHASE_COLORS;

  Data.fromIFC = function (r) {
    const phaseKeys = r.phases.length ? r.phases : ['1'];
    const phases = phaseKeys.map((k, i) => ({
      id: 'ph' + (i + 1), no: i + 1, key: k,
      name: /^\d+$/.test(k) ? `Phase ${k}` : String(k),
      color: PHASE_COLORS[i % PHASE_COLORS.length], status: 'planned', nestedPct: 0, warnings: 0, assemblies: 0, parts: 0,
    }));
    const phaseIdOf = (k) => { const i = phaseKeys.indexOf(k); return phases[i >= 0 ? i : 0].id; };

    const rows = r.assemblies.slice(0, MAX_ASSEMBLY_ROWS).map((a) => {
      const phaseId = phaseIdOf(a.phase);
      const ph = phases.find((p) => p.id === phaseId);
      ph.assemblies += a.qty;
      ph.parts += a.parts.reduce((s, p) => s + p.qty, 0) * a.qty;
      if (a.warnings.length) ph.warnings += 1;
      return {
        mark: a.mark, name: a.name, profile: a.profile, material: a.material, lengthMm: a.lengthMm, qty: a.qty,
        weightKg: a.weightKg, phaseId, warnings: a.warnings, nestJob: null, fromFile: true,
        parts: a.parts.map((p) => ({ mark: p.mark, name: titleCase(p.name), profile: p.profile, material: p.material, lengthMm: p.lengthMm, qty: p.qty, weightKg: p.weightKg, nest: null })),
      };
    });

    // geometry: one group per assembly row, segments rounded to 10 mm
    let budget = MAX_SEGMENTS;
    const groups = [];
    r.assemblies.slice(0, MAX_ASSEMBLY_ROWS).forEach((a) => {
      if (budget <= 0) return;
      const segs = a.segs.slice(0, budget).map((s) => s.map((v) => Math.round(v / 10)));
      budget -= segs.length;
      if (segs.length) groups.push({ mark: a.mark, phaseId: phaseIdOf(a.phase), segs });
    });

    // Tekla phases are often just numbers: name them after the zone they cover along the building's long axis
    if (groups.length) {
      const all = groups.flatMap((g) => g.segs);
      const span = (k) => Math.max(...all.map((s) => Math.max(s[k], s[k + 3]))) - Math.min(...all.map((s) => Math.min(s[k], s[k + 3])));
      const ax = span(0) >= span(1) ? 0 : 1;
      const origin = Math.min(...all.map((s) => Math.min(s[ax], s[ax + 3])));
      phases.forEach((ph) => {
        if (!/^Phase \d+$/.test(ph.name)) return;
        const segs = groups.filter((g) => g.phaseId === ph.id).flatMap((g) => g.segs);
        if (!segs.length) return;
        const lo = Math.min(...segs.map((s) => Math.min(s[ax], s[ax + 3]))) - origin, hi = Math.max(...segs.map((s) => Math.max(s[ax], s[ax + 3]))) - origin;
        ph.name = `Zone ${Math.round(lo / 100)}–${Math.round(hi / 100)} m`; // segs are in cm
      });
    }
    return {
      // context (walls, slabs, ducts…): boxes in cm, drawn grey behind the steel
      phases, bom: rows,
      geometry: groups.length || (r.context || []).length ? { unit: 10, groups, context: (r.context || []).map((c) => ({ type: c.type, box: c.box.map((v) => Math.round(v / 10)) })) } : null,
      contextTypes: r.contextTypes || {},
      counts: { assemblies: r.totals.assemblies, parts: r.totals.parts, weightKg: r.totals.weightKg, profiles: Object.keys(r.profiles).filter((k) => k !== '—').length, phases: phases.length },
      truncated: r.assemblies.length > MAX_ASSEMBLY_ROWS,
      warnings: r.warnings,
    };
  };

  /* Demo projects (seeded, not uploaded) also show the embedded demo IFC (data/demo-model.js): its members are relabelled
     with the project's own BOM assemblies (same type prefix, phases split along the hall's length) so 3D ↔ BOM stay linked. */
  let demoGeo = null;
  const demoCache = {};
  function demoBase() {
    if (demoGeo !== null) return demoGeo;
    demoGeo = false;
    try { if (typeof window.DEMO_IFC === 'string' && window.IFC) demoGeo = Data.fromIFC(IFC.parse(window.DEMO_IFC)).geometry || false; } catch (e) { console.warn('demo model', e); }
    return demoGeo;
  }
  const prefixOf = (mark) => String(mark || '').toUpperCase().replace(/[-_ ]?\d.*$/, '');
  function demoGeometry(pid, p) {
    const base = demoBase();
    if (!base || !p.phases || !p.phases.length) return null;
    const key = p.phases.map((x) => x.id).join(',') + '|' + ((Store.db.bom || {})[pid] || []).length;
    if (demoCache[pid] && demoCache[pid].key === key) return demoCache[pid].geo;
    // one instance per member, ordered along the hall's longest axis
    const inst = [];
    base.groups.forEach((g) => g.segs.forEach((sg) => inst.push({ pre: prefixOf(g.mark), seg: sg, pos: [(sg[0] + sg[3]) / 2, (sg[1] + sg[4]) / 2] })));
    const span = [0, 1].map((k) => Math.max(...inst.map((i) => i.pos[k])) - Math.min(...inst.map((i) => i.pos[k])));
    const ax = span[0] >= span[1] ? 0 : 1, lo = Math.min(...inst.map((i) => i.pos[ax])), len = span[ax] || 1;
    const nPh = p.phases.length;
    const byPhase = p.phases.map(() => []);
    inst.forEach((i) => byPhase[Math.min(nPh - 1, Math.floor(((i.pos[ax] - lo) / len) * nPh))].push(i));
    const groups = new Map();
    p.phases.forEach((ph, k) => {
      const rows = (Data.assemblies && Data.assemblies(pid, ph.id)) || [];
      if (!rows.length) return;
      const pools = {}; rows.forEach((r) => (pools[prefixOf(r.mark)] = pools[prefixOf(r.mark)] || []).push(r));
      const used = new Set(), turn = {};
      let rr = 0;
      byPhase[k].forEach((i) => {
        const pool = pools[i.pre] || (i.pre === 'B' && (pools.R || pools.RF)) || (i.pre === 'BR' && (pools.WR || pools.BR)) || null;
        // first give every row of the pool one member, then cycle; unknown types take rows nobody has yet
        let row = pool ? (pool.find((r) => !used.has(r.mark)) || pool[(turn[i.pre] = ((turn[i.pre] || 0) + 1)) % pool.length]) : (rows.find((r) => !used.has(r.mark)) || rows[rr++ % rows.length]);
        used.add(row.mark);
        const gk = ph.id + ':' + row.mark;
        if (!groups.has(gk)) groups.set(gk, { mark: row.mark, phaseId: ph.id, segs: [] });
        groups.get(gk).segs.push(i.seg);
      });
    });
    const geo = { unit: base.unit, groups: Array.from(groups.values()), context: [], demo: true };
    demoCache[pid] = { key, geo };
    return geo;
  }
  Data.geometry = (pid) => {
    const own = (Store.db.geometry || {})[pid];
    if (own) return own;
    const p = Store.project && Store.project(pid);
    return p && !p.uploaded ? demoGeometry(pid, p) : null;
  };

  /** Wireframe SVG for a stored project model. opts: { width, height, mode: 'phase'|'grey', selected, highlight: [marks or 'phaseId:mark'], hidden: [phaseIds] } */
  /** 12 edges per context box (walls, slabs, ducts…) in mm, for drawing them grey behind the steel */
  Data.contextSegs = function (g) {
    const u = g.unit || 1, out = [];
    (g.context || []).forEach((c) => {
      const [x0, y0, z0, x1, y1, z1] = c.box.map((v) => v * u);
      const P = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
      [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]].forEach(([a, b]) => out.push(P[a].concat(P[b])));
    });
    return out;
  };
  /** SVG of stored or freshly imported geometry: context grey, steel in phase colours */
  Data.geometrySVG = function (g, colorOf, opts = {}) {
    const hl = new Set(opts.highlight || []);
    const groups = g.groups.filter((x) => !(opts.hidden || []).includes(x.phaseId)).map((x) => ({
      id: x.mark,
      segs: x.segs.map((s) => s.map((v) => v * (g.unit || 1))),
      color: x.mark === opts.selected ? '#b1051d' : hl.size ? (hl.has(x.mark) || hl.has(x.phaseId + ':' + x.mark) ? (opts.hlColor || '#2f80ed') : '#c9ccd1') : opts.color ? opts.color : opts.mode === 'grey' ? '#8f949b' : colorOf(x.phaseId),
    }));
    // draw selected last so it sits on top
    groups.sort((a, b) => (a.id === opts.selected) - (b.id === opts.selected));
    const ctx = Data.contextSegs(g);
    if (ctx.length) groups.unshift({ id: '', segs: ctx, color: '#cfd4da', weight: g.groups.length ? 0.55 : 0.8 });
    return IFC.wireframeSVG(groups, { width: opts.width || 600, height: opts.height || 400, stroke: opts.stroke || 1.6, rotation: opts.rotation || 0, selected: opts.selected });
  };

  Data.modelSVG = function (pid, opts = {}) {
    const g = Data.geometry(pid);
    const p = Store.project(pid) || { phases: [] };
    if (!window.IFC) return null;
    // uploaded projects never fall back to the Figma picture: say there is no geometry instead
    if (!g) return p.uploaded ? IFC.wireframeSVG([], { width: opts.width || 600, height: opts.height || 400 }) : null;
    const colorOf = (phaseId) => (p.phases.find((x) => x.id === phaseId) || {}).color || '#8a8f98';
    return Data.geometrySVG(g, colorOf, opts);
  };

  /** Card / row thumbnail: real wireframe when the project came from a file, else the Figma stick model */
  Data.modelThumb = function (p, mode) {
    const svg = p && Data.modelSVG(p.id, { width: 360, height: 200, mode: mode === 'color' || p.thumb === 'color' ? 'phase' : 'grey', stroke: 1.3 });
    if (svg) return `<span class="model-thumb">${svg}</span>`;
    return `<img src="assets/projects/hall-${p && p.thumb === 'color' ? 'color' : 'grey'}.svg" alt="">`;
  };

  function titleCase(s) { s = String(s || ''); return s === s.toUpperCase() ? s.charAt(0) + s.slice(1).toLowerCase() : s; }
})(window.Data = window.Data || {});
