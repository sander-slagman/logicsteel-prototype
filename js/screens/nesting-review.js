/*
 * Screen module: nesting-review. Owned by one agent: only edit this file, css/screens/nesting-review.css,
 * data/nesting-review.js and assets/nesting-review/.
 *
 * Routes
 *   #/p/:pid/nesting/:jobId                    job detail; state follows job.status:
 *        review   → 15 draft result (bars) / 15c (plates), right "Review" panel (Approve / Edit / Decline)
 *        ?edit=1  → 16 edit (job settings panel, re-run with simulated progress)
 *        rejected → 18 declined (activity panel, Edit / Approve still possible)
 *        approved → 19 approved ("Machine & NC files" panel, send to machine), sent / closed alike
 *        ?part=P-4011 → 11 part drawer (any state)
 *        ?panel=activity → activity panel (any state)
 *   #/p/:pid/nesting/:jobId/preview/:layout    15a/15b bar preview (2D / 3D via ?view=3d), 15d plate preview
 *        layout = "bar-12" / "plate-3"; ?sel=P-4011 selects a part in the side list
 *
 * Layouts (bars with pieces, plates with part outlines) are generated deterministically from the job
 * (stockCount, efficiency, parts, phases, BOM parts linked to the job) when the seed has none. Seeded
 * layouts (job.layouts) are kept and completed. Nothing generated is persisted.
 */
