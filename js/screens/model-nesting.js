/* Screen module: model-nesting. Owned by one agent: only edit this file, css/screens/model-nesting.css, data/model-nesting.js and assets/model-nesting/.
 *
 * Routes
 *   #/p/:pid/model            08 Model (stick model, phases, docked BOM strip, inspector)
 *   #/p/:pid/model?sel=B-401  09 Model · assembly selected (sel may also be a part mark: its assembly is selected)
 *   #/p/:pid/nesting          10 Nesting jobs (+ 14 calculating state when a job has status 'calculating')
 *     query: job=NJ-004 (selected row), machine=v808, phase=ph2, status=review, open=NJ-004 (expanded row)
 *
 * The 3D model is the Figma stick model (vector lines exported from frame 08) drawn as inline SVG.
 * Every line is a selectable member mapped to an assembly mark.
 */
(function () {
  'use strict';

  const A = 'assets/model-nesting/';
  const e = UI.esc;
  /** Phase colours used in the Figma model (phase 1..6) */
  const PAL = ['#00ab74', '#7a5ac8', '#eab308', '#0070ce', '#e0526a', '#35a3ff']; // phases 1–4: green, purple, yellow, blue
  const PAL_TINT = ['#e0f5ee', '#efeaf8', '#fdf6dc', '#eaf3fc', '#fbe9ec', '#e6f3ff'];
  const NEST_COLOR = { approved: '#16a36a', closed: '#16a36a', sent: '#16a36a', review: '#f59e0b', calculating: '#3b82f6', rejected: '#e0526a', none: '#c4c9cf' };

  /* Stick model segments from Figma frame 08 "Stick model · colour by phase" (656 × 488):
     [x1, y1, x2, y2, strokeWidth, phaseIndex] */
  const MEMBERS = [[390.1,112,390.1,16,5,0],[639.5,256,639.5,160,5,0],[390.1,16,514.8,58,4,0],[514.8,58,639.5,160,4,0],[327.8,148,327.8,52,5,0],[577.2,292,577.2,196,5,0],
    [327.8,52,452.5,94,4,0],[452.5,94,577.2,196,4,0],[265.4,184,265.4,88,5,1],[514.8,328,514.8,232,5,1],[265.4,88,390.1,130,4,1],[390.1,130,514.8,232,4,1],
    [203.1,220,203.1,124,5,1],[452.5,364,452.5,268,5,1],[203.1,124,327.8,166,4,1],[327.8,166,452.5,268,4,1],[140.7,256,140.7,160,5,2],[390.1,400,390.1,304,5,2],
    [140.7,160,265.4,202,4,2],[265.4,202,390.1,304,4,2],[78.4,292,78.4,196,5,2],[327.8,436,327.8,340,5,2],[78.4,196,203.1,238,4,2],[203.1,238,327.8,340,4,2],
    [16,328,16,232,5,3],[265.4,472,265.4,376,5,3],[16,232,140.7,274,4,3],[140.7,274,265.4,376,4,3],[390.1,16,327.8,52,2.5,0],[639.5,160,577.2,196,2.5,0],
    [514.8,58,452.5,94,2.5,0],[415.1,24.4,352.7,60.4,1.4,0],[614.6,139.6,552.2,175.6,1.4,0],[440,32.8,377.7,68.8,1.4,0],[589.7,119.2,527.3,155.2,1.4,0],[464.9,41.2,402.6,77.2,1.4,0],
    [564.7,98.8,502.4,134.8,1.4,0],[489.9,49.6,427.5,85.6,1.4,0],[539.8,78.4,477.4,114.4,1.4,0],[327.8,52,265.4,88,2.5,1],[577.2,196,514.8,232,2.5,1],[452.5,94,390.1,130,2.5,1],
    [352.7,60.4,290.4,96.4,1.4,1],[552.2,175.6,489.9,211.6,1.4,1],[377.7,68.8,315.3,104.8,1.4,1],[527.3,155.2,464.9,191.2,1.4,1],[402.6,77.2,340.2,113.2,1.4,1],[502.4,134.8,440,170.8,1.4,1],
    [427.5,85.6,365.2,121.6,1.4,1],[477.4,114.4,415.1,150.4,1.4,1],[265.4,88,203.1,124,2.5,1],[514.8,232,452.5,268,2.5,1],[390.1,130,327.8,166,2.5,1],[290.4,96.4,228,132.4,1.4,1],
    [489.9,211.6,427.5,247.6,1.4,1],[315.3,104.8,252.9,140.8,1.4,1],[464.9,191.2,402.6,227.2,1.4,1],[340.2,113.2,277.9,149.2,1.4,1],[440,170.8,377.7,206.8,1.4,1],[365.2,121.6,302.8,157.6,1.4,1],
    [415.1,150.4,352.7,186.4,1.4,1],[203.1,124,140.7,160,2.5,2],[452.5,268,390.1,304,2.5,2],[327.8,166,265.4,202,2.5,2],[228,132.4,165.6,168.4,1.4,2],[427.5,247.6,365.2,283.6,1.4,2],
    [252.9,140.8,190.6,176.8,1.4,2],[402.6,227.2,340.2,263.2,1.4,2],[277.9,149.2,215.5,185.2,1.4,2],[377.7,206.8,315.3,242.8,1.4,2],[302.8,157.6,240.5,193.6,1.4,2],[352.7,186.4,290.4,222.4,1.4,2],
    [140.7,160,78.4,196,2.5,2],[390.1,304,327.8,340,2.5,2],[265.4,202,203.1,238,2.5,2],[165.6,168.4,103.3,204.4,1.4,2],[365.2,283.6,302.8,319.6,1.4,2],[190.6,176.8,128.2,212.8,1.4,2],
    [340.2,263.2,277.9,299.2,1.4,2],[215.5,185.2,153.2,221.2,1.4,2],[315.3,242.8,252.9,278.8,1.4,2],[240.5,193.6,178.1,229.6,1.4,2],[290.4,222.4,228,258.4,1.4,2],[78.4,196,16,232,2.5,3],
    [327.8,340,265.4,376,2.5,3],[203.1,238,140.7,274,2.5,3],[103.3,204.4,40.9,240.4,1.4,3],[302.8,319.6,240.5,355.6,1.4,3],[128.2,212.8,65.9,248.8,1.4,3],[277.9,299.2,215.5,335.2,1.4,3],
    [153.2,221.2,90.8,257.2,1.4,3],[252.9,278.8,190.6,314.8,1.4,3],[178.1,229.6,115.8,265.6,1.4,3],[228,258.4,165.6,294.4,1.4,3],[390.1,112,327.8,52,1.8,0],[327.8,148,390.1,16,1.8,0],
    [639.5,256,577.2,196,1.8,0],[577.2,292,639.5,160,1.8,0],[390.1,16,452.5,94,1.8,0],[327.8,52,514.8,58,1.8,0],[639.5,160,452.5,94,1.8,0],[577.2,196,514.8,58,1.8,0],
    [78.4,292,16,232,1.8,3],[16,328,78.4,196,1.8,3],[327.8,436,265.4,376,1.8,3],[265.4,472,327.8,340,1.8,3],[78.4,196,140.7,274,1.8,3],[16,232,203.1,238,1.8,3],
    [327.8,340,140.7,274,1.8,3],[265.4,376,203.1,238,1.8,3],[140.7,208,244.6,268,3,4],[244.6,316,244.6,268,3.5,4],[78.4,244,182.3,304,3,4],[182.3,352,182.3,304,3.5,4],
    [16,280,119.9,340,3,4],[119.9,388,119.9,340,3.5,4],[140.7,208,16,280,2,4],[192.7,238,68,310,2,4],[244.6,268,119.9,340,2,4],[327.8,340,275.8,262,2.5,5],
    [307,352,255,274,2.5,5],[314.8,320.5,294,332.5,1.5,5],[301.8,301,281,313,1.5,5],[288.8,281.5,268,293.5,1.5,5],[275.8,262,255,274,1.5,5],[255,262,140.7,196,1.2,5],
    [119.9,328,244.6,256,1.2,5]];
  const FLOOR = 'M390.1 112L639.5 256L265.4 472L16 328Z';

  /** Member types: label, BOM prefixes to borrow marks from, placeholder profile / length / kg per m */
  const TYPES = {
    column: { label: 'Column', pre: ['C'], profile: 'HEA 400', len: 7560, kgm: 125 },
    rafter: { label: 'Rafter', pre: ['B', 'R'], profile: 'IPE 450', len: 12240, kgm: 77.6 },
    eaves: { label: 'Eaves beam', pre: ['ER', 'B', 'G', 'S'], profile: 'HEA 200', len: 6000, kgm: 42.3 },
    purlin: { label: 'Purlin', pre: ['PU'], profile: 'UNP 160', len: 6000, kgm: 18.8 },
    brace: { label: 'Brace', pre: ['BR', 'T'], profile: 'CHS 114×5', len: 7200, kgm: 13.4 },
    beam: { label: 'Mezzanine beam', pre: ['B', 'G'], profile: 'IPE 300', len: 5200, kgm: 42.2 },
    post: { label: 'Mezzanine column', pre: ['C'], profile: 'HEA 160', len: 2800, kgm: 30.4 },
    joist: { label: 'Floor joist', pre: ['S', 'G', 'B'], profile: 'UNP 140', len: 3600, kgm: 16 },
    stringer: { label: 'Stair stringer', pre: ['S', 'B'], profile: 'UNP 200', len: 4200, kgm: 25.3 },
    tread: { label: 'Stair tread', pre: ['T', 'S'], profile: 'PL 6×300', len: 1200, kgm: 14.1 },
    rail: { label: 'Handrail', pre: ['T', 'R'], profile: 'CHS 48×3', len: 4000, kgm: 3.3 },
  };
  const ROOF_TYPES = { rafter: 1, purlin: 1, eaves: 1, brace: 1 };
  const BAR_TYPES = { column: 1, rafter: 1, eaves: 1, purlin: 1, brace: 1, beam: 1, post: 1, stringer: 1, joist: 1 };

  function memberType(w, pi, vertical) {
    if (w === 5) return 'column';
    if (w === 4) return 'rafter';
    if (w === 3.5) return 'post';
    if (w === 3) return 'beam';
    if (w === 2) return 'joist';
    if (w === 2.5) return pi === 5 ? 'stringer' : 'eaves';
    if (w === 1.8) return 'brace';
    if (w === 1.5) return 'tread';
    if (w === 1.2) return 'rail';
    return vertical ? 'column' : 'purlin';
  }

  /* ------------------------------------------------------------------ shared helpers */
  function hash(s) { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; }
  function rng(seed) { let s = hash(seed) || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32); }
  const fmtN = (n) => UI.fmt.num(Math.round(n));
  const t1 = (kg) => (kg / 1000).toFixed(1) + ' t';

  function phasesOf(p) {
    const list = (p && p.phases) || [];
    const n = list.length || 1;
    return list.map((ph, i) => {
      const short = ph.name.replace(/^Phase \d+\s*·\s*/, '');
      return Object.assign({}, ph, {
        idx: i, no: ph.no || i + 1, short, color: PAL[i % PAL.length], tint: PAL_TINT[i % PAL.length],
        assemblies: ph.assemblies != null ? ph.assemblies : Math.round((p.assemblies || 0) / n),
        parts: ph.parts != null ? ph.parts : Math.round((p.parts || 0) / n),
        basePct: ph.nestedPct != null ? ph.nestedPct : (ph.status === 'complete' ? 100 : ph.status === 'planned' ? 0 : (p.nestedPct || 0)),
        warnings: ph.warnings != null ? ph.warnings : 0,
      });
    }).map((ph) => Object.assign(ph, { nestedPct: Data.phaseNested(p.id, ph.id, ph.parts, ph.basePct).nestedPct }));
  }
  const phaseLabel = (ph) => `Phase ${ph.no} · ${ph.short}`;
  function phaseChip(ph) {
    return `<span class="mn-chip" style="background:${ph.tint};color:#333"><i style="background:${ph.color}"></i>${e(phaseLabel(ph))}</span>`;
  }
  function phasePills(p, ids) {
    const phs = phasesOf(p);
    return (ids || []).map((id) => phs.find((x) => x.id === id)).filter(Boolean)
      .map((ph) => `<span class="mn-ppill" style="background:${ph.color}" title="${e(phaseLabel(ph))}">${ph.no}</span>`).join('');
  }
  function warnBadge(n) {
    return `<span class="mn-warnbadge"><img src="${A}warning.svg" alt="">${n}</span>`;
  }
  function effColor(eff) { return eff >= 0.85 ? '#1f8a4c' : eff >= 0.7 ? '#e08600' : '#b1051d'; }
  const arrow = (variant) => `<img class="mn-arrow" src="${A}${variant || 'arrow-right'}.svg" alt="">`;

  /* ------------------------------------------------------------------ model data (members ↔ assemblies) */
  const modelCache = {};
  function seededRows(pid, phId) {
    const rows = Data.assemblies(pid, phId) || [];
    return { rows, generated: rows.length > 0 && rows.every((r) => r.generated) };
  }

  function buildModel(pid) {
    const p = Store.project(pid);
    const key = pid + ':' + JSON.stringify((Store.db.bom || {})[pid] ? ((Store.db.bom || {})[pid]).map((a) => a.mark) : []) + ':' + (p.phases || []).length;
    if (modelCache[pid] && modelCache[pid].key === key) return modelCache[pid];
    const phs = phasesOf(p);
    if (Data.geometry && Data.geometry(pid) && window.IFC) return (modelCache[pid] = realModel(pid, key, phs));
    const n = phs.length || 1;
    const rowsByPhase = {};
    phs.forEach((ph) => { rowsByPhase[ph.id] = seededRows(pid, ph.id); });
    const rr = {}; // round robin counters per phase+prefix
    const seq = {};
    const members = MEMBERS.map(([x1, y1, x2, y2, w, pi], i) => {
      const ph = phs[Math.min(Math.floor(pi * n / 6), n - 1)] || { id: null, no: 1, idx: 0 };
      const vertical = x1 === x2;
      const type = memberType(w, pi, vertical);
      let grid = null; let side = null;
      if (type === 'column') {
        const top = y1 < y2 ? [x1, y1] : [x2, y2];
        const k = top[0] + 1.732 * top[1];
        side = k < 600 ? 'L' : 'R';
        grid = Math.round((top[1] - (side === 'L' ? 16 : 160)) / 36) + 1;
      } else if (type === 'rafter') {
        const k = x1 + 1.732 * y1;
        side = Math.abs(k - 417.8) < 20 ? 'L' : 'R';
        grid = side === 'L' ? Math.round((y1 - 16) / 36) + 1 : Math.round((y2 - 160) / 36) + 1;
      }
      // mark
      const info = rowsByPhase[ph.id] || { rows: [], generated: true };
      let mark;
      if (!info.generated && info.rows.length) {
        const find = (pre) => info.rows.find((r) => r.mark.startsWith(pre + '-'));
        if (type === 'column') mark = `C-${grid}0${side === 'L' ? 1 : 2}`;
        else if (type === 'rafter') mark = `B-${grid}0${side === 'L' ? 1 : 2}`;
        else if (type === 'purlin') mark = (find('PU') || {}).mark || `PU-${ph.no}10`;
        else if (type === 'eaves') mark = (find('ER') || {}).mark || `ER-${ph.no}20`;
        else { const k2 = ph.id + type; seq[k2] = (seq[k2] || 0) + 1; mark = `${TYPES[type].pre[0]}-${ph.no}${String(30 + seq[k2]).padStart(2, '0')}`; }
      } else if (info.rows.length) {
        const pre = TYPES[type].pre;
        let pool = info.rows.filter((r) => pre.some((x) => r.mark.startsWith(x + '-')));
        if (!pool.length) pool = info.rows;
        const k2 = ph.id + pre[0];
        const c = rr[k2] = (rr[k2] == null ? 0 : rr[k2] + 1);
        mark = pool[c % pool.length].mark;
      } else {
        mark = `${TYPES[type].pre[0]}-${ph.no}${String(i).padStart(2, '0')}`;
      }
      return { i, x1, y1, x2, y2, w, pi, type, grid, side, phaseId: ph.id, phaseIdx: ph.idx, mark };
    });
    const byMark = {};
    members.forEach((m) => { (byMark[m.mark] = byMark[m.mark] || []).push(m); });
    modelCache[pid] = { key, members, byMark, phs, rowsByPhase };
    return modelCache[pid];
  }

  /** Model built from an uploaded IFC (Store.db.geometry[pid]) projected into the same 656×488 stage */
  function realModel(pid, key, phs) {
    const g = Data.geometry(pid);
    const unit = g.unit || 1;
    const groups = g.groups.map((x) => ({ ...x, segs: x.segs.map((sg) => sg.map((v) => v * unit)) }));
    const fit = IFC.projectFit(groups, { width: 656, height: 488, pad: 24 });
    const rowsByPhase = {};
    phs.forEach((ph) => { rowsByPhase[ph.id] = seededRows(pid, ph.id); });
    const typeOf = (mark, name) => {
      const t = (name + ' ' + mark).toLowerCase();
      return /column|post|^c-/.test(t) ? 'column' : /rafter|beam|girder|^b-/.test(t) ? 'rafter' : /purlin|^pu-/.test(t) ? 'purlin'
        : /eave|^er-/.test(t) ? 'eaves' : /brac|^br-|^wr-/.test(t) ? 'brace' : 'rafter';
    };
    const members = []; let i = 0;
    let lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
    fit.groups.forEach((grp) => {
      const ph = phs.find((x) => x.id === grp.phaseId) || phs[0] || { id: null, idx: 0 };
      const a = Data.findAssembly(pid, grp.mark) || {};
      const type = typeOf(grp.mark, a.name || '');
      grp.lines.forEach(([x1, y1, x2, y2], j) => {
        const sg = grp.segs[j];
        lo = [Math.min(lo[0], sg[0], sg[3]), Math.min(lo[1], sg[1], sg[4])]; hi = [Math.max(hi[0], sg[0], sg[3]), Math.max(hi[1], sg[1], sg[4])];
        members.push({ i: i++, x1, y1, x2, y2, seg: sg, w: type === 'column' || type === 'rafter' ? 3 : type === 'brace' ? 1.5 : 2, pi: ph.idx, type, phaseId: ph.id, phaseIdx: ph.idx, mark: grp.mark, real: true });
      });
    });
    const corners = [[lo[0], lo[1]], [hi[0], lo[1]], [hi[0], hi[1]], [lo[0], hi[1]]].map(([x, y]) => fit.screen(x, y, 0));
    const floor = 'M' + corners.map((c) => c.join(' ')).join('L') + 'Z';
    const byMark = {};
    members.forEach((m) => { (byMark[m.mark] = byMark[m.mark] || []).push(m); });
    return { key, members, byMark, phs, rowsByPhase, floor: members.length ? floor : '', real: true, context: Data.contextSegs(g),
      size: members.length ? [Math.round(hi[0] - lo[0]), Math.round(hi[1] - lo[1])] : [0, 0] };
  }

  /** Assembly for a mark: BOM data (seeded or generated) or a synthetic one derived from the model member */
  function assemblyFor(pid, mark) {
    if (!mark) return null;
    const seeded = Data.findAssembly(pid, mark);
    if (seeded) return seeded;
    const model = buildModel(pid);
    for (const ph of model.phs) {
      const r = (model.rowsByPhase[ph.id] || { rows: [] }).rows.find((x) => x.mark === mark);
      if (r) return r;
    }
    const ms = model.byMark[mark];
    if (!ms) return null;
    const m = ms[0];
    const t = TYPES[m.type];
    const ph = model.phs.find((x) => x.id === m.phaseId) || {};
    const nested = (hash(mark) % 100) < ((ph.basePct != null ? ph.basePct : ph.nestedPct) || 0);
    const job = nested ? Data.jobs(pid).find((j) => (j.phaseIds || []).includes(m.phaseId) && ['approved', 'closed', 'sent'].includes(j.status)) : null;
    return {
      mark, name: t.label + (m.grid ? ` · frame grid ${m.grid}` : ''), profile: t.profile, material: 'S355J2', lengthMm: t.len,
      qty: ms.length, weightKg: Math.round(t.kgm * t.len / 1000), phaseId: m.phaseId, warnings: [], synthetic: true,
      nestJob: job ? job.id : null, nestStatus: job ? job.status : null,
    };
  }

  /** Part with assembly resolution for ?sel=P-4011 */
  function resolveSel(pid, sel) {
    if (!sel) return null;
    if (assemblyFor(pid, sel)) return sel;
    const fp = Data.findPart(pid, sel);
    return fp ? fp.assembly.mark : null;
  }

  function partsOf(a, pid) {
    return pid && Data.partsWithNest ? Data.partsWithNest(pid, a, rawPartsOf(a)) : rawPartsOf(a);
  }
  function rawPartsOf(a) {
    if (a.parts && a.parts.length) return a.parts;
    const pm = 'P-' + a.mark.replace(/^[A-Z]+-/, '') + '1';
    return [{ mark: pm, name: a.name, profile: a.profile, material: a.material, lengthMm: a.lengthMm, qty: a.qty || 1, weightKg: a.weightKg,
      nest: a.nestJob ? { jobId: a.nestJob, slot: 'bar ' + ((hash(pm) % 40) + 1), kind: 'bar', status: a.nestStatus || 'approved' } : null }];
  }

  const RANK = { rejected: 4, review: 3, calculating: 3, approved: 1, closed: 1, sent: 1 };
  /** Overall nesting state of an assembly: { status, jobId, text } */
  /** App-created nesting jobs covering this assembly (or one of its parts), via Data.nestRef */
  function jobRefOf(a, pid) {
    if (!Data.nestRef || !a || !a.phaseId || !pid) return null;
    return Data.asmNestRef(pid, a.phaseId, a.mark);
  }
  function nestOf(a, pid) {
    let status = 'none'; let jobId = null;
    const own = jobRefOf(a, pid);
    if (own) { status = (Data.job(own.jobId) || {}).status || own.status; jobId = own.jobId; }
    else if (a.parts && a.parts.length) {
      a.parts.forEach((pt) => {
        if (!pt.nest) return;
        const s = (Data.job(pt.nest.jobId) || {}).status || pt.nest.status;
        if (status === 'none' || (RANK[s] || 0) > (RANK[status] || 0)) { status = s; jobId = pt.nest.jobId; }
      });
    } else if (a.nestJob) { status = (Data.job(a.nestJob) || {}).status || a.nestStatus || 'approved'; jobId = a.nestJob; }
    const text = status === 'none' ? 'Not nested' : status === 'rejected' ? `${jobId} rejected` : status === 'review' ? 'Ready for review'
      : status === 'calculating' ? `Calculating · ${jobId}` : `Nested · ${jobId}`;
    return { status, jobId, text };
  }
  function nestedPartCount(a, pid) {
    const own = jobRefOf(a, pid);
    if (own && own.status !== 'rejected') return a.parts && a.parts.length ? a.parts.reduce((s, pt) => s + (pt.qty || 1), 0) : (a.qty || 1);
    if (a.parts && a.parts.length) return a.parts.filter((pt) => pt.nest && pt.nest.status !== 'rejected').reduce((s, pt) => s + (pt.qty || 1), 0);
    return a.nestJob ? (a.qty || 1) : 0;
  }

  /* ------------------------------------------------------------------ stick model SVG */
  function memberColor(st, pid, m) {
    if (st.colourBy === 'nesting') {
      const a = assemblyFor(pid, m.mark);
      return NEST_COLOR[a ? nestOf(a, pid).status : 'none'] || NEST_COLOR.none;
    }
    return PAL[m.phaseIdx % PAL.length];
  }

  function searchMatches(pid, st, model) {
    const q = (st.search || '').trim().toLowerCase();
    return q ? new Set(Object.keys(model.byMark).filter((mk) => {
      const a = assemblyFor(pid, mk);
      return (mk + ' ' + (a ? a.profile + ' ' + a.name : '')).toLowerCase().includes(q);
    })) : null;
  }
  /** Uploaded project whose file had no readable geometry: never show the demo hall for it */
  const noGeometry = (pid) => { const p = Store.project(pid); return !!(p && p.uploaded && !(Data.geometry && Data.geometry(pid))); };
  const has3D = (pid) => !!(window.Viewer3D && Data.geometry && Data.geometry(pid));

  function modelSvg(pid, st, sel) {
    if (has3D(pid)) {
      const g = Data.geometry(pid);
      return `<div class="mn-v3d" data-v3d></div>
        <div class="mn-views" role="group" aria-label="View">${['iso', 'top', 'front', 'side'].map((v) => `<button type="button" class="mn-views__b" data-view="${v}">${v === 'iso' ? '3D' : v.charAt(0).toUpperCase() + v.slice(1)}</button>`).join('')}</div>
        <div class="mn-hint">Drag to rotate · Right-drag to pan · Scroll to zoom · Double-click to fit</div>
        ${g.groups.length ? '' : `<div class="mn-ctxnote">No steel members in this file. Its other elements are shown grey.</div>`}`;
    }
    if (noGeometry(pid)) return `<div class="mn-nogeo"><b>No 3D geometry in this file</b><span>${e(Store.project(pid).file || '')} was read for counts only. Upload an IFC file to see the model.</span></div>`;
    const model = buildModel(pid);
    const matches = searchMatches(pid, st, model);
    const lines = []; const hits = [];
    const ordered = model.members.filter((m) => m.mark !== sel).concat(model.members.filter((m) => m.mark === sel));
    ordered.forEach((m) => {
      const hidden = st.hidden.has(m.phaseId) || (st.section && ROOF_TYPES[m.type]);
      if (hidden) return;
      const isSel = m.mark === sel;
      const dim = (st.isolate && sel && !isSel) || (matches && !matches.has(m.mark));
      const color = isSel ? '#B1051D' : memberColor(st, pid, m);
      const w = isSel ? (m.w >= 4 ? 6 : m.w + 2.5) : m.w;
      lines.push(`<line class="mn-m${isSel ? ' is-sel' : ''}${dim ? ' is-dim' : ''}" data-i="${m.i}" data-mark="${e(m.mark)}" data-w="${w}" x1="${m.x1}" y1="${m.y1}" x2="${m.x2}" y2="${m.y2}" stroke="${color}" stroke-width="${w}" stroke-linecap="round"/>`);
      if (!dim || isSel) hits.push(`<line class="mn-hit" data-i="${m.i}" data-mark="${e(m.mark)}" x1="${m.x1}" y1="${m.y1}" x2="${m.x2}" y2="${m.y2}"/>`);
    });
    const dims = model.real ? '' : st.dims ? `<g class="mn-dims">
        <line x1="16" y1="346" x2="265.4" y2="490"/><text x="128" y="432" transform="rotate(30 128 432)">24,000</text>
        <line x1="283" y1="490" x2="657" y2="274"/><text x="482" y="398" transform="rotate(-30 482 398)">36,000</text></g>` : '';
    return `<svg class="mn-svg" viewBox="0 0 656 488" width="656" height="488" overflow="visible" aria-label="Stick model">
      <path d="${model.floor || FLOOR}" fill="#ECEFF2" stroke="#D9D9D9"/>
      ${dims}<g class="mn-lines">${lines.join('')}</g><g class="mn-hits">${hits.join('')}</g></svg>`;
  }

  /* ------------------------------------------------------------------ model view state */
  const viewState = {};
  function stateFor(pid) {
    if (!viewState[pid]) {
      const phs = phasesOf(Store.project(pid));
      const active = (phs.find((x) => x.status === 'in-progress') || phs[0] || {}).id;
      viewState[pid] = { hidden: new Set(), colourBy: 'phase', zoom: 1, panX: 0, panY: 0, mirror: false, section: false, dims: false,
        activePhase: active, stripOpen: true, sync: true, isolate: false, search: '' };
    }
    return viewState[pid];
  }

  /* ------------------------------------------------------------------ 08 / 09 Model */
  function modelRoute({ params, query }) {
    const p = Store.project(params.pid);
    if (!p) return { redirect: '/projects' };
    const pid = p.id;
    const st = stateFor(pid);
    const phs = phasesOf(p);
    const sel = resolveSel(pid, query.sel);
    const selAsm = sel ? assemblyFor(pid, sel) : null;
    if (selAsm && selAsm.phaseId && st._lastSel !== sel) { st.activePhase = selAsm.phaseId; st.hidden.delete(selAsm.phaseId); }
    st._lastSel = sel;
    const active = phs.find((x) => x.id === st.activePhase) || phs[0];

    // ---- phases panel
    const phaseRows = phs.map((ph) => `
      <div class="mn-phase${ph.id === (active && active.id) ? ' is-active' : ''}${st.hidden.has(ph.id) ? ' is-hidden' : ''}" data-phase="${ph.id}" role="button" tabindex="0">
        <span class="mn-phase__no" style="background:${ph.color}">${ph.no}</span>
        <span class="mn-phase__text">
          <span class="mn-phase__name">${e(ph.short)}${ph.warnings ? warnBadge(ph.warnings) : ''}</span>
          <span class="mn-phase__meta">${fmtN(ph.assemblies)} assemblies · ${ph.nestedPct}% nested</span>
        </span>
        <button class="mn-eye" data-eye="${ph.id}" title="${st.hidden.has(ph.id) ? 'Show' : 'Hide'} in 3D" aria-label="Toggle visibility"><img src="${A}eye.svg" alt=""></button>
      </div>`).join('');

    // ---- strip rows
    const q = (st.search || '').trim().toLowerCase();
    let rows = active ? Data.assemblies(pid, active.id) : [];
    if (q) {
      const all = [];
      phs.forEach((ph) => Data.assemblies(pid, ph.id).forEach((a) => all.push(a)));
      rows = all.filter((a) => (a.mark + ' ' + a.profile + ' ' + a.name).toLowerCase().includes(q));
    }
    const model = buildModel(pid);
    const stripRows = rows.map((a) => {
      const ph = phs.find((x) => x.id === a.phaseId) || active;
      const n = nestOf(a, pid);
      const warns = (a.warnings || []).length;
      return `<tr class="mn-row${a.mark === sel ? ' is-selected' : ''}${model.byMark[a.mark] ? '' : ' is-nomodel'}" data-row="${e(a.mark)}">
        <td class="mn-c-mark">${e(a.mark)}</td><td title="${e(a.name)}">${e(a.name)}</td><td title="${e(a.profile)}">${e(a.profile)}</td>
        <td class="num">${fmtN(a.lengthMm)}</td><td class="num">${a.qty}</td><td class="num">${fmtN(a.weightKg)}</td>
        <td><span class="mn-sq" style="background:${ph ? ph.color : '#999'}"></span>${ph ? ph.no + ' ' + e(ph.short) : '–'}</td>
        <td><span class="mn-dot" style="background:${NEST_COLOR[n.status] || NEST_COLOR.none}"></span>${e(n.text)}</td>
        <td class="mn-c-warn">${warns ? warnBadge(warns) : '<span class="mn-muted">–</span>'}</td></tr>`;
    }).join('');

    const totalPhases = phs.length;
    const visibleCount = phs.filter((x) => !st.hidden.has(x.id)).length;
    const onlyOne = visibleCount === 1 ? phs.find((x) => !st.hidden.has(x.id)) : null;
    const phaseSelLabel = visibleCount === totalPhases ? `All phases (${totalPhases})` : onlyOne ? phaseLabel(onlyOne) : `${visibleCount} of ${totalPhases} phases`;
    const tool = (id, icon, title, on) => `<button class="mn-tool${on ? ' is-on' : ''}" data-tool="${id}" title="${title}"><img src="${A}tool-${icon}.svg" alt=""></button>`;
    const totalWarn = p.warnings != null ? p.warnings : phs.reduce((s, x) => s + x.warnings, 0);

    const html = `
    <div class="mn-model">
      <aside class="mn-phases">
        <div class="mn-phases__head"><span>Phases</span><a class="mn-link" href="#/p/${pid}/bom/phases">Edit in BOM ${arrow()}</a></div>
        <label class="mn-search"><img src="${A}search.svg" alt=""><input type="search" placeholder="Search mark or profile" value="${e(st.search)}" data-search></label>
        <div class="mn-phaselist">${phaseRows}</div>
      </aside>
      <section class="mn-centre${st.stripOpen ? '' : ' is-strip-closed'}">
        <div class="mn-viewport" data-viewport>
          <div class="mn-vbar">
            <span class="mn-vbar__label">Colour by</span>
            <label class="mn-dd"><span>${st.colourBy === 'phase' ? 'Phase' : 'Nesting status'}</span><img src="${A}chevron-down.svg" alt="">
              <select data-colour><option value="phase"${st.colourBy === 'phase' ? ' selected' : ''}>Phase</option><option value="nesting"${st.colourBy === 'nesting' ? ' selected' : ''}>Nesting status</option></select></label>
            <label class="mn-dd"><span>${e(phaseSelLabel)}</span><img src="${A}chevron-down.svg" alt="">
              <select data-phasefilter><option value="all"${visibleCount === totalPhases ? ' selected' : ''}>All phases (${totalPhases})</option>
                ${phs.map((x) => `<option value="${x.id}"${onlyOne && onlyOne.id === x.id ? ' selected' : ''}>${e(phaseLabel(x))}</option>`).join('')}
                ${visibleCount !== totalPhases && !onlyOne ? `<option value="" selected disabled>${visibleCount} of ${totalPhases} phases</option>` : ''}</select></label>
          </div>
          <div class="mn-vtools">
            ${totalWarn ? `<a class="mn-warnbtn" href="#/p/${pid}/bom?warnings=1" title="Import warnings"><img src="${A}warning-amber.svg" alt="">${totalWarn}</a>` : ''}
            <div class="mn-toolgroup">
              ${tool('fit', 'fit', 'Fit to view', false)}${tool('cube', 'cube', 'Rotate view 90°', st.mirror)}${tool('plus', 'plus', 'Zoom in', false)}${tool('minus', 'minus', 'Zoom out', false)}
              ${tool('section', 'section', 'Section: hide roof', st.section)}${tool('ruler', 'ruler', 'Show dimensions', st.dims)}${tool('eye', 'eye', 'Show all phases', false)}
            </div>
          </div>
          <div class="mn-stage" data-stage><div class="mn-stage__inner" data-inner>${modelSvg(pid, st, sel)}</div></div>
          ${st.colourBy === 'nesting' ? `<div class="mn-legend">
            <span><i style="background:${NEST_COLOR.approved}"></i>Nested</span><span><i style="background:${NEST_COLOR.review}"></i>Ready for review</span>
            <span><i style="background:${NEST_COLOR.rejected}"></i>Declined</span><span><i style="background:${NEST_COLOR.none}"></i>Not nested</span></div>` : ''}
          ${sel && model.byMark[sel] ? `<div class="mn-sellabel" data-sellabel>${e(sel)}</div>` : ''}
          <div class="mn-tip hidden" data-tip></div>
        </div>
        <div class="mn-strip">
          <div class="mn-strip__head">
            <button class="mn-strip__toggle" data-strip title="${st.stripOpen ? 'Collapse' : 'Expand'} BOM"><img src="${A}chevron-down.svg" alt=""></button>
            <span class="mn-strip__title">BOM</span>
            ${q ? `<span class="mn-chip mn-chip--grey">Search “${e(st.search)}”</span>` : active ? phaseChip(active) : ''}
            <span class="mn-strip__sub">${rows.length} of ${q ? rows.length : fmtN(active ? active.assemblies : 0)} assemblies</span>
            <span class="mn-flex"></span>
            <label class="mn-toggle"><input type="checkbox" data-sync ${st.sync ? 'checked' : ''}><span class="mn-toggle__track"></span>Sync with 3D</label>
            <span class="mn-vsep"></span>
            <a class="mn-link mn-link--13" href="#/p/${pid}/bom">Open full BOM ${arrow()}</a>
          </div>
          <div class="mn-strip__body">
            <table class="mn-table">
              <thead><tr><th style="width:80px">Mark</th><th style="width:132px">Name</th><th style="width:110px">Main profile</th><th class="num" style="width:90px">Length (mm)</th>
                <th class="num" style="width:50px">Qty</th><th class="num" style="width:90px">Weight (kg)</th><th style="width:120px">Phase</th><th style="width:140px">Nesting</th><th style="width:40px">Warn.</th></tr></thead>
              <tbody>${stripRows || `<tr><td colspan="9" class="mn-empty">No assemblies match.</td></tr>`}</tbody>
            </table>
          </div>
        </div>
      </section>
      <aside class="mn-inspector">${selAsm ? inspectorSelected(pid, p, phs, selAsm, model) : inspectorEmpty(p, phs, st)}</aside>
    </div>`;

    return {
      crumbs: [{ label: 'Projects', href: '#/projects' }, { label: p.name }],
      title: p.name,
      tabs: { projectId: pid, active: 'model' },
      contentClass: 'mn-flush',
      keepScroll: true,
      html,
      mount: (root) => mountModel(root, pid, sel, rows),
    };
  }

  function inspectorEmpty(p, phs, st) {
    const vis = phs.filter((x) => !st.hidden.has(x.id));
    const asm = vis.reduce((s, x) => s + x.assemblies, 0);
    const parts = vis.reduce((s, x) => s + x.parts, 0);
    const allParts = phs.reduce((s, x) => s + x.parts, 0) || 1;
    const weight = (p.weightKg || 0) * parts / allParts;
    const nested = vis.reduce((s, x) => s + Math.round(x.parts * x.nestedPct / 100), 0);
    const fact = (k, v) => `<div class="mn-fact"><span>${k}</span><b>${v}</b></div>`;
    return `
      <div class="mn-overline">Inspector</div>
      <div class="mn-emptysel"><span class="mn-emptysel__icon"><img src="${A}cursor.svg" alt=""></span><b>Nothing selected</b>
        <span class="mn-muted">Click a member in the model or a row in the BOM</span></div>
      <div class="mn-insp-h">In view${vis.length < phs.length ? ` <span class="mn-muted">· ${vis.length} of ${phs.length} phases</span>` : ''}</div>
      <div class="mn-facts">${fact('Assemblies', fmtN(asm))}${fact('Parts', fmtN(parts))}${fact('Weight', t1(weight))}${fact('Parts nested', `${fmtN(nested)} (${parts ? Math.round(nested / parts * 100) : 0}%)`)}</div>`;
  }

  const CHIP_POS = [[44.6, 12.7], [5, 10], [60.4, 16.4], [15.8, 78.2]];
  function partThumb(pt) {
    const n = (pt.name || '').toLowerCase();
    if (/^PL/.test(pt.profile || '')) return n.includes('haunch') ? 'part-haunch' : n.includes('stiff') ? 'part-stiffener' : 'part-endplate';
    return 'part-beam';
  }

  function inspectorSelected(pid, p, phs, a, model) {
    const ph = phs.find((x) => x.id === a.phaseId);
    const parts = partsOf(a, pid);
    const qty = parts.reduce((s, x) => s + (x.qty || 1), 0);
    const nestedQty = parts.filter((x) => x.nest).reduce((s, x) => s + (x.qty || 1), 0);
    const jobs = [...new Set(parts.filter((x) => x.nest).map((x) => x.nest.jobId))];
    const m = (model.byMark[a.mark] || [])[0];
    const over = m && m.grid ? `Assembly · frame grid ${m.grid}` : `Assembly${ph ? ' · ' + ph.short : ''}`;
    const chips = parts.slice(0, 4).map((pt, i) => {
      const pos = CHIP_POS[i];
      return `<a class="mn-ref" style="left:${pos[0]}%;top:${pos[1]}%" href="#/p/${pid}/bom?sel=${encodeURIComponent(pt.mark)}">${e(pt.mark)} ×${pt.qty || 1}</a>`;
    }).join('');
    const firstNest = parts.find((x) => x.nest);
    const fact = (k, v) => `<div class="mn-fact"><span>${k}</span><b>${v}</b></div>`;
    const partRows = parts.map((pt) => {
      const s = pt.nest ? ((Data.job(pt.nest.jobId) || {}).status || pt.nest.status) : null;
      return `<div class="mn-part" data-href="#/p/${pid}/bom?sel=${encodeURIComponent(pt.mark)}" role="link" tabindex="0">
        <span class="mn-part__thumb"><img src="${A}${partThumb(pt)}.svg" alt=""></span>
        <span class="mn-part__text"><span><b>${e(pt.mark)}</b> <span class="mn-muted">×${pt.qty || 1}</span></span>
          <span class="mn-muted">${e(pt.profile)}${/^PL/.test(pt.profile) ? ' ' + e((pt.name || '').toLowerCase()) : ''} · ${fmtN(pt.lengthMm)} mm</span></span>
        <span class="mn-part__nest">${s ? Data.jobBadge(s) : '<span class="badge badge--neutral badge--dot">Not nested</span>'}
          ${pt.nest ? `<a class="mn-part__job" href="#/p/${pid}/nesting/${encodeURIComponent(pt.nest.jobId)}?part=${encodeURIComponent(pt.mark)}">${e(pt.nest.jobId)}${pt.nest.slot ? ' · ' + e(pt.nest.slot) : ''}</a>` : ''}</span>
      </div>`;
    }).join('');
    return `
      <div class="mn-insp-top"><span class="mn-muted">1 assembly selected</span><span class="mn-flex"></span>
        <button class="mn-iconbtn" data-step="-1" title="Previous assembly"><img src="${A}chevron-up.svg" alt=""></button>
        <button class="mn-iconbtn" data-step="1" title="Next assembly"><img src="${A}chevron-down-insp.svg" alt=""></button>
        <a class="mn-iconbtn" href="#/p/${pid}/model" title="Clear selection"><img src="${A}close.svg" alt=""></a></div>
      <div class="mn-insp-scroll">
        <div class="mn-drawing"><img src="${A}assembly-elevation.svg" alt="Assembly elevation"><span class="mn-drawing__cap">${e(a.mark)} · elevation</span>${chips}
          <span class="mn-drawing__len">${fmtN(a.lengthMm)}</span></div>
        <div class="mn-asm-head">
          <div class="mn-overline">${e(over)}</div>
          <div class="mn-asm-mark">${e(a.mark)}</div>
          <div class="mn-muted mn-13">${e(a.name)}</div>
          ${ph ? `<div>${phaseChip(ph)}</div>` : ''}
        </div>
        <div class="mn-facts mn-facts--2">${fact('Main profile', e(a.profile))}${fact('Material', e(a.material))}${fact('Length', fmtN(a.lengthMm) + ' mm')}
          ${fact('Weight', fmtN(a.weightKg) + ' kg')}${fact('Parts', `${qty} (${parts.length} mark${parts.length === 1 ? '' : 's'})`)}
          ${fact('Nested', `${nestedQty} of ${qty} parts · ${jobs.length} job${jobs.length === 1 ? '' : 's'}`)}</div>
        ${(a.warnings || []).length ? `<div class="mn-warnbox"><img src="${A}warning-16.svg" alt=""><div>${a.warnings.map(e).join('<br>')}</div></div>` : ''}
        <div class="mn-parts">
          <div class="mn-parts__head"><b>Parts in this assembly</b><span class="mn-flex"></span><span class="mn-muted mn-12">Nesting job</span></div>
          ${partRows}
        </div>
      </div>
      <div class="mn-insp-actions">
        <div class="mn-insp-actions__row">
          <button class="btn btn--secondary${model.byMark[a.mark] ? '' : ' is-disabled'}" data-isolate>${stateFor(pid).isolate ? 'Show all in 3D' : 'Isolate in 3D'}</button>
          ${firstNest ? `<a class="btn btn--secondary" href="#/p/${pid}/nesting/${encodeURIComponent(firstNest.nest.jobId)}?part=${encodeURIComponent(firstNest.mark)}"><img src="${A}arrow-right-secondary.svg" alt="">Open nesting job</a>`
            : `<a class="btn btn--secondary" href="#/p/${pid}/nesting/select?pick=${encodeURIComponent((a.phaseId || '') + '|' + a.mark)}"><img src="${A}arrow-right-secondary.svg" alt="">Nest this assembly</a>`}
        </div>
        <a class="btn btn--primary mn-wide" href="#/p/${pid}/bom?sel=${encodeURIComponent(a.mark)}"><img src="${A}arrow-right-white.svg" alt="" style="filter:none">Show in BOM</a>
      </div>`;
  }

  function mountModel(body, pid, sel, rows) {
    // Delegate on our own (re-created) root: .body persists between renders, so listeners on it would pile up
    const root = UI.$('.mn-model', body);
    if (!root) return;
    const st = stateFor(pid);
    const vp = UI.$('[data-viewport]', root);
    const inner = UI.$('[data-inner]', root);
    const tip = UI.$('[data-tip]', root);
    const label = UI.$('[data-sellabel]', root);
    if (!vp) return;

    const applyTransform = () => {
      if (UI.$('[data-v3d]', root)) return;
      inner.style.transform = `translate(${st.panX}px, ${st.panY}px) scale(${st.zoom}) scaleX(${st.mirror ? -1 : 1})`;
      positionLabel();
    };
    function positionLabel() {
      if (!label || UI.$('[data-v3d]', root)) return;
      const ln = UI.$(`.mn-m.is-sel`, vp);
      if (!ln) { label.style.display = 'none'; return; }
      const r = ln.getBoundingClientRect(); const v = vp.getBoundingClientRect();
      label.style.display = '';
      label.style.left = (r.left + r.width / 2 - v.left - label.offsetWidth / 2) + 'px';
      label.style.top = (r.top + r.height / 2 - v.top - 34) + 'px';
    }
    applyTransform();
    requestAnimationFrame(positionLabel);

    const setHover = (mark, on) => {
      UI.$$(`.mn-m[data-mark="${CSS.escape(mark)}"]`, vp).forEach((ln) => {
        if (ln.classList.contains('is-sel')) return;
        ln.style.strokeWidth = on ? (+ln.dataset.w + 2.5) : '';
        ln.classList.toggle('is-hover', on);
      });
      UI.$$(`tr[data-row="${CSS.escape(mark)}"]`, root).forEach((tr) => tr.classList.toggle('is-hover', on));
    };
    const select = (mark) => Router.setQuery({ sel: mark === sel ? null : mark });

    // ---- interactive 3D (projects with geometry from their file)
    const v3dHost = UI.$('[data-v3d]', root);
    let viewer = null;
    if (v3dHost) {
      const model = buildModel(pid);
      const matches = searchMatches(pid, st, model);
      st.cam = st.cam || {};
      const showTip = (mark, cx, cy) => {
        if (!mark) { tip.classList.add('hidden'); return; }
        const a = assemblyFor(pid, mark);
        const ph = phasesOf(Store.project(pid)).find((x) => x.id === (a && a.phaseId));
        tip.innerHTML = `<div class="mn-tip__l1"><b>${e(mark)}</b><span>${e(a ? a.name : '')}</span></div>
          <div>${a ? `${e(a.profile)} · ${e(a.material)} · ${fmtN(a.lengthMm)} mm · ${fmtN(a.weightKg)} kg` : ''}</div>
          <div class="mn-tip__l3"><i style="background:${ph ? ph.color : '#999'}"></i>${ph ? e(phaseLabel(ph)) : 'No phase'} · ${a ? nestedPartCount(a, pid) : 0} parts nested</div>`;
        tip.classList.remove('hidden');
        const v = vp.getBoundingClientRect();
        let x = cx - v.left + 16; let y = cy - v.top + 10;
        if (x + tip.offsetWidth > v.width - 8) x = cx - v.left - tip.offsetWidth - 12;
        if (y + tip.offsetHeight > v.height - 8) y = cy - v.top - tip.offsetHeight - 10;
        tip.style.left = x + 'px'; tip.style.top = y + 'px';
      };
      let hov = null;
      viewer = Viewer3D.create(v3dHost, {
        members: model.members,
        context: model.context || [],
        camera: st.cam,
        selected: sel,
        dims: st.dims,
        style: (m) => ({
          color: memberColor(st, pid, m),
          hidden: st.hidden.has(m.phaseId) || (st.section && ROOF_TYPES[m.type] && m.seg && Math.abs(m.seg[2] - m.seg[5]) < Math.hypot(m.seg[0] - m.seg[3], m.seg[1] - m.seg[4])),
          dim: (st.isolate && sel && m.mark !== sel) || (matches && !matches.has(m.mark)),
        }),
        onPick: (mark) => { if (mark) select(mark); else if (sel) Router.setQuery({ sel: null }); },
        onHover: (mark, cx, cy) => {
          if (mark !== hov) {
            if (hov) UI.$$(`tr[data-row="${CSS.escape(hov)}"]`, root).forEach((tr) => tr.classList.remove('is-hover'));
            hov = mark;
            if (mark) UI.$$(`tr[data-row="${CSS.escape(mark)}"]`, root).forEach((tr) => tr.classList.add('is-hover'));
          }
          showTip(mark, cx, cy);
        },
        onDraw: () => {
          if (!label) return;
          const at = viewer && viewer.anchor(sel);
          if (!at) { label.style.display = 'none'; return; }
          label.style.display = '';
          const v = vp.getBoundingClientRect(), h = v3dHost.getBoundingClientRect();
          label.style.left = (at.x + h.left - v.left - label.offsetWidth / 2) + 'px';
          label.style.top = (at.y + h.top - v.top - 34) + 'px';
        },
      });
      viewer.redraw();
      UI.on(root, 'click', '[data-view]', (ev, el) => viewer.view(el.dataset.view));
    }

    // ---- 3D hover / click (SVG demo model)
    let hovered = null;
    if (!viewer) vp.addEventListener('mousemove', (ev) => {
      const hit = ev.target.closest('.mn-hit');
      const mark = hit ? hit.dataset.mark : null;
      if (mark !== hovered) {
        if (hovered) setHover(hovered, false);
        hovered = mark;
        if (mark) setHover(mark, true);
      }
      if (!mark) { tip.classList.add('hidden'); return; }
      const a = assemblyFor(pid, mark);
      const p = Store.project(pid);
      const ph = phasesOf(p).find((x) => x.id === (a && a.phaseId));
      const m = buildModel(pid).byMark[mark][0];
      tip.innerHTML = `<div class="mn-tip__l1"><b>${e(mark)}</b><span>${e(a ? a.name : TYPES[m.type].label)}</span></div>
        <div>${a ? `${e(a.profile)} · ${e(a.material)} · ${fmtN(a.lengthMm)} mm · ${fmtN(a.weightKg)} kg` : ''}</div>
        <div class="mn-tip__l3"><i style="background:${ph ? ph.color : '#999'}"></i>${ph ? e(phaseLabel(ph)) : 'No phase'} · ${a ? nestedPartCount(a, pid) : 0} parts nested</div>`;
      tip.classList.remove('hidden');
      const v = vp.getBoundingClientRect();
      let x = ev.clientX - v.left + 16; let y = ev.clientY - v.top + 10;
      if (x + tip.offsetWidth > v.width - 8) x = ev.clientX - v.left - tip.offsetWidth - 12;
      if (y + tip.offsetHeight > v.height - 8) y = ev.clientY - v.top - tip.offsetHeight - 10;
      tip.style.left = x + 'px'; tip.style.top = y + 'px';
    });
    if (!viewer) vp.addEventListener('mouseleave', () => { if (hovered) setHover(hovered, false); hovered = null; tip.classList.add('hidden'); });
    // rows → highlight in 3D
    const setHoverAny = (mark, on) => { if (viewer) viewer.update({ hover: on ? mark : null }); else setHover(mark, on); };

    // ---- pan (drag) + zoom (wheel)
    const stage = UI.$('[data-stage]', root);
    let drag = null; let moved = false;
    if (!viewer) stage.addEventListener('mousedown', (ev) => { drag = { x: ev.clientX, y: ev.clientY, px: st.panX, py: st.panY }; moved = false; });
    const onMove = (ev) => {
      if (!drag) return;
      const dx = ev.clientX - drag.x; const dy = ev.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 4) { moved = true; stage.classList.add('is-panning'); }
      if (moved) { st.panX = drag.px + dx; st.panY = drag.py + dy; applyTransform(); }
    };
    const onUp = () => { drag = null; stage.classList.remove('is-panning'); };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    if (!viewer) stage.addEventListener('click', (ev) => {
      if (moved) { moved = false; return; }
      const hit = ev.target.closest('.mn-hit');
      if (hit) select(hit.dataset.mark);
      else if (sel) Router.setQuery({ sel: null });
    });
    if (!viewer) stage.addEventListener('wheel', (ev) => {
      ev.preventDefault();
      st.zoom = Math.max(0.5, Math.min(3, st.zoom * (ev.deltaY < 0 ? 1.1 : 1 / 1.1)));
      applyTransform();
    }, { passive: false });

    // ---- toolbar
    UI.on(root, 'click', '[data-tool]', (ev, el) => {
      const t = el.dataset.tool;
      if (viewer && t === 'fit') { viewer.fit(); return; }
      if (viewer && t === 'plus') { viewer.zoomBy(1.3); return; }
      if (viewer && t === 'minus') { viewer.zoomBy(1 / 1.3); return; }
      if (viewer && t === 'cube') { viewer.turn(90); return; }
      if (t === 'fit') { st.zoom = 1; st.panX = 0; st.panY = 0; applyTransform(); return; }
      if (t === 'plus') { st.zoom = Math.min(3, st.zoom * 1.25); applyTransform(); return; }
      if (t === 'minus') { st.zoom = Math.max(0.5, st.zoom / 1.25); applyTransform(); return; }
      if (t === 'cube') { st.mirror = !st.mirror; inner.classList.add('is-turning'); setTimeout(() => Router.resolve(), 10); return; }
      if (t === 'section') st.section = !st.section;
      if (t === 'ruler') st.dims = !st.dims;
      if (t === 'eye') { st.hidden.clear(); st.isolate = false; st.search = ''; UI.toast('All phases visible'); }
      Router.resolve();
    });
    UI.on(root, 'change', '[data-colour]', (ev, el) => { st.colourBy = el.value; Router.resolve(); });
    UI.on(root, 'change', '[data-phasefilter]', (ev, el) => {
      const phs = phasesOf(Store.project(pid));
      st.hidden = new Set(el.value === 'all' ? [] : phs.filter((x) => x.id !== el.value).map((x) => x.id));
      if (el.value !== 'all') st.activePhase = el.value;
      Router.resolve();
    });

    // ---- phases panel
    UI.on(root, 'click', '[data-eye]', (ev, el) => {
      ev.stopPropagation();
      const id = el.dataset.eye;
      st.hidden.has(id) ? st.hidden.delete(id) : st.hidden.add(id);
      Router.resolve();
    });
    UI.on(root, 'click', '[data-phase]', (ev, el) => {
      if (ev.target.closest('[data-eye]')) return;
      st.activePhase = el.dataset.phase; st.search = '';
      st.hidden.delete(el.dataset.phase);
      Router.resolve();
    });
    const search = UI.$('[data-search]', root);
    let searchTimer;
    search.addEventListener('input', () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        st.search = search.value;
        Router.resolve();
        const s2 = UI.$('[data-search]'); if (s2) { s2.focus(); s2.setSelectionRange(s2.value.length, s2.value.length); }
      }, 250);
    });

    // ---- strip
    UI.on(root, 'click', '[data-strip]', () => { st.stripOpen = !st.stripOpen; Router.resolve(); });
    UI.on(root, 'change', '[data-sync]', (ev, el) => { st.sync = el.checked; });
    UI.on(root, 'click', 'tr[data-row]', (ev, el) => select(el.dataset.row));
    UI.on(root, 'mouseover', 'tr[data-row]', (ev, el) => { if (st.sync) setHoverAny(el.dataset.row, true); });
    UI.on(root, 'mouseout', 'tr[data-row]', (ev, el) => { if (st.sync) setHoverAny(el.dataset.row, false); });
    const selRow = UI.$('tr.is-selected', root);
    if (selRow) {
      const body = selRow.closest('.mn-strip__body');
      if (selRow.offsetTop < body.scrollTop || selRow.offsetTop > body.scrollTop + body.clientHeight - 40) body.scrollTop = selRow.offsetTop - 40;
    }

    // ---- inspector
    UI.on(root, 'click', '[data-isolate]', () => { st.isolate = !st.isolate; Router.resolve(); });
    UI.on(root, 'click', '[data-step]', (ev, el) => {
      const marks = rows.map((r) => r.mark);
      const list = marks.includes(sel) ? marks : Object.keys(buildModel(pid).byMark);
      const i = list.indexOf(sel);
      const next = list[(i + (+el.dataset.step) + list.length) % list.length];
      if (next) Router.setQuery({ sel: next });
    });
    UI.on(root, 'click', '.mn-part[data-href]', (ev, el) => { if (!ev.target.closest('a')) location.hash = el.dataset.href; });

    const onKey = (ev) => {
      if (ev.target.matches('input, select, textarea')) return;
      if (ev.key === 'Escape' && sel) Router.setQuery({ sel: null });
      if ((ev.key === 'ArrowDown' || ev.key === 'ArrowUp') && sel) {
        ev.preventDefault();
        const b = UI.$(`[data-step="${ev.key === 'ArrowDown' ? 1 : -1}"]`, root); if (b) b.click();
      }
    };
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', positionLabel);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('resize', positionLabel);
      document.removeEventListener('keydown', onKey);
      if (viewer) viewer.destroy();
    };
  }

  /* ================================================================== 10 / 14 Nesting jobs */
  const CALC_MS = 8000;
  let calcTimer = null;
  let sessionSawCalc = false;

  function jobProgress(j) {
    const start = j.calcStartedAt ? new Date(j.calcStartedAt).getTime() : Date.now();
    return Math.max(0.02, Math.min(1, (Date.now() - start) / CALC_MS));
  }
  function ensureCalcTimer() {
    const any = (Store.db.nestingJobs || []).some((j) => j.status === 'calculating');
    if (!any || calcTimer) return;
    let stamped = false;
    (Store.db.nestingJobs || []).forEach((j) => { if (j.status === 'calculating' && !j.calcStartedAt) { j.calcStartedAt = new Date().toISOString(); stamped = true; } });
    if (stamped) Store.save();
    calcTimer = setInterval(tickCalc, 150);
  }
  function tickCalc() {
    const jobs = (Store.db.nestingJobs || []).filter((j) => j.status === 'calculating');
    if (!jobs.length) { clearInterval(calcTimer); calcTimer = null; return; }
    jobs.forEach((j) => {
      if (!j.calcStartedAt) { j.calcStartedAt = new Date().toISOString(); Store.save(); }
      const pr = jobProgress(j);
      // steel loaders (job card here, job page in nesting-review.js): created on first tick, then fed the progress
      UI.$$(`[data-calc-loader="${j.id}"]`).forEach((el) => {
        if (!el._loader) {
          el._loader = UI.loader(el, el.dataset.kind || 'beam', { label: `${j.id} · nesting ${el.dataset.kind === 'plate' ? 'plates' : 'bars'}`, caption: UI.loaderCaption(j) });
          el._loader.setProgress(Math.max(0, pr * 100 - 4), { immediate: true });
        }
        el._loader.setProgress(pr * 100);
      });
      UI.$$(`[data-calc="${j.id}"]`).forEach((el) => {
        const pct = Math.round(pr * 100) + '%';
        const bar = UI.$('[data-calc-bar]', el); if (bar) bar.style.width = pct;
        const txt = UI.$('[data-calc-txt]', el); if (txt) txt.textContent = pct;
        const ring = UI.$('[data-calc-ring]', el); if (ring) ring.setAttribute('stroke-dasharray', `${(pr * RING_C).toFixed(1)} ${RING_C}`);
      });
      if (pr >= 1) finishCalc(j.id);
    });
  }
  function finishCalc(id) {
    let job = null;
    Store.update((db) => {
      job = (db.nestingJobs || []).find((j) => j.id === id);
      if (!job || job.status !== 'calculating') return;
      const r = rng(id);
      job.status = 'review';
      if (job.efficiency == null) job.efficiency = Math.round((0.78 + r() * 0.13) * 100) / 100;
      if (job.parts == null) job.parts = 40 + Math.floor(r() * 120);
      if (job.nested == null) job.nested = Math.max(0, job.parts - (r() > 0.5 ? 0 : Math.floor(r() * 6)));
      if (job.stockCount == null) job.stockCount = Math.max(1, Math.round(job.parts / (job.kind === 'plate' ? 22 : 4)));
      if (job.weightKg == null) job.weightKg = Math.round(job.stockCount * (job.kind === 'plate' ? 330 : 420));
      delete job.calcStartedAt;
      (job.activity = job.activity || []).push({ at: new Date().toISOString(), who: 'System', text: `Nesting calculated · ${Math.round(job.efficiency * 100)}% efficiency` });
    });
    if (!job) return;
    // Batch: jobs created together finish together; show one toast and re-render once
    readyBatch.push(job);
    clearTimeout(readyTimer);
    readyTimer = setTimeout(() => {
      const ids = readyBatch.map((j) => j.id);
      UI.toast(ids.length === 1 ? `${ids[0]} ready for review` : `${ids.length} nesting jobs ready for review (${ids[ids.length - 1]}–${ids[0]})`, 'success');
      const { path } = Router.parse();
      if (readyBatch.some((j) => path === `/p/${j.projectId}/nesting` || path === `/p/${j.projectId}/nesting/${j.id}`)) Router.resolve();
      readyBatch = [];
    }, 60);
  }
  let readyBatch = [];
  let readyTimer = null;

  const RING_C = 2 * Math.PI * 34;
  function ring(eff, calcId) {
    const val = calcId ? 0.02 : eff || 0;
    const color = calcId ? '#0070ce' : effColor(val);
    return `<div class="mn-ring"${calcId ? ` data-calc="${calcId}"` : ''}>
      <svg viewBox="0 0 76 76" width="76" height="76"><circle cx="38" cy="38" r="34" fill="none" stroke="#eee" stroke-width="5"/>
        <circle cx="38" cy="38" r="34" fill="none" stroke="${color}" stroke-width="5" stroke-linecap="round" stroke-dasharray="${(val * RING_C).toFixed(1)} ${RING_C}" transform="rotate(-90 38 38)" ${calcId ? 'data-calc-ring' : ''}/></svg>
      <div class="mn-ring__label"><b ${calcId ? 'data-calc-txt' : ''}>${calcId ? '…' : Math.round(val * 100) + '%'}</b><span>${calcId ? 'calculating' : 'efficiency'}</span></div></div>`;
  }

  function grade(material) { const parts = String(material || '').split('·').map((s) => s.trim()); return parts[parts.length - 1] || ''; }
  function profilesOf(material) { const parts = String(material || '').split('·').map((s) => s.trim()); return parts.length > 1 ? parts.slice(0, -1).join(' · ') : ''; }
  function unnestedOf(j) { return j.status === 'calculating' || j.parts == null || j.nested == null ? null : Math.max(0, j.parts - j.nested); }
  function machineShort(m) { return m ? `${m.name.replace(/^Voortman\s+/, '')} · ${m.type.toLowerCase()}` : '—'; }
  function stockWord(j, n) { return j.kind === 'plate' ? (n === 1 ? 'plate' : 'plates') : (n === 1 ? 'bar' : 'bars'); }

  /** Layout rows for the preview: real job.layouts or deterministic placeholders */
  function layoutsOf(j) {
    if (j.layouts && j.layouts.length) return j.layouts.slice(-6);
    const r = rng(j.id + 'lay');
    const n = Math.max(1, Math.min(6, j.stockCount || 6));
    const prof = profilesOf(j.material) || (j.kind === 'plate' ? 'PL 10–30' : 'HEA 300');
    const profs = prof.split('/').map((s) => s.trim());
    const base = j.efficiency || 0.85;
    return Array.from({ length: n }, (_, i) => ({
      id: `${j.kind === 'plate' ? 'Plate' : 'Bar'} ${i + 1}`, profile: j.kind === 'plate' ? 'PL ' + [10, 12, 15, 20, 25, 30][Math.floor(r() * 6)] : profs[i % profs.length],
      stockMm: j.kind === 'plate' ? 6000 : 12000, fill: Math.min(1, Math.max(0.55, base + (r() - 0.4) * 0.2)), _gen: true,
    }));
  }
  function layoutPieces(j, l) {
    const W = 250;
    if (l.pieces && l.pieces.length) {
      let x = 0;
      const out = l.pieces.map((pc) => { const w = Math.max(6, pc.lengthMm / l.stockMm * W - 2); const o = { mark: pc.mark, x, w, lengthMm: pc.lengthMm }; x += w + 2; return o; });
      return { pieces: out, remnant: null };
    }
    const r = rng(j.id + l.id);
    const used = Math.round(l.fill * W);
    const cnt = 1 + Math.floor(r() * 3);
    const cuts = Array.from({ length: cnt }, () => 0.5 + r()); const tot = cuts.reduce((s, x) => s + x, 0);
    let x = 0;
    const base = 3000 + (hash(j.id + l.id) % 900);
    const pieces = cuts.map((c, i) => { const w = Math.max(8, Math.round(c / tot * used) - 2); const o = { mark: `P-${base + i * 7}`, x, w, lengthMm: Math.round(w / W * l.stockMm) }; x += w + 2; return o; });
    const rest = W - x;
    return { pieces, remnant: 1 - l.fill >= 0.05 && rest > 6 ? { x, w: rest } : null };
  }

  /** The part to highlight in the locator: first piece mark of a real layout */
  function focusPart(pid, j) {
    for (const l of (j.layouts || []).slice().reverse()) {
      const pc = (l.pieces || []).find((x) => Data.findPart(pid, x.mark));
      if (pc) return { mark: pc.mark, layout: l.id, assembly: Data.findPart(pid, pc.mark).assembly.mark };
    }
    return null;
  }

  const RECS = [
    { id: 'r1', jobId: 'NJ-006', title: 'NJ-006 · UNP 160 · add 12 parts from Phase 3 · Bays 4–6 (due 08/01/2027)', from: 0.79, to: 0.88,
      note: 'saves 2 bars · 0.6 t · produced ~2 weeks early', apply: (j) => { j.parts = (j.parts || 0) + 12; j.nested = (j.nested || 0) + 12; j.stockCount = Math.max(1, (j.stockCount || 0) - 2); if (!(j.phaseIds || []).includes('ph3')) (j.phaseIds = j.phaseIds || []).push('ph3'); } },
    { id: 'r2', jobId: 'NJ-003', title: 'NJ-003 · Plates PL 10–30 · use 2 remnants from stock (R-04, R-09)', from: 0.84, to: 0.89,
      note: 'saves 1 plate · 0.9 t', apply: (j) => { j.stockCount = Math.max(1, (j.stockCount || 0) - 1); j.weightKg = Math.max(0, (j.weightKg || 0) - 900); } },
  ];
  function openRecs(pid) {
    const done = (Store.db.mnRecsDone || []);
    return RECS.filter((r) => !done.includes(pid + ':' + r.id)).filter((r) => { const j = Data.job(r.jobId); return j && j.projectId === pid && j.status === 'review'; });
  }

  function nestingRoute({ params, query }) {
    const p = Store.project(params.pid);
    if (!p) return { redirect: '/projects' };
    const pid = p.id;
    const phs = phasesOf(p);
    const machines = Store.db.machines || [];
    const all = Data.jobs(pid).slice().sort((a, b) => (+b.id.replace(/\D/g, '') || 0) - (+a.id.replace(/\D/g, '') || 0));
    const calculating = all.some((j) => j.status === 'calculating');
    if (calculating) sessionSawCalc = true;

    const fPhase = query.phase || ''; const fStatus = query.status || ''; const fMachine = query.machine || '';
    const byPS = all.filter((j) => (!fPhase || (j.phaseIds || []).includes(fPhase)) && (!fStatus || j.status === fStatus));
    const visible = byPS.filter((j) => !fMachine || j.machineId === fMachine);
    // no ?job: a running calculation is the most relevant thing to show (steel loader on the card), then a job with layouts
    const selId = (visible.find((j) => j.id === query.job) || visible.find((j) => j.status === 'calculating') || visible.find((j) => j.layouts) || visible.find((j) => j.status !== 'calculating') || visible[0] || {}).id;
    const sel = selId ? Data.job(selId) : null;
    const openSet = new Set(String(query.open || '').split(',').filter(Boolean));

    // ---- machine cards
    const sumLine = (list) => `${list.length} job${list.length === 1 ? '' : 's'} · ${fmtN(list.reduce((s, j) => s + (j.parts || 0), 0))} parts · ${t1(list.reduce((s, j) => s + (j.weightKg || 0), 0))}`;
    const mCard = (id, title, sub) => `<button class="mn-mcard${fMachine === id ? ' is-active' : ''}" data-machine="${id}"><b>${e(title)}</b><span>${e(sub)}</span></button>`;
    const machineCards = mCard('', 'All machines', sumLine(byPS)) + machines.map((m) => {
      const list = byPS.filter((j) => j.machineId === m.id);
      return mCard(m.id, m.name, `${m.type} · ${list.length} job${list.length === 1 ? '' : 's'} · ${t1(list.reduce((s, j) => s + (j.weightKg || 0), 0))}`);
    }).join('');

    // ---- banner
    const withUnnested = visible.filter((j) => (unnestedOf(j) || 0) > 0);
    const unnestedTotal = withUnnested.reduce((s, j) => s + unnestedOf(j), 0);

    // ---- filters
    const statusKeys = Object.keys(Data.JOB_STATUS);
    const phaseName = fPhase ? (phs.find((x) => x.id === fPhase) || {}).short || fPhase : 'All phases';
    const statusName = fStatus ? (Data.JOB_STATUS[fStatus] || {}).label || fStatus : 'All statuses';

    // ---- rows
    const row = (j) => {
      const m = Data.machine(j.machineId);
      const isCalc = j.status === 'calculating';
      const un = unnestedOf(j);
      const eff = j.efficiency || 0;
      const isSel = j.id === selId;
      const isOpen = openSet.has(j.id);
      const pr = isCalc ? jobProgress(j) : 0;
      const matTxt = isCalc || j.stockCount == null ? [profilesOf(j.material), grade(j.material)].filter(Boolean).join(' · ') || '—'
        : `${j.stockCount} ${stockWord(j, j.stockCount)} · ${grade(j.material)}${j.weightKg != null ? ' · ' + t1(j.weightKg) : ''}`;
      const effCell = isCalc
        ? `<span class="mn-eff mn-eff--calc" data-calc="${j.id}"><span class="mn-eff__track"><span data-calc-bar style="width:${Math.round(pr * 100)}%;background:#0070ce"></span></span><span data-calc-txt>${Math.round(pr * 100)}%</span></span>`
        : j.efficiency == null ? '<span class="mn-muted">—</span>'
          : `<span class="mn-eff"><span class="mn-eff__track"><span style="width:${Math.round(eff * 100)}%;background:${effColor(eff)}"></span></span><b>${Math.round(eff * 100)}%</b></span>`;
      const unCell = isCalc || un == null ? '<span class="mn-muted">—</span>'
        : un > 0 ? `<span class="mn-un">${un}<img src="${A}warning-16.svg" alt="" title="${un} parts not nested"></span>`
          : j.status === 'review' ? `<a class="mn-link mn-link--12" href="#/p/${pid}/nesting/${j.id}" data-stop>Review ${arrow('arrow-right-sm')}</a>` : '0';
      return `
        <div class="mn-jrow${isSel ? ' is-selected' : ''}${isOpen ? ' is-open' : ''}" data-job="${j.id}" role="button" tabindex="0">
          <span class="mn-jc mn-jc--id"><a href="#/p/${pid}/nesting/${j.id}" data-stop>${e(j.id)}</a></span>
          <span class="mn-jc mn-jc--status">${Data.jobBadge(j.status)}</span>
          <span class="mn-jc mn-jc--machine">${e(machineShort(m))}</span>
          <span class="mn-jc mn-jc--phases">${phasePills(p, j.phaseIds)}</span>
          <span class="mn-jc mn-jc--mat">${e(matTxt)}</span>
          <span class="mn-jc mn-jc--eff">${effCell}</span>
          <span class="mn-jc mn-jc--n">${j.parts != null ? fmtN(j.parts) : '—'}</span>
          <span class="mn-jc mn-jc--n2">${isCalc || j.nested == null ? '—' : fmtN(j.nested)}</span>
          <span class="mn-jc mn-jc--un">${unCell}</span>
          <button class="mn-jc mn-jc--exp" data-expand="${j.id}" title="${isOpen ? 'Collapse' : 'Show details'}" aria-expanded="${isOpen}"><img src="${A}chevron-row.svg" alt=""></button>
        </div>
        ${isOpen ? jobDetail(pid, p, phs, j) : ''}`;
    };

    const rightPane = `
      ${(calculating || sessionSawCalc) && openRecs(pid).length ? recsCard(pid) : ''}
      ${sel ? jobCard(pid, p, sel) : ''}
      ${sel && sel.status !== 'calculating' ? locatorCard(pid, sel) : ''}`;

    const html = `
    <div class="mn-nest">
      <div class="mn-nest__main">
        <div class="mn-ntool">
          <h2 class="mn-ntool__title">Nesting jobs</h2>
          <label class="mn-filter"><span class="mn-muted">Phase:</span><b>${e(phaseName)}</b><img src="${A}chevron-down-sm.svg" alt="">
            <select data-filter="phase"><option value="">All phases</option>${phs.map((x) => `<option value="${x.id}"${x.id === fPhase ? ' selected' : ''}>${e(phaseLabel(x))}</option>`).join('')}</select></label>
          <label class="mn-filter"><span class="mn-muted">Status:</span><b>${e(statusName)}</b><img src="${A}chevron-down-sm.svg" alt="">
            <select data-filter="status"><option value="">All statuses</option>${statusKeys.map((k) => `<option value="${k}"${k === fStatus ? ' selected' : ''}>${e(Data.JOB_STATUS[k].label)}</option>`).join('')}</select></label>
          ${fPhase || fStatus || fMachine ? `<button class="mn-clear" data-clear>Clear filters</button>` : ''}
          <span class="mn-flex"></span>
          ${UI.button({ label: 'New nesting job', kind: 'primary', icon: A + 'plus-white.svg', href: `#/p/${pid}/nesting/select` })}
        </div>
        <div class="mn-machines">${machineCards}</div>
        ${unnestedTotal ? `<div class="mn-banner"><img src="${A}warning-16.svg" alt=""><span>${fmtN(unnestedTotal)} parts not nested in ${withUnnested.length} job${withUnnested.length === 1 ? '' : 's'}</span>
          <span class="mn-flex"></span><a class="mn-link mn-link--13" href="#/p/${pid}/bom?unnested=1">Show unnested parts in BOM ${arrow('arrow-right-sm')}</a></div>` : ''}
        <div class="mn-jobs">
          <div class="mn-jhead"><span class="mn-jc mn-jc--id">Job</span><span class="mn-jc mn-jc--status">Status</span><span class="mn-jc mn-jc--machine">Machine</span>
            <span class="mn-jc mn-jc--phases">Phases</span><span class="mn-jc mn-jc--mat">Material</span><span class="mn-jc mn-jc--eff">Efficiency</span>
            <span class="mn-jc mn-jc--n">Parts</span><span class="mn-jc mn-jc--n2">Nested</span><span class="mn-jc mn-jc--un">Unnested</span><span class="mn-jc mn-jc--exp"></span></div>
          ${visible.map(row).join('') || `<div class="mn-jempty">${all.length
            ? `<b>No jobs match these filters</b><span>${all.length} job${all.length === 1 ? '' : 's'} in this project</span><button class="btn btn--secondary btn--sm" data-clear>Clear filters</button>`
            : `<b>No nesting jobs yet</b><span>Select phases, assemblies or parts in the BOM to create the first job.</span><a class="btn btn--secondary btn--sm" href="#/p/${pid}/bom">Select parts in the BOM</a>`}</div>`}
        </div>
      </div>
      <aside class="mn-nest__side">${rightPane}</aside>
    </div>`;

    return {
      crumbs: [{ label: 'Projects', href: '#/projects' }, { label: p.name }],
      title: p.name,
      tabs: { projectId: pid, active: 'nesting' },
      keepScroll: true,
      html,
      mount: (root) => mountNesting(root, pid, selId),
    };
  }

  function jobDetail(pid, p, phs, j) {
    const m = Data.machine(j.machineId);
    const acts = (j.activity || []).slice(-3).reverse();
    const ls = layoutsOf(j);
    const marks = [];
    ls.forEach((l) => layoutPieces(j, l).pieces.forEach((pc) => { if (marks.length < 8 && !marks.includes(pc.mark)) marks.push(pc.mark); }));
    const phaseList = (j.phaseIds || []).map((id) => phs.find((x) => x.id === id)).filter(Boolean);
    return `
      <div class="mn-jdetail">
        <div class="mn-jdetail__col">
          <div class="mn-overline">Phases</div>
          ${phaseList.map((ph) => `<div class="mn-jdetail__phase"><span class="mn-sq" style="background:${ph.color}"></span>${e(phaseLabel(ph))}
            <span class="mn-muted">· due ${UI.fmt.dateShort(ph.due)}</span></div>`).join('') || '<span class="mn-muted">—</span>'}
        </div>
        <div class="mn-jdetail__col">
          <div class="mn-overline">Job</div>
          <div class="mn-kv"><span>Machine</span><b>${e(m ? m.name : '—')}</b></div>
          <div class="mn-kv"><span>Stock</span><b>${e([j.stockCount != null ? `${j.stockCount} ${stockWord(j, j.stockCount)}` : '', profilesOf(j.material).replace(/^Plates\s+/, '')].filter(Boolean).join(' · ') || '—')}</b></div>
          <div class="mn-kv"><span>Weight</span><b>${j.weightKg != null ? t1(j.weightKg) : '—'}</b></div>
          <div class="mn-kv"><span>Created</span><b>${j.createdAt ? UI.fmt.date(j.createdAt) : '—'}</b></div>
        </div>
        <div class="mn-jdetail__col">
          <div class="mn-overline">Parts</div>
          <div class="mn-jdetail__marks">${j.status === 'calculating' ? '<span class="mn-muted">Available when the calculation is done</span>'
            : marks.map((mk) => `<a class="mn-markchip" href="#/p/${pid}/bom?sel=${encodeURIComponent(mk)}" data-stop>${e(mk)}</a>`).join('')}
            ${j.status !== 'calculating' && (j.parts || 0) > marks.length ? `<span class="mn-muted mn-12">+${fmtN((j.parts || 0) - marks.length)} more</span>` : ''}</div>
          <div class="mn-overline" style="margin-top:12px">Activity</div>
          ${acts.map((a) => `<div class="mn-act"><span class="mn-muted">${UI.fmt.relative(a.at)} · ${e(a.who)}</span> ${e(a.text)}</div>`).join('') || '<span class="mn-muted">—</span>'}
        </div>
        <div class="mn-jdetail__actions">
          <a class="btn btn--secondary btn--sm" href="#/p/${pid}/nesting/${j.id}" data-stop>Open job</a>
        </div>
      </div>`;
  }

  function recsCard(pid) {
    return `<section class="mn-card mn-recs">
      <div class="mn-card__head"><img src="${A}sparkle.svg" alt=""><h3>Recommendations</h3></div>
      ${openRecs(pid).map((r) => `<div class="mn-rec">
        <b>${e(r.title)}</b>
        <div><span class="mn-rec__gain">${Math.round(r.from * 100)}% → ${Math.round(r.to * 100)}%</span> <span class="mn-muted mn-12">· ${e(r.note)}</span></div>
        <div class="mn-rec__actions"><button class="btn btn--secondary" data-rec-apply="${r.id}">Apply</button><button class="btn btn--tertiary" data-rec-dismiss="${r.id}">Dismiss</button></div>
      </div>`).join('')}
    </section>`;
  }

  function jobCard(pid, p, j) {
    const m = Data.machine(j.machineId);
    const isCalc = j.status === 'calculating';
    const ls = isCalc ? [] : layoutsOf(j);
    const focus = focusPart(pid, j);
    const sub = [m ? `${m.name} · ${m.type.toLowerCase()}` : null,
      j.stockCount != null ? `${j.stockCount} ${stockWord(j, j.stockCount)}${profilesOf(j.material) ? ' ' + profilesOf(j.material).replace(/^Plates\s+/, '') : ''}` : profilesOf(j.material),
      grade(j.material), j.weightKg != null && !isCalc ? t1(j.weightKg) : null].filter(Boolean).join(' · ');
    const un = unnestedOf(j);
    const stat = (k, v) => `<div class="mn-stat"><span>${k}</span><b>${v}</b></div>`;
    const nums = ls.map((l) => +String(l.id).replace(/\D/g, '')).filter(Boolean);
    const word = j.kind === 'plate' ? 'Plates' : 'Bars';
    const range = nums.length ? `${word} ${Math.min(...nums)}–${Math.max(...nums)} of ${j.stockCount || nums.length}` : '';
    const bars = ls.map((l) => {
      const { pieces, remnant } = layoutPieces(j, l);
      const hot = focus && focus.layout === l.id;
      return `<div class="mn-lbar${hot ? ' is-hot' : ''}">
        <span class="mn-lbar__id">${e(l.id)}</span><span class="mn-lbar__prof">${e(l.profile)}</span>
        <span class="mn-lbar__track">${pieces.map((pc) => `<i class="mn-piece${hot && pc.mark === focus.mark ? ' is-hot' : ''}" style="left:${pc.x}px;width:${pc.w}px" data-piece="${e(pc.mark)}" data-len="${pc.lengthMm}" data-prof="${e(l.profile)}" data-layout="${e(l.id)}"></i>`).join('')}
          ${remnant ? `<i class="mn-remnant" style="left:${remnant.x}px;width:${remnant.w}px" title="Remnant"></i>` : ''}</span>
        <b class="mn-lbar__pct">${Math.round(l.fill * 100)}%</b></div>`;
    }).join('');
    return `<section class="mn-card mn-jobcard">
      <div class="mn-jobcard__head"><h3>${e(j.id)}</h3>${Data.jobBadge(j.status)}<span class="mn-flex"></span>
        <a class="mn-link mn-link--13" href="#/p/${pid}/nesting/${j.id}">Open job ${arrow('arrow-right-sm')}</a></div>
      <p class="mn-jobcard__sub">${e(sub)}</p>
      <div class="mn-stats">${ring(j.efficiency, isCalc ? j.id : null)}
        ${stat('Parts', j.parts != null ? fmtN(j.parts) : '—')}${stat('Nested', isCalc || j.nested == null ? '—' : fmtN(j.nested))}${stat('Unnested', un == null ? '—' : fmtN(un))}</div>
      ${isCalc ? `<div class="mn-calcnote mn-calcnote--loader" data-calc="${j.id}"><div class="mn-calcloader" data-calc-loader="${j.id}" data-kind="${j.kind === 'plate' ? 'plate' : 'beam'}"></div>
          <span class="mn-muted mn-12">Layouts appear here when the calculation is done.</span></div>`
        : `<div class="mn-lhead"><b>Layout preview</b><span class="mn-flex"></span><span class="mn-muted mn-12">${e(range)}</span></div>
      <div class="mn-lbars" data-lbars>${bars}</div>
      <div class="mn-hint" data-hint><span class="mn-muted">Hover a piece to see the part</span></div>`}
    </section>`;
  }

  function locatorCard(pid, j) {
    const focus = focusPart(pid, j);
    const model = buildModel(pid);
    const related = {};
    Object.keys(model.byMark).forEach((mk) => {
      const a = assemblyFor(pid, mk);
      if (a && (a.nestJob === j.id || (a.parts || []).some((pt) => pt.nest && pt.nest.jobId === j.id))) related[mk] = 1;
    });
    const byPhase = (m) => (j.phaseIds || []).includes(m.phaseId) && (j.kind === 'plate' ? m.type === 'column' : BAR_TYPES[m.type]);
    const inJob = Object.keys(related).length ? (m) => !!related[m.mark] : byPhase;
    const hotMark = focus ? focus.assembly : null;
    const ordered = model.members.filter((m) => !inJob(m) && m.mark !== hotMark).concat(model.members.filter((m) => inJob(m) && m.mark !== hotMark), model.members.filter((m) => m.mark === hotMark));
    const lines = ordered.map((m) => {
      const hot = m.mark === hotMark; const on = inJob(m);
      const c = hot ? '#B1051D' : on ? '#0070CE' : '#C9CED4';
      const w = hot ? 7 : on ? Math.max(3, m.w + 1) : Math.max(1.6, m.w * 0.8);
      return `<line x1="${m.x1}" y1="${m.y1}" x2="${m.x2}" y2="${m.y2}" stroke="${c}" stroke-width="${w}" stroke-linecap="round"${hot ? ' data-hot' : ''}/>`;
    }).join('');
    const joints = j.kind === 'plate' ? model.members.filter(inJob).map((m) => `<rect x="${m.x1 - 5}" y="${m.y1 - 5}" width="10" height="10" fill="#0070CE"/><rect x="${m.x2 - 5}" y="${m.y2 - 5}" width="10" height="10" fill="#0070CE"/>`).join('') : '';
    const showHref = `#/p/${pid}/model${hotMark ? '?sel=' + encodeURIComponent(hotMark) : ''}`;
    const nested = model.members.filter(inJob).length;
    return `<section class="mn-card mn-locator">
      <div class="mn-card__head"><h3 class="mn-h16">Parts of ${e(j.id)} in the model</h3><span class="mn-flex"></span><a class="mn-link mn-link--13" href="${showHref}">Show in model ${arrow('arrow-right-sm')}</a></div>
      <div class="mn-locator__vp">
        <svg viewBox="0 0 656 488" class="mn-locator__svg" overflow="visible"><path d="${model.floor || FLOOR}" fill="#E9ECEF" stroke="#D9D9D9"/>${lines}${joints}</svg>
        ${focus ? `<span class="mn-locator__label" data-loclabel>${e(focus.mark)} · ${e(String(focus.layout).toLowerCase())}</span>` : ''}
        ${!nested ? `<span class="mn-locator__empty mn-muted">No members of this job are drawn in the model view.</span>` : ''}
      </div>
    </section>`;
  }

  function mountNesting(body, pid, selId) {
    const root = UI.$('.mn-nest', body);
    if (!root) return;
    ensureCalcTimer();
    tickCalc();
    // position the locator label above the highlighted member
    const lab = UI.$('[data-loclabel]', root);
    const placeLabel = () => {
      const hot = UI.$('.mn-locator svg [data-hot]', root);
      if (!lab || !hot) return;
      const vp = lab.parentElement.getBoundingClientRect(); const r = hot.getBoundingClientRect();
      lab.style.left = (r.left + r.width / 2 - vp.left - lab.offsetWidth / 2) + 'px';
      lab.style.top = (r.top - vp.top - lab.offsetHeight - 2) + 'px';
    };
    requestAnimationFrame(placeLabel);
    window.addEventListener('resize', placeLabel);

    UI.on(root, 'change', '[data-filter]', (ev, el) => Router.setQuery({ [el.dataset.filter]: el.value || null }));
    UI.on(root, 'click', '[data-clear]', () => Router.setQuery({ phase: null, status: null, machine: null }));
    UI.on(root, 'click', '[data-machine]', (ev, el) => Router.setQuery({ machine: el.dataset.machine || null }));
    UI.on(root, 'click', '[data-expand]', (ev, el) => {
      ev.stopPropagation();
      const { query } = Router.parse();
      const set = new Set(String(query.open || '').split(',').filter(Boolean));
      set.has(el.dataset.expand) ? set.delete(el.dataset.expand) : set.add(el.dataset.expand);
      Router.setQuery({ open: [...set].join(',') || null });
    });
    UI.on(root, 'click', '[data-job]', (ev, el) => {
      if (ev.target.closest('[data-stop], [data-expand], a, button')) return;
      const id = el.dataset.job;
      if (id === selId) Router.go(`/p/${pid}/nesting/${id}`);
      else Router.setQuery({ job: id });
    });
    UI.on(root, 'keydown', '[data-job]', (ev, el) => { if (ev.key === 'Enter') Router.go(`/p/${pid}/nesting/${el.dataset.job}`); });
    UI.on(root, 'click', '[data-rec-apply]', (ev, el) => {
      const r = RECS.find((x) => x.id === el.dataset.recApply);
      Store.update((db) => {
        const j = (db.nestingJobs || []).find((x) => x.id === r.jobId);
        if (j) { r.apply(j); j.efficiency = r.to; (j.activity = j.activity || []).push({ at: new Date().toISOString(), who: 'You', text: 'Recommendation applied · ' + r.title.split(' · ').slice(1).join(' · ') }); }
        (db.mnRecsDone = db.mnRecsDone || []).push(pid + ':' + r.id);
      });
      UI.toast(`Recommendation applied to ${r.jobId} · ${Math.round(r.to * 100)}% efficiency`, 'success');
      Router.resolve();
    });
    UI.on(root, 'click', '[data-rec-dismiss]', (ev, el) => {
      Store.update((db) => { (db.mnRecsDone = db.mnRecsDone || []).push(pid + ':' + el.dataset.recDismiss); });
      Router.resolve();
    });
    // layout preview hover hint
    const hint = UI.$('[data-hint]', root);
    UI.on(root, 'mouseover', '[data-piece]', (ev, el) => {
      if (!hint) return;
      const mk = el.dataset.piece;
      hint.innerHTML = `<span><b>${e(mk)}</b> · ${e(el.dataset.prof)} · ${fmtN(+el.dataset.len)} mm · ${e(el.dataset.layout)}</span><span class="mn-flex"></span>
        <a class="mn-link mn-link--12" href="#/p/${pid}/bom?sel=${encodeURIComponent(mk)}">Show in BOM ${arrow('arrow-right-sm')}</a>`;
      UI.$$('.mn-piece.is-hover', root).forEach((x) => x.classList.remove('is-hover'));
      el.classList.add('is-hover');
    });
    return () => window.removeEventListener('resize', placeLabel);
  }

  /* ------------------------------------------------------------------ routes */
  Router.add('/p/:pid/model', modelRoute);
  Router.add('/p/:pid/nesting', nestingRoute);

  // Keep calculations running even if the user leaves the jobs list
  Store.subscribe(() => { if (!calcTimer && (Store.db.nestingJobs || []).some((j) => j.status === 'calculating')) ensureCalcTimer(); });

  window.ModelNesting = { assemblyFor, buildModel, phasesOf };
})();
