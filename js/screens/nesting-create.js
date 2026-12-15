/* Screen module: nesting-create. Owned by one agent: only edit this file, css/screens/nesting-create.css, data/nesting-create.js and assets/nesting-create/.
 *
 * Routes
 *   #/p/:pid/nesting/select            launcher only (?phase= / ?pick=) → setup; selection itself happens in the BOM (overview-bom.js)
 *   #/p/:pid/nesting/new               13 · Setup & recommendation (BOM stays editable, right panel with jobs per material group)
 *   #/p/:pid/nesting/new?step=review   14b · Review recommendations (accept / decline per recommendation, edit / remove jobs)
 *
 * State per project lives in module state and sessionStorage ('nc-flow-<pid>') so it survives reloads.
 * Confirming creates jobs in Store.db.nestingJobs (status 'calculating') and goes to #/p/:pid/nesting.
 */
(function () {
  'use strict';

  const A = 'assets/nesting-create/';
  const ic = (name, size, cls) => `<img src="${A}${name}.svg" alt=""${size ? ` width="${size}" height="${size}"` : ''}${cls ? ` class="${cls}"` : ''}>`;
  const esc = UI.esc;
  const num = (n) => UI.fmt.num(Math.round(n * 10) / 10);
  const t1 = (kg) => (kg / 1000).toFixed(1) + ' t';
  const pct = (x) => Math.round(x * 100) + '%';
  const sum = (arr, fn) => arr.reduce((s, x) => s + (fn(x) || 0), 0);
  const uniq = (arr) => Array.from(new Set(arr));
  const hash = (s) => { let h = 7; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
  const ME = 'S. de Vries';

  /* ================================================================== state */
  const F = {};
  const KEY = (pid) => 'nc-flow-' + pid;
  const defaults = () => ({
    sel: {}, expanded: {}, asmOpen: {}, search: '', view: 'assemblies', preview: false,
    settings: { grouping: 'profile', nextPhase: true, remnants: true, goal: 'material' },
    groups: {}, active: null, more: false,
    decisions: {}, partsOff: {}, openRec: {}, removed: {}, reasons: {},
  });
  function flow(pid) {
    if (!F[pid]) {
      let saved = null;
      try { saved = JSON.parse(sessionStorage.getItem(KEY(pid)) || 'null'); } catch (e) { saved = null; }
      F[pid] = Object.assign(defaults(), saved || {});
    }
    return F[pid];
  }
  function save(pid) {
    try { sessionStorage.setItem(KEY(pid), JSON.stringify(F[pid])); } catch (e) { /* ignore */ }
  }
  function resetFlow(pid) {
    F[pid] = defaults();
    try { sessionStorage.removeItem(KEY(pid)); } catch (e) { /* ignore */ }
  }

  /* ================================================================== data helpers */
  function phases(p) {
    return (p.phases || []).map((ph, i) => Object.assign({}, ph, {
      no: ph.no || i + 1,
      label: String(ph.name).replace(/^Phase\s*\d+\s*·\s*/i, ''),
    }));
  }
  const phaseText = (pid, ids) => {
    const phs = phases(Store.project(pid));
    return ids.map((id) => 'Phase ' + ((phs.find((p) => p.id === id) || {}).no || id)).join(', ');
  };

  function asmItems(a, phaseId) {
    return (a.parts && a.parts.length)
      ? a.parts.map((pt) => ({ key: 'p:' + phaseId + ':' + a.mark + '/' + pt.mark, it: pt, asm: a, phaseId }))
      : [{ key: 'a:' + phaseId + ':' + a.mark, it: a, asm: a, phaseId }];
  }
  const phaseItems = (pid, ph) => Data.assemblies(pid, ph.id).flatMap((a) => asmItems(a, ph.id));
  function tri(items, sel) {
    const n = items.filter((x) => sel[x.key]).length;
    return n === 0 ? 'none' : n === items.length ? 'all' : 'some';
  }
  function setItems(f, items, on) { items.forEach((x) => { if (on) f.sel[x.key] = true; else delete f.sel[x.key]; }); }

  function selectedItems(pid, f) {
    const p = Store.project(pid);
    return phases(p).flatMap((ph) => phaseItems(pid, ph).filter((x) => f.sel[x.key]));
  }
  function summary(pid, items) {
    const phs = phases(Store.project(pid));
    const phaseIds = uniq(items.map((x) => x.phaseId));
    const due = phaseIds.map((id) => (phs.find((p) => p.id === id) || {}).due).filter(Boolean).sort()[0];
    return {
      assemblies: uniq(items.map((x) => x.asm.mark)).length,
      parts: sum(items, (x) => x.it.qty || 1),
      kg: sum(items, (x) => (x.it.weightKg || 0) * (x.it.qty || 1)),
      phaseIds, phases: phs.filter((p) => phaseIds.includes(p.id)), due,
    };
  }

  /* ---------- material groups → recommended jobs */
  const isPlate = (prof) => /^PL\b/i.test(String(prof).trim());
  const machines = () => Store.db.machines || [];
  const pickMachine = (kind, pref) => (Data.machine(pref) ? pref : ((machines().find((m) => m.kind === kind) || machines()[0] || {}).id));
  function defaultMachine(prof) {
    if (isPlate(prof)) return pickMachine('plate', 'v310');
    if (/^(IPE|IPN|HE[ABM]|UB|UC|W\d)/i.test(prof)) return pickMachine('bar', 'v808');
    return pickMachine('bar', 'v630');
  }
  const machineLabel = (m) => m ? `${m.name} · ${m.type.toLowerCase()}` : '–';
  const shortMachine = (id) => (Data.machine(id) ? Data.machine(id).name.replace(/^Voortman\s*/, '') : id);
  const PALETTE = ['#b1051d', '#7a5ac8', '#0070ce', '#e08600', '#16a36a', '#5aa3e8', '#8b5cf6', '#e0526a'];
  const BAR_STOCK = [6000, 12000, 15000];
  /** Optimisation goal for a nesting run. eff = change in material use, time = machine time factor. */
  const GOALS = {
    material: { label: 'Material efficiency', short: 'Material', icon: 'M1.5 6h13v4h-13ZM6 6v4M10.5 6v4', eff: 0.04, time: 1.12,
      desc: 'Fewest bars and plates. Mixes parts across assemblies, so more sorting after cutting.' },
    time: { label: 'Production time', short: 'Time', icon: 'M8 4.5V8l2.5 1.5M14 8A6 6 0 1 1 2 8a6 6 0 0 1 12 0Z', eff: -0.05, time: 0.78,
      desc: 'Shortest run. Cuts in assembly order and keeps assemblies together; uses a bit more material.' },
    uptime: { label: 'Machine uptime', short: 'Uptime', icon: 'M2 12.5h12M3.5 12.5V7h3v5.5M9.5 12.5V4h3v8.5', eff: -0.02, time: 0.95,
      desc: 'Keeps every machine busy. Spreads jobs over free machines and batches by profile to cut changeovers.' },
  };
  const goalOf = (f) => GOALS[f.settings.goal] ? f.settings.goal : 'material';
  /** Totals over all (non-removed) jobs if every job used goal k: lets the picker show what each goal does to the numbers */
  function goalTotals(pid, f) {
    const out = {};
    Object.keys(GOALS).forEach((k) => {
      const gs = buildGroups(pid, Object.assign({}, f, { settings: Object.assign({}, f.settings, { goal: k }) })).filter((g) => !g.removed);
      const kg = Math.max(1, sum(gs, (g) => g.kg));
      out[k] = {
        eff: sum(gs, (g) => g.eff * g.kg) / kg, hours: sum(gs, (g) => g.estHours), stock: sum(gs, (g) => g.stockCount), changeovers: sum(gs, (g) => g.changeovers),
        unit: gs.every((g) => g.kind === 'plate') ? 'plates' : gs.some((g) => g.kind === 'plate') ? 'bars/plates' : 'bars',
      };
    });
    return out;
  }
  /** Headline number per goal (shown in its option) */
  const goalHeadline = (k, t) => (k === 'material' ? `~${pct(t.eff)} material use` : k === 'time' ? `${fmtH(t.hours)} machine time` : `${t.changeovers} changeovers`);
  /** "Compared with …" line: what the chosen goal gains and costs against the obvious alternative */
  function goalTradeoff(k, tot) {
    const vs = k === 'material' ? 'time' : 'material';
    const a = tot[k]; const b = tot[vs];
    const item = (delta, txt, goodIfLower) => {
      if (Math.abs(delta) < 0.0001) return '';
      const good = goodIfLower ? delta < 0 : delta > 0;
      return `<span class="${good ? 'is-good' : 'is-cost'}">${delta > 0 ? '+' : '−'}${txt}</span>`;
    };
    const dEff = Math.round(a.eff * 100) - Math.round(b.eff * 100);
    const dStock = a.stock - b.stock;
    const dH = a.hours - b.hours;
    const dC = a.changeovers - b.changeovers;
    const parts = [
      item(dEff, `${Math.abs(dEff)}% material use`, false),
      item(dStock, `${Math.abs(dStock)} ${a.unit}`, true),
      Math.abs(dH) >= 5 / 60 ? item(dH, `${fmtH(Math.abs(dH))} machine time`, true) : '',
      k === 'uptime' ? item(dC, `${Math.abs(dC)} changeovers`, true) : '',
    ].filter(Boolean);
    return parts.length ? `<span class="nc-muted">vs ${esc(GOALS[vs].label.toLowerCase())}:</span> ${parts.join('<i>·</i>')}` : '';
  }
  const fmtH = (h) => { const m = Math.max(5, Math.round(h * 60 / 5) * 5); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; };
  /** Hours already planned per machine from open jobs (for the uptime goal and the load line) */
  function machineLoad() {
    const load = {};
    (Store.db.nestingJobs || []).filter((j) => ['draft', 'calculating', 'review', 'approved'].includes(j.status)).forEach((j) => {
      load[j.machineId] = (load[j.machineId] || 0) + (j.estHours != null ? j.estHours : (j.stockCount || 1) * (j.kind === 'plate' ? 0.6 : 0.25));
    });
    return load;
  }
  const PLATE_STOCK = ['1,500 × 3,000', '2,000 × 6,000', '2,500 × 12,000'];

  function buildGroups(pid, f) {
    const items = selectedItems(pid, f);
    const map = new Map();
    items.forEach((x) => {
      const prof = String(x.it.profile || '');
      const mat = x.it.material || '–';
      const plate = isPlate(prof);
      const mid = defaultMachine(prof);
      const key = f.settings.grouping === 'machine' ? `m:${mid}:${mat}` : plate ? `pl:${mat}` : `b:${prof}:${mat}`;
      let g = map.get(key);
      if (!g) { g = { key, kind: plate ? 'plate' : 'bar', material: mat, profiles: [], items: [], defMachine: mid }; map.set(key, g); }
      g.items.push(x);
      if (!g.profiles.includes(prof)) g.profiles.push(prof);
    });
    const groups = Array.from(map.values());
    groups.forEach((g) => {
      g.parts = sum(g.items, (x) => x.it.qty || 1);
      g.kg = sum(g.items, (x) => (x.it.weightKg || 0) * (x.it.qty || 1));
      g.lenMm = sum(g.items, (x) => (x.it.lengthMm || 0) * (x.it.qty || 1));
      g.phaseIds = uniq(g.items.map((x) => x.phaseId));
      if (g.kind === 'plate') {
        const th = uniq(g.profiles.map((p) => +((p.match(/(\d+)/) || [])[1] || 0)).filter(Boolean)).sort((a, b) => a - b);
        g.profileLabel = 'Plates PL ' + (th.length > 1 ? `${th[0]}–${th[th.length - 1]}` : th[0] || '');
        g.short = 'Plates';
      } else {
        g.profileLabel = g.profiles.length > 2 ? `${g.profiles.slice(0, 2).join(', ')} +${g.profiles.length - 2}` : g.profiles.join(', ');
        g.short = g.profiles.length > 1 ? g.profiles[0] + ' +' + (g.profiles.length - 1) : g.profiles[0];
      }
      g.label = `${g.profileLabel} · ${g.material}`;
    });
    groups.sort((a, b) => (a.kind === b.kind ? b.kg - a.kg : a.kind === 'bar' ? -1 : 1));
    // move plates after the largest bar groups but keep the Figma order feel: bars by weight, plates, then light bar groups
    const base = +String(Data.nextJobId()).replace(/\D/g, '');
    groups.forEach((g, i) => {
      g.color = PALETTE[i % PALETTE.length];
      g.id = 'NJ-' + String(base + i).padStart(3, '0');
      const o = f.groups[g.key] || {};
      g.machineId = o.machineId || g.defMachine;
      g.stock = o.stock || (g.kind === 'plate' ? ['2,000 × 6,000'] : [12000, 15000]);
      g.kerf = o.kerf != null ? o.kerf : (g.kind === 'plate' ? 2 : 3);
      g.minRemnant = o.minRemnant != null ? o.minRemnant : 1000;
      g.removed = !!f.removed[g.key];
      const goal = GOALS[goalOf(f)];
      g.goal = goalOf(f);
      g.eff = Math.min(0.97, 0.72 + (hash(g.key) % 18) / 100 + goal.eff);
      if (g.kind === 'plate') g.stockCount = Math.max(1, Math.ceil(g.kg / (1413 * g.eff)));
      else {
        const stock = Math.max.apply(null, g.stock.length ? g.stock : [12000]);
        g.stockCount = Math.max(1, Math.ceil(g.lenMm / (stock * g.eff)));
      }
      g.kgPerStock = g.kg / g.stockCount;
      // machine time: bars ~2.5 min per piece + 0.4 min per metre; plates ~1.2 min per part + 8 min per sheet
      const baseH = g.kind === 'plate' ? (g.parts * 1.2 + g.stockCount * 8) / 60 : (g.parts * 2.5 + g.lenMm / 1000 * 0.4) / 60;
      g.estHours = baseH * goal.time;
      const asmCount = uniq(g.items.map((x) => x.phaseId + ':' + x.asm.mark)).length;
      g.changeovers = g.goal === 'uptime' ? g.profiles.length : g.goal === 'time' ? g.profiles.length + g.phaseIds.length : g.profiles.length + Math.ceil(asmCount / 6);
    });
    // uptime: give each bar job to the compatible machine with the least planned hours (unless the user picked one)
    const load = machineLoad();
    groups.forEach((g) => {
      const o = f.groups[g.key] || {};
      if (g.goal === 'uptime' && !o.machineId) {
        // only machines that can do the work: I/H sections need holes drilled → beam drilling lines only; light profiles may go anywhere
        const def = Data.machine(g.defMachine);
        const cands = machines().filter((m) => m.kind === g.kind && (!def || def.type !== 'Beam drilling' || m.type === def.type));
        g.uptimeCands = cands.map((m) => m.id);
        if (cands.length) g.machineId = cands.slice().sort((a, b) => (load[a.id] || 0) - (load[b.id] || 0))[0].id;
      }
      g.loadBefore = load[g.machineId] || 0;
      load[g.machineId] = g.loadBefore + g.estHours;
    });
    return groups;
  }

  function buildRecs(pid, f, groups) {
    const recs = [];
    if (!groups.length) return recs;
    const phs = phases(Store.project(pid));
    const maxIdx = Math.max.apply(null, groups.flatMap((g) => g.phaseIds).map((id) => phs.findIndex((p) => p.id === id)));
    const next = phs[maxIdx + 1];
    const bars = groups.filter((g) => g.kind === 'bar').sort((a, b) => b.kg - a.kg);
    const firstBar = bars[0];
    const plate = groups.find((g) => g.kind === 'plate');
    if (f.settings.nextPhase && next) {
      if (firstBar) recs.push(nextPhaseRec(firstBar, next));
      if (plate) recs.push(nextPhaseRec(plate, next));
    }
    if (f.settings.remnants && firstBar && firstBar.stockCount >= 3) recs.push(remnantRec(firstBar));
    const order = groups.map((g) => g.key);
    recs.sort((a, b) => order.indexOf(a.groupKey) - order.indexOf(b.groupKey) || (a.type === 'next' ? -1 : 1));
    return recs;
  }
  function nextPhaseRec(g, next) {
    const h = hash(g.key + next.id);
    const plate = g.kind === 'plate';
    const n = plate ? 60 + (h % 80) : 6 + (h % 10);
    const unit = plate ? 'plates' : 'bars';
    const gain = 0.05 + (h % 5) / 100;
    const effAfter = Math.min(0.97, g.eff + gain);
    const saved = Math.max(1, Math.round(g.stockCount * gain * 1.6));
    const first = g.items[0].it;
    const parts = Array.from({ length: n }, (_, i) => ({
      mark: `P-${next.no}${String(i + 1).padStart(3, '0')}`,
      asm: `${plate ? 'PL' : 'B'}-${next.no}${String(Math.floor(i / 2) + 1).padStart(2, '0')}`,
      name: plate ? 'Plate' : (first.name || 'Part'),
      profile: first.profile,
      lengthMm: first.lengthMm || 1000,
    }));
    const later = Math.max(1, Math.ceil(n / (plate ? 40 : 3)));
    const combined = g.stockCount + later - saved;
    return {
      id: g.key + '|next', type: 'next', groupKey: g.key, unit, next, parts,
      title: `+${n} parts from Phase ${next.no}`,
      effBefore: g.eff, effAfter, saved, kgSaved: saved * g.kgPerStock,
      impacts: [
        `+${n} parts from Phase ${next.no} · ${next.label} (due ${UI.fmt.dateShort(next.due)}) · ${parts[0].asm}…${parts[parts.length - 1].asm}`,
        `Phase ${next.no} parts produced ~2 weeks early · ${combined} ${unit} for ${g.parts + n} parts vs ${g.stockCount} + ${later + 0} later`,
      ],
    };
  }
  function remnantRec(g) {
    return {
      id: g.key + '|rem', type: 'rem', groupKey: g.key, unit: 'bars',
      title: 'Use remnants from stock',
      before: g.stockCount, after: g.stockCount - 2, saved: 2, kgSaved: 400,
      remnants: [{ id: 'R-118', mm: 4200 }, { id: 'R-121', mm: 3650 }, { id: 'R-124', mm: 2900 }],
      impacts: ['Uses remnants R-118, R-121, R-124 from stock (rack B3)', `Reserved for ${g.id} · no longer available to other jobs`],
    };
  }
  /** fraction of a next-phase rec that stays selected (parts can be unchecked) */
  const recRatio = (f, r) => (r.type === 'next' ? (r.parts.length - Object.keys(f.partsOff[r.id] || {}).length) / r.parts.length : 1);

  function effAfterDecisions(f, g, recs) {
    let eff = g.eff;
    recs.filter((r) => r.groupKey === g.key && r.type === 'next' && f.decisions[r.id] === 'accepted')
      .forEach((r) => { eff += (r.effAfter - r.effBefore) * recRatio(f, r); });
    return eff;
  }

  /* ================================================================== shared view bits */
  const cb = (state, attrs = '', extra = '') => `<span class="nc-cb nc-cb--${state} ${extra}" role="checkbox" aria-checked="${state === 'all' ? 'true' : state === 'some' ? 'mixed' : 'false'}" tabindex="0" ${attrs}>${state === 'all' ? ic('check', 16) : ''}</span>`;
  const phaseBadge = (ph, size) => `<span class="nc-phbadge${size ? ' nc-phbadge--' + size : ''}" style="background:${esc(ph.color || '#0070ce')}">${ph.no}</span>`;
  const TONE = { approved: 'ok', sent: 'ok', review: 'warn', rejected: 'bad', calculating: 'info', closed: 'muted' };

  function chip(pid, jobId, label, status) {
    const tone = TONE[(Data.job(jobId) || {}).status || status] || 'muted';
    return `<a class="nc-chip nc-chip--${tone}" href="#/p/${pid}/nesting/${esc(jobId)}" title="Open ${esc(label)}" data-stop><i></i>${esc(label)}${ic('arrow-right', 10)}</a>`;
  }
  function asmChips(pid, a) {
    const own = Data.asmNestRef(pid, a.phaseId, a.mark);
    if (own) return chip(pid, own.jobId, own.jobId, own.status);
    if (a.parts && a.parts.length) {
      const parts = Data.partsWithNest(pid, a, a.parts);
      const jobs = uniq(parts.filter((p) => p.nest).map((p) => p.nest.jobId));
      if (!jobs.length) return '<span class="nc-chip nc-chip--none">Not nested</span>';
      const first = parts.find((p) => p.nest);
      return chip(pid, jobs[0], jobs[0], first.nest.status) + (jobs.length > 1 ? `<span class="nc-chip nc-chip--more">+${jobs.length - 1}</span>` : '');
    }
    if (a.nestJob) return chip(pid, a.nestJob, a.nestJob, a.nestStatus);
    return '<span class="nc-chip nc-chip--none">Not nested</span>';
  }

  /* ---------- toolbar + BOM table (selection mode) */
  function toolbarHtml(pid, f) {
    const p = Store.project(pid);
    return `<div class="nc-toolbar">
      <label class="nc-search">${ic('search', 18)}<input type="search" placeholder="Search mark or profile" value="${esc(f.search)}" data-search></label>
      <button class="nc-tbtn nc-tbtn--icon" data-filter title="Filter">${ic('filter', 18)}</button>
      <button class="nc-tbtn" data-groupby><span class="nc-muted">Group by</span><b>Phase</b>${ic('chevron-down-sm', 13)}</button>
      <div class="nc-seg2">
        <button class="${f.view === 'assemblies' ? 'is-active' : ''}" data-view="assemblies">Assemblies</button>
        <button class="${f.view === 'parts' ? 'is-active' : ''}" data-view="parts">Parts</button>
      </div>
      ${p.warnings ? `<a class="nc-warnchip" href="#/p/${pid}/bom?warnings=1" title="${p.warnings} import warnings">${ic('warning', 16)}<span>${p.warnings}<span class="nc-warnchip__txt"> import warnings</span></span>${ic('arrow-right-warning', 12)}</a>` : ''}
    </div>`;
  }

  function tableHtml(pid, f) {
    const p = Store.project(pid);
    const phs = phases(p);
    const q = (f.search || '').trim().toLowerCase();
    const all = phs.flatMap((ph) => phaseItems(pid, ph));
    const jobs = Data.jobs(pid);
    const match = (a) => !q || [a.mark, a.profile, a.name].concat((a.parts || []).flatMap((x) => [x.mark, x.profile, x.name]))
      .some((v) => String(v || '').toLowerCase().includes(q));

    const rows = phs.map((ph) => {
      const asms = Data.assemblies(pid, ph.id);
      const items = asms.flatMap((a) => asmItems(a, ph.id));
      const st = tri(items, f.sel);
      const open = !!f.expanded[ph.id] || (!!q && asms.some(match));
      const asmCount = ph.assemblies != null ? ph.assemblies : asms.length;
      const partCount = ph.parts != null ? ph.parts : sum(items, (x) => x.it.qty || 1);
      const basePct = ph.nestedPct != null ? ph.nestedPct : Math.round(100 * asms.filter((a) => a.nestJob).length / Math.max(1, asms.length));
      const nestedPct = Data.phaseNested(pid, ph.id, partCount, basePct).nestedPct;
      const warns = ph.warnings != null ? ph.warnings : asms.filter((a) => (a.warnings || []).length).length;
      const nJobs = jobs.filter((j) => (j.phaseIds || []).includes(ph.id)).length;
      let out = `<div class="nc-phase ${open ? 'is-open' : ''} ${st !== 'none' ? 'is-sel' : ''}" data-phase-row="${ph.id}" style="--ph:${esc(ph.color || '#0070ce')}">
        ${cb(st, `data-cb-phase="${ph.id}"`)}
        <button class="nc-twisty" data-toggle-phase="${ph.id}" aria-label="Expand phase">${ic('chevron-down-sm', 13)}</button>
        ${phaseBadge(ph)}
        <b class="nc-phase__name">${esc(ph.label)}</b>
        <span class="nc-due">${ic('calendar', 12)}${esc(UI.fmt.dateShort(ph.due))}</span>
        <span class="nc-muted">${num(asmCount)} asm · ${num(partCount)} parts</span>
        <span class="nc-nested"><span class="nc-prog"><i style="width:${nestedPct}%"></i></span>${nestedPct}% nested</span>
        ${warns ? `<span class="nc-warnbadge">${ic('warning-sm', 14)}${warns}</span>` : ''}
        <span class="nc-spacer"></span>
        <button class="nc-link nc-nestphase" data-nest-phase="${ph.id}">Nest phase</button>
        ${nJobs ? `<a class="nc-link" href="#/p/${pid}/nesting" data-stop>Nesting jobs (${nJobs})${ic('arrow-right', 12)}</a>` : ''}
      </div>`;
      if (!open) return out;
      const shown = asms.filter(match);
      shown.forEach((a) => {
        const its = asmItems(a, ph.id);
        const ast = tri(its, f.sel);
        const hasParts = !!(a.parts && a.parts.length);
        const aOpen = hasParts && (f.view === 'parts' || f.asmOpen[a.mark] !== false);
        out += `<div class="nc-row nc-row--asm ${ast !== 'none' ? 'is-sel' : ''}" data-row-asm="${esc(a.mark)}" data-phase="${ph.id}">
          <span class="nc-c">${cb(ast, `data-cb-asm="${esc(a.mark)}" data-phase="${ph.id}"`)}</span>
          <span class="nc-c nc-mark">${hasParts ? `<button class="nc-twisty nc-twisty--sm ${aOpen ? '' : 'is-closed'}" data-toggle-asm="${esc(a.mark)}">${ic('chevron-down-sm', 13)}</button>` : '<span class="nc-twisty nc-twisty--sm is-closed nc-twisty--ghost">' + ic('chevron-down-sm', 13) + '</span>'}<span class="nc-mark__txt"><b>${esc(a.mark)}</b><small class="nc-mark__name" title="${esc(a.name)}">${esc(a.name)}</small></span></span>
          <span class="nc-c nc-ell" title="${esc(a.name)}">${esc(a.name)}</span>
          <span class="nc-c">${esc(a.profile)}</span>
          <span class="nc-c">${esc(a.material)}</span>
          <span class="nc-c nc-r">${num(a.lengthMm)}</span>
          <span class="nc-c nc-r">${num(a.qty)}</span>
          <span class="nc-c nc-r">${num(a.weightKg)}</span>
          <span class="nc-c nc-chips">${asmChips(pid, a)}</span>
          <span class="nc-c nc-quick"><a class="nc-qbtn" href="#/p/${pid}/model?sel=${encodeURIComponent(a.mark)}" title="View in model" data-stop>${ic('model', 16)}</a><button class="nc-qbtn" data-more="${esc(a.mark)}" title="More">${ic('kebab', 16)}</button></span>
        </div>`;
        if (aOpen) {
          Data.partsWithNest(pid, a, a.parts).forEach((pt) => {
            const k = 'p:' + ph.id + ':' + a.mark + '/' + pt.mark;
            const on = !!f.sel[k];
            out += `<div class="nc-row nc-row--part ${on ? 'is-sel' : ''}" data-row-item="${esc(k)}">
              <span class="nc-c">${cb(on ? 'all' : 'none', `data-cb-item="${esc(k)}"`)}</span>
              <span class="nc-c nc-mark nc-mark--part"><span class="nc-mark__txt">${esc(pt.mark)}<small class="nc-mark__name" title="${esc(pt.name)}">${esc(pt.name)}</small></span></span>
              <span class="nc-c nc-ell" title="${esc(pt.name)}">${esc(pt.name)}</span>
              <span class="nc-c">${esc(pt.profile)}</span>
              <span class="nc-c">${esc(pt.material)}</span>
              <span class="nc-c nc-r">${num(pt.lengthMm)}</span>
              <span class="nc-c nc-r">${num(pt.qty)}</span>
              <span class="nc-c nc-r">${num(pt.weightKg)}</span>
              <span class="nc-c nc-chips">${pt.nest ? chip(pid, pt.nest.jobId, pt.nest.jobId + (pt.nest.slot ? ' · ' + pt.nest.slot : ''), pt.nest.status) : '<span class="nc-chip nc-chip--none">Not nested</span>'}</span>
              <span class="nc-c nc-quick"><a class="nc-qbtn" href="#/p/${pid}/model?sel=${encodeURIComponent(a.mark)}" title="View in model" data-stop>${ic('model', 16)}</a><button class="nc-qbtn" data-more="${esc(pt.mark)}" title="More">${ic('kebab', 16)}</button></span>
            </div>`;
          });
        }
      });
      if (!shown.length && q) out += '<div class="nc-showall nc-muted">No assemblies match your search in this phase</div>';
      else if (asmCount > asms.length && !q) out += `<a class="nc-showall" href="#/p/${pid}/bom">Show all ${num(asmCount)} assemblies in phase ${ph.no}${ic('arrow-right', 12)}</a>`;
      return out;
    }).join('');

    return `<div class="nc-table">
      <div class="nc-head">
        <span class="nc-c">${cb(tri(all, f.sel), 'data-cb-all')}</span>
        <span class="nc-c">Mark</span><span class="nc-c">Name</span><span class="nc-c">Profile</span><span class="nc-c">Material</span>
        <span class="nc-c nc-r">Length (mm)</span><span class="nc-c nc-r">Qty</span><span class="nc-c nc-r">Weight (kg)</span><span class="nc-c">Nesting</span><span class="nc-c"></span>
      </div>
      ${rows}
    </div>`;
  }

  function projectSummaryHtml(p) {
    const pct = Data.projectNestedPct(p);
    const nested = Math.round(p.parts * pct / 100);
    return `<div class="nc-psum">
      <span>Phases <b>${(p.phases || []).length}</b></span><span>Assemblies <b>${num(p.assemblies)}</b></span>
      <span>Parts <b>${num(p.parts)}</b></span><span>Nested <b>${num(nested)} (${pct}%)</b></span>
      <span>Total weight <b>${t1(p.weightKg)}</b></span>
    </div>`;
  }

  /* ---------- setup panel (screen 13) */
  function setupPanelHtml(pid, f) {
    const items = selectedItems(pid, f);
    const s = summary(pid, items);
    const groups = buildGroups(pid, f);
    const recs = buildRecs(pid, f, groups);
    const title = s.phases.length === 1 ? 'Phase ' + s.phases[0].no : s.phases.length ? s.phases.map((p) => p.no).join(', ').replace(/^/, 'Phases ') : '';
    if (!groups.length) {
      return `<div class="nc-side">
        <div class="nc-side__head"><div class="nc-side__row"><h2>New nesting jobs</h2><span class="nc-spacer"></span><button class="nc-x" data-cancel title="Close">${ic('close', 20)}</button></div></div>
        <div class="nc-side__body"><div class="nc-empty">Nothing selected. Tick phases, assemblies or parts in the table to see the recommended jobs.</div></div>
        <div class="nc-side__foot"><span class="nc-muted nc-sm">Select parts first</span><span class="nc-spacer"></span><button class="btn btn--secondary" disabled title="Select parts in the table first">Create draft jobs</button><button class="btn btn--primary" disabled title="Select parts in the table first">Start nesting</button></div>
      </div>`;
    }
    const g = groups.find((x) => x.key === f.active) || groups[0];
    const m = Data.machine(g.machineId);
    const mismatch = m && m.kind !== g.kind;
    const next = (() => { const r = recs.find((x) => x.type === 'next'); return r ? r.next : null; })();
    const n = groups.length;
    const tot = goalTotals(pid, f);
    const cmp = goalTradeoff(goalOf(f), tot);
    return `<div class="nc-side">
      <div class="nc-side__head">
        <div class="nc-side__row"><h2>New nesting jobs · ${esc(title)}</h2><span class="nc-spacer"></span><button class="nc-x" data-cancel title="Cancel and go back to the BOM" aria-label="Cancel">${ic('close', 20)}</button></div>
        <div class="nc-muted nc-sm">${num(s.parts)} selected parts · ${t1(s.kg)}${s.due ? ' · due ' + UI.fmt.dateShort(s.due) : ''}</div>
      </div>
      <div class="nc-side__body">
        <div class="nc-goal" role="radiogroup" aria-label="Optimize for">
          <div class="nc-goal__title"><b>Optimize for</b><small>Applies to all ${n} job${n === 1 ? '' : 's'}</small></div>
          <div class="nc-goal__opts">${Object.keys(GOALS).map((k) => { const G = GOALS[k]; const on = goalOf(f) === k; return `<button type="button" class="nc-goal__opt ${on ? 'is-active' : ''}" role="radio" aria-checked="${on}" data-goal="${k}" title="${esc(G.desc)}">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${G.icon}"/></svg><b>${G.label}</b><small>${goalHeadline(k, tot[k])}</small></button>`; }).join('')}</div>
          <small class="nc-goal__desc">${esc(GOALS[goalOf(f)].desc)}</small>
          ${cmp ? `<div class="nc-goal__cmp">${cmp}</div>` : ''}
        </div>
        <div class="nc-groups">
          ${groups.map((x) => `<button class="nc-group ${x.key === g.key ? 'is-active' : ''}" data-group="${esc(x.key)}">
            <i style="background:${x.color}"></i>
            <span class="nc-group__txt"><b>${esc(x.label)}</b><small>${x.id} · ${num(x.parts)} parts · ${t1(x.kg)}</small></span>
            <span class="nc-spacer"></span>
            ${recs.some((r) => r.groupKey === x.key) ? `<span class="nc-recdot" title="Has recommendations">${ic('recommend', 12)}</span>` : ''}
            <span class="nc-group__m">${esc(shortMachine(x.machineId))}</span>
            ${ic(x.key === g.key ? 'chev-right-red' : 'chev-right', 14)}
          </button>`).join('')}
        </div>

        <div class="nc-jobtitle"><b>${g.id} · ${esc(g.label)}</b><span class="nc-pill"><i></i>Draft</span></div>
        <div class="nc-expect" title="Estimate before nesting · highlighted: what ${esc(GOALS[g.goal].label.toLowerCase())} optimizes">
          <div class="${g.goal === 'material' ? 'is-goal' : ''}"><small>Material use</small><b>~${pct(g.eff)}</b></div>
          <div class="${g.goal === 'material' ? 'is-goal' : ''}"><small>${g.kind === 'plate' ? 'Plates' : 'Bars'}</small><b>${num(g.stockCount)}</b></div>
          <div class="${g.goal === 'time' ? 'is-goal' : ''}"><small>Machine time</small><b>${fmtH(g.estHours)}</b></div>
          <div class="${g.goal === 'uptime' ? 'is-goal' : ''}"><small>Changeovers</small><b>${g.changeovers}</b></div>
        </div>

        <label class="nc-field"><span>Machine</span>
          <span class="nc-selectwrap"><select class="nc-select" data-machine>
            ${machines().map((mm) => `<option value="${mm.id}" ${mm.id === g.machineId ? 'selected' : ''}>${esc(machineLabel(mm))}</option>`).join('')}
          </select>${ic('select-chevron', 16)}</span>
          <span class="nc-loadline">${g.goal === 'uptime' && !(f.groups[g.key] || {}).machineId
            ? ((g.uptimeCands || []).length > 1
              ? `Picked the least busy machine · planned now: ${g.uptimeCands.map((id) => `${esc(shortMachine(id))} ${fmtH(machineLoad()[id] || 0)}`).join(' · ')}`
              : `Only ${esc(shortMachine(g.machineId))} can ${g.kind === 'plate' ? 'cut these plates' : 'drill ' + esc(g.short || 'these profiles')} · ${fmtH(g.loadBefore)} planned before this job`)
            : `${esc(shortMachine(g.machineId))}: ${fmtH(g.loadBefore)} planned before this job`}</span>
          ${mismatch ? `<span class="nc-warnline">${ic('warning-sm', 14)}${esc(m.name)} is a ${esc(m.type.toLowerCase())} machine; ${g.kind === 'plate' ? 'plates' : 'bars'} usually go to ${esc(shortMachine(g.defMachine))}.</span>` : ''}
        </label>

        <div class="nc-field"><span>${g.kind === 'plate' ? 'Plate sizes (mm)' : 'Stock lengths'} · ${esc(g.label)}</span>
          <div class="nc-stock">
            ${(g.kind === 'plate' ? PLATE_STOCK : BAR_STOCK).map((v) => {
              const on = g.stock.includes(v);
              return `<span class="nc-check" data-stock="${esc(v)}">${cb(on ? 'all' : 'none')}${g.kind === 'plate' ? esc(v) : num(v) + ' mm'}</span>`;
            }).join('')}
          </div>
        </div>

        <button class="nc-more ${f.more ? 'is-open' : ''}" data-more-settings>More settings · kerf, remnants, grouping${ic('chevron-down-md', 16)}</button>
        ${f.more ? `<div class="nc-moregrid">
          <label class="nc-field"><span>Kerf (mm)</span><input class="nc-input" type="number" min="0" step="0.5" value="${g.kerf}" data-kerf></label>
          <label class="nc-field"><span>Keep remnants ≥ (mm)</span><input class="nc-input" type="number" min="0" step="100" value="${g.minRemnant}" data-minrem></label>
          <label class="nc-field nc-field--wide"><span>Material grouping · all jobs</span>
            <span class="nc-selectwrap"><select class="nc-select" data-grouping>
              <option value="profile" ${f.settings.grouping === 'profile' ? 'selected' : ''}>One job per profile and grade</option>
              <option value="machine" ${f.settings.grouping === 'machine' ? 'selected' : ''}>One job per machine and grade</option>
            </select>${ic('select-chevron', 16)}</span></label>
        </div>` : ''}

        <div class="nc-recset">
          <div class="nc-recset__title">${ic('sparkle', 16)}<b>Recommendations</b></div>
          <div class="nc-toggle-row" data-setting="nextPhase">
            <span class="nc-toggle ${f.settings.nextPhase ? 'is-on' : ''}" role="switch" aria-checked="${f.settings.nextPhase}"></span>
            <span><b>Look for parts from the next phase (same material)</b><small>${next ? `Phase ${next.no} · ${esc(next.label)} · ${esc(g.label)} only` : 'No later phase in this project'}</small></span>
          </div>
          <div class="nc-toggle-row" data-setting="remnants">
            <span class="nc-toggle ${f.settings.remnants ? 'is-on' : ''}" role="switch" aria-checked="${f.settings.remnants}"></span>
            <span><b>Use remnants from stock</b><small>Remnants ≥ ${num(g.minRemnant)} mm of the same profile and grade</small></span>
          </div>
        </div>
      </div>
      <div class="nc-side__foot">
        <span class="nc-spacer"></span>
        <button class="btn btn--secondary" data-draft>Create ${n} draft job${n === 1 ? '' : 's'}</button>
        <button class="btn btn--primary" data-start>Start nesting (${n} job${n === 1 ? '' : 's'})</button>
      </div>
      <div class="nc-calc hidden" data-calc><div class="nc-calc__box"><div class="spinner"></div><b>Calculating ${n} nesting job${n === 1 ? '' : 's'}…</b><div class="progress"><span style="width:0%"></span></div><small class="nc-muted">Grouping parts per material and checking stock</small></div></div>
    </div>`;
  }

  /* ---------- review recommendations (screen 14b) */
  function recCardHtml(pid, f, r, g) {
    const d = f.decisions[r.id] || null;
    const ratio = recRatio(f, r);
    const m = shortMachine(g.machineId);
    const head = `<div class="nc-card__head">
      <div><div class="nc-card__title">${g.id} ${esc(g.label)} · ${esc(m)}</div>
        <div class="nc-muted nc-sm">${r.type === 'next'
          ? `${esc(phaseText(pid, g.phaseIds))} · ${num(g.parts)} parts · ${g.kind === 'plate' ? 'plates ' + esc(g.stock.join(' / ')) + ' mm' : 'stock ' + g.stock.map(num).join(' / ') + ' mm'}${f.decisions[g.key + '|rem'] === 'accepted' ? ' + 3 remnants' : ''}`
          : 'Use reusable remnants from stock instead of new bars'}</div></div>
      <span class="nc-spacer"></span>
      ${!d ? '<span class="nc-openpill"><i></i>Open</span>' : ''}
      <div class="nc-decide ${d ? 'is-' + d : ''}">
        <button data-decide="${esc(r.id)}|declined">${ic('x', 16)}Decline</button>
        <button data-decide="${esc(r.id)}|accepted">${ic(d === 'accepted' ? 'check-white' : 'check-dark', 16)}Accept</button>
      </div>
    </div>`;
    if (d === 'declined') {
      const would = r.type === 'next'
        ? `Would have given ${pct(r.effBefore)} → ${pct(r.effAfter)} · −${r.saved} ${r.unit} · −${t1(r.kgSaved)} · +${r.parts.length} ${g.kind === 'plate' ? 'plate ' : ''}parts from Phase ${r.next.no} · ${esc(r.next.label)} (due ${UI.fmt.dateShort(r.next.due)}) produced ~2 weeks early`
        : `Would have given −${r.saved} new bars · −0.4 t scrap · uses remnants ${r.remnants.map((x) => x.id).join(', ')}`;
      return `<div class="nc-card nc-card--declined">${head}
        <div class="nc-would">${would}</div>
        <div class="nc-reason"><span class="nc-muted">Reason</span><span>${esc(f.reasons[r.id] || defaultReason(r, g))}</span><span class="nc-spacer"></span><button class="nc-link" data-reason="${esc(r.id)}">Change reason</button></div>
      </div>`;
    }
    const open = !!f.openRec[r.id];
    let gain;
    if (r.type === 'next') {
      const after = r.effBefore + (r.effAfter - r.effBefore) * ratio;
      gain = `<div class="nc-gain">
        <div class="nc-cmp"><span class="nc-muted">Efficiency</span>
          <div class="nc-cmp__row"><span>Before</span><span class="nc-track"><i style="width:${pct(r.effBefore)}"></i></span><b class="nc-muted">${pct(r.effBefore)}</b></div>
          <div class="nc-cmp__row"><span>After</span><span class="nc-track nc-track--ok"><i style="width:${pct(after)}"></i></span><b class="nc-ok">${pct(after)}</b></div>
        </div>
        ${(() => { const nS = Math.max(ratio ? 1 : 0, Math.round(r.saved * ratio)); return `<div class="nc-big"><b>−${nS}</b><span>${nS === 1 ? r.unit.replace(/s$/, '') : r.unit} saved</span></div>`; })()}
        <div class="nc-big"><b>−${t1(r.kgSaved * ratio)}</b><span>steel saved</span></div>
      </div>`;
    } else {
      gain = `<div class="nc-gain">
        <div class="nc-cmp"><span class="nc-muted">New bars from stock</span>
          <div class="nc-cmp__row"><span>Before</span><span class="nc-track"><i style="width:100%"></i></span><b class="nc-muted">${r.before} bars</b></div>
          <div class="nc-cmp__row"><span>After</span><span class="nc-track nc-track--ok"><i style="width:${Math.round(100 * r.after / r.before)}%"></i></span><b class="nc-ok">${r.after} bars</b></div>
        </div>
        <div class="nc-big"><b>−${r.saved}</b><span>new bars</span></div>
        <div class="nc-big"><b>−0.4 t</b><span>scrap</span></div>
      </div>`;
    }
    const impact = `<div class="nc-impact"><div class="nc-overline">Impact &amp; trade-off</div>
      ${r.impacts.map((t, i) => `<div class="nc-impact__row"><i class="${i ? 'is-warn' : ''}"></i><span>${esc(t)}</span></div>`).join('')}</div>`;
    let toggle;
    let detail = '';
    if (r.type === 'next') {
      const off = f.partsOff[r.id] || {};
      const selN = r.parts.length - Object.keys(off).length;
      toggle = `<div class="nc-ptoggle"><button class="nc-link" data-openrec="${esc(r.id)}">${open ? 'Hide' : 'Show'} ${r.parts.length} parts${ic('chevron-down-red', 16, open ? 'is-up' : '')}</button><span class="nc-spacer"></span><span class="nc-muted nc-sm">${selN} of ${r.parts.length} selected</span></div>`;
      if (open) {
        const half = Math.ceil(r.parts.length / 2);
        const col = (list, start) => `<div>${list.map((pt, i) => {
          const idx = start + i;
          return `<div class="nc-prow" data-recpart="${esc(r.id)}|${idx}">${cb(off[idx] ? 'none' : 'all')}<b>${esc(pt.mark)}</b><span class="nc-ell">${esc(pt.asm)} ${esc(pt.name)} · ${esc(pt.profile)}</span><span class="nc-spacer"></span><span>${num(pt.lengthMm)} mm</span><span class="nc-phpill">Ph ${r.next.no} · ${esc(UI.fmt.dateShort(r.next.due).slice(0, 5))}</span></div>`;
        }).join('')}</div>`;
        detail = `<div class="nc-plist">
          <div class="nc-plist__head"><span class="nc-check" data-recall="${esc(r.id)}">${cb(selN === r.parts.length ? 'all' : selN ? 'some' : 'none')}Select all</span><span class="nc-muted nc-sm">Uncheck parts to accept the recommendation partially</span></div>
          <div class="nc-plist__grid">${col(r.parts.slice(0, half), 0)}${col(r.parts.slice(half), half)}</div>
        </div>`;
      }
    } else {
      toggle = `<div class="nc-ptoggle"><button class="nc-link" data-openrec="${esc(r.id)}">${open ? 'Hide' : 'Show'} remnant layouts (${r.remnants.length} bars)${ic('chevron-down-red', 16, open ? 'is-up' : '')}</button></div>`;
      if (open) {
        detail = `<div class="nc-rem">${r.remnants.map((x, i) => {
          const used = [0.62, 0.81, 0.7][i];
          return `<div class="nc-rem__row"><b>${x.id}</b><span class="nc-muted">${num(x.mm)} mm</span><span class="nc-rem__bar"><i style="width:${used * 100}%">${esc(g.items[0].it.mark)}</i><em style="width:${(1 - used) * 100}%"></em></span><span class="nc-muted">${pct(used)} used</span></div>`;
        }).join('')}</div>`;
      }
    }
    return `<div class="nc-card">${head}<div class="nc-card__body">${gain}${impact}</div>${toggle}${detail}</div>`;
  }
  const defaultReason = (r, g) => (r.type === 'next' ? `Phase priority · Phase ${r.next.no} ${g.kind === 'plate' ? 'plates' : 'parts'} not released yet` : 'Remnants reserved for another job');

  function reviewMainHtml(pid, f, groups, recs) {
    const s = summary(pid, selectedItems(pid, f));
    const live = groups.filter((g) => !g.removed);
    const liveRecs = recs.filter((r) => !f.removed[r.groupKey]);
    const ids = live.map((g) => g.id);
    const potBars = sum(liveRecs, (r) => r.saved);
    const potKg = sum(liveRecs, (r) => r.kgSaved);
    const unitTxt = liveRecs.some((r) => r.unit === 'plates') && liveRecs.some((r) => r.unit === 'bars') ? 'bars/plates' : (liveRecs[0] || {}).unit || 'bars';
    const one = s.phases.length === 1 ? s.phases[0] : null;
    const cards = liveRecs.map((r) => recCardHtml(pid, f, r, groups.find((g) => g.key === r.groupKey))).join('');
    const compact = groups.filter((g) => !recs.some((r) => r.groupKey === g.key) || g.removed).map((g) => `
      <div class="nc-compact ${g.removed ? 'is-removed' : ''}">
        <b>${g.id} ${esc(g.label)} · ${esc(shortMachine(g.machineId))}</b><b>${pct(g.eff)}</b>
        <span class="nc-muted">${num(g.parts)} parts · ${g.removed ? 'removed from this batch' : recs.some((r) => r.groupKey === g.key) ? 'recommendations hidden' : 'no recommendations' + (g.eff >= 0.85 ? ' · stock used efficiently' : '')}</span>
        <span class="nc-spacer"></span>
        <button class="nc-link nc-link--dark" data-editjob="${esc(g.key)}">${g.removed ? 'Restore' : 'Edit job'}${ic('arrow-right', 12)}</button>
      </div>`).join('');
    return `<div class="nc-rv">
      <div class="nc-rv__title">
        <a class="nc-back" href="#/p/${pid}/nesting/new">${ic('chev-right-red', 16, 'nc-flip')}Back to setup</a>
        <span class="nc-vdiv"></span>
        <h2>Recommendations · ${one ? 'Phase ' + one.no : s.phases.length + ' phases'}</h2>
        <span class="nc-muted">${one ? esc(one.label) + ' · ' : ''}${s.due ? 'due ' + UI.fmt.dateShort(s.due) + ' · ' : ''}${ids.length ? ids[0] + (ids.length > 1 ? ' – ' + ids[ids.length - 1] : '') : ''}</span>
      </div>
      <div class="nc-rv__summary">
        <b>${liveRecs.length} recommendation${liveRecs.length === 1 ? '' : 's'} · up to ${potBars} ${unitTxt} · ${t1(potKg)} saved</b>
        <span class="nc-spacer"></span>
        <button class="btn btn--secondary" data-decline-all>Decline all</button>
        <button class="btn btn--secondary" data-accept-all>Accept all</button>
      </div>
      ${cards}
      ${compact}
    </div>`;
  }

  function decisionsPanelHtml(pid, f, groups, recs) {
    const liveRecs = recs.filter((r) => !f.removed[r.groupKey]);
    const acc = liveRecs.filter((r) => f.decisions[r.id] === 'accepted');
    const dec = liveRecs.filter((r) => f.decisions[r.id] === 'declined');
    const open = liveRecs.filter((r) => !f.decisions[r.id]);
    const savedUnits = sum(acc, (r) => (r.type === 'next' ? Math.round(r.saved * recRatio(f, r)) : r.saved));
    const savedKg = sum(acc, (r) => r.kgSaved * recRatio(f, r));
    const pulled = acc.filter((r) => r.type === 'next');
    const pulledN = sum(pulled, (r) => Math.round(r.parts.length * recRatio(f, r)));
    const live = groups.filter((g) => !g.removed);
    const unit = acc.every((r) => r.unit === 'plates') && acc.length ? 'plates' : acc.some((r) => r.unit === 'plates') ? 'bars/plates' : 'bars';
    return `<div class="nc-side">
      <div class="nc-side__top"><h2>Your decisions</h2><span class="nc-spacer"></span><a class="nc-x nc-x--box" href="#/p/${pid}/nesting/new" title="Back to setup">${ic('close-sm', 18)}</a></div>
      <div class="nc-side__body nc-side__body--dec">
        <div class="nc-counts">
          <div><b>${acc.length}</b><span>Accepted</span></div><div><b>${dec.length}</b><span>Declined</span></div><div><b>${open.length}</b><span>Open</span></div>
        </div>
        <div class="nc-eff">
          <div class="nc-subhead">Resulting efficiency per job</div>
          ${groups.map((g) => {
            const eff = effAfterDecisions(f, g, recs);
            const gr = recs.filter((r) => r.groupKey === g.key);
            const up = eff > g.eff + 0.001;
            const note = g.removed ? 'removed' : up ? 'was ' + pct(g.eff) : gr.length && gr.every((r) => f.decisions[r.id] === 'declined') ? 'declined · stays' : gr.some((r) => !f.decisions[r.id]) ? 'open' : 'no change';
            return `<div class="nc-eff__row ${g.removed ? 'is-removed' : ''}">
              <button class="nc-eff__name" data-editjob="${esc(g.key)}" title="Edit job">${g.id} · ${esc(g.short)}</button>
              <span class="nc-track nc-track--sm ${up ? 'nc-track--ok' : ''}"><i style="width:${pct(eff)}"></i></span>
              <b class="${up ? 'nc-ok' : ''}">${pct(eff)}</b><span class="nc-muted nc-sm">${note}</span>
            </div>`;
          }).join('')}
        </div>
        <div class="nc-totals">
          <div class="nc-subhead">Totals with your decisions</div>
          <div><span class="nc-muted">Jobs to create</span><b>${live.length} · ${num(sum(live, (g) => g.parts) + pulledN)} parts</b></div>
          <div><span class="nc-muted">Saved</span><b>${savedUnits ? `${savedUnits} ${savedUnits === 1 ? unit.replace(/s(\/|$)/g, "$1") : unit} · ${t1(savedKg)}` : '–'}</b></div>
          ${pulled.length ? `<div><span class="nc-muted">Parts pulled forward</span><b>${pulledN} from Phase ${pulled[0].next.no} · ${esc(pulled[0].next.label)}</b></div>` : ''}
        </div>
        ${open.length ? `<div class="nc-hint"><i></i><span>${open.length} recommendation${open.length === 1 ? ' is' : 's are'} still open (${open.map((r) => groups.find((g) => g.key === r.groupKey).id + (r.type === 'rem' ? ' remnants' : ' next phase')).join(', ')}). If you apply now ${open.length === 1 ? 'it is' : 'they are'} ignored.</span></div>` : ''}
        ${pulled.length ? '<div class="nc-hint nc-hint--info"><i></i><span>Accepted parts move to these jobs; they stay in their own phase in the BOM and are marked \'nested early\'.</span></div>' : ''}
      </div>
      <div class="nc-side__foot nc-side__foot--dec">
        <button class="btn btn--tertiary" data-later>Decide later</button>
        <span class="nc-spacer"></span>
        <button class="btn btn--primary" data-apply ${live.length ? '' : 'disabled'}>Apply decisions</button>
      </div>
    </div>`;
  }

  /* ================================================================== create jobs */
  function createJobs(pid, mode) {
    const f = flow(pid);
    const groups = buildGroups(pid, f).filter((g) => !g.removed);
    if (!groups.length) return;
    const recs = buildRecs(pid, f, groups);
    const now = new Date().toISOString();
    const created = [];
    Store.update((db) => {
      db.nestingJobs = db.nestingJobs || [];
      groups.forEach((g) => {
        const id = Data.nextJobId();
        let eff = g.eff; let parts = g.parts; let stock = g.stockCount; let kg = g.kg;
        const phaseIds = g.phaseIds.slice();
        const activity = [{ at: now, who: ME, text: 'Created from BOM · ' + phaseText(pid, phaseIds) + ' · optimized for ' + GOALS[g.goal].label.toLowerCase() }];
        if (mode === 'draft') activity.push({ at: now, who: ME, text: 'Saved as draft · ' + (Data.machine(g.machineId) || {}).name });
        recs.filter((r) => r.groupKey === g.key).forEach((r) => {
          const d = mode === 'apply' ? f.decisions[r.id] : null;
          if (d === 'accepted') {
            const ratio = recRatio(f, r);
            if (r.type === 'next') {
              const n = Math.round(r.parts.length * ratio);
              eff += (r.effAfter - r.effBefore) * ratio; parts += n; kg += n * (g.kg / Math.max(1, g.parts));
              stock = Math.max(1, stock + Math.ceil(n / (g.kind === 'plate' ? 40 : 3)) - Math.round(r.saved * ratio));
              if (!phaseIds.includes(r.next.id)) phaseIds.push(r.next.id);
              activity.push({ at: now, who: ME, text: `Recommendation accepted · +${n} parts from Phase ${r.next.no}` });
            } else {
              stock = Math.max(1, stock - r.saved);
              activity.push({ at: now, who: ME, text: `Recommendation accepted · remnants ${r.remnants.map((x) => x.id).join(', ')}` });
            }
          } else if (d === 'declined') {
            activity.push({ at: now, who: ME, text: `Recommendation declined · ${r.type === 'next' ? 'next-phase parts' : 'remnants'} · ${f.reasons[r.id] || defaultReason(r, g)}` });
          }
        });
        if (mode === 'later' && recs.some((r) => r.groupKey === g.key)) activity.push({ at: now, who: ME, text: 'Recommendations left open' });
        const job = {
          id, projectId: pid, status: 'calculating', machineId: g.machineId, kind: g.kind, phaseIds,
          material: g.label, stockCount: stock, weightKg: Math.round(kg), efficiency: Math.round(Math.min(0.99, eff) * 100) / 100,
          parts, nested: parts, createdAt: now, activity,
          settings: { stock: g.stock, kerfMm: g.kerf, minRemnantMm: g.minRemnant, grouping: f.settings.grouping, goal: g.goal },
          goal: g.goal, estHours: Math.round(g.estHours * 100) / 100, changeovers: g.changeovers,
          partMarks: g.items.map((x) => x.it.mark),
          // exact BOM keys (marks repeat across phases): 'phaseId|ASM' or 'phaseId|ASM/PART'
          partKeys: g.items.map((x) => x.phaseId + '|' + (x.it === x.asm ? x.asm.mark : x.asm.mark + '/' + x.it.mark)),
        };
        db.nestingJobs.unshift(job);
        created.push(id);
      });
    });
    resetFlow(pid);
    UI.toast(created.length === 1 ? `${created[0]} created` : `${created.length} nesting jobs created · ${created[created.length - 1]}–${created[0]}`, 'success');
    Router.go('/p/' + pid + '/nesting');
  }

  /* ================================================================== routes */
  function applyPhaseQuery(pid, f, query, onlyIfEmpty) {
    if (!query.phase) return;
    const ids = String(query.phase).split(',');
    const p = Store.project(pid);
    if (!onlyIfEmpty || !Object.keys(f.sel).length) {
      f.sel = {};
      phases(p).filter((ph) => ids.includes(ph.id)).forEach((ph) => { setItems(f, phaseItems(pid, ph), true); f.expanded[ph.id] = true; });
      save(pid);
    }
  }
  const stripQuery = (path) => history.replaceState(null, '', '#' + path);
  const crumbs = (p, last) => [{ label: 'Projects', href: '#/projects' }, { label: p.name, href: `#/p/${p.id}/overview` }].concat(last || []);

  /** Wires the shared BOM table + toolbar. refresh() re-renders the dynamic regions without losing scroll. */
  function wireTable(root, pid, refresh) {
    const f = flow(pid);
    const p = Store.project(pid);
    const phs = () => phases(p);
    const ph = (id) => phs().find((x) => x.id === id);
    const asm = (phaseId, mark) => Data.assemblies(pid, phaseId).find((a) => a.mark === mark);
    const commit = () => { save(pid); refresh(); };

    UI.on(root, 'click', '[data-cb-all]', () => {
      const all = phs().flatMap((x) => phaseItems(pid, x));
      setItems(f, all, tri(all, f.sel) !== 'all'); commit();
    });
    UI.on(root, 'click', '[data-cb-phase]', (e, el) => {
      e.stopPropagation();
      const x = ph(el.dataset.cbPhase); const items = phaseItems(pid, x);
      const on = tri(items, f.sel) !== 'all';
      setItems(f, items, on); if (on) f.expanded[x.id] = true; commit();
    });
    UI.on(root, 'click', '[data-nest-phase]', (e, el) => {
      e.stopPropagation();
      const x = ph(el.dataset.nestPhase);
      f.sel = {}; setItems(f, phaseItems(pid, x), true); f.expanded[x.id] = true; commit();
      UI.toast(`Phase ${x.no} selected · ${x.label}`);
    });
    UI.on(root, 'click', '[data-toggle-phase]', (e, el) => { e.stopPropagation(); const id = el.dataset.togglePhase; f.expanded[id] = !f.expanded[id]; commit(); });
    UI.on(root, 'click', '.nc-phase', (e, el) => {
      if (e.target.closest('a,button,[data-cb-phase]')) return;
      const id = el.dataset.phaseRow; f.expanded[id] = !f.expanded[id]; commit();
    });
    UI.on(root, 'click', '[data-toggle-asm]', (e, el) => { e.stopPropagation(); const m = el.dataset.toggleAsm; f.asmOpen[m] = f.asmOpen[m] === false; commit(); });
    const toggleAsm = (row) => {
      const a = asm(row.dataset.phase, row.dataset.rowAsm); if (!a) return;
      const items = asmItems(a, row.dataset.phase);
      setItems(f, items, tri(items, f.sel) !== 'all'); commit();
    };
    UI.on(root, 'click', '[data-cb-asm]', (e, el) => { e.stopPropagation(); toggleAsm(el.closest('[data-row-asm]')); });
    UI.on(root, 'click', '[data-row-asm]', (e, el) => { if (e.target.closest('a,button,[data-stop],.nc-cb')) return; toggleAsm(el); });
    const toggleItem = (k) => { if (f.sel[k]) delete f.sel[k]; else f.sel[k] = true; commit(); };
    UI.on(root, 'click', '[data-cb-item]', (e, el) => { e.stopPropagation(); toggleItem(el.dataset.cbItem); });
    UI.on(root, 'click', '[data-row-item]', (e, el) => { if (e.target.closest('a,button,[data-stop],.nc-cb')) return; toggleItem(el.dataset.rowItem); });
    UI.on(root, 'click', '[data-stop]', (e) => e.stopPropagation());
    UI.on(root, 'click', '[data-more]', (e, el) => { e.stopPropagation(); UI.toast(`${el.dataset.more}: more actions are available in the BOM tab`); });
    UI.on(root, 'click', '[data-filter]', () => UI.toast('Filters are available in the BOM tab'));
    UI.on(root, 'click', '[data-groupby]', () => UI.toast('Selecting for nesting is grouped by phase'));
    UI.on(root, 'click', '[data-view]', (e, el) => { f.view = el.dataset.view; commit(); });
    UI.on(root, 'keydown', '.nc-cb', (e, el) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); el.click(); } });
    let tmr;
    root.addEventListener('input', (e) => {
      if (!e.target.matches('[data-search]')) return;
      f.search = e.target.value;
      clearTimeout(tmr); tmr = setTimeout(() => { save(pid); refresh({ keepToolbar: true }); }, 150);
    });
  }

  /* ---------- selection → setup
   * The separate selection screen (Figma 12) is gone: parts are picked in the BOM itself (floating "Create nesting job" bar)
   * and NestFlow.start() opens the setup with that selection. #/p/:pid/nesting/select stays as a launcher for links:
   *   ?phase=ph2[,ph3]                 whole phases
   *   ?pick=ph2|B-401[,ph2|B-401/P-4011] assemblies or single parts (phase-qualified: Tekla repeats marks per phase)
   *   (none)                           → the BOM, to select there */
  function pickItems(pid, picks) {
    const phs = phases(Store.project(pid));
    return picks.flatMap(({ phaseId, asm, part }) => {
      const cands = phaseId ? phs.filter((ph) => ph.id === phaseId) : phs;
      for (const ph of cands) {
        const a = Data.assemblies(pid, ph.id).find((r) => r.mark === asm);
        if (!a) continue;
        const items = asmItems(a, ph.id);
        return part ? items.filter((x) => x.it.mark === part) : items;
      }
      return [];
    });
  }
  function startFlow(pid, items, phaseIds) {
    resetFlow(pid);
    const f = flow(pid);
    setItems(f, items, true);
    (phaseIds || uniq(items.map((x) => x.phaseId))).forEach((id) => { f.expanded[id] = true; });
    save(pid);
    return f;
  }
  window.NestFlow = {
    /** picks: [{ phaseId, asm, part? }] → opens the setup (13) with exactly that selection */
    start(pid, picks) {
      const items = pickItems(pid, picks);
      if (!items.length) { UI.toast('Nothing to nest in this selection', 'error'); return; }
      startFlow(pid, items);
      Router.go(`/p/${pid}/nesting/new`);
    },
  };
  Router.add('/p/:pid/nesting/select', ({ params, query }) => {
    const pid = params.pid;
    const p = Store.project(pid);
    if (!p) return { redirect: '/projects' };
    if (query.phase) {
      const ids = String(query.phase).split(',');
      const items = phases(p).filter((ph) => ids.includes(ph.id)).flatMap((ph) => phaseItems(pid, ph));
      if (items.length) { startFlow(pid, items, ids); return { redirect: `/p/${pid}/nesting/new` }; }
    }
    if (query.pick) {
      const picks = String(query.pick).split(',').map((k) => { const [phaseId, rest] = k.includes('|') ? k.split('|') : ['', k]; const [asm, part] = rest.split('/'); return { phaseId, asm, part }; });
      const items = pickItems(pid, picks);
      if (items.length) { startFlow(pid, items); return { redirect: `/p/${pid}/nesting/new` }; }
    }
    setTimeout(() => UI.toast('Select assemblies or parts in the BOM, then choose Create nesting job'), 50);
    return { redirect: `/p/${pid}/bom` };
  });

  /* ---------- 13 · setup  /  14b · review */
  Router.add('/p/:pid/nesting/new', ({ params, query }) => {
    const pid = params.pid;
    const p = Store.project(pid);
    if (!p) return { redirect: '/projects' };
    const f = flow(pid);
    applyPhaseQuery(pid, f, query, true);
    if (!Object.keys(f.sel).length && query.step !== 'review') {
      // nothing selected yet: select in the BOM
      return { redirect: `/p/${pid}/bom` };
    }
    if (query.step === 'review') return reviewView(pid, p, f, query);
    phases(p).forEach((ph) => { if (tri(phaseItems(pid, ph), f.sel) !== 'none' && f.expanded[ph.id] == null) f.expanded[ph.id] = true; });

    return {
      crumbs: crumbs(p, [{ label: 'New nesting jobs' }]),
      title: p.name,
      tabs: { projectId: pid, active: 'bom' },
      contentClass: 'nc-content',
      keepScroll: true,
      html: `<div data-nc-toolbar>${toolbarHtml(pid, f)}</div><div data-nc-table>${tableHtml(pid, f)}</div>${projectSummaryHtml(p)}`,
      panel: setupPanelHtml(pid, f),
      panelClass: 'nc-panel',
      mount(root) {
        Shell.touchProject(pid);
        if (query.phase) stripQuery(`/p/${pid}/nesting/new`);
        const panel = () => UI.$('.body__panel', root);
        const refreshPanel = () => { const pane = panel(); if (pane) { const st = (UI.$('.nc-side__body', pane) || {}).scrollTop || 0; pane.innerHTML = setupPanelHtml(pid, f); const b = UI.$('.nc-side__body', pane); if (b) b.scrollTop = st; } };
        const refresh = (o = {}) => {
          if (!o.keepToolbar) UI.$('[data-nc-toolbar]', root).innerHTML = toolbarHtml(pid, f);
          UI.$('[data-nc-table]', root).innerHTML = tableHtml(pid, f);
          refreshPanel();
        };
        wireTable(root, pid, refresh);
        const active = () => { const gs = buildGroups(pid, f); return gs.find((g) => g.key === f.active) || gs[0]; };
        const patch = (fn) => { const g = active(); if (!g) return; const o = f.groups[g.key] = f.groups[g.key] || {}; fn(o, g); save(pid); refreshPanel(); };

        UI.on(root, 'click', '[data-group]', (e, el) => { f.active = el.dataset.group; save(pid); refreshPanel(); });
        root.addEventListener('change', (e) => {
          const t = e.target;
          if (t.matches('[data-machine]')) patch((o) => { o.machineId = t.value; });
          else if (t.matches('[data-kerf]')) patch((o) => { o.kerf = Math.max(0, +t.value || 0); });
          else if (t.matches('[data-minrem]')) patch((o) => { o.minRemnant = Math.max(0, +t.value || 0); });
          else if (t.matches('[data-grouping]')) { f.settings.grouping = t.value; f.active = null; save(pid); refreshPanel(); UI.toast(t.value === 'machine' ? 'Jobs combined per machine and grade' : 'One job per profile and grade'); }
        });
        UI.on(root, 'click', '[data-stock]', (e, el) => patch((o, g) => {
          const raw = el.dataset.stock; const v = g.kind === 'plate' ? raw : +raw;
          const cur = (o.stock || g.stock).slice(); const i = cur.indexOf(v);
          if (i >= 0) { if (cur.length === 1) { UI.toast('Keep at least one stock size', 'error'); return; } cur.splice(i, 1); } else cur.push(v);
          o.stock = g.kind === 'plate' ? cur : cur.sort((a, b) => a - b);
        }));
        UI.on(root, 'click', '[data-more-settings]', () => { f.more = !f.more; save(pid); refreshPanel(); });
        UI.on(root, 'click', '[data-goal]', (e, el) => {
          f.settings.goal = el.dataset.goal; save(pid); refreshPanel();
        });
        UI.on(root, 'click', '[data-setting]', (e, el) => { const k = el.dataset.setting; f.settings[k] = !f.settings[k]; save(pid); refreshPanel(); });
        UI.on(root, 'click', '[data-cancel]', () => { resetFlow(pid); Router.go(`/p/${pid}/bom`); });
        UI.on(root, 'click', '[data-draft]', () => createJobs(pid, 'draft'));
        UI.on(root, 'click', '[data-start]', (e, el) => {
          const pane = panel(); const calc = UI.$('[data-calc]', pane); const bar = UI.$('.progress > span', calc);
          calc.classList.remove('hidden'); el.disabled = true;
          UI.simulate(1600, (x) => { bar.style.width = Math.round(x * 100) + '%'; }).then(() => {
            const gs = buildGroups(pid, f);
            if (!buildRecs(pid, f, gs).length) return createJobs(pid, 'apply');
            f.decisions = {}; f.partsOff = {}; f.removed = {}; f.openRec = {}; save(pid);
            Router.go(`/p/${pid}/nesting/new?step=review`);
          });
        });
      },
    };
  });

  function reviewView(pid, p, f) {
    const groups = buildGroups(pid, f);
    if (!groups.length) return { redirect: `/p/${pid}/bom` };
    const recs = buildRecs(pid, f, groups);
    const s = summary(pid, selectedItems(pid, f));
    const label = 'Recommendations · ' + (s.phases.length === 1 ? 'Phase ' + s.phases[0].no : s.phases.length + ' phases');
    return {
      crumbs: crumbs(p, [{ label: 'Nesting', href: `#/p/${pid}/nesting` }, { label }]),
      title: p.name,
      tabs: { projectId: pid, active: 'nesting' },
      keepScroll: true,
      contentClass: 'nc-content',
      html: `<div data-nc-review>${reviewMainHtml(pid, f, groups, recs)}</div>`,
      panel: decisionsPanelHtml(pid, f, groups, recs),
      panelClass: 'nc-panel',
      mount(root) {
        const refresh = () => {
          const gs = buildGroups(pid, f); const rs = buildRecs(pid, f, gs);
          UI.$('[data-nc-review]', root).innerHTML = reviewMainHtml(pid, f, gs, rs);
          const pane = UI.$('.body__panel', root); if (pane) pane.innerHTML = decisionsPanelHtml(pid, f, gs, rs);
        };
        const commit = () => { save(pid); refresh(); };
        const recById = (id) => buildRecs(pid, f, buildGroups(pid, f)).find((r) => r.id === id);
        UI.on(root, 'click', '[data-decide]', (e, el) => {
          const raw = el.dataset.decide; const id = raw.slice(0, raw.lastIndexOf('|')); const d = raw.slice(raw.lastIndexOf('|') + 1);
          f.decisions[id] = f.decisions[id] === d ? null : d; commit();
        });
        UI.on(root, 'click', '[data-accept-all]', () => { buildRecs(pid, f, buildGroups(pid, f)).forEach((r) => { f.decisions[r.id] = 'accepted'; }); commit(); });
        UI.on(root, 'click', '[data-decline-all]', () => { buildRecs(pid, f, buildGroups(pid, f)).forEach((r) => { f.decisions[r.id] = 'declined'; }); commit(); });
        UI.on(root, 'click', '[data-openrec]', (e, el) => { const id = el.dataset.openrec; f.openRec[id] = !f.openRec[id]; commit(); });
        UI.on(root, 'click', '[data-recpart]', (e, el) => {
          const raw = el.dataset.recpart; const id = raw.slice(0, raw.lastIndexOf('|')); const idx = raw.slice(raw.lastIndexOf('|') + 1);
          const off = f.partsOff[id] = f.partsOff[id] || {};
          if (off[idx]) delete off[idx]; else off[idx] = true;
          const r = recById(id);
          if (r && Object.keys(off).length === r.parts.length) UI.toast('No parts left: decline the recommendation instead?');
          commit();
        });
        UI.on(root, 'click', '[data-recall]', (e, el) => {
          const id = el.dataset.recall; const r = recById(id); if (!r) return;
          const off = f.partsOff[id] || {};
          if (Object.keys(off).length) f.partsOff[id] = {}; else f.partsOff[id] = Object.fromEntries(r.parts.map((_, i) => [i, true]));
          commit();
        });
        UI.on(root, 'click', '[data-reason]', (e, el) => {
          const id = el.dataset.reason; const r = recById(id); if (!r) return;
          const g = buildGroups(pid, f).find((x) => x.key === r.groupKey);
          const opts = [defaultReason(r, g), 'Due date of the next phase may still change', 'Stock reserved for another project', 'Machine capacity this week'];
          const cur = f.reasons[id] || opts[0];
          UI.modal({
            title: 'Reason for declining',
            body: `<div class="nc-reasons">${opts.map((o) => `<label class="checkbox"><input type="radio" name="nc-reason" value="${esc(o)}" ${o === cur ? 'checked' : ''}>${esc(o)}</label>`).join('')}
              <label class="field"><span class="field__label">Other</span><input class="input" data-other placeholder="Type a reason"></label></div>`,
            actions: [{ label: 'Cancel' }, { label: 'Save reason', kind: 'primary', onClick: (close, el2) => {
              const other = (UI.$('[data-other]', el2).value || '').trim();
              const pick = UI.$('input[name="nc-reason"]:checked', el2);
              f.reasons[id] = other || (pick ? pick.value : cur); close(); commit();
            } }],
          });
        });
        UI.on(root, 'click', '[data-editjob]', (e, el) => {
          const key = el.dataset.editjob;
          const g = buildGroups(pid, f).find((x) => x.key === key); if (!g) return;
          UI.modal({
            title: `${g.id} · ${g.label}`,
            body: `<div class="nc-editjob">
              <p class="nc-muted">${num(g.parts)} parts · ${t1(g.kg)} · ${esc(phaseText(pid, g.phaseIds))}</p>
              <label class="field"><span class="field__label">Machine</span><select class="select" data-m>${machines().map((m) => `<option value="${m.id}" ${m.id === g.machineId ? 'selected' : ''}>${esc(machineLabel(m))}</option>`).join('')}</select></label>
              <label class="checkbox"><input type="checkbox" data-rm ${g.removed ? 'checked' : ''}>Remove this job from the batch (its parts stay unnested)</label>
            </div>`,
            actions: [{ label: 'Cancel' }, { label: 'Save', kind: 'primary', onClick: (close, el2) => {
              const o = f.groups[key] = f.groups[key] || {};
              o.machineId = UI.$('[data-m]', el2).value;
              if (UI.$('[data-rm]', el2).checked) f.removed[key] = true; else delete f.removed[key];
              close(); commit();
            } }],
          });
        });
        UI.on(root, 'click', '[data-later]', () => createJobs(pid, 'later'));
        UI.on(root, 'click', '[data-apply]', () => createJobs(pid, 'apply'));
      },
    };
  }
})();