(function () {
  'use strict';

  const KERF = 4;
  const PAGE = 9;
  const state = {
    keep: false, showAll: {}, without: {}, filters: {}, drafts: {}, rerunning: {}, zoom: 1,
    pvClosedAt: 0, partsAll: false, partsQuery: '', partsSel: {}, sugMore: false, lastProject: null,
  };

  /* ------------------------------------------------------------------ small helpers */
  const esc = UI.esc;
  const n = (v) => UI.fmt.num(Math.round(v));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const pct = (f) => Math.round(f * 100);
  function rng(seed) { let s = 0; for (const c of String(seed)) s = (s * 31 + c.charCodeAt(0)) >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32); }
  const svgI = (d, size = 18, extra = '') => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${d}</svg>`;
  const I = {
    close: (s) => svgI('<path d="M6 6l12 12M18 6L6 18"/>', s || 18),
    chevL: (s) => svgI('<path d="M15 6l-6 6 6 6"/>', s || 16),
    chevR: (s) => svgI('<path d="M9 6l6 6-6 6"/>', s || 16),
    chevD: (s) => svgI('<path d="M6 9l6 6 6-6"/>', s || 14),
    arrowR: (s) => svgI('<path d="M5 12h14M13 6l6 6-6 6"/>', s || 14),
    lock: (s) => svgI('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>', s || 14),
    unlock: (s) => svgI('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.5-2"/>', s || 14),
    file: (s) => svgI('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>', s || 16),
    search: (s) => svgI('<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>', s || 16),
    plus: (s) => svgI('<path d="M12 5v14M5 12h14"/>', s || 16),
    minus: (s) => svgI('<path d="M5 12h14"/>', s || 14),
    expand: (s) => svgI('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>', s || 14),
    rotate: (s) => svgI('<path d="M20 12a8 8 0 1 1-2.3-5.7"/><path d="M20 4v5h-5"/>', s || 14),
    move: (s) => svgI('<path d="M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3"/>', s || 14),
    checkFill: (s) => `<svg width="${s || 20}" height="${s || 20}" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="10" fill="#1f8a4c"/><path d="M5.8 10.2l2.8 2.8 5.6-5.8" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    warnFill: (s) => `<svg width="${s || 20}" height="${s || 20}" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="10" fill="#f59e0b"/><path d="M10 5.5v5.5M10 14.2v.3" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/></svg>`,
    checkO: (s) => `<svg width="${s || 24}" height="${s || 24}" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="none" stroke="#1f8a4c" stroke-width="1.8"/><path d="M7.5 12.3l3 3 6-6.3" fill="none" stroke="#1f8a4c" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    xO: (s) => `<svg width="${s || 24}" height="${s || 24}" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="none" stroke="#6b7280" stroke-width="1.8"/><path d="M8.5 8.5l7 7M15.5 8.5l-7 7" fill="none" stroke="#6b7280" stroke-width="1.8" stroke-linecap="round"/></svg>`,
    sendO: (s) => `<svg width="${s || 24}" height="${s || 24}" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="none" stroke="#1f8a4c" stroke-width="1.8"/><path d="M7.5 12h8M12.5 8.5l3.5 3.5-3.5 3.5" fill="none" stroke="#1f8a4c" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  };

  function fmtWhen(iso) {
    const d = new Date(iso);
    const hm = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    if (d.toDateString() === new Date().toDateString()) return 'today ' + hm;
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) + ', ' + hm;
  }
  const fmtLong = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const fmtTime = (iso) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const who = (w) => (w === 'You' ? 'you' : w);
  const Who = (w) => (w === 'You' ? 'You' : w);
  const nowIso = () => new Date().toISOString();
  function hrs(min) { const h = Math.floor(min / 60), m = Math.round(min % 60 / 5) * 5; return (h ? h + ' h ' : '') + (m ? m + ' min' : (h ? '' : '0 min')); }

  /** Re-render the current route keeping the scroll position */
  function rerender() { state.keep = true; Router.resolve(); }
  function go(path, keep) { state.keep = !!keep; Router.go(path); }
  function download(name, text) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    a.download = name; document.body.appendChild(a);
    try { a.click(); } catch (e) { /* downloads blocked (hosted preview) */ }
    if (window.top !== window) UI.toast(`Downloading ${name}… (blocked in some shared previews)`);
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  /* ------------------------------------------------------------------ project / phase / BOM lookups */
  function phaseInfo(pid, phId) {
    const p = Store.project(pid) || { phases: [] };
    const i = p.phases.findIndex((x) => x.id === phId);
    const ph = p.phases[i] || {};
    const no = ph.no || (i >= 0 ? i + 1 : +String(phId).replace(/\D/g, '') || 1);
    const name = ph.name || '';
    return { id: phId, no, name, label: /^Phase/.test(name) ? name : `Phase ${no}${name ? ' · ' + name : ''}`, due: ph.due, color: ph.color || '#5aa3e8' };
  }
  const jobPhases = (job) => ((job.phaseIds && job.phaseIds.length) ? job.phaseIds : ['ph1']).map((id) => phaseInfo(job.projectId, id));
  function pulledPhase(job) { const ph = jobPhases(job); return ph.length > 1 ? ph[ph.length - 1] : null; }
  function nextPhase(job) {
    const p = Store.project(job.projectId);
    if (!p) return null;
    const idx = Math.max(...(job.phaseIds || []).map((id) => p.phases.findIndex((x) => x.id === id)));
    const nx = p.phases[idx + 1];
    return nx ? phaseInfo(job.projectId, nx.id) : null;
  }
  function phaseByNo(job, no) {
    const p = Store.project(job.projectId) || { phases: [] };
    const ph = p.phases.find((x, i) => (x.no || i + 1) === no);
    return ph ? phaseInfo(job.projectId, ph.id) : { no, label: 'Phase ' + no, color: '#5aa3e8' };
  }
  function bomRefs(job) {
    const out = [];
    ((Store.db.bom || {})[job.projectId] || []).forEach((a) => (a.parts || []).forEach((p) => {
      if (p.nest && p.nest.jobId === job.id) out.push({ part: p, assembly: a });
    }));
    return out;
  }
  const PROFILE_RE = /\b(IPE|HEA|HEB|HEM|UNP|UPE|RHS|SHS|CHS)\s?[\d×x.]+/g;
  function jobProfiles(job) {
    const set = [];
    (job.material || '').replace(PROFILE_RE, (m) => { if (!set.includes(m)) set.push(m); return m; });
    if (!set.length) ((Store.db.bom || {})[job.projectId] || []).forEach((a) => {
      if (a.nestJob === job.id && !/^PL/.test(a.profile) && !set.includes(a.profile)) set.push(a.profile);
    });
    return set.length ? set : ['IPE 450'];
  }
  const grade = (job) => { const m = (job.material || '').match(/S\d{3}\w*/); return m ? m[0] : 'S355J2'; };
  const KGM = { 'IPE 450': 77.6, 'HEA 400': 125, 'UNP 160': 18.8, 'RHS 120×80×5': 14.8, 'HEA 200': 42.3, 'IPE 360': 57.1, 'HEA 300': 88.3 };
  function profileDims(profile) {
    const num = +((profile.match(/\d+/) || [300])[0]);
    const known = { 'IPE 450': [450, 190], 'HEA 400': [390, 300], 'HEA 200': [190, 200], 'UNP 160': [160, 65], 'RHS 120×80×5': [120, 80] }[profile];
    const type = /^RHS|^SHS/.test(profile) ? 'RHS' : /^UNP|^UPE/.test(profile) ? 'U' : /^CHS/.test(profile) ? 'O' : 'I';
    return { h: known ? known[0] : num, b: known ? known[1] : Math.round(num * 0.5), type };
  }
  function machineLabel(m) { return m ? `${m.name} · ${(m.type || '').toLowerCase()}` : 'No machine'; }
  const machineShort = (m) => (m ? m.name.split(' ').pop() : '—');

  /* ------------------------------------------------------------------ deterministic layouts */
  const cache = {};
  function stats(job) {
    const pulledParts = pulledPhase(job) ? Math.round(job.parts * 0.18) : 0;
    return {
      pulledParts,
      without: {
        eff: clamp(job.efficiency - 0.07, 0.4, 1),
        count: Math.max(1, job.stockCount - Math.ceil(job.stockCount * 0.06)),
        parts: job.parts - pulledParts,
      },
      savesStock: Math.max(1, Math.ceil(job.stockCount * 0.15)),
      savesKg: job.weightKg * 0.23,
    };
  }
  /** mode: 'normal' | 'without' (recommendation toggle) | 'rerun' (declined → re-run result) */
  function layoutsFor(job, mode = 'normal') {
    let eff = job.efficiency, count = job.stockCount, without = false;
    if (mode === 'without') { const s = stats(job).without; eff = s.eff; count = s.count; without = true; }
    if (mode === 'rerun' && job.rerun) { eff = job.rerun.efficiency; count = job.rerun.count; without = true; }
    const key = [job.id, job.kind, job.run || 1, count, eff, without ? 1 : 0, (job.phaseIds || []).join()].join('|');
    if (!cache[key]) cache[key] = job.kind === 'plate' ? genPlates(job, count, eff, without) : genBars(job, count, eff, without);
    return cache[key];
  }
  function displayMode(job) {
    if (job.status === 'rejected' && job.rerun) return 'rerun';
    if (job.status === 'review' && state.without[job.id] && pulledPhase(job)) return 'without';
    return 'normal';
  }
  function phaseOfMark(job, mark, fallback) {
    const f = Data.findPart(job.projectId, mark);
    return f ? phaseInfo(job.projectId, f.assembly.phaseId).no : fallback.no;
  }

  function genBars(job, count, eff, without) {
    const r = rng(job.id + '|bars|' + (job.run || 1) + '|' + (without ? 'w' : ''));
    const phs = jobPhases(job), main = phs[0], pull = without ? null : pulledPhase(job);
    const profiles = jobProfiles(job);
    const seeded = without ? [] : (job.layouts || []);
    const refs = bomRefs(job).filter((x) => x.part.nest.kind !== 'plate');
    const used = new Set();
    seeded.forEach((l) => (l.pieces || []).forEach((p) => used.add(p.mark)));
    let k = 0;
    const pool = (Array.isArray(job.partMarks) ? job.partMarks : []).filter((m) => typeof m === 'string');
    const mark = (ph) => (ph === main && pool.length ? pool.shift() : `P-${ph.no}${String(101 + (k++)).padStart(3, '0')}`);
    const bars = [];
    for (let i = 0; i < count; i++) {
      const id = 'Bar ' + (i + 1);
      const s = seeded.find((l) => l.id === id);
      const profile = s ? s.profile : profiles[Math.min(profiles.length - 1, Math.floor(i * profiles.length / count))];
      const stockMm = s ? s.stockMm : (r() < 0.62 ? 15000 : 12000);
      // most bars end in a little scrap, some leave a reusable remnant (more of those when the job efficiency is low)
      const remBar = r() < clamp(0.2 + (0.9 - eff) * 1.6, 0.12, 0.6);
      const target = s && s.fill ? s.fill : (remBar ? 0.78 + r() * 0.12 : 0.965 + r() * 0.03);
      let pieces = [];
      if (s && s.pieces) {
        pieces = s.pieces.map((p) => ({ mark: p.mark, lengthMm: p.lengthMm, phase: phaseOfMark(job, p.mark, main) }));
      } else {
        refs.filter((x) => !used.has(x.part.mark) && (x.part.nest.slot || '').toLowerCase() === id.toLowerCase()).forEach((x) => {
          pieces.push({ mark: x.part.mark, lengthMm: x.part.lengthMm, phase: phaseInfo(job.projectId, x.assembly.phaseId).no });
          used.add(x.part.mark);
        });
        let sum = pieces.reduce((a, p) => a + p.lengthMm + KERF, 0);
        const goal = stockMm * target;
        while (pieces.length < 4) {
          const rem = goal - sum;
          if (rem < 400) break;
          let len = pieces.length === 0 ? stockMm * (0.38 + r() * 0.45) : Math.min(rem, 1400 + r() * 5400);
          if (rem - len < 1400 && rem - len > 0) len = rem;
          if (pieces.length === 3) len = rem;
          len = Math.round(len / 10) * 10;
          if (sum + len + KERF > stockMm) len = Math.floor((stockMm - sum - KERF) / 10) * 10;
          if (len < 300) break;
          const ph = pull && r() < 0.3 ? pull : main;
          pieces.push({ mark: mark(ph), lengthMm: len, phase: ph.no, pulled: ph === pull });
          sum += len + KERF;
        }
      }
      let pos = 0;
      pieces.forEach((p) => { p.x = pos; pos += p.lengthMm + KERF; });
      const partsLen = pieces.reduce((a, p) => a + p.lengthMm, 0);
      const rest = Math.max(0, stockMm - pos);
      bars.push({ kind: 'bar', id, idx: i, slug: 'bar-' + (i + 1), profile, stockMm, pieces, restStart: pos, restMm: rest, remnant: rest >= 1000, fill: partsLen / stockMm });
    }
    return bars;
  }

  function genPlates(job, count, eff, without) {
    const r = rng(job.id + '|plates|' + (job.run || 1) + '|' + (without ? 'w' : ''));
    const phs = jobPhases(job), main = phs[0], pull = without ? null : pulledPhase(job);
    const refs = bomRefs(job).filter((x) => x.part.nest.kind === 'plate');
    const th = [];
    refs.forEach((x) => { const m = (x.part.profile || '').match(/PL\s?(\d+)/); if (m && !th.includes(+m[1])) th.push(+m[1]); });
    [25, 20, 12, 10].forEach((t) => { if (th.length < 4 && !th.includes(t)) th.push(t); });
    th.sort((a, b) => b - a);
    const groups = Math.min(th.length, count);
    const W = 6000, H = 2000, GAP = 12;
    let k = 0;
    const pool = (Array.isArray(job.partMarks) ? job.partMarks : []).filter((m) => typeof m === 'string');
    const mark = (ph) => (ph === main && pool.length ? pool.shift() : `P-${ph.no}${String(101 + (k++)).padStart(3, '0')}`);
    const skip = clamp((0.92 - eff) * 0.45, 0.01, 0.35);
    const plates = [];
    for (let i = 0; i < count; i++) {
      const id = 'Plate ' + (i + 1);
      const t = th[Math.min(groups - 1, Math.floor(i * groups / count))];
      const remW = r() < 0.55 ? 600 : 0;
      const usable = W - remW;
      const refPieces = [];
      refs.filter((x) => (x.part.nest.slot || '').toLowerCase() === id.toLowerCase()).forEach((x) => {
        const wMatch = (x.part.profile || '').match(/×(\d+)/);
        const h = wMatch ? +wMatch[1] : 300;
        for (let q = 0; q < (x.part.qty || 1); q++) refPieces.push({ mark: x.part.mark, w: x.part.lengthMm, h, phase: phaseInfo(job.projectId, x.assembly.phaseId).no, ref: true });
      });
      const pieces = [];
      let y = 0;
      while (y < H - 120) {
        let sh = [260, 340, 420, 520, 680, 860][Math.floor(r() * 6)];
        if (y === 0 && refPieces.length) sh = Math.max(sh, ...refPieces.map((p) => p.h));
        if (y + sh > H) sh = H - y;
        if (sh < 120) break;
        let x = 0, prev = null;
        while (x < usable - 120) {
          let p = null;
          if (refPieces.length && refPieces[0].h <= sh && x + refPieces[0].w <= usable) p = Object.assign({}, refPieces.shift());
          if (!p) {
            if (prev && r() < 0.45 && x + prev.w <= usable) p = { mark: prev.mark, w: prev.w, h: prev.h, phase: prev.phase, pulled: prev.pulled };
            else {
              let w = Math.round((180 + r() * 1300) / 10) * 10;
              if (x + w > usable) w = usable - x;
              if (w < 120) break;
              const h = Math.round(sh * (r() < 0.35 ? 0.55 + r() * 0.4 : 1) / 10) * 10;
              const ph = pull && r() < 0.25 ? pull : main;
              p = { mark: mark(ph), w, h, phase: ph.no, pulled: ph === pull };
            }
            if (r() < skip) { x += p.w + GAP; prev = null; continue; }
          }
          p.x = x; p.y = y;
          pieces.push(p); prev = p; x += p.w + GAP;
        }
        y += sh + GAP;
      }
      const area = pieces.reduce((a, p) => a + p.w * p.h, 0);
      plates.push({ kind: 'plate', id, idx: i, slug: 'plate-' + (i + 1), thickness: t, profile: 'PL ' + t, w: W, h: H, remnantW: remW, pieces, fill: area / (W * H) });
    }
    return plates;
  }

  /** Unique parts on a layout: [{mark, count, piece}] */
  function uniqueParts(l) {
    const map = new Map();
    l.pieces.forEach((p) => { const e = map.get(p.mark); if (e) e.count++; else map.set(p.mark, { mark: p.mark, count: 1, piece: p }); });
    return Array.from(map.values());
  }
  function findPiece(lays, mark) {
    for (const l of lays) { const p = l.pieces.find((x) => x.mark === mark); if (p) return { layout: l, piece: p }; }
    return null;
  }
  function holesFor(mark, piece, ops) {
    const m = (ops || '').match(/(\d+)\s*×\s*Ø(\d+)/i);
    if (m) return { n: +m[1], d: +m[2] };
    const r = rng(mark);
    if (piece && piece.w) return { n: [4, 4, 8, 8, 2][Math.floor(r() * 5)], d: 22 };
    return { n: [0, 4, 8, 12, 24, 4][Math.floor(r() * 6)], d: 22 };
  }

  /** Everything the part drawer and side lists show about a part */
  function partInfo(job, mark, piece, layout) {
    const f = Data.findPart(job.projectId, mark);
    const r = rng(mark + 'info');
    const isPlate = layout && layout.kind === 'plate';
    if (f) {
      const p = f.part, a = f.assembly;
      const hole = holesFor(mark, piece, p.ops);
      return {
        mark, name: p.name, desc: /main member/i.test(p.description || '') ? `Main member of ${a.mark} ${a.name.split(',')[0]}` : `${p.name} of ${a.mark} ${a.name.split(',')[0]}`,
        profile: p.profile, material: p.material, lengthMm: p.lengthMm, widthMm: piece && piece.h, qty: p.qty, weightKg: p.weightKg,
        asm: a.mark, asmName: a.name, asmParts: (a.parts || []).length, phase: phaseInfo(job.projectId, a.phaseId), holes: hole, isPlate,
      };
    }
    const names = isPlate ? ['End plate', 'Stiffener', 'Gusset', 'Base plate', 'Fin plate', 'Cleat'] : ['Rafter', 'Beam', 'Column', 'Purlin', 'Brace', 'Edge beam'];
    const name = names[Math.floor(r() * names.length)];
    const asm = 'B-' + mark.replace(/\D/g, '').slice(0, 3);
    const phase = piece ? phaseByNo(job, piece.phase) : jobPhases(job)[0];
    const profile = isPlate ? `PL ${layout.thickness}` : (layout ? layout.profile : 'IPE 450');
    const len = piece ? (piece.lengthMm || piece.w) : 1000;
    const weightKg = isPlate ? layout.thickness * 7.85 * piece.w * piece.h / 1e6 : (KGM[profile] || 60) * len / 1000;
    return {
      mark, name, desc: `${name} of ${asm}`, profile, material: grade(job), lengthMm: len, widthMm: piece && piece.h, qty: 1, weightKg,
      asm, asmName: name, asmParts: 1 + Math.floor(r() * 9), phase, holes: holesFor(mark, piece), isPlate,
    };
  }

  /* ------------------------------------------------------------------ store mutations */
  function syncBom(db, job, status) {
    const st = status === 'sent' ? 'approved' : status; // BOM chips know approved | review | rejected | closed
    ((db.bom || {})[job.projectId] || []).forEach((a) => {
      (a.parts || []).forEach((p) => { if (p.nest && p.nest.jobId === job.id) p.nest.status = st; });
      if (a.nestJob === job.id) a.nestStatus = st;
    });
  }
  function relinkBom(db, j) {
    if (!j.unlinked) return;
    const list = (db.bom || {})[j.projectId] || [];
    j.unlinked.parts.forEach((u) => list.forEach((a) => (a.parts || []).forEach((p) => { if (p.mark === u.mark && !p.nest) p.nest = u.nest; })));
    j.unlinked.assemblies.forEach((u) => { const a = list.find((x) => x.mark === u.mark); if (a && !a.nestJob) { a.nestJob = j.id; a.nestStatus = u.nestStatus; } });
    delete j.unlinked;
  }
  function unlinkBom(db, j) {
    const list = (db.bom || {})[j.projectId] || [];
    const un = { parts: [], assemblies: [] };
    list.forEach((a) => {
      (a.parts || []).forEach((p) => { if (p.nest && p.nest.jobId === j.id) { un.parts.push({ mark: p.mark, nest: p.nest }); p.nest = null; } });
      if (a.nestJob === j.id) { un.assemblies.push({ mark: a.mark, nestStatus: a.nestStatus }); a.nestJob = null; a.nestStatus = null; }
    });
    j.unlinked = un;
  }
  function mutateJob(id, fn) {
    Store.update((db) => {
      const j = (db.nestingJobs || []).find((x) => x.id === id);
      if (j) { j.activity = j.activity || []; fn(j, db); }
    });
  }

  function approve(job, btn) {
    if (btn) { btn.disabled = true; btn.innerHTML = '<span class="nr-btn-spin"></span><span>Approving…</span>'; }
    UI.simulate(650).then(() => {
      mutateJob(job.id, (j, db) => {
        if (j.status === 'rejected' && j.rerun) {
          const ph = pulledPhase(j);
          j.efficiency = j.rerun.efficiency; j.stockCount = j.rerun.count; j.parts = j.rerun.parts; j.nested = j.rerun.parts;
          j.weightKg = Math.round(j.weightKg * 0.82);
          if (ph) j.phaseIds = [j.phaseIds[0]];
          j.run = (j.run || 1) + 1;
        }
        delete j.rerun;
        relinkBom(db, j);
        j.status = 'approved'; j.approvedAt = nowIso();
        j.activity.push({ at: nowIso(), who: 'You', text: 'Approved · stock reserved' });
        syncBom(db, j, 'approved');
      });
      UI.toast(`${job.id} approved · stock reserved, NC files ready`, 'success');
      go(`/p/${job.projectId}/nesting/${job.id}`);
    });
  }

  function sendToMachine(job) {
    const m = Data.machine(job.machineId);
    const btns = UI.$$('[data-act="send"]');
    btns.forEach((b) => { b.disabled = true; });
    UI.simulate(1800, (p) => btns.forEach((b) => { b.innerHTML = `<span class="nr-btn-spin"></span><span>Sending… ${Math.round(p * 100)}%</span>`; })).then(() => {
      mutateJob(job.id, (j, db) => {
        j.status = 'sent'; j.sentAt = nowIso();
        j.activity.push({ at: nowIso(), who: 'You', text: `Sent to machine · ${m ? m.name : ''}` });
        syncBom(db, j, 'sent');
      });
      UI.toast(`${job.id} sent to ${m ? m.name : 'machine'} · ${job.parts} NC files transferred`, 'success');
      if (location.hash.includes('/nesting/' + job.id)) rerender();
    });
  }

  function confirmSend(job) {
    const m = Data.machine(job.machineId);
    const md = UI.modal({
      title: `Send ${job.id} to ${machineShort(m)}?`, width: 520,
      body: `<p class="nr-confirm">${job.parts} NC files go to the import folder of <b>${esc(m ? m.name : 'the machine')}</b> and the job is queued after the running job. Once sent, the nesting can no longer be re-run.</p>`,
      actions: [{ label: 'Cancel' }, { label: 'Send to machine', kind: 'primary', onClick: (close) => { close(); sendToMachine(job); } }],
    });
    md.el.classList.add('nr-scrim-decline');
    const b = md.el.querySelector('.modal__foot .btn--primary'); if (b) b.focus();
  }

  function ncBundle(job, lays) {
    const lines = [];
    const seen = new Set();
    lays.forEach((l) => l.pieces.forEach((p) => {
      if (seen.has(p.mark)) return; seen.add(p.mark);
      lines.push('ST', `** LogicSteel prototype · ${job.id} · ${l.id}`, `  ${p.mark}`, `  ${l.profile}`, `  ${grade(job)}`,
        `  ${(p.lengthMm || p.w).toFixed(2)}`, l.kind === 'plate' ? `  ${p.h.toFixed(2)}` : '  1', 'EN', '');
    }));
    return lines.join('\n');
  }
  function exportNc(job, lays) {
    UI.toast(`Exporting NC files for ${job.id}…`);
    UI.simulate(900).then(() => { download(`${job.id}_NC_DSTV.nc1.txt`, ncBundle(job, lays)); UI.toast('NC files exported', 'success'); });
  }

  /* ------------------------------------------------------------------ decline dialog (17) */
  const DECLINE_LABEL = { rerun: 'Decline and re-run', edit: 'Decline and edit', discard: 'Decline and discard' };
  function openDecline(job) {
    const ph = pulledPhase(job);
    const s = stats(job);
    const unit = job.kind === 'plate' ? 'plates' : 'bars';
    const opts = [];
    if (ph) opts.push({ v: 'rerun', t: `Re-run without the recommended Phase ${ph.no} parts`, s: `Expected ${pct(s.without.eff)}% · ${s.without.count} ${unit} · Phase ${jobPhases(job)[0].no} parts only` });
    opts.push({ v: 'edit', t: 'Edit the job manually' });
    opts.push({ v: 'discard', t: 'Discard the job (parts return to the BOM unnested)' });
    const reasons = [];
    if (ph) reasons.push(`Phase priority – don’t pull Phase ${ph.no} forward`);
    reasons.push('Efficiency too low', 'Stock not available', 'Wrong machine or stock lengths', 'Other');
    const body = `<div class="nr-decline">
      <div class="nr-decline__q">What should happen with ${esc(job.id)}?</div>
      ${opts.map((o, i) => `<label class="nr-rcard ${i === 0 ? 'is-checked' : ''}"><input type="radio" name="nr-dec" value="${o.v}" ${i === 0 ? 'checked' : ''}>
        <span class="nr-rcard__dot"></span><span class="nr-rcard__text"><b>${esc(o.t)}</b>${o.s ? `<small>${esc(o.s)}</small>` : ''}</span></label>`).join('')}
      <label class="nr-decline__label" for="nr-dec-reason">Reason (optional)</label>
      <div class="nr-selectwrap"><select class="select" id="nr-dec-reason">${reasons.map((r) => `<option>${esc(r)}</option>`).join('')}<option value="">No reason</option></select>${I.chevD(16)}</div>
      <input class="input nr-decline__other hidden" id="nr-dec-other" placeholder="Describe the reason">
    </div>`;
    const m = UI.modal({
      title: `Decline ${job.id}?`, body, width: 580,
      actions: [{ label: 'Cancel' }, { label: DECLINE_LABEL[opts[0].v], kind: 'primary', onClick: (close, el) => {
        const option = el.querySelector('input[name="nr-dec"]:checked').value;
        let reason = el.querySelector('#nr-dec-reason').value;
        if (reason === 'Other') reason = el.querySelector('#nr-dec-other').value.trim() || 'Other';
        close();
        doDecline(job, option, reason);
      } }],
    });
    m.el.classList.add('nr-scrim-decline');
    const d0 = m.el.querySelector('input[name="nr-dec"]:checked'); if (d0) d0.focus();
    m.el.addEventListener('change', (e) => {
      if (e.target.name === 'nr-dec') {
        UI.$$('.nr-rcard', m.el).forEach((c) => c.classList.toggle('is-checked', c.contains(e.target)));
        const b = m.el.querySelector('.modal__foot .btn--primary'); if (b) b.textContent = DECLINE_LABEL[e.target.value];
      }
      if (e.target.id === 'nr-dec-reason') m.el.querySelector('#nr-dec-other').classList.toggle('hidden', e.target.value !== 'Other');
    });
  }

  /* ------------------------------------------------------------------ re-run a finished nesting (approved / review / declined) */
  const GOAL_EFF = { material: 0.04, time: -0.05, uptime: -0.02 };
  const canRerun = (job) => ['approved', 'review', 'rejected'].includes(job.status);
  function openRerunJob(job) {
    const goal = job.goal || 'material';
    const ms = (Store.db.machines || []).filter((m) => m.kind === job.kind);
    const approval = job.status === 'approved' ? (lastActivity(job, /^Approved/) || {}) : null;
    const body = `<div class="nr-decline nr-rerunjob">
      ${approval ? `<div class="nr-rerunjob__warn" role="note">${I.warnFill(18)}<span><b>Re-running withdraws the approval${approval.who ? ' by ' + esc(who(approval.who)) : ''}.</b>
        The reserved stock is released and nothing can be sent to the machine until the new run is approved. Until then you can restore run ${job.run || 1} with its approval from the review screen.</span></div>` : ''}
      <div class="nr-decline__q">Optimize the new run for</div>
      ${Object.keys(GOAL_LABEL).map((k) => `<label class="nr-rcard ${k === goal ? 'is-checked' : ''}"><input type="radio" name="nr-goal" value="${k}" ${k === goal ? 'checked' : ''}>
        <span class="nr-rcard__dot"></span><span class="nr-rcard__text"><b>${esc(GOAL_LABEL[k])}${k === goal ? ' <small>· used for this run</small>' : ''}</b><small>${esc(GOAL_HINT[k])}</small></span></label>`).join('')}
      <label class="nr-decline__label" for="nr-rr-machine">Machine</label>
      <div class="nr-selectwrap"><select class="select" id="nr-rr-machine">${ms.map((m) => `<option value="${m.id}" ${m.id === job.machineId ? 'selected' : ''}>${esc(machineLabel(m))}</option>`).join('')}</select>${I.chevD(16)}</div>
      <label class="nr-decline__label" for="nr-rr-reason">Reason (optional)</label>
      <input class="input" id="nr-rr-reason" placeholder="e.g. new stock arrived, machine V808 is down">
    </div>`;
    const m = UI.modal({
      title: `Re-run ${job.id}?`, body, width: 580,
      actions: [{ label: 'Cancel' }, { label: 'Re-run nesting', kind: 'primary', onClick: (close, el) => {
        const g = el.querySelector('input[name="nr-goal"]:checked').value;
        const machineId = el.querySelector('#nr-rr-machine').value;
        const reason = el.querySelector('#nr-rr-reason').value.trim();
        close();
        doRerunJob(job, g, machineId, reason);
      } }],
    });
    m.el.classList.add('nr-scrim-decline');
    const g0 = m.el.querySelector('input[name="nr-goal"]:checked'); if (g0) g0.focus();
    m.el.addEventListener('change', (e) => {
      if (e.target.name === 'nr-goal') UI.$$('.nr-rcard', m.el).forEach((c) => c.classList.toggle('is-checked', c.contains(e.target)));
    });
  }
  function doRerunJob(job, goal, machineId, reason) {
    const wasApproved = job.status === 'approved';
    mutateJob(job.id, (j) => {
      const prevGoal = j.goal || 'material';
      const run = j.run || 1;
      j.previous = { run, status: j.status, efficiency: j.efficiency, stockCount: j.stockCount, goal: prevGoal, machineId: j.machineId, estHours: j.estHours,
        approval: wasApproved ? (lastActivity(j, /^Approved/) || null) : null };
      const r = rng(j.id + '|rerun|' + (run + 1));
      const eff = clamp(j.efficiency - GOAL_EFF[prevGoal] + GOAL_EFF[goal] + (r() - 0.35) * 0.04 + (machineId !== j.machineId ? 0.01 : 0), 0.6, 0.97);
      j.efficiency = Math.round(eff * 100) / 100;
      j.stockCount = Math.max(1, Math.round(j.stockCount * j.previous.efficiency / j.efficiency));
      if (j.estHours != null) j.estHours = Math.round(j.estHours * ({ material: 1.12, time: 0.78, uptime: 0.95 }[goal] / ({ material: 1.12, time: 0.78, uptime: 0.95 }[prevGoal])) * 100) / 100;
      j.goal = goal; j.machineId = machineId; j.run = run + 1;
      j.status = 'calculating'; delete j.calcStartedAt; delete j.sentAt;
      if (j.settings) j.settings.goal = goal;
      j.activity.push({ at: nowIso(), who: 'You', text: `Re-run requested${wasApproved ? ' · approval withdrawn' : ''} · optimized for ${GOAL_LABEL[goal].toLowerCase()}${machineId !== j.previous.machineId ? ' · moved to ' + ((Data.machine(machineId) || {}).name || machineId) : ''}${reason ? ' · ' + reason : ''}` });
    });
    UI.toast(`${job.id} is being nested again (run ${(job.run || 1) + 1})`);
    rerender();
  }
  function restorePrevious(job) {
    const p = job.previous;
    if (!p) return;
    mutateJob(job.id, (j) => {
      Object.assign(j, { efficiency: p.efficiency, stockCount: p.stockCount, goal: p.goal, machineId: p.machineId, run: p.run, status: p.status });
      if (p.estHours != null) j.estHours = p.estHours;
      if (j.settings) j.settings.goal = p.goal;
      delete j.previous;
      j.activity.push({ at: nowIso(), who: 'You', text: `Run ${p.run} restored${p.status === 'approved' ? ' · approval restored' : ''}` });
    });
    UI.toast(`Run ${p.run} restored`, 'success');
    rerender();
  }
  /** Shown on the review screen after a re-run: new vs previous run, with "Restore run N" */
  function rerunCompareCard(job) {
    const p = job.previous;
    if (!p || job.status !== 'review') return '';
    const unit = job.kind === 'plate' ? 'plates' : 'bars';
    const hrs = (h) => h == null ? '' : (h < 1 ? Math.round(h * 60) + ' min' : h.toFixed(1).replace('.0', '') + ' h');
    // better = green, worse = red; never colour alone: the arrow and both values are always shown
    const cmp = (label, a, b, better) => `<div class="nr-rrcmp__m"><span>${esc(label)}</span><b>${esc(a)} <i aria-hidden="true">→</i> <em class="${better == null ? '' : better ? 'is-better' : 'is-worse'}">${esc(b)}</em></b></div>`;
    const ms = [cmp('Efficiency', pct(p.efficiency) + '%', pct(job.efficiency) + '%', pct(job.efficiency) === pct(p.efficiency) ? null : job.efficiency > p.efficiency),
      cmp('Stock', `${p.stockCount} ${unit}`, `${job.stockCount} ${unit}`, job.stockCount === p.stockCount ? null : job.stockCount < p.stockCount)];
    if (p.estHours != null && job.estHours != null) ms.push(cmp('Machine time', hrs(p.estHours), hrs(job.estHours), p.estHours === job.estHours ? null : job.estHours < p.estHours));
    if (p.machineId !== job.machineId) ms.push(cmp('Machine', machineShort(Data.machine(p.machineId)), machineShort(Data.machine(job.machineId)), null));
    return `<section class="nr-card nr-rrcmp" aria-label="Comparison with the previous run">${I.rotate(20)}
      <div class="nr-rrcmp__text"><b>Run ${job.run} · optimized for ${esc(GOAL_LABEL[job.goal || 'material'].toLowerCase())}</b>
        <span>Compared with run ${p.run} · ${esc(GOAL_LABEL[p.goal].toLowerCase())}${p.approval ? ` · was approved by ${esc(who(p.approval.who))}` : ''}</span></div>
      <div class="nr-rrcmp__ms">${ms.join('')}</div>
      <button type="button" class="btn btn--secondary" data-act="restore-run" title="Go back to run ${p.run}${p.status === 'approved' ? ', including its approval' : ''}">Restore run ${p.run}${p.status === 'approved' ? ' (approved)' : ''}</button>
    </section>`;
  }

  function doDecline(job, option, reason) {
    const ph = pulledPhase(job);
    mutateJob(job.id, (j, db) => {
      j.status = 'rejected';
      j.decline = { option, reason, at: nowIso(), who: 'You', phaseNo: ph ? ph.no : null };
      delete j.rerun;
      j.activity.push({ at: nowIso(), who: 'You', text: 'Declined' + (reason ? ' · ' + reason : '') });
      syncBom(db, j, 'rejected');
      if (option === 'discard') {
        unlinkBom(db, j);
        j.activity.push({ at: nowIso(), who: 'System', text: 'Job discarded · parts returned to the BOM unnested' });
      }
    });
    UI.toast(`${job.id} declined`);
    const base = `/p/${job.projectId}/nesting/${job.id}`;
    if (option === 'edit') return go(base + '?edit=1');
    go(base, true);
  }

  function startRerun(job) {
    const s = stats(job);
    const ph = pulledPhase(job);
    state.rerunning[job.id] = 0;
    UI.simulate(2400, (p) => {
      state.rerunning[job.id] = p;
      const bar = UI.$(`[data-rerun-bar="${job.id}"]`), lbl = UI.$(`[data-rerun-pct="${job.id}"]`);
      if (bar) bar.style.width = Math.round(p * 100) + '%';
      if (lbl) lbl.textContent = Math.round(p * 100) + '%';
      const host = UI.$(`[data-rerun-loader="${job.id}"]`);
      if (host) {
        if (!host._loader) host._loader = UI.loader(host, host.dataset.kind, { label: 'Re-running', sway: 4, caption: UI.loaderCaption(job) });
        host._loader.setProgress(p * 100);
      }
    }).then(() => {
      delete state.rerunning[job.id];
      mutateJob(job.id, (j) => {
        j.rerun = { efficiency: s.without.eff, count: s.without.count, parts: s.without.parts, pulledParts: s.pulledParts, phaseNo: ph ? ph.no : null, at: nowIso() };
        j.activity.push({ at: nowIso(), who: 'System', text: `Re-run calculated without Phase ${ph ? ph.no : ''} · ${pct(s.without.eff)}% · ${s.without.count} ${job.kind === 'plate' ? 'plates' : 'bars'} · ${s.without.parts} parts` });
      });
      if (location.hash.includes('/nesting/' + job.id)) rerender();
    });
  }

  /* ------------------------------------------------------------------ shared building blocks */
  function pill(status, labelOverride) {
    const map = { review: ['Ready for review', 'info'], approved: ['Approved', 'success'], rejected: ['Declined', 'danger'], sent: ['Sent to machine', 'success'], closed: ['Closed', 'neutral'], calculating: ['Calculating', 'info'], editing: ['Draft · editing', 'neutral'] };
    const [own, tone] = map[status] || [status, 'neutral'];
    // same label as the jobs list / BOM chips (Data.JOB_STATUS); tones stay as in the Figma job frames
    const label = (window.Data && Data.JOB_STATUS && Data.JOB_STATUS[status] && Data.JOB_STATUS[status].label) || own;
    return `<span class="nr-pill nr-pill--${tone}"><i></i>${esc(labelOverride || label)}</span>`;
  }
  function ring(f, target) {
    const p = pct(f), c = 2 * Math.PI * 35;
    const color = p >= target ? '#1f8a4c' : p >= 70 ? '#f59e0b' : '#e0526a';
    return `<div class="nr-ring"><svg viewBox="0 0 76 76" width="76" height="76" aria-hidden="true">
      <circle cx="38" cy="38" r="35" fill="none" stroke="#eeeeee" stroke-width="4"/>
      <circle cx="38" cy="38" r="35" fill="none" stroke="${color}" stroke-width="4" stroke-linecap="round" stroke-dasharray="${(c * p / 100).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 38 38)"/></svg>
      <div class="nr-ring__lbl"><b>${p}%</b><span>efficiency</span></div></div>`;
  }
  const target = (job) => (job.kind === 'plate' ? 80 : 85);
  const unitOf = (job, cnt) => (job.kind === 'plate' ? (cnt === 1 ? 'plate' : 'plates') : (cnt === 1 ? 'bar' : 'bars'));
  const GOAL_LABEL = { material: 'Material efficiency', time: 'Production time', uptime: 'Machine uptime' };
  const GOAL_HINT = { material: 'Fewest bars and plates; more sorting after cutting.', time: 'Shortest run; cuts in assembly order, uses a bit more material.', uptime: 'Keeps machines busy; batches by profile to cut changeovers.' };
  const dotsBtn = () => '<button type="button" class="btn btn--secondary nr-dots" data-act="more" title="More actions" aria-label="More actions" aria-haspopup="menu">⋯</button>';
  function fact(label, value, cls) { return `<div class="nr-fact"><span>${esc(label)}</span><b class="${cls || ''}">${esc(value)}</b></div>`; }
  function phaseSummary(job) { const ph = jobPhases(job); return ph.length === 1 ? `Phase ${ph[0].no}` : `Phase ${ph.map((x) => x.no).join(', ')}`; }
  function partsFact(job, parts) {
    const s = stats(job), ph = pulledPhase(job), main = jobPhases(job)[0];
    if (ph && parts === job.parts) return `${parts} · ${parts - s.pulledParts} Ph ${main.no} + ${s.pulledParts} Ph ${ph.no}`;
    const un = job.parts - job.nested;
    return `${parts}${un > 0 && parts === job.parts ? ` · ${un} unnested` : ''}`;
  }
  function stockFact(job, lays) {
    if (job.kind === 'plate') return `${lays.length} plates · 2,000 × 6,000`;
    const rem = lays.filter((l) => l.stockMm < 12000).length;
    return `${lays.length} bars${rem ? ` + ${rem} remnants` : ''}`;
  }

  function titleRow(ctx, job, pillHtml) {
    const m = Data.machine(job.machineId);
    const meta = [phaseSummary(job), job.kind === 'plate' ? 'Plates · ' + grade(job) : job.material, machineLabel(m)].join(' · ');
    return `<div class="nr-title">
      <a class="nr-back" href="#/p/${ctx.params.pid}/nesting?job=${esc(job.id)}">${I.chevL(16)}<span>All nesting jobs</span></a>
      <span class="nr-title__div"></span>
      <h2 class="nr-title__id">${esc(job.id)}</h2>
      ${pillHtml || pill(job.status)}
      <span class="nr-title__meta" title="${esc(meta)}">${esc(meta)}</span>
    </div>`;
  }

  function legend(job, lays, o = {}) {
    const ph = lays.some((l) => l.pieces.some((p) => p.pulled)) ? pulledPhase(job) : null;
    const it = (cls, t) => `<span class="nr-legend__item"><i class="nr-sw nr-sw--${cls}"></i>${esc(t)}</span>`;
    return `<div class="nr-legend">${it('part', 'Part')}
      ${ph ? it('pulled', `Phase ${ph.no} part · pulled forward`) : ''}
      ${o.selected ? it('sel', 'Selected part') : ''}
      ${job.kind === 'plate' ? '' : it('kerf', `Kerf ${KERF} mm`)}
      ${it('rem', job.kind === 'plate' ? 'Reusable remnant' : 'Remnant ≥ 1,000 (reusable)')}
      ${it('scrap', 'Scrap')}</div>`;
  }

  function filterSelect(key, label, value, options) {
    return `<label class="nr-filter"><span>${esc(label)}</span><b>${esc((options.find((o) => o[0] === value) || options[0])[1])}</b>${I.chevD(13)}
      <select data-filter="${key}">${options.map(([v, t]) => `<option value="${esc(v)}" ${v === value ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
  }

  /* --- bars */
  function barRow(ctx, job, l, maxStock, o) {
    const sel = o.selMark && l.pieces.some((p) => p.mark === o.selMark);
    const locked = (job.lockedBars || []).includes(l.id);
    const w = (v) => (v / l.stockMm * 100).toFixed(3) + '%';
    let track = '';
    l.pieces.forEach((p) => {
      const isSel = p.mark === o.selMark;
      track += `<span class="nr-piece ${p.pulled ? 'is-pulled' : ''} ${isSel ? 'is-sel' : ''}" style="left:${w(p.x)};width:${w(p.lengthMm)}" data-piece="${esc(p.mark)}" role="button" tabindex="0" title="${esc(p.mark)} · ${n(p.lengthMm)} mm${p.pulled ? ' · Phase ' + p.phase + ' (pulled forward)' : ''}">
        <b>${esc(p.mark)}</b><span>${n(p.lengthMm)}</span>${p.pulled && p.lengthMm / maxStock > 0.13 ? `<i class="nr-ph">Ph ${p.phase}</i>` : ''}</span>
        <span class="nr-kerf" style="left:${w(p.x + p.lengthMm)}"></span>`;
    });
    if (l.restMm > 20) {
      track += l.remnant
        ? `<span class="nr-rest nr-rest--rem" style="left:${w(l.restStart)};width:${w(l.restMm)}" title="Remnant ${n(l.restMm)} mm · reusable"><b>Remnant</b><span>${n(l.restMm)}</span></span>`
        : `<span class="nr-rest nr-rest--scrap" style="left:${w(l.restStart)};width:${w(l.restMm)}" title="Scrap ${n(l.restMm)} mm"></span>`;
    }
    const fp = pct(l.fill);
    const note = l.remnant ? `<span class="nr-bar__note is-rem">Remnant ${n(l.restMm)} · reusable</span>` : `<span class="nr-bar__note">Scrap ${n(l.restMm)}</span>`;
    const href = `#/p/${ctx.params.pid}/nesting/${job.id}/preview/${l.slug}`;
    return `<div class="nr-bar ${sel ? 'is-selected' : ''} ${o.lockCol ? 'has-lock' : ''} ${locked && o.lockCol ? 'is-locked' : ''}" data-layout="${l.slug}">
      ${o.lockCol ? `<button type="button" class="nr-lock ${locked ? 'is-locked' : ''}" data-act="lock" data-bar="${esc(l.id)}" title="${locked ? 'Unlock' : 'Lock'} ${esc(l.id)}">${locked ? I.lock(16) : I.unlock(16)}</button>` : ''}
      <a class="nr-bar__label" href="${href}" title="Preview ${esc(l.id)} · ${esc(l.profile)} · ${n(l.stockMm)} mm"><b>${esc(l.id)}</b><span>${esc(l.profile)} · ${n(l.stockMm)}</span></a>
      <div class="nr-bar__area"><div class="nr-bar__track" style="width:${(l.stockMm / maxStock * 100).toFixed(2)}%" data-preview-track="${href}">${track}</div></div>
      <a class="nr-bar__pct ${fp >= target(job) ? 'is-good' : 'is-low'}" href="${href}">${fp}%</a>
      ${note}
    </div>`;
  }

  function layoutsCard(ctx, job, lays, o = {}) {
    const f = state.filters[job.id] || (state.filters[job.id] = { a: 'all', show: 'all' });
    const isPlate = job.kind === 'plate';
    let list = lays;
    // filters
    if (isPlate) {
      if (f.a !== 'all') list = list.filter((l) => String(l.thickness) === f.a);
      if (f.show === 'rem') list = list.filter((l) => l.remnantW);
      if (f.show === 'low') list = list.filter((l) => pct(l.fill) < target(job));
    } else {
      const multi = jobPhases(job).length > 1;
      if (f.a !== 'all') list = list.filter((l) => (multi ? l.pieces.some((p) => String(p.phase) === f.a) : l.profile === f.a));
      if (f.show === 'rem') list = list.filter((l) => l.remnant);
      if (f.show === 'scrap') list = list.filter((l) => !l.remnant);
      if (f.show === 'locked') list = list.filter((l) => (job.lockedBars || []).includes(l.id));
    }
    const filterA = isPlate
      ? filterSelect('a', 'Thickness:', f.a, [['all', 'All']].concat([...new Set(lays.map((l) => l.thickness))].map((t) => [String(t), 'PL ' + t])))
      : (jobPhases(job).length > 1
        ? filterSelect('a', 'Phase:', f.a, [['all', 'All']].concat(jobPhases(job).map((p) => [String(p.no), 'Phase ' + p.no])))
        : filterSelect('a', 'Profile:', f.a, [['all', 'All']].concat([...new Set(lays.map((l) => l.profile))].map((pr) => [pr, pr]))));
    const filterShow = isPlate
      ? filterSelect('show', 'Show:', f.show, [['all', 'All plates'], ['rem', 'With remnant'], ['low', 'Below target']])
      : filterSelect('show', 'Show:', f.show, [['all', 'All bars'], ['rem', 'With remnant'], ['scrap', 'With scrap'], ['locked', 'Locked']]);
    const title = o.title || (isPlate ? 'Plate layouts' : 'Bar layouts');
    const head = `<div class="nr-card__head"><h3>${esc(title)}</h3><span class="nr-tag">${lays.length} ${unitOf(job, lays.length)}</span><span class="nr-spacer"></span>
      ${o.headRight || (filterA + filterShow)}</div>`;

    let body = '', foot = '';
    if (isPlate) {
      const groups = [];
      list.forEach((l) => { let g = groups.find((x) => x.t === l.thickness); if (!g) groups.push(g = { t: l.thickness, items: [] }); g.items.push(l); });
      body = groups.map((g) => `<div class="nr-pgroup"><h4>PL ${g.t} · ${g.items.length} ${g.items.length === 1 ? 'plate' : 'plates'}</h4>
        <div class="nr-pgrid">${g.items.map((l) => plateCard(ctx, job, l, o)).join('')}</div></div>`).join('') || '<div class="nr-empty">No plates match the filter.</div>';
      if (o.limit && list.length > o.limit) body = body; // plates are small: always all
    } else {
      const maxStock = Math.max(...lays.map((l) => l.stockMm));
      const selIdx = o.selMark ? list.findIndex((l) => l.pieces.some((p) => p.mark === o.selMark)) : -1;
      const page = o.limit || PAGE;
      let start = 0, end = Math.min(list.length, page);
      if (state.showAll[job.id]) end = list.length;
      else if (selIdx >= page) { start = Math.max(0, selIdx - 7); end = Math.min(list.length, start + 10); }
      body = `<div class="nr-bars">${list.slice(start, end).map((l) => barRow(ctx, job, l, maxStock, o)).join('') || '<div class="nr-empty">No bars match the filter.</div>'}</div>`;
      const lockedN = (job.lockedBars || []).length;
      foot = `<div class="nr-card__foot"><span>${list.length ? `Bars ${start + 1}–${end} of ${list.length}` : ''}${o.footNote ? ' · ' + esc(o.footNote) : ''}${o.lockCol ? ` · ${lockedN} locked` : ''}</span>
        ${list.length > page ? `<button type="button" class="nr-more" data-act="show-all">${state.showAll[job.id] ? 'Show fewer' : `Show all ${list.length} bars`} ${I.arrowR()}</button>` : ''}</div>`;
    }
    return `<section class="nr-card nr-layouts">${head}${legend(job, lays, o)}${body}${foot}</section>`;
  }

  /* --- plates */
  function plateThumb(l, selMark) {
    let o = `<svg class="nr-plate__svg" viewBox="-30 -30 6060 2060" preserveAspectRatio="xMidYMid meet" aria-hidden="false">
      <rect x="0" y="0" width="${l.w}" height="${l.h}" class="nr-th__plate"/>`;
    l.pieces.forEach((p) => {
      o += `<rect x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" class="nr-th__part ${p.pulled ? 'is-pulled' : ''} ${p.mark === selMark ? 'is-sel' : ''}"><title>${esc(p.mark)} · ${n(p.w)} × ${n(p.h)}</title></rect>`;
    });
    if (l.remnantW) o += `<rect x="${l.w - l.remnantW + 40}" y="20" width="${l.remnantW - 60}" height="${l.h - 40}" class="nr-th__rem"/>`;
    return o + '</svg>';
  }
  function plateCard(ctx, job, l, o) {
    const sel = o.selMark && l.pieces.some((p) => p.mark === o.selMark);
    const fp = pct(l.fill);
    return `<a class="nr-plate ${sel ? 'is-selected' : ''}" href="#/p/${ctx.params.pid}/nesting/${job.id}/preview/${l.slug}" data-layout="${l.slug}">
      ${plateThumb(l, o.selMark)}
      <span class="nr-plate__foot"><span>${esc(l.id)} · PL ${l.thickness}</span><b class="${fp >= target(job) ? 'is-good' : 'is-low'}">${fp}%</b></span></a>`;
  }

  /* ------------------------------------------------------------------ content per state */
  function keyFacts(job, lays, o = {}) {
    const m = Data.machine(job.machineId);
    const eff = o.eff != null ? o.eff : job.efficiency;
    return `<section class="nr-card nr-facts">${ring(eff, target(job))}
      <div class="nr-facts__list">${(o.facts || [['Machine', machineLabel(m)], ['Stock', stockFact(job, lays)], ['Parts', partsFact(job, o.parts != null ? o.parts : job.parts)]]
        .concat(job.goal ? [['Optimized for', GOAL_LABEL[job.goal] || job.goal]] : [])).map((f) => fact(f[0], f[1], f[2])).join('')}</div>
      ${o.right || ''}</section>`;
  }

  function recCard(job) {
    const ph = pulledPhase(job);
    if (!ph || job.status !== 'review') return '';
    const s = stats(job), on = !!state.without[job.id];
    const due = ph.due ? UI.fmt.dateShort(ph.due) : '';
    const what = job.kind === 'plate' ? 'plate' : jobProfiles(job)[0];
    return `<section class="nr-card nr-rec">${I.checkFill(28)}
      <div class="nr-rec__text"><div class="nr-rec__head"><b>Recommendation applied:</b><b class="nr-green">${pct(s.without.eff)}% → ${pct(job.efficiency)}%</b>
        <b>·&nbsp; saves ${s.savesStock} ${unitOf(job, s.savesStock)} &nbsp;·&nbsp; ${(s.savesKg / 1000).toFixed(1)} t</b></div>
        <span>+${s.pulledParts} ${esc(what)} parts from ${esc(ph.label)}${due ? ` (due ${due})` : ''}</span></div>
      <button type="button" class="nr-toggle ${on ? 'is-on' : ''}" data-act="toggle-without" aria-pressed="${on}"><span class="nr-toggle__track"><i></i></span>Show result without Phase ${ph.no} parts</button>
    </section>`;
  }

  function reviewContent(ctx, job, lays, selMark) {
    const mode = displayMode(job);
    const w = mode === 'without' ? stats(job).without : null;
    return titleRow(ctx, job)
      + rerunCompareCard(job)
      + keyFacts(job, lays, w ? { eff: w.eff, parts: w.parts } : {})
      + recCard(job)
      + layoutsCard(ctx, job, lays, { selMark });
  }

  function lastActivity(job, re) { return (job.activity || []).slice().reverse().find((a) => re.test(a.text)); }

  function rejectedContent(ctx, job, lays, selMark) {
    const d = job.decline || {};
    const act = lastActivity(job, /^Declined/) || { at: job.createdAt, who: '—', text: 'Declined' };
    const reason = d.reason != null ? d.reason : (act.text.split(' · ').slice(1).join(' · '));
    const ph = d.phaseNo;
    let title = 'Declined';
    if (d.option === 'rerun') title = job.rerun ? `Declined · re-run without Phase ${ph} parts` : `Declined · re-running without Phase ${ph} parts`;
    if (d.option === 'edit') title = 'Declined · to be edited manually';
    if (d.option === 'discard') title = 'Declined · job discarded, parts returned to the BOM';
    const banner = `<section class="nr-card nr-banner">${I.xO(24)}<div class="nr-banner__text"><b>${esc(title)}</b>
      <span>By ${esc(who(act.who))} · ${esc(fmtLong(act.at))}, ${esc(fmtTime(act.at))}${reason ? ' · ' : ''}<strong>${esc(reason || '')}</strong></span></div>
      <div class="nr-banner__actions">${dotsBtn()}</div></section>`;
    const unit = (c) => unitOf(job, c);
    let result;
    if (state.rerunning[job.id] != null) {
      const p = Math.round(state.rerunning[job.id] * 100);
      result = `<section class="nr-card nr-result"><div class="nr-rerun-loader" data-rerun-loader="${job.id}" data-kind="${job.kind === 'plate' ? 'plate' : 'beam'}"></div><div class="nr-result__text"><b>Re-running without Phase ${ph} parts…</b>
        <span>Recalculating layouts · <span data-rerun-pct="${job.id}">${p}%</span></span><div class="progress nr-result__prog"><span data-rerun-bar="${job.id}" style="width:${p}%"></span></div></div></section>`;
    } else if (job.rerun) {
      const r = job.rerun;
      const scrapT = (job.weightKg * 0.82 * (1 - r.efficiency) / r.efficiency / 1000).toFixed(1);
      result = `<section class="nr-card nr-result">${ring(r.efficiency, target(job))}<div class="nr-result__text"><b>Re-run without Phase ${r.phaseNo}: ${pct(r.efficiency)}% · ${r.count} ${unit(r.count)}</b>
        <span>Phase ${jobPhases(job)[0].no} only · ${r.parts} parts · 0 unnested · ${scrapT} t scrap · the ${r.pulledParts} Phase ${r.phaseNo} parts stay in Phase ${r.phaseNo}</span></div>
        <span class="nr-spacer"></span>${UI.button({ label: 'Edit', attrs: 'data-act="edit"' })}${UI.button({ label: 'Approve', kind: 'primary', attrs: 'data-act="approve"' })}</section>`;
    } else {
      const un = job.parts - job.nested;
      const scrapT = (job.weightKg * (1 - job.efficiency) / job.efficiency / 1000).toFixed(1);
      result = `<section class="nr-card nr-result">${ring(job.efficiency, target(job))}<div class="nr-result__text"><b>Declined result: ${pct(job.efficiency)}% · ${job.stockCount} ${unit(job.stockCount)}</b>
        <span>${esc(phaseSummary(job))} · ${job.parts} parts · ${un} unnested · ${scrapT} t scrap</span></div>
        <span class="nr-spacer"></span>${UI.button({ label: 'Edit', attrs: 'data-act="edit"' })}${UI.button({ label: 'Approve', kind: 'primary', attrs: 'data-act="approve"' })}</section>`;
    }
    return titleRow(ctx, job) + banner + result + layoutsCard(ctx, job, lays, { selMark });
  }

  function materialCard(job, lays) {
    const r = rng(job.id + 'racks');
    let chips = [];
    if (job.kind === 'plate') {
      const by = {};
      lays.forEach((l) => { by[l.thickness] = (by[l.thickness] || 0) + 1; });
      chips = Object.keys(by).sort((a, b) => b - a).map((t, i) => `<span class="nr-chip">${I.lock(13)}<b>PL ${t} · 2,000 × 6,000</b><small>×${by[t]} · rack P${i + 1}</small></span>`);
    } else {
      const by = {};
      lays.forEach((l) => { by[l.stockMm] = (by[l.stockMm] || 0) + 1; });
      chips = Object.keys(by).sort((a, b) => b - a).map((len) => `<span class="nr-chip">${I.lock(13)}<b>${n(+len)} mm</b><small>×${by[len]} · rack ${'ABC'[Math.floor(r() * 3)]}${1 + Math.floor(r() * 6)}</small></span>`);
      if (lays.length > 10) ['R-118 · 6,850', 'R-121 · 4,200', 'R-124 · 3,900'].forEach((t, i) => chips.push(`<span class="nr-chip">${I.lock(13)}<b>${t}</b><small>remnant · R${[2, 2, 5][i]}</small></span>`));
    }
    const stockT = (job.weightKg / Math.max(0.5, job.efficiency) / 1000).toFixed(1);
    return `<section class="nr-card nr-material"><div class="nr-card__head"><h3>${job.status === 'closed' ? 'Material used' : 'Material reserved from stock'}</h3><span class="nr-spacer"></span>
      <span class="nr-muted">${lays.length} ${unitOf(job, lays.length)} · ≈ ${stockT} t</span><button type="button" class="nr-more" data-act="stock">Open in Stock ${I.arrowR()}</button></div>
      <div class="nr-chips">${chips.join('')}</div></section>`;
  }

  function approvedContent(ctx, job, lays, selMark) {
    const m = Data.machine(job.machineId);
    const pulled = lays.reduce((a, l) => a + l.pieces.filter((p) => p.pulled).length, 0);
    const ph = pulledPhase(job);
    let banner;
    if (job.status === 'approved') {
      const a = lastActivity(job, /^Approved/) || { at: job.createdAt, who: '—' };
      // one primary (send), one secondary (export); re-run is quieter (tertiary) because it withdraws the approval
      banner = `<section class="nr-card nr-banner">${I.checkO(24)}<div class="nr-banner__text"><b>Approved by ${esc(who(a.who))} · ${esc(fmtLong(a.at))}</b><span>Stock reserved · NC files ready</span></div>
        <div class="nr-banner__actions">${dotsBtn()}
        <button type="button" class="btn btn--tertiary" data-act="rerun-job" title="Nest this job again with another goal or machine · withdraws the approval">${I.rotate(16)}<span>Re-run nesting</span></button>${UI.button({ label: 'Export NC', attrs: 'data-act="export"' })}${UI.button({ label: `Send to machine (${machineShort(m)})`, kind: 'primary', attrs: 'data-act="send"' })}</div></section>`;
    } else if (job.status === 'sent') {
      const a = lastActivity(job, /^Sent/) || { at: job.sentAt || job.createdAt, who: 'You' };
      banner = `<section class="nr-card nr-banner">${I.sendO(24)}<div class="nr-banner__text"><b>Sent to ${esc(m ? m.name : 'machine')} by ${esc(who(a.who))} · ${esc(fmtLong(a.at))}, ${esc(fmtTime(a.at))}</b><span>Queued at the machine · ${job.parts} NC files transferred</span></div>
        <div class="nr-banner__actions">${dotsBtn()}${UI.button({ label: 'Export NC', attrs: 'data-act="export"' })}</div></section>`;
    } else {
      const a = (job.activity || []).slice(-1)[0] || { at: job.createdAt, text: 'Closed' };
      banner = `<section class="nr-card nr-banner">${I.checkO(24)}<div class="nr-banner__text"><b>Closed · ${esc(fmtLong(a.at))}</b><span>${esc(a.text)}</span></div>
        <div class="nr-banner__actions">${UI.button({ label: 'Export NC', attrs: 'data-act="export"' })}</div></section>`;
    }
    const stockTxt = job.kind === 'plate' ? `${lays.length} plates · 2,000 × 6,000` : (lays.length > 10 ? `${lays.length} bars · ${lays.length - 3} new + 3 remnants` : `${lays.length} bars · all new`);
    const facts = [['Machine', machineLabel(m)], ['Material', stockTxt], ['Parts', ph ? `${job.parts} · incl. ${stats(job).pulledParts} from Phase ${ph.no}` : `${job.parts} · ${job.parts === job.nested ? 'all nested' : (job.parts - job.nested) + ' unnested'}`]];
    return titleRow(ctx, job) + banner + materialCard(job, lays) + keyFacts(job, lays, { facts })
      + layoutsCard(ctx, job, lays, { selMark, footNote: pulled && ph ? `${stats(job).pulledParts} parts from Phase ${ph.no}` : '' });
  }

  /** 11 · job detail with a part selected (approved / sent / closed) */
  function detailContent(ctx, job, lays, selMark) {
    const m = Data.machine(job.machineId);
    const kg = job.kind === 'plate' ? '' : ' · ' + UI.fmt.tonnes(job.weightKg);
    const facts = [['Machine', machineLabel(m)], ['Material', `${lays.length} ${unitOf(job, lays.length)}${kg}`], ['Parts', `${job.parts} · ${job.parts === job.nested ? 'all nested' : (job.parts - job.nested) + ' unnested'}`]];
    return titleRow(ctx, job) + keyFacts(job, lays, { facts, right: UI.button({ label: 'Export NC', kind: 'primary', attrs: 'data-act="export"' }) })
      + layoutsCard(ctx, job, lays, { selMark, selected: true });
  }

  function calculatingContent(ctx, job) {
    return titleRow(ctx, job) + `<section class="nr-card nr-calc"><div class="nr-calc__loader" data-calc-loader="${job.id}" data-kind="${job.kind === 'plate' ? 'plate' : 'beam'}"></div>
      <div class="nr-result__text nr-calc__text"><b>${job.previous ? `Re-running nesting · run ${job.run}…` : 'Calculating nesting…'}</b>
      <span>${job.parts} parts · ${esc(phaseSummary(job))}${job.goal ? ' · optimized for ' + esc((GOAL_LABEL[job.goal] || job.goal).toLowerCase()) : ''} · the result appears here when the calculation is done</span></div></section>`;
  }

  /* ------------------------------------------------------------------ edit (16) */
  function getDraft(job) {
    let d = state.drafts[job.id];
    if (!d) {
      const s0 = job.settings && typeof job.settings === 'object' ? job.settings : {};
      const s = {
        stock: Array.isArray(s0.stock) && s0.stock.length ? s0.stock.slice() : null,
        custom: typeof s0.custom === 'string' ? s0.custom : '',
        useRemnants: typeof s0.useRemnants === 'boolean' ? s0.useRemnants : null,
        kerf: +s0.kerf || null, minRemnant: +s0.minRemnant || null,
        goal: ['eff', 'uptime', 'separate'].includes(s0.goal) ? s0.goal : null,
      };
      const nx = nextPhase(job);
      d = state.drafts[job.id] = {
        machineId: job.machineId, stock: s.stock || (job.kind === 'plate' ? ['2000x6000'] : [12000, 15000]), custom: s.custom || '',
        useRemnants: s.useRemnants != null ? s.useRemnants : true, kerf: s.kerf || KERF, minRemnant: s.minRemnant || 1000,
        goal: s.goal || 'eff', removed: [], dirty: false,
        sugPhase: pulledPhase(job) ? null : nx, sugSel: Array.from({ length: 10 }, (_, i) => i),
      };
      state.partsSel[job.id] = [];
    }
    return d;
  }
  function suggestions(job, d) {
    if (!d.sugPhase) return [];
    const ph = d.sugPhase;
    const r = rng(job.id + 'sug' + ph.id);
    const prof = job.kind === 'plate' ? null : jobProfiles(job)[0];
    return Array.from({ length: 14 }, (_, i) => {
      const asm = `B-${ph.no}${String(i + 1).padStart(2, '0')}`;
      const len = job.kind === 'plate' ? `${[300, 450, 600][Math.floor(r() * 3)]} × ${[420, 720, 850][Math.floor(r() * 3)]}` : n(Math.round((2400 + r() * 9840) / 10) * 10) + ' mm';
      return { mark: `P-${ph.no}0${11 + i}`, asm, len, prof };
    });
  }
  function jobPartsRows(job, lays) {
    const rows = [];
    const seen = new Set();
    lays.forEach((l) => l.pieces.forEach((p) => {
      if (seen.has(p.mark)) { const r0 = rows.find((x) => x.mark === p.mark); if (r0) r0.qty++; return; }
      seen.add(p.mark);
      const info = partInfo(job, p.mark, p, l);
      rows.push({ mark: p.mark, asm: `${info.asm} ${info.asmName.split(',')[0]}`, phase: p.phase, pulled: p.pulled, profile: `${l.profile} · ${grade(job)}`, len: l.kind === 'plate' ? `${n(p.w)} × ${n(p.h)}` : n(p.lengthMm), qty: 1, on: l.id });
    }));
    return rows;
  }
  function editContent(ctx, job, lays) {
    const d = getDraft(job);
    const m = Data.machine(job.machineId);
    const locked = job.lockedBars || [];
    const facts = [['Machine', machineLabel(Data.machine(d.machineId) || m)], ['Last run', `${pct(job.efficiency)}% · ${stockFact(job, lays)}`], ['Parts', partsFact(job, job.parts)],
      [job.kind === 'plate' ? 'Locked plates' : 'Locked bars', `${locked.length} of ${lays.length}`],
      ['Result', d.dirty ? 'Outdated · re-run to update' : 'Up to date', d.dirty ? 'nr-amber nr-result-state' : 'nr-result-state']];
    // parts table
    const sel = state.partsSel[job.id] || [];
    const q = state.partsQuery.trim().toLowerCase();
    let rows = jobPartsRows(job, lays).filter((r) => !d.removed.includes(r.mark));
    const total = rows.length;
    if (q) rows = rows.filter((r) => (r.mark + ' ' + r.asm).toLowerCase().includes(q));
    const shown = state.partsAll ? rows : rows.slice(0, 6);
    const phPill = (no, pulled) => `<span class="nr-phpill ${pulled ? 'is-light' : ''}">Ph ${no}</span>`;
    const table = `<section class="nr-card nr-parts">
      <div class="nr-card__head"><h3>Parts in job</h3><span class="nr-spacer"></span>
        <label class="nr-search">${I.search()}<input type="search" placeholder="Search mark or assembly" value="${esc(state.partsQuery)}" data-parts-search></label>
        <a class="btn btn--secondary" href="#/p/${ctx.params.pid}/nesting/select?job=${esc(job.id)}">${I.plus()}<span>Add parts from BOM…</span></a></div>
      ${sel.length ? `<div class="nr-selbar"><label class="checkbox"><input type="checkbox" checked data-parts-clear><span>${sel.length} selected</span></label><span class="nr-spacer"></span><button type="button" class="btn btn--tertiary" data-act="remove-parts">Remove from job</button></div>` : ''}
      <div class="nr-tablewrap"><table class="nr-table"><thead><tr><th class="nr-table__cb"><input type="checkbox" class="nr-cb" data-parts-all ${shown.length && shown.every((r) => sel.includes(r.mark)) ? 'checked' : ''}></th>
        <th>Mark</th><th>Assembly</th><th>Phase</th><th>Profile</th><th class="nr-num">${job.kind === 'plate' ? 'Size (mm)' : 'Length (mm)'}</th><th class="nr-num">Qty</th><th>Nested on ${job.kind === 'plate' ? 'plate' : 'bar'}</th></tr></thead>
      <tbody>${shown.map((r) => `<tr class="${sel.includes(r.mark) ? 'is-selected' : ''}"><td class="nr-table__cb"><input type="checkbox" class="nr-cb" data-part-cb="${esc(r.mark)}" ${sel.includes(r.mark) ? 'checked' : ''}></td>
        <td><a class="nr-mark" data-act="part" data-mark="${esc(r.mark)}" href="javascript:void 0">${esc(r.mark)}</a></td><td>${esc(r.asm)}</td><td>${phPill(r.phase, r.pulled)}</td><td>${esc(r.profile)}</td><td class="nr-num">${esc(r.len)}</td><td class="nr-num">${r.qty}</td>
        <td>${esc(r.on)} ${locked.includes(r.on) ? `<span class="nr-red">${I.lock(13)}</span>` : ''}</td></tr>`).join('') || '<tr><td colspan="8" class="nr-empty">No parts match.</td></tr>'}</tbody></table></div>
      <div class="nr-card__foot"><span>${shown.length} of ${job.parts - d.removed.length} parts</span>${rows.length > 6 ? `<button type="button" class="nr-more" data-act="parts-all">${state.partsAll ? 'Show fewer' : `Show all ${job.parts - d.removed.length} parts`} ${I.arrowR()}</button>` : ''}</div>
    </section>`;
    void total;
    // suggestions
    let sug = '';
    const list = suggestions(job, d);
    if (list.length) {
      const ph = d.sugPhase;
      const selN = d.sugSel.length;
      const est = clamp(job.efficiency + selN * 0.0035, 0, 0.97);
      sug = `<section class="nr-card nr-sug"><div class="nr-card__head"><h3>Suggested from ${esc(ph.label)}</h3><span class="nr-tag nr-tag--info">${selN} of ${list.length} selected</span><span class="nr-spacer"></span>
        <button type="button" class="btn btn--tertiary btn--sm" data-act="sug-all">${selN === list.length ? 'Select none' : 'Select all'}</button></div>
        <div class="nr-muted nr-sug__sub">${ph.due ? 'Due ' + UI.fmt.dateShort(ph.due) + ' · ' : ''}all ${list.length} → ${pct(clamp(job.efficiency + list.length * 0.0035, 0, 0.97))}% · ${selN} selected → est. ${pct(est)}%</div>
        <div class="nr-sug__grid">${(state.sugMore ? list : list.slice(0, 7)).map((s, i) => `<label class="nr-sugchip ${d.sugSel.includes(i) ? 'is-checked' : ''}"><input type="checkbox" class="nr-cb" data-sug="${i}" ${d.sugSel.includes(i) ? 'checked' : ''}>
          <span><b>${esc(s.mark)} · ${esc(s.asm)}</b><small>${esc(s.len)} · ×1</small></span></label>`).join('')}</div>
        <button type="button" class="nr-more nr-more--plain" data-act="sug-more">${state.sugMore ? 'Show less' : `Show ${list.length - 7} more`} ${I.chevD(14)}</button></section>`;
    }
    const layCard = layoutsCard(ctx, job, lays, { title: (job.kind === 'plate' ? 'Plate layouts' : 'Bar layouts') + ' · last run', lockCol: job.kind !== 'plate', limit: 3, headRight: job.kind === 'plate' ? '' : `<button type="button" class="btn btn--tertiary btn--sm" data-act="unlock-all">Unlock all</button>` });
    return titleRow(ctx, job, pill('editing')) + keyFacts(job, lays, { facts }) + table + sug + layCard;
  }

  function editPanel(job) {
    const d = getDraft(job);
    const machines = (Store.db.machines || []).filter((m) => m.kind === job.kind);
    const isPlate = job.kind === 'plate';
    const stockOpts = isPlate ? [['2000x6000', '2,000 × 6,000'], ['1500x3000', '1,500 × 3,000']] : [[12000, '12,000'], [15000, '15,000']];
    const goals = [['eff', 'Max efficiency'], ['uptime', 'Machine uptime'], ['separate', 'Keep phases separate']];
    const body = `
      <div class="nr-form">
        <label class="nr-flabel">Machine</label>
        <div class="nr-selectwrap"><select class="select nr-input" data-set="machineId">${machines.map((m) => `<option value="${m.id}" ${m.id === d.machineId ? 'selected' : ''}>${esc(machineLabel(m))}</option>`).join('')}</select>${I.chevD(16)}</div>
        <label class="nr-flabel">Material group</label>
        <input class="input nr-input" value="${esc(isPlate ? 'PL 10–25 · ' + grade(job) : jobProfiles(job).join(' / ') + ' · ' + grade(job))}" readonly>
        <label class="nr-flabel">${isPlate ? 'Plate sizes (mm)' : 'Stock lengths (mm)'}</label>
        <div class="nr-stock">
          ${stockOpts.map(([v, t]) => `<label class="nr-ccheck ${d.stock.map(String).includes(String(v)) ? 'is-checked' : ''}"><input type="checkbox" class="nr-cb" data-stock="${v}" ${d.stock.map(String).includes(String(v)) ? 'checked' : ''}>${t}</label>`).join('')}
          <label class="nr-ccheck ${d.custom ? 'is-checked' : ''}"><input type="checkbox" class="nr-cb" data-stock="custom" ${d.custom ? 'checked' : ''}>Custom</label>
          <label class="nr-unit"><input class="input" placeholder="${isPlate ? 'e.g. 2,500 × 8,000' : 'e.g. 18,000'}" value="${esc(d.custom)}" data-set="custom" ${d.custom ? '' : 'disabled'}><span>mm</span></label>
        </div>
        <button type="button" class="nr-toggle ${d.useRemnants ? 'is-on' : ''}" data-act="toggle-remnants"><span class="nr-toggle__track"><i></i></span>Use remnants from stock</button>
        <div class="nr-muted nr-small">${isPlate ? 'RP-04 · RP-07' : 'R-112 · R-118 · R-121'}</div>
        <div class="nr-two">
          <div><label class="nr-flabel">Kerf</label><label class="nr-unit"><input class="input" type="number" min="0" value="${d.kerf}" data-set="kerf"><span>mm</span></label></div>
          <div><label class="nr-flabel">Min. remnant</label><label class="nr-unit"><input class="input" type="number" min="0" step="100" value="${d.minRemnant}" data-set="minRemnant"><span>mm</span></label></div>
        </div>
        <label class="nr-flabel">Optimisation goal</label>
        <div class="nr-radios">${goals.map(([v, t]) => `<label class="nr-radio ${d.goal === v ? 'is-checked' : ''}"><input type="radio" name="nr-goal" value="${v}" ${d.goal === v ? 'checked' : ''} data-set="goal"><span class="nr-rcard__dot"></span>${t}</label>`).join('')}</div>
      </div>`;
    return drawer('Job settings', body, `${UI.button({ label: 'Discard changes', attrs: 'data-act="discard"' })}<span class="nr-spacer"></span>${UI.button({ label: 'Re-run nesting', kind: 'primary', attrs: 'data-act="rerun"' })}`, 'nr-drawer--edit');
  }

  function runEdit(job) {
    const d = getDraft(job);
    const steps = ['Collecting parts', 'Reserving stock', 'Optimising layouts', 'Generating NC data'];
    const m = UI.modal({
      title: `Re-running ${job.id}`,
      body: `<div class="nr-calc"><div class="nr-calc__row"><span data-calc-step>${steps[0]}…</span><b data-calc-pct>0%</b></div><div class="progress"><span data-calc-bar style="width:0"></span></div>
        <p class="nr-muted">${job.parts - d.removed.length + d.sugSel.length * (d.sugPhase ? 1 : 0)} parts · ${esc(machineLabel(Data.machine(d.machineId)))}</p></div>`,
    });
    m.el.querySelector('[data-close]').remove();
    UI.simulate(2600, (p) => {
      const s = m.el.querySelector('[data-calc-step]'), b = m.el.querySelector('[data-calc-bar]'), l = m.el.querySelector('[data-calc-pct]');
      if (!s) return;
      s.textContent = steps[Math.min(steps.length - 1, Math.floor(p * steps.length))] + '…';
      b.style.width = Math.round(p * 100) + '%'; l.textContent = Math.round(p * 100) + '%';
    }).then(() => {
      m.close();
      const addN = d.sugPhase ? d.sugSel.length : 0;
      let eff = job.efficiency + addN * 0.0035 - d.removed.length * 0.002;
      if (d.goal === 'uptime') eff -= 0.02;
      if (d.goal === 'separate') eff -= 0.05;
      if (d.stock.length < 2) eff -= 0.015;
      if (d.custom) eff += 0.01;
      if (!d.useRemnants) eff -= 0.01;
      eff = Math.round(clamp(eff, 0.55, 0.97) * 100) / 100;
      const parts = Math.max(1, job.parts - d.removed.length + addN);
      mutateJob(job.id, (j, db) => {
        if (d.goal === 'separate' && j.phaseIds.length > 1) j.phaseIds = [j.phaseIds[0]];
        else if (addN && d.sugPhase && !j.phaseIds.includes(d.sugPhase.id)) j.phaseIds.push(d.sugPhase.id);
        j.stockCount = Math.max(1, Math.round(j.stockCount * (parts / j.parts) * (j.efficiency / eff)));
        j.weightKg = Math.round(j.weightKg * parts / j.parts);
        j.parts = parts; j.nested = parts; j.efficiency = eff;
        j.machineId = d.machineId;
        j.settings = Object.assign({}, j.settings, { stock: d.stock, custom: d.custom, useRemnants: d.useRemnants, kerf: d.kerf, minRemnant: d.minRemnant, goal: d.goal });
        j.run = (j.run || 1) + 1;
        j.status = 'review';
        delete j.rerun; delete j.decline;
        relinkBom(db, j);
        j.activity.push({ at: nowIso(), who: 'You', text: `Re-run nesting · ${pct(eff)}% efficiency · ${j.stockCount} ${unitOf(j, j.stockCount)}` });
        syncBom(db, j, 'review');
      });
      delete state.drafts[job.id];
      state.partsAll = false; state.partsQuery = '';
      UI.toast(`${job.id} recalculated · ${pct(eff)}% efficiency`, 'success');
      go(`/p/${job.projectId}/nesting/${job.id}`);
    });
  }

  /* ------------------------------------------------------------------ right panels */
  function drawer(title, body, actions, cls) {
    return `<div class="nr-drawer ${cls || ''}">
      <div class="nr-drawer__top">${typeof title === 'string' ? `<h2>${esc(title)}</h2>` : title.__raw}<span class="nr-spacer"></span>
        <button type="button" class="nr-iconbtn" data-act="close-panel" aria-label="Close">${I.close()}</button></div>
      <div class="nr-drawer__body">${body}</div>
      ${actions ? `<div class="nr-drawer__actions">${actions}</div>` : ''}</div>`;
  }

  function reviewPanel(job, lays) {
    const created = (job.activity || [])[0] || { at: job.createdAt, who: 'S. de Vries' };
    const run = job.run || 1;
    const un = job.parts - job.nested;
    const isPlate = job.kind === 'plate';
    let stock;
    if (isPlate) stock = `${lays.length}× 2,000 × 6,000 · PL ${Math.min(...lays.map((l) => l.thickness))}–${Math.max(...lays.map((l) => l.thickness))} · ${grade(job)}`;
    else {
      const by = {};
      lays.forEach((l) => { by[l.stockMm] = (by[l.stockMm] || 0) + 1; });
      stock = Object.keys(by).sort((a, b) => b - a).map((k) => `${by[k]}× ${n(+k)}`).join(' · ') + (lays.length > 10 ? ' · 3 remnants reserved' : '');
    }
    const t = target(job), ep = pct(job.efficiency);
    const check = (ok, title, sub) => `<div class="nr-check">${ok ? I.checkFill() : I.warnFill()}<div><b>${esc(title)}</b><span>${esc(sub)}</span></div></div>`;
    const rem = isPlate ? lays.filter((l) => l.remnantW) : lays.filter((l) => l.remnant);
    const remTxt = isPlate ? `${rem.length} · total ${(rem.length * 1.2).toFixed(1)} m²` : `${rem.length} · total ${(rem.reduce((a, l) => a + l.restMm, 0) / 1000).toFixed(1)} m`;
    const scrapT = (job.weightKg * (1 - job.efficiency) / job.efficiency / 1000 * 0.45).toFixed(1);
    const m = Data.machine(job.machineId);
    const body = `<div class="nr-intro"><div class="nr-intro__head"><b>${esc(job.id)}</b>${pill(job.status)}</div>
        <span>Created by ${esc(who(created.who))} · ${esc(fmtWhen(created.at))} · run ${run}</span></div>
      <div class="nr-checks">
        ${check(un <= 0, un <= 0 ? 'All parts nested' : `${un} parts not nested`, `${job.nested} of ${job.parts} parts nested · ${Math.max(0, un)} unnested`)}
        ${check(true, 'Stock available', stock)}
        ${check(ep >= t, `Efficiency ${ep}%`, ep >= t ? `Above the ${t}% target for ${isPlate ? 'plates' : jobProfiles(job)[0].split(' ')[0] + ' profiles'}` : `Below the ${t}% target · consider adding parts or other stock lengths`)}
      </div>
      <div class="nr-kv"><div class="nr-kv__title">Result</div>
        <div><span>Remnants to stock</span><b>${remTxt}</b></div>
        <div><span>Scrap</span><b>${scrapT} t</b></div>
        <div><span>Machine time</span><b>≈ ${hrs(lays.length * (isPlate ? 21 : 13))} on ${esc(machineShort(m))}</b></div>
      </div>`;
    const actions = `<button type="button" class="btn btn--secondary nr-dots" data-act="more" title="More actions">⋯</button><span class="nr-spacer"></span>
      ${UI.button({ label: 'Decline', kind: 'tertiary', attrs: 'data-act="decline"' })}${UI.button({ label: 'Edit', attrs: 'data-act="edit"' })}${UI.button({ label: 'Approve', kind: 'primary', attrs: 'data-act="approve"' })}`;
    return drawer('Review', body, actions);
  }

  function activityPanel(job) {
    const items = (job.activity || []).map((a) => {
      const [head, ...rest] = a.text.split(' · ');
      const human = a.who && a.who !== 'System';
      const tone = /^Declined|discarded/.test(a.text) ? 'red' : /^(Approved|Re-run|Sent)/.test(a.text) ? 'green' : 'grey';
      return `<li class="nr-act nr-act--${tone}"><i></i><div><b>${esc(head)}${human ? ' by ' + esc(who(a.who)) : ''}</b><span>${esc(fmtWhen(a.at))}${rest.length ? ' · ' + esc(rest.join(' · ')) : ''}</span></div></li>`;
    }).join('');
    return drawer('Activity', `<ul class="nr-acts">${items}</ul>`, '');
  }

  function machinePanel(job, lays) {
    const m = Data.machine(job.machineId) || { name: 'Machine', type: '' };
    const others = (Store.db.nestingJobs || []).filter((j) => j.machineId === job.machineId && j.id !== job.id && ['approved', 'sent'].includes(j.status));
    const minutes = lays.length * (job.kind === 'plate' ? 21 : 13);
    const label = (j) => `${j.id} · ${j.kind === 'plate' ? 'Plates ' + grade(j) : jobProfiles(j).join(' / ')}`;
    const q = [];
    q.push(others[0] ? { t: label(others[0]), s: 'Running · 62% · ends today 18:40' } : { t: 'NJ-011 · Warehouse extension', s: 'Running · 62% · ends today 18:40' });
    q.push({ t: `${job.id} · ${job.kind === 'plate' ? 'Plates' : jobProfiles(job)[0]} · this job`, s: job.status === 'sent' ? `Queued · ${lays.length} ${unitOf(job, lays.length)} · ≈ ${hrs(minutes)} · starts after current job` : job.status === 'closed' ? `Done · ${lays.length} ${unitOf(job, lays.length)} cut · job closed` : `Not sent yet · ${lays.length} ${unitOf(job, lays.length)} · ≈ ${hrs(minutes)}`, me: true });
    q.push(others[1] ? { t: label(others[1]), s: 'Queued · ≈ 9 h' } : { t: 'NJ-014 · Parking deck P2 · HEB 240', s: 'Queued · ≈ 9 h' });
    if (job.status === 'closed') q.unshift(q.splice(1, 1)[0]); // a finished job is no longer waiting behind the running one
    const files = [];
    const seen = new Set();
    lays.some((l) => l.pieces.some((p) => {
      if (seen.has(p.mark)) return false;
      seen.add(p.mark);
      const info = partInfo(job, p.mark, p, l);
      const ph = phaseByNo(job, p.phase);
      const ops = l.kind === 'plate' ? `${l.profile} · ${n(p.w)} × ${n(p.h)} · ${info.holes.n} holes` : `${l.profile} · ${n(p.lengthMm)} · ${info.holes.n ? `drill ${info.holes.n}×Ø${info.holes.d}` : 'saw 2×90°'}`;
      files.push(`<div class="nr-file">${I.file()}<b>${esc(p.mark)}.nc1</b><span class="nr-file__meta">${esc(ops)}</span><span class="nr-file__ph"><i style="background:${ph.color}"></i>Phase ${p.phase}</span></div>`);
      return files.length >= 4;
    }));
    const mb = (job.parts * 31 / 1000).toFixed(1);
    const body = `<div class="nr-machine"><div><b>${esc(machineLabel(m))}</b><span>Hall A · line ${m.id === 'v310' ? 3 : 2} · DSTV import folder connected</span></div><span class="nr-online"><i></i>Online</span></div>
      <div class="nr-overline">Machine queue</div>
      <div class="nr-queue">${q.map((x, i) => `<div class="nr-queue__item ${x.me ? 'is-me' : ''}"><span class="nr-queue__no">${i + 1}</span><div><b>${esc(x.t)}</b><span>${esc(x.s)}</span></div></div>`).join('')}</div>
      <button type="button" class="nr-more nr-more--left" data-act="queue">Open ${esc(machineShort(m))} queue ${I.arrowR()}</button>
      <div class="nr-overline">NC files · DSTV (.nc1) · ${job.parts} files · ${mb} MB</div>
      <div class="nr-files">${files.join('')}
        <div class="nr-file nr-file--more">${I.file()}<span>… ${Math.max(0, job.parts - files.length)} more files</span></div>
        <div class="nr-file">${I.file()}<b>${esc(job.id)}_cutting-list.pdf</b><span class="nr-file__meta">${lays.length} ${unitOf(job, lays.length)} · pick list per rack</span></div></div>`;
    const actions = job.status === 'approved'
      ? `${UI.button({ label: 'Download all', attrs: 'data-act="download-all"' })}<span class="nr-spacer"></span>${UI.button({ label: `Send to machine (${machineShort(m)})`, kind: 'primary', attrs: 'data-act="send"' })}`
      : `${UI.button({ label: 'Download all', attrs: 'data-act="download-all"' })}<span class="nr-spacer"></span><span class="nr-muted">${job.status === 'sent' ? 'Sent to machine' : 'Closed'}</span>`;
    return drawer('Machine & NC files', body, actions);
  }

  function partPanel(ctx, job, lays, mark) {
    const found = findPiece(lays, mark);
    if (!found) return drawer('Part', `<p class="nr-muted">Part ${esc(mark)} is not nested in this job.</p>`, '');
    const { layout, piece } = found;
    const info = partInfo(job, mark, piece, layout);
    const uniq = uniqueParts(layout);
    const i = uniq.findIndex((u) => u.mark === mark);
    const unitName = layout.kind === 'plate' ? 'plate' : 'bar';
    const top = UI.raw(`<button type="button" class="nr-pager__btn" data-act="part-nav" data-mark="${esc(uniq[(i - 1 + uniq.length) % uniq.length].mark)}" ${uniq.length < 2 ? 'disabled' : ''} aria-label="Previous part">${I.chevL()}</button>
      <button type="button" class="nr-pager__btn" data-act="part-nav" data-mark="${esc(uniq[(i + 1) % uniq.length].mark)}" ${uniq.length < 2 ? 'disabled' : ''} aria-label="Next part">${I.chevR()}</button>
      <span class="nr-drawer__crumb">Part ${i + 1} of ${uniq.length} on ${unitName} ${layout.idx + 1}</span>`);
    const where = layout.kind === 'plate'
      ? `Nested in ${job.id} · ${unitName} ${layout.idx + 1} · at ${n(piece.x)}, ${n(piece.y)} on ${n(layout.w)} × ${n(layout.h)}`
      : `Nested in ${job.id} · ${unitName} ${layout.idx + 1} · ${n(piece.x)} – ${n(piece.x + piece.lengthMm)} mm of ${n(layout.stockMm)}`;
    const ph = info.phase;
    const kv = [
      ['Length', layout.kind === 'plate' ? `${n(piece.w)} × ${n(piece.h)} mm` : `${n(info.lengthMm)} mm`],
      ['Quantity', `×${layout.kind === 'plate' ? uniq[i].count : info.qty}`],
      ['Weight', `${n(info.weightKg)} kg`],
      ['Cuts', layout.kind === 'plate' ? `Contour ${n(2 * (piece.w + piece.h))} mm` : 'Saw 2 × 90°'],
      ['Holes', info.holes.n ? `Drill ${info.holes.n} × Ø${info.holes.d}` : 'None'],
      ['Assembly', `${info.asm} ${info.asmName.split(',')[0]} · ${info.asmParts} ${info.asmParts === 1 ? 'part' : 'parts'}`],
      ['Phase', `${ph.no}${ph.name && !/^Phase/.test(ph.name) ? ' · ' + ph.name : ''}${ph.due ? ' · due ' + UI.fmt.dateShort(ph.due) : ''}`],
    ];
    const body = `<h2 class="nr-part__mark">${esc(mark)}</h2>
      <div class="nr-part__desc">${esc(info.desc)} · ${esc(info.profile)} · ${esc(info.material)}</div>
      <div class="nr-part__where">${esc(where)}</div>
      <div class="nr-part__draw">${partDrawing(info, piece, layout)}</div>
      <div class="nr-part__kv">${kv.map(([k, v]) => `<span>${esc(k)}</span><b>${esc(v)}</b>`).join('')}</div>
      <a class="nr-more nr-more--left" href="#/p/${ctx.params.pid}/bom?sel=${encodeURIComponent(info.asm)}">Assembly ${esc(info.asm)} ${I.arrowR()}</a>`;
    const actions = `<span class="nr-spacer"></span>${UI.button({ label: 'Show in model', href: `#/p/${ctx.params.pid}/model?sel=${encodeURIComponent(info.asm)}` })}${UI.button({ label: 'Show in BOM', href: `#/p/${ctx.params.pid}/bom?sel=${encodeURIComponent(mark)}` })}`;
    return drawer(top, body, actions, 'nr-drawer--part');
  }

  function partDrawing(info, piece, layout) {
    if (layout.kind === 'plate') {
      const W = 300, H = 150, sc = Math.min(260 / piece.w, 110 / piece.h);
      const w = piece.w * sc, h = piece.h * sc, x = (W - w) / 2, y = 18;
      const holes = info.holes.n ? [[x + 10, y + 10], [x + w - 10, y + 10], [x + 10, y + h - 10], [x + w - 10, y + h - 10]].map(([cx, cy]) => `<circle cx="${cx}" cy="${cy}" r="3" class="nr-d__hole"/>`).join('') : '';
      return `<div class="nr-d"><div class="nr-d__cap"><span>Plan</span><span>Section</span></div><div class="nr-d__row">
        <svg viewBox="0 0 ${W} ${H + 30}" class="nr-d__elev"><rect x="${x}" y="${y}" width="${w}" height="${h}" class="nr-d__body"/>${holes}
          <line x1="${x}" x2="${x + w}" y1="${y + h + 16}" y2="${y + h + 16}" class="nr-d__dim"/><text x="${W / 2}" y="${y + h + 32}" class="nr-d__txt" text-anchor="middle">${n(piece.w)}</text>
          ${info.holes.n ? `<text x="${x}" y="12" class="nr-d__red">${info.holes.n}× Ø${info.holes.d}</text>` : ''}</svg>
        <svg viewBox="0 0 70 150" class="nr-d__sec"><rect x="30" y="20" width="${Math.max(3, layout.thickness / 4)}" height="100" class="nr-d__secfill"/><text x="35" y="142" text-anchor="middle" class="nr-d__txt">PL ${layout.thickness}</text></svg></div></div>`;
    }
    const W = 330, x0 = 14, x1 = 316, y0 = 40, h = 60;
    const g = (cx) => { let o = ''; for (let c = 0; c < 2; c++) for (let rr = 0; rr < 4; rr++) o += `<circle cx="${cx + c * 7}" cy="${y0 + 12 + rr * 12}" r="2.6" class="nr-d__hole"/>`; return o; };
    const holes = info.holes.n ? g(x0 + 8) + g(x1 - 22) : '';
    const dims = profileDims(info.profile);
    let sec;
    if (dims.type === 'RHS') sec = '<rect x="15" y="25" width="40" height="80" class="nr-d__secline" rx="3"/><rect x="20" y="30" width="30" height="70" class="nr-d__secline" rx="2"/>';
    else if (dims.type === 'U') sec = '<path d="M50 25H18v80h32M50 31H24v68h26" class="nr-d__secline"/>';
    else sec = '<path d="M10 25h50M10 30h50M10 25v5M60 25v5M33 30v70M37 30v70M10 100h50M10 105h50M10 100v5M60 100v5" class="nr-d__secline"/>';
    return `<div class="nr-d"><div class="nr-d__cap"><span>Elevation</span><span>Section</span></div><div class="nr-d__row">
      <svg viewBox="0 0 ${W} 150" class="nr-d__elev">
        <text x="${x0}" y="24" class="nr-d__txt">90°</text><text x="${x1}" y="24" class="nr-d__txt" text-anchor="end">90°</text>
        ${info.holes.n ? `<text x="${x0 + 42}" y="24" class="nr-d__red">${info.holes.n}× Ø${info.holes.d}</text>` : ''}
        <rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${h}" class="nr-d__body"/><line x1="${x0}" x2="${x1}" y1="${y0 + 6}" y2="${y0 + 6}" class="nr-d__thin"/><line x1="${x0}" x2="${x1}" y1="${y0 + h - 6}" y2="${y0 + h - 6}" class="nr-d__thin"/>
        <line x1="${(x0 + x1) / 2}" x2="${(x0 + x1) / 2}" y1="${y0 - 12}" y2="${y0 + h + 12}" class="nr-d__center"/>${holes}
        <line x1="${x0}" x2="${x1}" y1="${y0 + h + 28}" y2="${y0 + h + 28}" class="nr-d__dim"/><line x1="${x0}" x2="${x0}" y1="${y0 + h + 22}" y2="${y0 + h + 34}" class="nr-d__dim"/><line x1="${x1}" x2="${x1}" y1="${y0 + h + 22}" y2="${y0 + h + 34}" class="nr-d__dim"/>
        <text x="${(x0 + x1) / 2}" y="${y0 + h + 46}" text-anchor="middle" class="nr-d__txt nr-d__txt--b">${n(info.lengthMm)}</text></svg>
      <svg viewBox="0 0 70 150" class="nr-d__sec">${sec}<text x="35" y="128" text-anchor="middle" class="nr-d__txt">${esc(info.profile)}</text></svg></div></div>`;
  }

  /* ------------------------------------------------------------------ preview overlays (15a / 15b / 15d) */
  const HATCH = `<defs>
    <pattern id="nr-hb" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="8" height="8" fill="#f2f8ff"/><line x1="0" y1="0" x2="0" y2="8" stroke="#8cc8ff" stroke-width="1.2"/></pattern>
    <pattern id="nr-hg" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#ececec"/><line x1="0" y1="0" x2="0" y2="6" stroke="#9a9a9a" stroke-width="1"/></pattern></defs>`;

  function barSvg(job, l, sel) {
    const W = 1072, H = 620, x0 = 175, x1 = 1015, s = (x1 - x0) / l.stockMm;
    const dims = profileDims(l.profile);
    const nm = dims.type === 'RHS' ? ['Top', 'Side', 'Bottom'] : ['Top flange', 'Web', 'Bottom flange'];
    const strips = [{ y: 178, h: 64, name: `${nm[0]} (${dims.b})`, fl: true }, { y: 266, h: 152, name: `${nm[1]} (${dims.h})` }, { y: 442, h: 64, name: `${nm[2]} (${dims.b})`, fl: true }];
    let o = `<svg class="nr-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${HATCH}`;
    strips.forEach((st) => { o += `<text x="24" y="${st.y + st.h / 2 + 4}" class="nr-svg__lbl">${esc(st.name)}</text>`; });
    l.pieces.forEach((p) => {
      const x = x0 + p.x * s, w = p.lengthMm * s, isSel = p.mark === sel;
      const info = partInfo(job, p.mark, p, l);
      o += `<g class="nr-svg__piece ${isSel ? 'is-sel' : ''}" data-pv-sel="${esc(p.mark)}"><title>${esc(p.mark)} · ${n(p.lengthMm)} mm</title>`;
      strips.forEach((st) => {
        o += `<rect x="${x.toFixed(1)}" y="${st.y}" width="${w.toFixed(1)}" height="${st.h}" class="nr-svg__part ${p.pulled ? 'is-pulled' : ''}"/>`;
        if (info.holes.n && st.fl && w > 40) {
          [x + 5, x + w - 26].forEach((gx) => [0.32, 0.72].forEach((fy) => { for (let c = 0; c < 3; c++) o += `<circle cx="${(gx + c * 8 + 3).toFixed(1)}" cy="${st.y + st.h * fy}" r="3.4" class="nr-svg__hole"/>`; }));
        }
        if (info.holes.n && !st.fl && w <= 260 && w > 40) {
          [[x + 14, st.y + 36], [x + w - 14, st.y + 36], [x + 14, st.y + st.h - 36], [x + w - 14, st.y + st.h - 36]].forEach(([cx, cy]) => { o += `<circle cx="${cx.toFixed(1)}" cy="${cy}" r="3.4" class="nr-svg__hole"/>`; });
        }
      });
      const web = strips[1];
      if (w > 260) {
        o += `<text x="${(x + 70).toFixed(1)}" y="${web.y + 30}" class="nr-svg__tiny">◆ ${esc(info.asm)} / ${esc(p.mark)}</text>`;
        o += `<text x="${(x + w / 2).toFixed(1)}" y="${web.y + web.h / 2 + 5}" text-anchor="middle" class="nr-svg__plbl ${p.pulled ? 'is-pulled' : ''}">${esc(p.mark)} · ${n(p.lengthMm)} · Ph ${p.phase}</text>`;
      } else if (w > 50) {
        o += `<text x="${(x + w / 2).toFixed(1)}" y="${web.y + web.h / 2 - 4}" text-anchor="middle" class="nr-svg__plbl ${p.pulled ? 'is-pulled' : ''}">${esc(p.mark)}</text>
          <text x="${(x + w / 2).toFixed(1)}" y="${web.y + web.h / 2 + 16}" text-anchor="middle" class="nr-svg__psub ${p.pulled ? 'is-pulled' : ''}">${n(p.lengthMm)} · Ph ${p.phase}</text>`;
      }
      o += '</g>';
    });
    const rx = x0 + l.restStart * s, rw = Math.max(0, x1 - rx);
    if (rw > 0.5) {
      strips.forEach((st) => { o += `<rect x="${rx.toFixed(1)}" y="${st.y}" width="${rw.toFixed(1)}" height="${st.h}" class="${l.remnant ? 'nr-svg__rem' : 'nr-svg__scrap'}"/>`; });
      if (l.remnant && rw > 60) o += `<text x="${(rx + rw / 2).toFixed(1)}" y="${strips[1].y + strips[1].h / 2 + 4}" text-anchor="middle" class="nr-svg__rlbl">Remnant ${n(l.restMm)}</text>`;
      else o += `<text x="${x1 + 8}" y="${strips[1].y + strips[1].h / 2 + 4}" class="nr-svg__lbl">${l.remnant ? 'Remnant' : 'Scrap'}</text>`;
    }
    // cuts + axis
    const ticks = [{ v: 0, a: 'start' }];
    l.pieces.forEach((p, i) => {
      const c = p.x + p.lengthMm, cx = x0 + c * s;
      o += `<line x1="${cx.toFixed(1)}" x2="${cx.toFixed(1)}" y1="160" y2="524" class="nr-svg__cut"/>
        <line x1="${(cx - 6).toFixed(1)}" x2="${(cx + 6).toFixed(1)}" y1="160" y2="160" class="nr-svg__cut"/><line x1="${(cx - 6).toFixed(1)}" x2="${(cx + 6).toFixed(1)}" y1="524" y2="524" class="nr-svg__cut"/>
        <text x="${cx.toFixed(1)}" y="150" text-anchor="middle" class="nr-svg__cutlbl">90°</text>`;
      if (i === 0) o += `<text x="${(cx - 18).toFixed(1)}" y="150" text-anchor="end" class="nr-svg__tiny">Kerf ${KERF}</text>`;
      ticks.push({ v: c, a: 'end' });
      if (i < l.pieces.length - 1 || l.restMm > 0) ticks.push({ v: c + KERF, a: 'start' });
    });
    ticks.push({ v: l.stockMm, a: 'start' });
    o += `<line x1="${x0}" x2="${x1}" y1="560" y2="560" class="nr-svg__axis"/>`;
    let lastEnd = -1e9;
    const lbls = [];
    ticks.forEach((t, i) => {
      const tx = x0 + t.v * s;
      o += `<line x1="${tx.toFixed(1)}" x2="${tx.toFixed(1)}" y1="554" y2="566" class="nr-svg__axis"/>`;
      const last = i === ticks.length - 1;
      const a = last ? 'middle' : t.a;
      const lx = a === 'end' ? tx - 3 : a === 'start' ? tx + 3 : tx;
      const est = 38;
      const left = a === 'end' ? lx - est : a === 'middle' ? lx - est / 2 : lx;
      if (left < lastEnd + 4) { if (!last) return; lbls.pop(); }
      lastEnd = left + est;
      lbls.push(`<text x="${lx.toFixed(1)}" y="584" text-anchor="${a}" class="nr-svg__tick">${n(t.v)}</text>`);
    });
    o += lbls.join('');
    return o + '</svg>';
  }

  function plateSvg(job, l, sel) {
    const W = 1072, H = 560, x0 = 90, y0 = 150, s = 940 / l.w, ph = l.h * s;
    let o = `<svg class="nr-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${HATCH}`;
    o += `<line x1="${x0}" x2="${x0 + l.w * s}" y1="128" y2="128" class="nr-svg__axis"/>`;
    for (let v = 0; v <= l.w; v += 500) {
      const tx = x0 + v * s;
      o += `<line x1="${tx}" x2="${tx}" y1="${v % 1000 ? 124 : 120}" y2="132" class="nr-svg__axis"/>`;
      if (v % 1000 === 0) o += `<text x="${tx}" y="112" text-anchor="middle" class="nr-svg__tick">${n(v)}</text>`;
    }
    o += `<line x1="66" x2="66" y1="${y0}" y2="${y0 + ph}" class="nr-svg__axis"/>`;
    for (let v = 0; v <= l.h; v += 500) {
      const ty = y0 + v * s;
      o += `<line x1="${v % 1000 ? 62 : 58}" x2="70" y1="${ty}" y2="${ty}" class="nr-svg__axis"/>`;
      if (v % 1000 === 0) o += `<text x="52" y="${ty + 4}" text-anchor="end" class="nr-svg__tick">${n(v)}</text>`;
    }
    o += `<rect x="${x0}" y="${y0}" width="${l.w * s}" height="${ph}" class="nr-svg__plate"/>`;
    l.pieces.forEach((p) => {
      const x = x0 + p.x * s, y = y0 + p.y * s, w = p.w * s, h = p.h * s, isSel = p.mark === sel;
      o += `<g class="nr-svg__piece ${isSel ? 'is-sel' : ''}" data-pv-sel="${esc(p.mark)}"><title>${esc(p.mark)} · ${n(p.w)} × ${n(p.h)}</title>
        <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" class="nr-svg__ppart ${p.pulled ? 'is-pulled' : ''}"/>`;
      if (w > 40 && h > 30) [[x + 7, y + 7], [x + w - 7, y + 7], [x + 7, y + h - 7], [x + w - 7, y + h - 7]].forEach(([cx, cy]) => { o += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="2.6" class="nr-svg__phole"/>`; });
      if (w > 46 && h > 18) o += `<text x="${(x + w / 2).toFixed(1)}" y="${(y + h / 2 + 4).toFixed(1)}" text-anchor="middle" class="nr-svg__pplbl ${p.pulled ? 'is-pulled' : ''}">${esc(p.mark)}</text>`;
      else if (h > 46 && w > 12) o += `<text transform="translate(${(x + w / 2 + 4).toFixed(1)} ${(y + h / 2).toFixed(1)}) rotate(-90)" text-anchor="middle" class="nr-svg__pplbl">${esc(p.mark)}</text>`;
      o += '</g>';
    });
    if (l.remnantW) {
      const rx = x0 + (l.w - l.remnantW) * s + 4, rw = l.remnantW * s - 6;
      o += `<rect x="${rx}" y="${y0 + 3}" width="${rw}" height="${ph - 6}" class="nr-svg__rem"/>
        <text x="${rx + rw / 2}" y="${y0 + ph / 2 - 10}" text-anchor="middle" class="nr-svg__rlbl">Remnant</text>
        <text x="${rx + rw / 2}" y="${y0 + ph / 2 + 6}" text-anchor="middle" class="nr-svg__rlbl">${n(l.remnantW)} × ${n(l.h)}</text>
        <text x="${rx + rw / 2}" y="${y0 + ph / 2 + 22}" text-anchor="middle" class="nr-svg__rlbl">reusable</text>
        <line x1="${rx}" x2="${rx + rw}" y1="${y0 + ph + 20}" y2="${y0 + ph + 20}" class="nr-svg__remdim"/><line x1="${rx}" x2="${rx}" y1="${y0 + ph + 14}" y2="${y0 + ph + 26}" class="nr-svg__remdim"/><line x1="${rx + rw}" x2="${rx + rw}" y1="${y0 + ph + 14}" y2="${y0 + ph + 26}" class="nr-svg__remdim"/>
        <text x="${rx + rw / 2}" y="${y0 + ph + 42}" text-anchor="middle" class="nr-svg__rlbl">${n(l.remnantW)}</text>`;
    }
    return o + '</svg>';
  }

  /** Labels over the static 3D render (positions match the exported Figma image: long part, short part, two cuts, rest) */
  function label3d(l) {
    const a = l.pieces[0], b = l.pieces[1];
    const t = (p) => `${esc(p.mark)} · ${n(p.lengthMm)} · Ph ${p.phase}`;
    return `${a ? `<span class="nr-3d__lbl" style="left:44.7%;top:36%">${t(a)}</span>` : ''}
      ${b ? `<span class="nr-3d__lbl ${b.pulled ? 'is-pulled' : ''}" style="left:84.3%;top:20.2%">${t(b)}</span>` : ''}
      <span class="nr-3d__lbl is-cut" style="left:72.8%;top:67.5%">Cut 90°</span><span class="nr-3d__lbl is-cut" style="left:85.7%;top:63.8%">Cut 90°</span>
      <span class="nr-3d__lbl is-muted" style="left:90.3%;top:60.5%">${l.restMm > 20 ? (l.remnant ? 'Remnant' : 'Scrap') : ''}</span>`;
  }

  function previewHtml(ctx, job, lays, l) {
    const q = ctx.query;
    const isPlate = l.kind === 'plate';
    const view = !isPlate && q.view === '3d' ? '3d' : '2d';
    const uniq = uniqueParts(l);
    const sel = (q.sel && uniq.some((u) => u.mark === q.sel)) ? q.sel : (uniq[0] && uniq[0].mark);
    const i = lays.indexOf(l);
    const base = `#/p/${ctx.params.pid}/nesting/${job.id}/preview/`;
    const qs = (extra) => { const p = new URLSearchParams(Object.assign({}, view === '3d' ? { view: '3d' } : {}, extra || {})).toString(); return p ? '?' + p : ''; };
    const prev = lays[(i - 1 + lays.length) % lays.length], next = lays[(i + 1) % lays.length];
    const locked = (job.lockedBars || []).includes(l.id);
    const title = isPlate ? `${l.id} · PL ${l.thickness} · ${n(l.w)} × ${n(l.h)} mm` : `${l.id} · ${l.profile} · ${n(l.stockMm)} mm`;
    const sub = isPlate
      ? `${job.id} · ${pct(l.fill)}% used · ${l.pieces.length} parts · ${l.remnantW ? `reusable remnant ${n(l.remnantW)} × ${n(l.h)}` : 'no remnant'}`
      : `${job.id} · ${pct(l.fill)}% used · ${l.pieces.length} ${l.pieces.length === 1 ? 'part' : 'parts'} · ${l.remnant ? 'remnant' : 'scrap'} ${n(l.restMm)} mm`;
    const selPiece = l.pieces.find((p) => p.mark === sel);
    const info = selPiece ? partInfo(job, sel, selPiece, l) : null;
    const cards = uniq.map((u) => {
      const inf = partInfo(job, u.mark, u.piece, l);
      const meta = isPlate ? `${n(u.piece.w)} × ${n(u.piece.h)} · ×${u.count} · ${inf.holes.n} holes` : `${n(u.piece.lengthMm)} mm · ${inf.holes.n} holes`;
      const pidq = ctx.params.pid;
      return `<div class="nr-pvcard ${u.mark === sel ? 'is-sel' : ''}">
        <a class="nr-pvcard__main" href="${base}${l.slug}${qs({ sel: u.mark })}"><span><b>${esc(u.mark)}</b><small>${esc(meta)}</small></span><span class="nr-phpill ${u.piece.pulled ? 'is-light' : 'is-soft'}">Ph ${u.piece.phase}</span></a>
        <span class="nr-pvcard__links"><a href="#/p/${pidq}/bom?sel=${encodeURIComponent(u.mark)}" title="Show ${esc(u.mark)} in the BOM">Show in BOM</a><a href="#/p/${pidq}/model?sel=${encodeURIComponent(inf.asm)}" title="Show assembly ${esc(inf.asm)} in the model">Show in model</a></span></div>`;
    }).join('');
    const ops = info ? (isPlate
      ? [['Cut contour', `${n(2 * (selPiece.w + selPiece.h))} mm`], ['Holes', `${info.holes.n} × Ø${info.holes.d}`], ['Mark', `${info.asm} / ${sel}`]]
      : [['Saw', '2 × 90°'], ['Drill', info.holes.n ? `${info.holes.n} × Ø${info.holes.d}` : '—'], ['Mark', `${info.asm} / ${sel}`]]) : [];
    const canvas = view === '3d'
      ? `<div class="nr-canvas nr-canvas--3d"><div class="nr-seg nr-seg--sm nr-3d__presets">${['Iso', 'Top', 'Side', 'End'].map((v) => `<button type="button" class="${(q.cam || 'Iso') === v ? 'is-active' : ''}" data-pv-cam="${v}">${v}</button>`).join('')}</div>
          <div class="nr-tools nr-tools--col"><button type="button" class="${state.barPan ? '' : 'is-active'}" data-pv-tool="rotate" title="Drag to orbit" aria-pressed="${!state.barPan}">${I.rotate()}</button><button type="button" class="${state.barPan ? 'is-active' : ''}" data-pv-tool="move" title="Drag to pan" aria-pressed="${!!state.barPan}">${I.move()}</button><button type="button" data-pv-zoom="in" title="Zoom in">${I.plus(14)}</button><button type="button" data-pv-zoom="out" title="Zoom out">${I.minus()}</button><button type="button" data-pv-zoom="fit" title="Fit">${I.expand()}</button></div>
          <div class="nr-bar3d" data-bar3d></div>
          <div class="nr-bar3d__hint">Drag to orbit · Right-drag to pan · Scroll to zoom · Click a part to select it</div></div>`
      : `<div class="nr-canvas"><div class="nr-tools"><button type="button" data-pv-zoom="out" title="Zoom out">${I.minus()}</button><button type="button" data-pv-zoom="fit" title="Fit">${I.expand()}</button><button type="button" data-pv-zoom="in" title="Zoom in">${I.plus(14)}</button></div>
          <div class="nr-canvas__scroll"><div class="nr-canvas__inner" style="transform:scale(${state.zoom})">${isPlate ? plateSvg(job, l, sel) : barSvg(job, l, sel)}</div></div>
          ${isPlate ? `<div class="nr-legend nr-legend--pv"><span class="nr-legend__item"><i class="nr-sw nr-sw--white"></i>Part</span>${l.pieces.some((p) => p.pulled) ? `<span class="nr-legend__item"><i class="nr-sw nr-sw--pulled"></i>Phase ${pulledPhase(job).no} part · pulled forward</span>` : ''}<span class="nr-legend__item"><i class="nr-sw nr-sw--cut"></i>Cut path</span><span class="nr-legend__item"><i class="nr-sw nr-sw--rem"></i>Reusable remnant</span><span class="nr-legend__item"><i class="nr-sw nr-sw--scrap"></i>Scrap</span></div>` : ''}</div>`;
    return `<div class="scrim nr-pvscrim ${Date.now() - state.pvClosedAt < 400 ? 'no-anim' : ''}" data-pv-scrim>
      <div class="nr-preview" role="dialog" aria-modal="true" aria-label="${esc(title)}">
        <header class="nr-preview__head"><div class="nr-preview__title"><h2>${esc(title)}</h2><span>${esc(sub)}</span></div><span class="nr-spacer"></span>
          <div class="nr-pager"><a class="nr-pager__btn" href="${base}${prev.slug}${qs()}" aria-label="Previous">${I.chevL()}</a><span>${i + 1} of ${lays.length}</span><a class="nr-pager__btn" href="${base}${next.slug}${qs()}" aria-label="Next">${I.chevR()}</a></div>
          ${isPlate ? '' : `<div class="nr-seg"><a class="${view === '2d' ? 'is-active' : ''}" href="${base}${l.slug}${view === '3d' ? '?' + new URLSearchParams({ sel }).toString() : ''}">2D unfolded</a><a class="${view === '3d' ? 'is-active' : ''}" href="${base}${l.slug}?view=3d&sel=${encodeURIComponent(sel)}">3D</a></div>`}
          <button type="button" class="nr-iconbtn" data-pv-close aria-label="Close preview">${I.close(20)}</button></header>
        <div class="nr-preview__body"><div class="nr-preview__main">${canvas}</div>
          <aside class="nr-preview__side"><h3>Parts on this ${isPlate ? 'plate' : 'bar'}</h3><div class="nr-pvcards">${cards}</div>
            ${info ? `<div class="nr-pvops"><h3>${esc(sel)} · operations</h3>${ops.map(([k, v]) => `<div><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('')}
              <a class="nr-more nr-more--left nr-pvlink" href="#/p/${ctx.params.pid}/nesting/${job.id}?part=${encodeURIComponent(sel)}">Part details ${I.arrowR()}</a></div>` : ''}</aside></div>
        <footer class="nr-preview__foot"><button type="button" class="btn btn--tertiary" data-pv-lock="${esc(l.id)}" title="${locked ? 'Unlock' : 'Lock'}: ${locked ? 'this layout may change' : 'keep this layout as is'} on re-run">${locked ? I.unlock(16) : I.lock(16)}<span>${locked ? 'Unlock' : 'Lock'} ${isPlate ? 'plate' : 'bar'}</span></button>${UI.button({ label: 'Close', attrs: 'data-pv-close' })}</footer>
      </div></div>`;
  }

  /* ------------------------------------------------------------------ the route */
  function jobView(ctx, previewSlug) {
    const { pid, jobId } = ctx.params;
    const q = ctx.query;
    const p = Store.project(pid);
    if (!p) return { redirect: '/projects' };
    const base = {
      crumbs: [{ label: 'Projects', href: '#/projects' }, { label: p.name, href: `#/p/${pid}/overview` }, { label: 'Nesting', href: `#/p/${pid}/nesting` }, { label: jobId }],
      title: p.name, tabs: { projectId: pid, active: 'nesting' },
    };
    const job = Data.job(jobId);
    if (!job) return Object.assign(base, { html: `<div class="todo">Nesting job <b>${esc(jobId)}</b> does not exist (any more). <a class="link" href="#/p/${pid}/nesting">All nesting jobs</a></div>` });
    if (job.projectId !== pid) return { redirect: `/p/${job.projectId}/nesting/${job.id}` };
    if (state.lastProject !== pid) { state.lastProject = pid; Shell.touchProject(pid); }

    // a declined "re-run without pulled parts" that has not finished (e.g. page reloaded) resumes here
    if (job.status === 'rejected' && job.decline && job.decline.option === 'rerun' && !job.rerun && state.rerunning[job.id] == null) startRerun(job);
    const editing = q.edit && ['review', 'rejected'].includes(job.status);
    const lays = job.status === 'calculating' ? [] : layoutsFor(job, editing ? 'normal' : displayMode(job));
    const selMark = q.part || null;
    let html, panel;
    if (job.status === 'calculating') html = calculatingContent(ctx, job);
    else if (editing) html = editContent(ctx, job, lays);
    else if (job.status === 'review') html = reviewContent(ctx, job, lays, selMark);
    else if (job.status === 'rejected') html = rejectedContent(ctx, job, lays, selMark);
    else html = selMark ? detailContent(ctx, job, lays, selMark) : approvedContent(ctx, job, lays, selMark);

    if (selMark && lays.length) panel = partPanel(ctx, job, lays, selMark);
    else if (editing) panel = editPanel(job);
    else if (q.panel === 'activity' || job.status === 'rejected') panel = activityPanel(job);
    else if (job.status === 'review') panel = reviewPanel(job, lays);
    else if (['approved', 'sent', 'closed'].includes(job.status)) panel = machinePanel(job, lays);

    const keep = state.keep;
    state.keep = false;
    return Object.assign(base, {
      crumbs: base.crumbs.slice(0, 3).concat({ label: job.id }),
      html: `<div class="nr-page">${html}</div>`, panel, panelClass: 'nr-panel', keepScroll: keep,
      mount: (root) => mount(root, ctx, job, lays, previewSlug),
    });
  }

  function mount(root, ctx, job, lays, previewSlug) {
    const handlers = [];
    const on = (target, type, sel, fn) => {
      const h = (e) => { const el = e.target.closest(sel); if (el && target.contains(el)) fn(e, el); };
      target.addEventListener(type, h); handlers.push([target, type, h]);
    };
    const pid = ctx.params.pid;
    const jobPath = `/p/${pid}/nesting/${job.id}`;
    const q = ctx.query;

    on(root, 'click', '[data-act]', (e, el) => {
      const act = el.dataset.act;
      const fresh = Data.job(job.id) || job;
      switch (act) {
        case 'approve': return approve(fresh, el);
        case 'decline': return openDecline(fresh);
        case 'edit': return go(jobPath + '?edit=1');
        case 'toggle-without': state.without[job.id] = !state.without[job.id]; return rerender();
        case 'show-all': state.showAll[job.id] = !state.showAll[job.id]; return rerender();
        case 'export': return exportNc(fresh, lays);
        case 'download-all':
          UI.toast(`Preparing ${job.parts} NC files…`);
          return UI.simulate(1100).then(() => { download(`${job.id}_all-NC-files.txt`, ncBundle(fresh, lays)); UI.toast('Download ready', 'success'); });
        case 'send': return confirmSend(fresh);
        case 'rerun-job': return openRerunJob(fresh);
        case 'restore-run': return restorePrevious(fresh);
        case 'stock': return UI.toast('The stock module is not part of this prototype');
        case 'queue': return UI.toast('Machine queue opens in the machine dashboard (not in this prototype)');
        case 'more': return moreMenu(el, fresh);
        case 'part': e.preventDefault(); return Router.setQuery({ part: el.dataset.mark });
        case 'part-nav': state.keep = true; return Router.setQuery({ part: el.dataset.mark });
        case 'close-panel': {
          if (q.part) { state.keep = true; return Router.setQuery({ part: null }); }
          if (q.edit) return closeEdit(fresh);
          if (q.panel) { state.keep = true; return Router.setQuery({ panel: null }); }
          return go(`/p/${pid}/nesting?job=${job.id}`);
        }
        case 'lock': {
          const id = el.dataset.bar;
          mutateJob(job.id, (j) => { const l = j.lockedBars || (j.lockedBars = []); const i = l.indexOf(id); i >= 0 ? l.splice(i, 1) : l.push(id); });
          return rerender();
        }
        case 'unlock-all': mutateJob(job.id, (j) => { j.lockedBars = []; }); return rerender();
        case 'remove-parts': {
          const d = getDraft(fresh);
          d.removed.push(...(state.partsSel[job.id] || []));
          state.partsSel[job.id] = [];
          d.dirty = true;
          return rerender();
        }
        case 'parts-all': state.partsAll = !state.partsAll; return rerender();
        case 'sug-all': { const d = getDraft(fresh); d.sugSel = d.sugSel.length === 14 ? [] : Array.from({ length: 14 }, (_, i) => i); d.dirty = true; return rerender(); }
        case 'sug-more': state.sugMore = !state.sugMore; return rerender();
        case 'toggle-remnants': { const d = getDraft(fresh); d.useRemnants = !d.useRemnants; d.dirty = true; el.classList.toggle('is-on', d.useRemnants); return markDirty(root); }
        case 'discard': return closeEdit(fresh);
        case 'rerun': return runEdit(fresh);
        default: return undefined;
      }
    });

    // pieces: click → part drawer; keyboard too
    on(root, 'click', '[data-piece]', (e, el) => { e.preventDefault(); e.stopPropagation(); state.keep = true; Router.setQuery({ part: el.dataset.piece }); });
    on(root, 'keydown', '[data-piece]', (e, el) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); state.keep = true; Router.setQuery({ part: el.dataset.piece }); } });
    // hovering a piece highlights every occurrence of that mark (same part on other bars / table)
    on(root, 'mouseover', '[data-piece]', (e, el) => { UI.$$(`[data-piece="${CSS.escape(el.dataset.piece)}"]`, root).forEach((x) => x.classList.add('is-hover')); });
    on(root, 'mouseout', '[data-piece]', (e, el) => { UI.$$('.nr-piece.is-hover', root).forEach((x) => x.classList.remove('is-hover')); });
    // click on empty track (scrap / remnant) → preview
    on(root, 'click', '[data-preview-track]', (e, el) => { if (!e.target.closest('[data-piece]')) location.hash = el.dataset.previewTrack.slice(1); });
    // filters
    on(root, 'change', '[data-filter]', (e, el) => { const f = state.filters[job.id] || (state.filters[job.id] = { a: 'all', show: 'all' }); f[el.dataset.filter] = el.value; state.showAll[job.id] = false; rerender(); });

    // edit mode inputs
    if (q.edit) {
      const d = getDraft(job);
      on(root, 'input', '[data-parts-search]', (e, el) => {
        state.partsQuery = el.value;
        clearTimeout(state._t);
        state._t = setTimeout(() => { rerender(); const s = UI.$('[data-parts-search]'); if (s) { s.focus(); s.setSelectionRange(s.value.length, s.value.length); } }, 250);
      });
      on(root, 'change', '[data-part-cb]', (e, el) => {
        const sel = state.partsSel[job.id] || (state.partsSel[job.id] = []);
        const m = el.dataset.partCb, i = sel.indexOf(m);
        el.checked ? (i < 0 && sel.push(m)) : (i >= 0 && sel.splice(i, 1));
        rerender();
      });
      on(root, 'change', '[data-parts-all]', (e, el) => {
        const marks = UI.$$('[data-part-cb]', root).map((x) => x.dataset.partCb);
        state.partsSel[job.id] = el.checked ? marks : [];
        rerender();
      });
      on(root, 'change', '[data-parts-clear]', () => { state.partsSel[job.id] = []; rerender(); });
      on(root, 'change', '[data-sug]', (e, el) => {
        const i = +el.dataset.sug, k = d.sugSel.indexOf(i);
        el.checked ? (k < 0 && d.sugSel.push(i)) : (k >= 0 && d.sugSel.splice(k, 1));
        d.dirty = true; rerender();
      });
      on(root, 'change', '[data-stock]', (e, el) => {
        const v = el.dataset.stock;
        if (v === 'custom') {
          if (!el.checked) d.custom = '';
          const inp = UI.$('[data-set="custom"]', root);
          inp.disabled = !el.checked;
          if (el.checked) inp.focus();
        } else {
          const i = d.stock.map(String).indexOf(v);
          el.checked ? (i < 0 && d.stock.push(isNaN(+v) ? v : +v)) : (i >= 0 && d.stock.splice(i, 1));
        }
        el.closest('.nr-ccheck').classList.toggle('is-checked', el.checked);
        d.dirty = true; markDirty(root);
      });
      on(root, 'input', '[data-set]', (e, el) => {
        const k = el.dataset.set;
        if (el.type === 'radio') { if (!el.checked) return; UI.$$('.nr-radio', root).forEach((r) => r.classList.toggle('is-checked', r.contains(el))); }
        d[k] = el.type === 'number' ? +el.value : el.value;
        d.dirty = true; markDirty(root);
      });
      on(root, 'change', '[data-set]', (e, el) => {
        const k = el.dataset.set;
        if (el.type === 'radio') { if (!el.checked) return; UI.$$('.nr-radio', root).forEach((r) => r.classList.toggle('is-checked', r.contains(el))); }
        d[k] = el.type === 'number' ? +el.value : el.value;
        d.dirty = true; markDirty(root);
      });
    }

    // preview overlay
    let pvEl = null, onKey = null, bar3d = null;
    if (previewSlug) {
      const l = lays.find((x) => x.slug === previewSlug);
      if (!l) { setTimeout(() => go(jobPath, true), 0); }
      else {
        const holder = document.createElement('div');
        holder.innerHTML = previewHtml(ctx, job, lays, l);
        pvEl = holder.firstElementChild;
        document.body.appendChild(pvEl);
        const host3d = pvEl.querySelector('[data-bar3d]');
        if (host3d && window.Viewer3D && Viewer3D.bar) {
          const sel = new URLSearchParams(location.hash.split('?')[1] || '').get('sel') || (l.pieces[0] && l.pieces[0].mark);
          const segs = l.pieces.map((p) => ({ x0: p.x, x1: p.x + p.lengthMm, kind: 'part', mark: p.mark, label: `${p.mark} · ${n(p.lengthMm)} · Ph ${p.phase}`,
            color: p.pulled ? '#a9c8e8' : '#c9ced4', textColor: p.pulled ? '#00549b' : '#333' }));
          if (l.restMm > 0) segs.push({ x0: l.restStart + (l.pieces.length ? KERF : 0), x1: l.stockMm, kind: 'rest', label: `${l.remnant ? 'Remnant' : 'Scrap'} ${n(l.restMm)}`, color: l.remnant ? '#e4e7ea' : '#efe6d8' });
          const cuts = l.pieces.map((p) => p.x + p.lengthMm + KERF / 2);
          state.barCam = state.barCam && state.barCam.slug === l.slug ? state.barCam : { slug: l.slug };
          if (q.cam && !state.barCam.yaw) Object.assign(state.barCam, Viewer3D.BAR_PRESETS[q.cam.toLowerCase()] || {}, { zoom: 1, panX: 0, panY: 0 });
          bar3d = Viewer3D.bar(host3d, { stockMm: l.stockMm, profile: profileDims(l.profile), segments: segs, cuts, selected: sel, camera: state.barCam, panMode: !!state.barPan,
            onPick: (mark) => { if (mark && mark !== sel) { state.keep = true; Router.setQuery({ sel: mark }); } } });
        }
        const close = () => go(jobPath + (q.part ? '?part=' + encodeURIComponent(q.part) : ''), true);
        pvEl.addEventListener('click', (e) => {
          if (e.target === pvEl || e.target.closest('[data-pv-close]')) return close();
          const z = e.target.closest('[data-pv-zoom]');
          if (z && bar3d) { const d = z.dataset.pvZoom; if (d === 'fit') bar3d.fit(); else bar3d.zoomBy(d === 'in' ? 1.4 : 1 / 1.4); return; }
          if (z) {
            state.zoom = z.dataset.pvZoom === 'in' ? Math.min(3, state.zoom * 1.25) : z.dataset.pvZoom === 'out' ? Math.max(0.5, state.zoom / 1.25) : 1;
            const inner = pvEl.querySelector('.nr-canvas__inner, .nr-3d__stage');
            if (inner) inner.style.transform = `scale(${state.zoom})`;
            return;
          }
          const cam = e.target.closest('[data-pv-cam]');
          if (cam && bar3d) {
            pvEl.querySelectorAll('[data-pv-cam]').forEach((b) => b.classList.toggle('is-active', b === cam));
            state.barCamName = cam.dataset.pvCam; return bar3d.view(cam.dataset.pvCam.toLowerCase());
          }
          if (cam) { state.keep = true; return Router.setQuery({ cam: cam.dataset.pvCam === 'Iso' ? null : cam.dataset.pvCam }); }
          const tool = e.target.closest('[data-pv-tool]');
          if (tool && bar3d) {
            state.barPan = tool.dataset.pvTool === 'move'; bar3d.update({ panMode: state.barPan });
            pvEl.querySelectorAll('[data-pv-tool]').forEach((b) => { const on = (b.dataset.pvTool === 'move') === state.barPan; b.classList.toggle('is-active', on); b.setAttribute('aria-pressed', on); });
            return undefined;
          }
          const lk = e.target.closest('[data-pv-lock]');
          if (lk) {
            const id = lk.dataset.pvLock;
            let nowLocked = false;
            mutateJob(job.id, (j) => { const a = j.lockedBars || (j.lockedBars = []); const i = a.indexOf(id); if (i >= 0) a.splice(i, 1); else { a.push(id); nowLocked = true; } });
            UI.toast(`${id} ${nowLocked ? 'locked · kept as is on re-run' : 'unlocked'}`);
            return rerender();
          }
          const g = e.target.closest('[data-pv-sel]');
          if (g) { state.keep = true; return Router.setQuery({ sel: g.dataset.pvSel }); }
          return undefined;
        });
        onKey = (e) => {
          if (e.key === 'Escape') close();
          if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !e.target.closest('.v3d-canvas')) {
            const a = pvEl.querySelectorAll('.nr-pager .nr-pager__btn')[e.key === 'ArrowLeft' ? 0 : 1];
            if (a) location.hash = a.getAttribute('href').slice(1);
          }
        };
        document.addEventListener('keydown', onKey);
      }
    }

    return () => {
      handlers.forEach(([t, type, h]) => t.removeEventListener(type, h));
      if (bar3d) bar3d.destroy();
      if (pvEl) { pvEl.remove(); state.pvClosedAt = Date.now(); } else state.zoom = 1;
      if (onKey) document.removeEventListener('keydown', onKey);
      UI.$$('.nr-menu').forEach((m) => m.remove());
    };
  }

  function markDirty(root) {
    const el = UI.$('.nr-result-state', root);
    if (el) { el.textContent = 'Outdated · re-run to update'; el.classList.add('nr-amber'); }
  }

  function closeEdit(job, force) {
    const d = state.drafts[job.id];
    const leave = () => { delete state.drafts[job.id]; state.partsSel[job.id] = []; go(`/p/${job.projectId}/nesting/${job.id}`); };
    if (!d || !d.dirty || force) return leave();
    UI.modal({
      title: 'Discard changes?', body: '<p>Your changes to the job settings and parts are not applied. The last nesting result stays as it is.</p>',
      actions: [{ label: 'Keep editing' }, { label: 'Discard', kind: 'primary', onClick: (close) => { close(); leave(); } }],
    });
    return undefined;
  }

  function moreMenu(anchor, job) {
    UI.$$('.nr-menu').forEach((m) => m.remove());
    const r = anchor.getBoundingClientRect();
    const menu = document.createElement('div');
    menu.className = 'nr-menu';
    const items = [['activity', 'View activity'], ['pdf', 'Download PDF report']].concat(canRerun(job) ? [['rerun', 'Re-run nesting…']] : []).concat([['dup', 'Duplicate job']]);
    menu.innerHTML = items.map(([k, t]) => `<button type="button" role="menuitem" data-m="${k}">${t}</button>`).join('');
    const up = r.top > window.innerHeight / 2;
    menu.style.left = Math.min(r.left, window.innerWidth - 220) + 'px';
    menu.style.top = (up ? r.top - 8 : r.bottom + 6) + 'px';
    if (up) menu.style.transform = 'translateY(-100%)';
    document.body.appendChild(menu);
    menu.querySelector('button').focus();
    const shut = () => { menu.remove(); document.removeEventListener('mousedown', off); document.removeEventListener('keydown', esc1); anchor.focus(); };
    const off = (e) => { if (!menu.contains(e.target)) shut(); };
    const esc1 = (e) => { if (e.key === 'Escape') { e.stopPropagation(); shut(); } };
    setTimeout(() => document.addEventListener('mousedown', off), 0);
    document.addEventListener('keydown', esc1);
    menu.setAttribute('role', 'menu');
    menu.addEventListener('click', (e) => {
      const b = e.target.closest('[data-m]');
      if (!b) return;
      menu.remove(); document.removeEventListener('mousedown', off); document.removeEventListener('keydown', esc1);
      if (b.dataset.m === 'activity') { state.keep = true; Router.setQuery({ panel: 'activity', part: null }); }
      if (b.dataset.m === 'pdf') { UI.toast('Preparing PDF report…'); UI.simulate(900).then(() => UI.toast(`${job.id}_report.pdf downloaded (placeholder)`, 'success')); }
      if (b.dataset.m === 'rerun') openRerunJob(job);
      if (b.dataset.m === 'dup') UI.toast('Duplicating jobs is not part of this prototype');
    });
  }

  Router.add('/p/:pid/nesting/:jobId', (ctx) => {
    if (ctx.params.jobId === 'select' || ctx.params.jobId === 'new') return { redirect: `/p/${ctx.params.pid}/nesting` };
    return jobView(ctx);
  });
  Router.add('/p/:pid/nesting/:jobId/preview/:layout', (ctx) => jobView(ctx, ctx.params.layout));

  // exposed for other screens (e.g. jobs list thumbnails) and debugging
  window.NestingReview = { layoutsFor: (job) => layoutsFor(job, displayMode(job)) };
})();
