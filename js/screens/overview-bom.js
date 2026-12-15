/* Screen module: overview-bom. Owned by one agent: only edit this file, css/screens/overview-bom.css, data/overview-bom.js and assets/overview-bom/.
 *
 * Routes
 *   #/p/:pid/overview            03 · Project overview
 *   #/p/:pid/bom                 04 · BOM (?sel=P-4011 part, ?sel=B-401 assembly, ?warnings=1, ?phase=ph2 expands a phase)
 *   #/p/:pid/bom/phases          07 · BOM · phase editing (A4 is an earlier variant of the same flow)
 */
(function () {
  'use strict';

  const A = 'assets/overview-bom/';
  const e = UI.esc;
  const PALETTE = ['#00ab74', '#7a5ac8', '#eab308', '#0070ce', '#e0526a', '#35a3ff']; // phases 1–4: green, purple, yellow, blue
  const DAY = 864e5;

  /* ================================================================== small helpers */
  const img = (f, w, h, extra) => `<img src="${A}${f}" alt="" width="${w}" height="${h || w}" style="width:${w}px;height:${h || w}px" ${extra || ''}>`;
  const arrow = (s = 12) => `<svg class="ob-arrow" width="${s}" height="${s}" viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M14.165 8.565a.8.8 0 0 0 0-1.132l-4-4a.8.8 0 1 0-1.132 1.132L11.668 7.2H2.4a.8.8 0 0 0 0 1.6h9.268l-2.635 2.635a.8.8 0 1 0 1.132 1.132l4-4Z"/></svg>`;
  const num = (n) => UI.fmt.num(Math.round(n));
  const dmy = (d) => (d ? UI.fmt.dateShort(d) : '–');
  const isoAdd = (d, days) => new Date(new Date(d).getTime() + days * DAY).toISOString().slice(0, 10);
  const kg1 = (n) => (Number.isInteger(n) ? num(n) : (Math.round(n * 10) / 10).toLocaleString('en-GB', { maximumFractionDigits: 1 }));
  function rng(seed) { let s = 0; for (const c of seed) s = (s * 31 + c.charCodeAt(0)) >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32); }
  const badgeNo = (ph, size) => `<span class="ob-phno${size ? ' ob-phno--' + size : ''}" style="background:${ph.color}">${ph.no}</span>`;
  const warnBadge = (n) => (n ? `<span class="ob-warn">${img('warning-sm.svg', 14)}<b>${n}</b></span>` : '');

  /** Status pill: phase status or nesting-job status */
  const PILL = {
    complete: ['Complete', 'success'], 'in-progress': ['In progress', 'info'], planned: ['Not started', 'neutral'],
    approved: ['Approved', 'success'], sent: ['Sent to machine', 'success'], review: ['Ready for review', 'warning'],
    calculating: ['Calculating', 'info'], rejected: ['Declined', 'danger'], closed: ['Closed', 'neutral'],
  };
  const pill = (status) => { const [l, t] = PILL[status] || [status, 'neutral']; return `<span class="ob-pill ob-pill--${t}">${e(l)}</span>`; };

  /* ================================================================== data layer */
  const project = (pid) => Store.project(pid);
  const jobsOf = (pid) => (Data.jobs ? Data.jobs(pid) : []);
  const jobStatus = (jobId, fallback) => { const j = Data.job && Data.job(jobId); return j ? j.status : fallback || 'review'; };

  /** Real wireframe for projects created from an uploaded IFC (js/model-data.js), else null */
  const realSvg = (pid, o) => (Data.modelSVG ? Data.modelSVG(pid, o) : null);

  /** Normalised phases for any project (hall-b carries full numbers, other projects get derived ones). */
  function phasesOf(p) {
    const list = p.phases || [];
    const n = list.length || 1;
    const split = (total, i) => (i === n - 1 ? total - Math.floor(total / n) * (n - 1) : Math.floor(total / n));
    const open = list.filter((ph) => ph.status !== 'complete').length || 1;
    const partsTotal = p.parts || 0;
    let completeParts = 0, ipParts = 0;
    list.forEach((ph, i) => {
      const parts = ph.parts != null ? ph.parts : split(partsTotal, i);
      if (ph.status === 'complete') completeParts += parts; else if (ph.status === 'in-progress') ipParts += parts;
    });
    const ipPct = ipParts ? Math.max(0, Math.min(95, Math.round(((p.nestedPct || 0) / 100 * partsTotal - completeParts) / ipParts * 100))) : 0;
    let warnLeft = p.warnings || 0;
    return list.map((ph, i) => {
      const no = ph.no || i + 1;
      const parts = ph.parts != null ? ph.parts : split(partsTotal, i);
      const basePct = ph.nestedPct != null ? ph.nestedPct : ph.status === 'complete' ? 100 : ph.status === 'in-progress' ? ipPct : 0;
      const live = Data.phaseNested(p.id, ph.id, parts, basePct); // seeded baseline + parts in jobs made in the app
      const nestedPct = live.nestedPct;
      let warnings = ph.warnings;
      if (warnings == null) {
        warnings = ph.status === 'complete' ? 0 : Math.ceil((p.warnings || 0) / open);
        warnings = Math.min(warnings, warnLeft); warnLeft -= warnings;
      }
      return {
        id: ph.id, no, order: i + 1,
        name: String(ph.name || 'Phase ' + no).replace(/^Phase\s*\d+\s*·\s*/, ''),
        prefixed: /^Phase\s*\d+\s*·/.test(ph.name || ''),
        due: ph.due, status: ph.status || 'planned',
        shownStatus: ph.status === 'planned' && nestedPct > 0 ? 'in-progress' : (ph.status || 'planned'),
        color: ph.colorSet ? ph.color : PALETTE[(no - 1) % PALETTE.length],
        assemblies: ph.assemblies != null ? ph.assemblies : split(p.assemblies || 0, i),
        parts, nestedPct, basePct, warnings,
        nestedParts: live.nestedParts,
        weightKg: ph.weightKg != null ? ph.weightKg : Math.round((p.weightKg || 0) * (partsTotal ? parts / partsTotal : 1 / n)),
        source: ph.source || 'Tekla',
      };
    });
  }

  function totalsOf(p, phs) {
    const parts = phs.reduce((s, ph) => s + ph.parts, 0);
    const nested = phs.reduce((s, ph) => s + ph.nestedParts, 0);
    return {
      phases: phs.length,
      assemblies: phs.reduce((s, ph) => s + ph.assemblies, 0),
      parts, nested, nestedPct: parts ? Math.round(nested / parts * 100) : 0,
      weightKg: p.weightKg || phs.reduce((s, ph) => s + ph.weightKg, 0),
      warnings: phs.reduce((s, ph) => s + ph.warnings, 0),
    };
  }

  const NAMES = ['Column', 'Beam', 'Brace', 'Purlin', 'Rafter', 'Strut', 'Girt', 'Tie'];
  const PREFIX = { Column: 'C', Beam: 'B', Brace: 'BR', Purlin: 'PU', Rafter: 'R', Strut: 'S', Girt: 'G', Tie: 'T' };
  const PROFILES = [['HEA 300', 'S355J2', 88.3], ['IPE 360', 'S355J2', 57.1], ['HEB 240', 'S355J2', 83.2], ['UNP 200', 'S355J2', 25.3],
    ['RHS 150×100×6', 'S355J2', 21.4], ['CHS 168×8', 'S355J2', 31.6], ['L 100×10', 'S235JR', 15.0]];
  const WARN_TEXT = ['Material grade missing in IFC', 'Profile not in stock catalogue', 'Assembly without phase in Tekla'];

  /** Jobs that touch a phase */
  const phaseJobs = (pid, phId) => jobsOf(pid).filter((j) => (j.phaseIds || []).includes(phId));

  /** Assemblies loaded for a phase: seeded rows, or Data.assemblies filler annotated with warnings + nesting so numbers agree. */
  function baseRows(pid, ph) {
    const rows = Data.assemblies(pid, ph.id) || [];
    if (rows.length && rows[0].generated) {
      const jobs = phaseJobs(pid, ph.id).filter((j) => j.kind === 'bar' && j.status !== 'rejected');
      const nestedRows = Math.round(rows.length * (ph.basePct != null ? ph.basePct : ph.nestedPct) / 100);
      rows.forEach((r, i) => {
        if (/undefined/.test(r.mark)) r.mark = r.mark.replace('undefined', String(ph.no));
        if (!r._ob) {
          r._ob = true;
          if (!r.warnings || !r.warnings.length) r.warnings = i < Math.min(ph.warnings, rows.length) ? [WARN_TEXT[i % 3]] : [];
          if (!r.nestJob && jobs.length && i < nestedRows) { r.nestJob = jobs[i % jobs.length].id; r.nestStatus = jobs[i % jobs.length].status; }
        }
      });
    }
    return rows;
  }
  /** Extra filler rows when the user asks for all assemblies of a phase (deterministic, like Data.assemblies) */
  function extraRows(pid, ph, from, to) {
    const r = rng(pid + ph.id + 'extra');
    const out = [];
    const jobs = phaseJobs(pid, ph.id).filter((j) => j.kind === 'bar' && j.status !== 'rejected');
    for (let i = 0; i < to; i++) {
      const name = NAMES[Math.floor(r() * NAMES.length)];
      const [profile, material, kgm] = PROFILES[Math.floor(r() * PROFILES.length)];
      const lengthMm = Math.round((2000 + r() * 10000) / 10) * 10;
      const qty = r() > 0.7 ? Math.ceil(r() * 12) : 1;
      if (i < from) continue;
      out.push({
        mark: `${PREFIX[name]}-${ph.no}${String(i + 1).padStart(2, '0')}`, name: `${name} ${i + 1}`, profile, material, lengthMm, qty,
        weightKg: Math.round(kgm * lengthMm / 1000), phaseId: ph.id, warnings: [], generated: true, extra: true,
        nestJob: jobs.length && r() * 100 < (ph.basePct != null ? ph.basePct : ph.nestedPct) ? jobs[i % jobs.length].id : null,
      });
    }
    return out;
  }
  /** Rows read from an uploaded file are complete: never pad them with generated filler (ph.assemblies counts quantities there) */
  const fromFile = (rows) => rows.some((a) => a.fromFile);
  const allLoaded = (rows, ph) => rows.length >= ph.assemblies || fromFile(rows);
  function rowsFor(pid, ph, all) {
    const base = baseRows(pid, ph);
    if (!all || allLoaded(base, ph)) return base;
    const seen = new Set(base.map((a) => a.mark));
    return base.concat(extraRows(pid, ph, base.length, Math.min(ph.assemblies, 160)).filter((a) => !seen.has(a.mark)));
  }

  /** Parts of an assembly: seeded parts or generated (main member + end plates) */
  const partCache = {};
  /** Parts with the nesting status of app-created jobs overlaid (Data.nestRef) */
  function partsOf(pid, a) {
    return Data.partsWithNest(pid, a, rawParts(pid, a));
  }
  function rawParts(pid, a) {
    if (a.parts && a.parts.length) return a.parts;
    const key = pid + '|' + a.mark + '|' + a.profile;
    if (partCache[key]) return partCache[key];
    const digits = a.mark.replace(/\D/g, '') || '0';
    const plate = /HE|IPE/.test(a.profile) ? 'PL 15×' + (parseInt(a.profile.replace(/\D/g, ''), 10) > 300 ? 300 : 220) : 'PL 10×160';
    const main = {
      mark: `${a.mark}/1`, name: a.name.split(',')[0], profile: a.profile, material: a.material, lengthMm: a.lengthMm - 40, qty: 1,
      weightKg: Math.round(a.weightKg * 0.92 * 10) / 10, warnings: [],
      nest: a.nestJob ? { jobId: a.nestJob, slot: 'bar ' + ((digits.charCodeAt(digits.length - 1) % 9) + 2), kind: 'bar', status: a.nestStatus } : null,
    };
    const plates = {
      mark: `${a.mark}/2`, name: 'End plate', profile: plate, material: a.material, lengthMm: 360, qty: 2,
      weightKg: Math.round(a.weightKg * 0.035 * 10) / 10, warnings: [], nest: null,
    };
    const list = [main, plates];
    if (a.lengthMm > 6000) list.push({ mark: `${a.mark}/3`, name: 'Stiffener', profile: 'PL 10×95', material: a.material, lengthMm: 280, qty: 4, weightKg: 2.1, warnings: [], nest: null });
    partCache[key] = list;
    return list;
  }
  const partCount = (pid, a) => partsOf(pid, a).reduce((s, x) => s + (x.qty || 1), 0);

  /** Nesting reference shown for an assembly row */
  function asmNest(pid, a) {
    const own = Data.asmNestRef && a.phaseId && Data.asmNestRef(pid, a.phaseId, a.mark);
    if (own) return { jobId: own.jobId, status: jobStatus(own.jobId, own.status) };
    if (a.nestJob && !(Data.job(a.nestJob) || {}).unlinked) return { jobId: a.nestJob, status: jobStatus(a.nestJob, a.nestStatus) };
    const main = partsOf(pid, a).find((x) => x.nest);
    return main ? { jobId: main.nest.jobId, status: jobStatus(main.nest.jobId, main.nest.status) } : null;
  }
  const chipTone = (status) => (status === 'approved' || status === 'sent' ? 'ok' : status === 'rejected' ? 'bad' : status === 'closed' ? 'muted' : 'warn');
  function nestChip(pid, ref, label) {
    if (!ref) return '<span class="ob-chip ob-chip--none">Not nested</span>';
    return `<a class="ob-chip ob-chip--${chipTone(ref.status)}" href="#/p/${pid}/nesting/${e(ref.jobId)}" title="Open nesting job ${e(ref.jobId)}" data-stop><i></i>${e(label || ref.jobId)}${arrow(10)}</a>`;
  }

  /** Find an assembly or part by mark anywhere in the project (seeded or generated) */
  function findMark(pid, mark) {
    const p = project(pid);
    for (const ph of phasesOf(p)) {
      for (const a of rowsFor(pid, ph, true)) {
        if (a.mark === mark) return { kind: 'assembly', assembly: a, phase: ph };
        const part = partsOf(pid, a).find((x) => x.mark === mark);
        if (part) return { kind: 'part', part, assembly: a, phase: ph };
      }
    }
    return null;
  }

  /* ================================================================== shared view bits */
  const crumbs = (p) => [{ label: 'Projects', href: '#/projects' }, { label: p.name }];
  /** Small popover menu anchored to an element. items: [{label, html, value, disabled, sub}] */
  let openMenu = null;
  let menuAnchor = null;
  function closeMenu() {
    if (!openMenu) return;
    openMenu.remove(); openMenu = null;
    document.removeEventListener('mousedown', onDocDown, true); document.removeEventListener('keydown', onMenuKey, true);
    if (menuAnchor) { menuAnchor.setAttribute('aria-expanded', 'false'); menuAnchor = null; }
  }
  function onDocDown(ev) { if (openMenu && !openMenu.contains(ev.target)) closeMenu(); }
  /** Esc closes the menu (and does not also close the detail panel); focus returns to the button that opened it */
  function onMenuKey(ev) {
    if (ev.key !== 'Escape' || !openMenu) return;
    ev.stopPropagation(); ev.preventDefault();
    const a = menuAnchor; closeMenu(); if (a && a.focus) a.focus();
  }
  function menu(anchor, { title, items, up, width, onPick }) {
    closeMenu();
    const m = document.createElement('div');
    m.className = 'ob-menu';
    if (width) m.style.width = width + 'px';
    m.innerHTML = (title ? `<div class="ob-menu__title">${e(title)}</div>` : '') + items.map((it, i) => it.sep ? '<div class="ob-menu__sep"></div>'
      : `<button type="button" class="ob-menu__item${it.disabled ? ' is-disabled' : ''}${it.active ? ' is-active' : ''}${it.accent ? ' ob-menu__item--accent' : ''}" data-i="${i}" ${it.disabled ? 'disabled' : ''}>
          ${it.html || `<span>${e(it.label)}</span>`}${it.sub ? `<span class="ob-menu__sub">${e(it.sub)}</span>` : ''}</button>`).join('');
    document.body.appendChild(m);
    const r = anchor.getBoundingClientRect();
    const mh = m.offsetHeight, mw = m.offsetWidth;
    let top = up ? r.top - mh - 6 : r.bottom + 6;
    if (!up && top + mh > window.innerHeight - 8) top = Math.max(8, r.top - mh - 6);
    m.style.top = top + window.scrollY + 'px';
    m.style.left = Math.min(r.left, window.innerWidth - mw - 8) + window.scrollX + 'px';
    m.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-i]');
      if (!b || b.disabled) return;
      const it = items[+b.dataset.i];
      closeMenu();
      onPick && onPick(it);
    });
    openMenu = m; menuAnchor = anchor;
    anchor.setAttribute('aria-expanded', 'true');
    m.setAttribute('role', 'menu');
    document.addEventListener('keydown', onMenuKey, true);
    setTimeout(() => document.addEventListener('mousedown', onDocDown, true));
    return m;
  }

  /* ================================================================== 03 · Project overview */
  function overviewView({ params }) {
    const p = project(params.pid);
    if (!p) return { redirect: '/projects' };
    Shell.touchProject(p.id);
    const pid = p.id;
    const phs = phasesOf(p);
    const t = totalsOf(p, phs);
    const jobs = jobsOf(pid);
    const deadline = phs.reduce((m, ph) => (ph.due && (!m || ph.due > m) ? ph.due : m), null);
    const focus = phs.find((ph) => ph.status === 'in-progress') || phs.find((ph) => ph.status !== 'complete') || phs[0];

    const kpi = (icon, label, value, extra) => `<div class="ob-kpi${extra ? ' ' + extra : ''}">
        <span class="ob-kpi__icon">${img(icon, 18)}</span>
        <span class="ob-kpi__text"><span class="ob-kpi__label">${label}</span><span class="ob-kpi__value">${value}</span></span></div>`;

    // timeline scale
    const starts = phs.map((ph, i) => (i === 0 ? isoAdd(ph.due, -14) : phs[i - 1].due));
    const tMin = phs.length ? Math.min(...starts.map((d) => +new Date(d))) - 3 * DAY : Date.now();
    const tMax = phs.length ? Math.max(...phs.map((ph) => +new Date(ph.due))) + 4 * DAY : Date.now() + 30 * DAY;
    const W = 200;
    const x = (d) => Math.round((+new Date(d) - tMin) / (tMax - tMin) * W);
    const months = [];
    for (let d = new Date(tMin); d <= tMax; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
      const m = new Date(d.getFullYear(), d.getMonth(), 1);
      months.push(`<span style="left:${Math.max(0, x(m))}px">${m.toLocaleDateString('en-GB', { month: 'short' })}</span>`);
    }

    const phaseRows = phs.map((ph, i) => {
      const x0 = x(starts[i]), x1 = x(ph.due);
      const w = Math.max(6, x1 - x0);
      return `<a class="ob-prow${ph.id === focus.id ? ' is-hover' : ''}" href="#/p/${pid}/bom?phase=${ph.id}" data-phase="${ph.id}">
        <span class="ob-prow__phase"><i style="background:${ph.color}"></i><span><b>Phase ${ph.no}</b><small>${e(ph.name)}</small></span></span>
        <span class="ob-prow__due">${dmy(ph.due)}</span>
        <span class="ob-prow__status">${pill(ph.shownStatus)}</span>
        <span class="ob-prow__parts">${num(ph.parts)}</span>
        <span class="ob-prow__nested"><span class="ob-bar"><span style="width:${ph.nestedPct}%;background:${ph.nestedPct >= 100 ? '#00ab74' : '#333'}"></span></span><b>${ph.nestedPct}%</b></span>
        <span class="ob-prow__gantt"><span class="ob-gantt">
          <span class="ob-gantt__plan" style="left:${x0}px;width:${w}px;background:${ph.color}"></span>
          ${ph.nestedPct ? `<span class="ob-gantt__done" style="left:${x0}px;width:${Math.max(4, Math.round(w * ph.nestedPct / 100))}px;background:${ph.color}"></span>` : ''}
          <span class="ob-gantt__due" style="left:${x1 - 1}px"></span></span>
          <span class="ob-prow__bom">BOM ${arrow(14)}</span></span>
      </a>`;
    }).join('');

    const cnt = (sts) => jobs.filter((j) => sts.includes(j.status)).length;
    const tiles = [['review', ['review', 'calculating']], ['rejected', ['rejected']], ['approved', ['approved', 'sent']], ['closed', ['closed']]]
      .map(([st, list]) => `<a class="ob-jtile" href="#/p/${pid}/nesting"><b>${cnt(list)}</b>${pill(st)}</a>`).join('');
    const reviewJobs = jobs.filter((j) => j.status === 'review').map((j) => {
      const m = Data.machine(j.machineId) || { name: j.machineId, type: '' };
      return `<a class="ob-jrow" href="#/p/${pid}/nesting/${e(j.id)}"><b>${e(j.id)}</b>
        <span>${e(m.name)} · ${e((m.type || '').toLowerCase())} · ${j.stockCount} ${j.kind === 'plate' ? 'plates' : 'bars'} · ${UI.fmt.tonnes(j.weightKg)}</span>
        <em>${Math.round(j.efficiency * 100)}%</em><span class="ob-link">Review ${arrow(14)}</span></a>`;
    }).join('') || (jobs.length ? '<div class="ob-empty">No jobs waiting for review.</div>'
      : `<div class="ob-empty ob-empty--cta"><span>No nesting jobs yet. Select assemblies or parts in the BOM to create the first one.</span>
          <a class="ob-link ob-link--13" href="#/p/${pid}/bom">Select in BOM ${arrow(14)}</a></div>`);

    const w = t.warnings;
    const w1 = Math.round(w * 9 / 16), w2 = Math.round(w * 4 / 16), w3 = Math.max(0, w - w1 - w2);
    const warnRows = w ? [[w1, 'parts without material grade'], [w2, 'profiles not in stock catalogue'], [w3, 'assemblies without phase']]
      .filter(([n]) => n).map(([n, l]) => `<a class="ob-wrow" href="#/p/${pid}/bom?warnings=1"><b>${n}</b><span>${l}</span></a>`).join('')
      : '<div class="ob-empty ob-empty--ok">No import warnings. The model imported cleanly.</div>';

    const html = `<div class="ob-ov">
      <div class="ob-kpis">
        ${kpi('kpi-calendar.svg', 'Deadline', dmy(deadline))}
        ${kpi('kpi-weight.svg', 'Tonnage', UI.fmt.tonnes(t.weightKg))}
        ${kpi('kpi-folder.svg', 'Assemblies', num(t.assemblies))}
        ${kpi('kpi-parts.svg', 'Parts', num(t.parts))}
        ${kpi('kpi-parts-nested.svg', 'Parts nested', `${num(t.nested)} · ${t.nestedPct}%`)}
        <a class="ob-kpi ob-kpi--warn${w ? '' : ' ob-kpi--clean'}" href="#/p/${pid}/bom${w ? '?warnings=1' : ''}">
          <span class="ob-kpi__icon">${img('warning.svg', 18)}</span>
          <span class="ob-kpi__text"><span class="ob-kpi__label">Import warnings</span><span class="ob-kpi__value">${w}</span></span>
          <span class="ob-kpi__go">BOM ${arrow(14)}</span></a>
      </div>
      <div class="ob-split">
        <div class="ob-left">
          <section class="ob-card ob-phases">
            <header class="ob-card__head"><h2>Phases</h2><span class="ob-count">${phs.length}</span><span class="ob-sp"></span>
              <a class="ob-link ob-link--13" href="#/p/${pid}/bom">Open BOM by phase ${arrow(16)}</a>
              ${UI.button({ label: 'Add phase', kind: 'secondary', icon: 'plus', href: `#/p/${pid}/bom/phases?add=1` })}</header>
            <div class="ob-ptable">
              <div class="ob-prow ob-prow--head"><span>Phase</span><span>Due</span><span>Status</span><span>Parts</span><span>Nested</span>
                <span class="ob-months">${months.join('')}</span></div>
              ${phaseRows || '<div class="ob-empty">No phases yet.</div>'}
            </div>
          </section>
          <div class="ob-bottom">
            <section class="ob-card ob-jobs">
              <header class="ob-card__head ob-card__head--sm"><h2>Nesting jobs</h2><span class="ob-count">${jobs.length}</span><span class="ob-sp"></span>
                <a class="ob-link ob-link--13" href="#/p/${pid}/nesting">Open Nesting ${arrow(16)}</a></header>
              <div class="ob-jtiles">${tiles}</div>
              <div class="ob-jrows">${reviewJobs}</div>
            </section>
            <section class="ob-card ob-warns">
              <header class="ob-warns__head">${w ? img('warning.svg', 18) : ''}<h2>${w ? `${w} import warning${w === 1 ? '' : 's'}` : 'Import warnings'}</h2></header>
              ${warnRows}
              <span class="ob-sp"></span>
              ${w ? `<a class="ob-link ob-link--13" href="#/p/${pid}/bom?warnings=1">BOM · only with warnings ${arrow(16)}</a>` : ''}
            </section>
          </div>
        </div>
        <section class="ob-card ob-model">
          <header class="ob-card__head ob-card__head--sm"><h2>Model</h2><span class="ob-sp"></span><span class="ob-muted12">Colour by</span>
            <div class="ob-seg ob-seg--sm" data-colorby>
              <button class="is-active" data-mode="phase">Phase</button><button data-mode="status">Status</button><button data-mode="nesting">Nesting</button></div>
            <a class="ob-link ob-link--13" href="#/p/${pid}/model">Open model ${arrow(16)}</a></header>
          <div class="ob-viewport">
            ${realSvg(pid, {}) ? `<div class="ob-model__img ob-model__img--real">${realSvg(pid, { width: 820, height: 420 })}</div>` : `<img class="ob-model__img" src="${A}model-phases.svg" alt="3D model coloured by phase">`}
            <div class="ob-tip" data-tip></div>
            <div class="ob-vctrl"><button data-zoom="1" title="Zoom in">+</button><button data-zoom="-1" title="Zoom out">–</button><button data-zoom="0" title="Fit">⤢</button></div>
            <div class="ob-mlegend" data-mlegend></div>
          </div>
        </section>
      </div>
    </div>`;

    return {
      crumbs: crumbs(p), title: p.name, subtitle: `${p.file} · ${p.source} · imported ${UI.fmt.date(p.importedAt)}`,
      tabs: { projectId: pid, active: 'overview' }, html,
      mount(root) {
        const tip = root.querySelector('[data-tip]');
        const legend = root.querySelector('[data-mlegend]');
        const showTip = (ph) => {
          tip.innerHTML = `<div class="ob-tip__t"><i style="background:${ph.color}"></i>Phase ${ph.no} · ${e(ph.name)}</div>
            <div class="ob-tip__s">Due ${dmy(ph.due)} · ${num(ph.parts)} parts · ${ph.nestedPct}% nested</div>
            <a class="ob-link" href="#/p/${pid}/bom?phase=${ph.id}">View in BOM ${arrow(16)}</a>`;
        };
        if (focus) showTip(focus);
        UI.$$('.ob-prow[data-phase]', root).forEach((row) => row.addEventListener('mouseenter', () => {
          UI.$$('.ob-prow.is-hover', root).forEach((r) => r.classList.remove('is-hover'));
          row.classList.add('is-hover');
          showTip(phs.find((ph) => ph.id === row.dataset.phase));
        }));
        const modeLegend = {
          phase: '',
          status: [['#00ab74', 'Complete'], ['#0070ce', 'In progress'], ['#c9cdd2', 'Not started']],
          nesting: [['#00ab74', '≥ 80% nested'], ['#f59e0b', 'Partly nested'], ['#c9cdd2', 'Not nested']],
        };
        let zoom = 1;
        const im = root.querySelector('.ob-model__img');
        UI.on(root, 'click', '[data-colorby] button', (ev, b) => {
          UI.$$('[data-colorby] button', root).forEach((x) => x.classList.toggle('is-active', x === b));
          const mode = b.dataset.mode;
          if (im.tagName === 'IMG') im.src = A + 'model-' + (mode === 'phase' ? 'phases' : mode) + '.svg';
          else im.innerHTML = realSvg(pid, { width: 820, height: 420, color: mode === 'phase' ? null : '#c9cdd2' });
          legend.innerHTML = modeLegend[mode] ? modeLegend[mode].map(([c, l]) => `<span><i style="background:${c}"></i>${l}</span>`).join('') : '';
        });
        UI.on(root, 'click', '[data-zoom]', (ev, b) => {
          const z = +b.dataset.zoom;
          zoom = z === 0 ? 1 : Math.max(0.6, Math.min(2, zoom + z * 0.2));
          im.style.transform = `scale(${zoom})`;
        });
      },
    };
  }

  /* ================================================================== 04/05/06 · BOM */
  const bomState = {};
  let missingSel = null;
  function stateFor(pid, phs) {
    if (!bomState[pid]) {
      const focus = phs.find((ph) => ph.status === 'in-progress') || phs.find((ph) => ph.status !== 'complete') || phs[0];
      const st = {
        expanded: new Set(focus ? [focus.id] : []), expandedAsm: new Set(), checked: new Set(), showAll: new Set(),
        mode: 'assemblies', groupBy: 'phase', search: '', warnings: false, notNested: false, profiles: new Set(), colorMode: 'focus',
        // below 1600 px the docked 3D pane leaves the table too narrow: start with it hidden ("Show 3D" brings it back)
        panelHidden: window.innerWidth < 1600,
      };
      if (focus) { const first = baseRows(pid, focus).find((a) => a.parts && a.parts.length); if (first) st.expandedAsm.add(first.mark); }
      bomState[pid] = st;
    }
    return bomState[pid];
  }

  const matchesSearch = (q, x) => !q || [x.mark, x.profile, x.name].some((v) => String(v || '').toLowerCase().includes(q));
  const hasWarn = (pid, a) => (a.warnings && a.warnings.length) || partsOf(pid, a).some((x) => x.warnings && x.warnings.length);

  /** Visible assemblies of a phase after filters, with which parts match */
  /** Profile filter: a part matches on its own profile; an assembly when its main profile or any of its parts does */
  const partOk = (st, x) => !st.profiles || !st.profiles.size || st.profiles.has(x.profile);
  const asmOk = (pid, st, a) => !st.profiles || !st.profiles.size || st.profiles.has(a.profile) || partsOf(pid, a).some((x) => st.profiles.has(x.profile));
  const isFiltering = (st) => !!(st.search.trim() || st.warnings || st.notNested || (st.profiles && st.profiles.size));
  /** Every profile in the project's BOM with the number of parts using it (parts count, assemblies as fallback) */
  function profileCounts(pid, phs) {
    const m = new Map();
    phs.forEach((ph) => rowsFor(pid, ph, true).forEach((a) => {
      const parts = partsOf(pid, a);
      if (parts.length) parts.forEach((x) => x.profile && m.set(x.profile, (m.get(x.profile) || 0) + (x.qty || 1) * (a.qty || 1)));
      else if (a.profile) m.set(a.profile, (m.get(a.profile) || 0) + (a.qty || 1));
    }));
    return Array.from(m.entries()).sort((x, y) => y[1] - x[1] || String(x[0]).localeCompare(String(y[0])));
  }

  function filteredRows(pid, ph, st) {
    const q = st.search.trim().toLowerCase();
    return rowsFor(pid, ph, st.showAll.has(ph.id)).filter((a) => {
      if (!asmOk(pid, st, a)) return false;
      if (st.warnings && !hasWarn(pid, a)) return false;
      if (st.notNested && asmNest(pid, a)) return false;
      if (!q) return true;
      return matchesSearch(q, a) || partsOf(pid, a).some((x) => matchesSearch(q, x));
    });
  }

  const COLS = '<span class="c-chk"></span>';
  function asmRow(pid, a, ph, st, sel) {
    const open = st.expandedAsm.has(a.mark) || (st.search && partsOf(pid, a).some((x) => matchesSearch(st.search.trim().toLowerCase(), x) && !matchesSearch(st.search.trim().toLowerCase(), a)));
    const ref = asmNest(pid, a);
    const isSel = sel === a.mark;
    const warn = a.warnings && a.warnings.length;
    const ck = chkKey(ph, a);
    let out = `<div class="ob-row ob-row--asm${isSel ? ' is-selected' : ''}${st.checked.has(ck) ? ' is-checked' : ''}" data-sel="${e(a.mark)}" data-phase="${ph ? ph.id : ''}">
      <span class="c-chk"><input type="checkbox" class="ob-cb" data-check="${e(ck)}" ${st.checked.has(ck) ? 'checked' : ''} aria-label="Select ${e(a.mark)}"></span>
      <span class="c-mark"><button class="ob-tog${open ? ' is-open' : ''}" data-toggle-asm="${e(a.mark)}" aria-label="Expand">${img('chevron-down.svg', 13.33)}</button><b>${e(a.mark)}</b>${warn ? `<span class="ob-wi" title="${e(a.warnings.join(' · '))}">${img('warning-sm.svg', 13)}</span>` : ''}</span>
      <span class="c-name" title="${e(a.name)}">${e(a.name)}</span><span class="c-prof">${e(a.profile)}</span><span class="c-mat">${e(a.material)}</span>
      <span class="c-r c-len">${num(a.lengthMm)}</span><span class="c-r">${a.qty}</span><span class="c-r">${kg1(a.weightKg)}</span>
      <span class="c-nest">${nestChip(pid, ref)}</span>
      <span class="c-act"><a class="ob-ib${isSel ? ' is-on' : ''}" href="#/p/${pid}/model?sel=${encodeURIComponent(a.mark)}" title="View in model" data-stop>${img('cube.svg', 16)}</a><button class="ob-ib" data-kebab="${e(a.mark)}" title="More">${img('kebab.svg', 16)}</button></span>
    </div>`;
    if (open) out += partsOf(pid, a).map((x) => partRow(pid, x, sel, a)).join('');
    return out;
  }
  /** Checkbox keys are phase-qualified (Tekla reuses marks across phases): "ph2|B-401" or, in parts mode, "ph2|B-401/P-4011" */
  const chkKey = (ph, a, x) => `${ph ? ph.id : ''}|${a.mark}${x ? '/' + x.mark : ''}`;
  function partRow(pid, x, sel, a, flat, ph) {
    const ref = x.nest ? { jobId: x.nest.jobId, status: jobStatus(x.nest.jobId, x.nest.status) } : null;
    const isSel = sel === x.mark;
    const warn = x.warnings && x.warnings.length;
    return `<div class="ob-row ob-row--part${flat ? ' ob-row--flat' : ''}${isSel ? ' is-selected' : ''}${flat && bomState[pid].checked.has(chkKey(ph, a, x)) ? ' is-checked' : ''}" data-sel="${e(x.mark)}">
      <span class="c-chk">${flat ? `<input type="checkbox" class="ob-cb" data-check="${e(chkKey(ph, a, x))}" ${bomState[pid].checked.has(chkKey(ph, a, x)) ? 'checked' : ''} aria-label="Select ${e(x.mark)}">` : ''}</span>
      <span class="c-mark"><span class="ob-indent"></span>${e(x.mark)}${warn ? `<span class="ob-wi" title="${e(x.warnings.join(' · '))}">${img('warning-sm.svg', 13)}</span>` : ''}</span>
      <span class="c-name">${e(x.name)}${flat ? `<small class="ob-muted"> · in ${e(a.mark)}</small>` : ''}</span><span class="c-prof">${e(x.profile)}</span><span class="c-mat">${e(x.material)}</span>
      <span class="c-r c-len">${num(x.lengthMm)}</span><span class="c-r">${x.qty}</span><span class="c-r">${kg1(x.weightKg)}</span>
      <span class="c-nest">${nestChip(pid, ref, ref ? `${ref.jobId}${x.nest.slot ? ' · ' + x.nest.slot : ''}` : '')}</span>
      <span class="c-act"><a class="ob-ib" href="#/p/${pid}/model?sel=${encodeURIComponent(a.mark)}" title="View in model" data-stop>${img('cube.svg', 16)}</a><button class="ob-ib" data-kebab="${e(x.mark)}" title="More">${img('kebab.svg', 16)}</button></span>
    </div>`;
  }

  /** Every checkable key of a phase (whole phase, also rows not loaded yet), respecting filters and the assemblies/parts mode */
  function phaseKeys(pid, ph, st) {
    const q = st.search.trim().toLowerCase();
    const all = { ...st, showAll: new Set([...st.showAll, ph.id]) };
    const out = [];
    filteredRows(pid, ph, all).forEach((a) => {
      if (st.mode === 'parts') partsOf(pid, a).filter((x) => partOk(st, x) && (!q || matchesSearch(q, x) || matchesSearch(q, a))).forEach((x) => out.push(chkKey(ph, a, x)));
      else out.push(chkKey(ph, a));
    });
    return out;
  }

  function phaseHead(pid, ph, st, shownCount) {
    const open = st.expanded.has(ph.id) || !!st.search.trim();
    const jobs = phaseJobs(pid, ph.id);
    const keys = phaseKeys(pid, ph, st);
    const n = keys.filter((k) => st.checked.has(k)).length;
    return `<div class="ob-row ob-row--phase${open ? ' is-open' : ''}" data-toggle-phase="${ph.id}" style="--ph:${ph.color}">
      <span class="c-chk" data-stop><input type="checkbox" class="ob-cb" data-check-phase="${ph.id}" ${keys.length && n === keys.length ? 'checked' : ''} data-partial="${n > 0 && n < keys.length ? 1 : ''}" ${keys.length ? '' : 'disabled'} aria-label="Select all ${st.mode === 'parts' ? 'parts' : 'assemblies'} in phase ${ph.no} · ${e(ph.name)}"></span>
      <button class="ob-tog${open ? ' is-open' : ''}" aria-label="${open ? 'Collapse' : 'Expand'} phase">${img('chevron-down.svg', 13.33)}</button>
      ${badgeNo(ph)}<b class="ob-phname">${e(ph.name)}</b>
      <span class="ob-meta ob-meta--due" title="Due date">${img('calendar-sm.svg', 11.67)}${dmy(ph.due)}</span>
      <span class="ob-meta">${num(ph.assemblies)} asm · ${num(ph.parts)} parts</span>
      <span class="ob-mini"><span class="ob-bar ob-bar--40"><span style="width:${ph.nestedPct}%"></span></span>${ph.nestedPct}% nested</span>
      ${warnBadge(ph.warnings)}
      ${isFiltering(st) ? `<span class="ob-meta">${shownCount} match${shownCount === 1 ? '' : 'es'}</span>` : ''}
      <span class="ob-sp"></span>
      ${jobs.length ? `<a class="ob-hlink" href="#/p/${pid}/nesting" data-stop>Nesting jobs (${jobs.length}) ${arrow(12.5)}</a>`
        : `<a class="ob-hlink" href="#/p/${pid}/nesting/select?phase=${ph.id}" data-stop>Nest this phase ${arrow(12.5)}</a>`}
    </div>`;
  }

  function tableBody(pid, p, phs, st, sel) {
    const q = st.search.trim().toLowerCase();
    let html = '';
    if (st.groupBy === 'phase') {
      phs.forEach((ph) => {
        const rows = filteredRows(pid, ph, st);
        const filtering = isFiltering(st);
        if (filtering && !rows.length) return;
        html += phaseHead(pid, ph, st, rows.length);
        if (!(st.expanded.has(ph.id) || q)) return;
        html += bodyRows(pid, rows, ph, st, sel, q);
        if (!filtering && !allLoaded(rowsFor(pid, ph, st.showAll.has(ph.id)), ph)) {
          html += `<div class="ob-row ob-row--more"><button class="ob-link" data-showall="${ph.id}">Show all ${num(ph.assemblies)} assemblies in phase ${ph.no} ${arrow(12.5)}</button></div>`;
        }
      });
    } else {
      let all = [];
      phs.forEach((ph) => { all = all.concat(filteredRows(pid, ph, st).map((a) => ({ a, ph }))); });
      if (st.groupBy === 'profile') {
        const groups = {};
        all.forEach((x) => { (groups[x.a.profile] = groups[x.a.profile] || []).push(x); });
        Object.keys(groups).sort().forEach((prof) => {
          const g = groups[prof];
          const open = !st.collapsedProfiles || !st.collapsedProfiles.has(prof);
          html += `<div class="ob-row ob-row--phase ob-row--group${open ? ' is-open' : ''}" data-toggle-profile="${e(prof)}">
            <button class="ob-tog${open ? ' is-open' : ''}">${img('chevron-down.svg', 13.33)}</button><b class="ob-phname">${e(prof)}</b>
            <span class="ob-meta">${g.length} assembl${g.length === 1 ? 'y' : 'ies'} · ${num(g.reduce((s, x) => s + x.a.weightKg * x.a.qty, 0))} kg</span></div>`;
          if (open) html += g.map((x) => (st.mode === 'parts' ? partsFlat(pid, x.a, st, sel, q, x.ph) : asmRow(pid, x.a, x.ph, st, sel))).join('');
        });
      } else {
        html += all.map((x) => (st.mode === 'parts' ? partsFlat(pid, x.a, st, sel, q, x.ph) : asmRow(pid, x.a, x.ph, st, sel))).join('');
      }
    }
    return html || `<div class="ob-empty ob-empty--table">No ${st.mode} match ${q ? `“${e(st.search)}”` : 'these filters'}. <button class="ob-link" data-clear-filters>Clear filters</button></div>`;
  }
  function bodyRows(pid, rows, ph, st, sel, q) {
    return rows.map((a) => (st.mode === 'parts' ? partsFlat(pid, a, st, sel, q, ph) : asmRow(pid, a, ph, st, sel))).join('');
  }
  function partsFlat(pid, a, st, sel, q, ph) {
    return partsOf(pid, a).filter((x) => partOk(st, x) && (!q || matchesSearch(q, x) || matchesSearch(q, a))).map((x) => partRow(pid, x, sel, a, true, ph)).join('');
  }

  /** Floating bar shown while rows are checked: what is selected + "Create nesting job" (replaces the separate selection screen) */
  function nestBarHtml(pid, phs, st) {
    let asm = 0, parts = 0, kg = 0; const phaseIds = new Set();
    st.checked.forEach((k) => {
      const [phaseId, rest] = k.split('|'); const [am, pm] = rest.split('/');
      const ph = phs.find((x) => x.id === phaseId);
      const a = ph && rowsFor(pid, ph, true).find((r) => r.mark === am);
      if (!a) return;
      phaseIds.add(phaseId);
      if (pm) { const x = partsOf(pid, a).find((y) => y.mark === pm); if (x) { parts += x.qty || 1; kg += (x.weightKg || 0) * (x.qty || 1); } }
      else { asm += 1; const ps = partsOf(pid, a); parts += ps.reduce((n, x) => n + (x.qty || 1), 0) || 1; kg += a.weightKg || 0; }
    });
    const rows = st.checked.size - asm;
    const what = st.mode === 'parts' ? `${num(rows)} part${rows === 1 ? '' : 's'}${parts !== rows ? ` · ${num(parts)} pieces` : ''}` : `${num(asm)} assembl${asm === 1 ? 'y' : 'ies'} · ${num(parts)} parts`;
    return `<div class="ob-nestbar__in">
      <span class="ob-nestbar__count" aria-hidden="true">${num(st.checked.size)}</span>
      <span class="ob-nestbar__txt"><b>${what} selected</b><small>${phaseIds.size} phase${phaseIds.size === 1 ? '' : 's'} · ${UI.fmt.tonnes(kg)}</small></span>
      <button type="button" class="ob-nestbar__clear" data-clear-checked title="Clear selection">Clear</button>
      <button type="button" class="btn btn--primary" data-nest-create>Create nesting job ${arrow(14)}</button></div>`;
  }

  /** Marks currently visible as checkable rows (assemblies, or parts in parts mode) */
  function visibleMarks(pid, phs, st) {
    const q = st.search.trim().toLowerCase();
    const out = [];
    phs.forEach((ph) => {
      if (st.groupBy === 'phase' && !(st.expanded.has(ph.id) || q)) return;
      filteredRows(pid, ph, st).forEach((a) => {
        if (st.mode === 'parts') partsOf(pid, a).filter((x) => partOk(st, x) && (!q || matchesSearch(q, x) || matchesSearch(q, a))).forEach((x) => out.push(chkKey(ph, a, x)));
        else out.push(chkKey(ph, a));
      });
    });
    return out;
  }

  /* ---------- right panel */
  function modelPane(pid, phs, st, sel) {
    const focus = phs.find((ph) => st.expanded.has(ph.id)) || phs[0];
    const label = sel || (focus && baseRows(pid, focus)[0] || {}).mark || '';
    return `<div class="ob-pane">
      <header class="ob-pane__head"><h3>3D model</h3><span class="ob-sp"></span>
        <div class="ob-seg ob-seg--sm" data-pane-mode><button data-mode="phase" class="${st.colorMode === 'phase' ? 'is-active' : ''}">By phase</button><button data-mode="focus" class="${st.colorMode === 'focus' ? 'is-active' : ''}">Focus hovered</button></div>
        <a class="ob-ib ob-ib--box" href="#/p/${pid}/model" title="Open full model">${img('expand.svg', 16)}</a>
        <button class="ob-ib ob-ib--box" data-hide-panel title="Hide 3D pane">${img('chevron-left.svg', 16)}</button></header>
      <div class="ob-pane__vp">
        <div class="ob-stick">
          ${realSvg(pid, {}) ? `<div class="ob-stick__real">${realSvg(pid, st.colorMode === 'phase' ? { width: 440, height: 560, selected: sel } : { width: 440, height: 560, selected: label, highlight: focus ? baseRows(pid, focus).map((r) => focus.id + ':' + r.mark) : [] })}</div>`
            : `<img src="${A}${st.colorMode === 'phase' ? 'model-phases.svg' : 'model-focus-b401.svg'}" alt="3D model" class="${st.colorMode === 'phase' ? 'ob-stick--phase' : ''}">`}
          ${st.colorMode === 'focus' && label && !realSvg(pid, {}) ? `<span class="ob-stick__tag" data-hover-tag>${e(label)}</span>` : ''}
        </div>
      </div>
      <div class="ob-legend">${phs.map((ph) => `<button class="ob-lchip${focus && ph.id === focus.id ? ' is-active' : ''}" data-legend="${ph.id}" style="--ph:${ph.color}">${badgeNo(ph, 16)}<span>${focus && ph.id === focus.id ? e(ph.name) : 'Ph ' + ph.no}</span></button>`).join('')}</div>
    </div>`;
  }

  function locator(pid, mark, asmMark) {
    return `<section class="ob-loc">
      <header><h3>3D locator</h3><span class="ob-sp"></span><a class="ob-link ob-link--12" href="#/p/${pid}/model?sel=${encodeURIComponent(mark)}">Show in model ${arrow(12.5)}</a>
        <button class="ob-ib ob-ib--box" data-close-sel title="Close details (Esc)" aria-label="Close details">${img('close.svg', 16)}</button></header>
      <div class="ob-loc__vp">${realSvg(pid, {}) ? `<div class="ob-loc__real">${realSvg(pid, { width: 300, height: 190, selected: asmMark, color: '#c9cdd2', stroke: 1.2 })}</div>`
        : `<div class="ob-loc__model">${img('locator-b401.svg', 232.22, 175.81)}<span class="ob-loc__tag">${e(asmMark)}</span></div>`}</div>
    </section>`;
  }
  const tabs = (active, partMark, asmMark) => `<nav class="ob-dtabs">
      <a class="${active === 'part' ? 'is-active' : ''}" href="#" data-goto-sel="${e(partMark || '')}" ${partMark ? '' : 'aria-disabled="true"'}>Part</a>
      <a class="${active === 'assembly' ? 'is-active' : ''}" href="#" data-goto-sel="${e(asmMark)}">Assembly</a></nav>`;
  const navBox = (idx, total) => `<div class="ob-nav"><span>${idx + 1} of ${total}</span>
      <button class="ob-ib ob-ib--sm" data-step="-1" title="Previous" ${idx <= 0 ? 'disabled' : ''}>${img('chevron-up-nav.svg', 16)}</button>
      <button class="ob-ib ob-ib--sm" data-step="1" title="Next" ${idx >= total - 1 ? 'disabled' : ''}>${img('chevron-down-nav.svg', 16)}</button></div>`;

  /** Generated elevation drawing for parts without a Figma drawing */
  function partDrawing(x) {
    const isPlate = /^PL/.test(x.profile);
    if (isPlate) {
      return `<svg class="ob-gen" viewBox="0 0 450 202" width="450" height="202"><rect x="150" y="30" width="150" height="130" fill="#f3f4f6" stroke="#333" stroke-width="1.5"/>
        ${[[170, 50], [280, 50], [170, 140], [280, 140]].map(([cx, cy]) => `<circle cx="${cx}" cy="${cy}" r="5" fill="none" stroke="#b1051d" stroke-width="1.5"/>`).join('')}
        <line x1="150" y1="178" x2="300" y2="178" stroke="#6b7280"/><text x="225" y="194" font-size="10" text-anchor="middle" fill="#333" font-weight="600">${e(x.profile.replace('PL ', ''))} × ${num(x.lengthMm)}</text></svg>`;
    }
    return `<svg class="ob-gen" viewBox="0 0 450 202" width="450" height="202"><rect x="30" y="60" width="390" height="60" fill="#f3f4f6" stroke="#333" stroke-width="1.5"/>
      <line x1="30" y1="70" x2="420" y2="70" stroke="#999"/><line x1="30" y1="110" x2="420" y2="110" stroke="#999"/>
      <line x1="20" y1="90" x2="430" y2="90" stroke="#999" stroke-dasharray="8 3 2 3"/>
      ${[[45, 80], [45, 100], [405, 80], [405, 100]].map(([cx, cy]) => `<circle cx="${cx}" cy="${cy}" r="4" fill="none" stroke="#b1051d" stroke-width="1.5"/>`).join('')}
      <text x="30" y="138" font-size="9" fill="#333">Saw 90°</text><text x="420" y="138" font-size="9" fill="#333" text-anchor="end">Saw 90°</text>
      <line x1="30" y1="160" x2="420" y2="160" stroke="#6b7280"/><line x1="30" y1="154" x2="30" y2="166" stroke="#6b7280"/><line x1="420" y1="154" x2="420" y2="166" stroke="#6b7280"/>
      <text x="225" y="178" font-size="10" text-anchor="middle" fill="#333" font-weight="600">${num(x.lengthMm)}</text></svg>`;
  }
  function asmDrawing(pid, a) {
    const parts = partsOf(pid, a);
    return `<div class="ob-adraw ob-adraw--gen"><span class="ob-adraw__cap">${e(a.mark)} · elevation</span>
      <svg viewBox="0 0 468 214" width="468" height="214"><rect x="60" y="88" width="350" height="34" fill="#fff" stroke="#333" stroke-width="2"/>
      <line x1="60" y1="94" x2="410" y2="94" stroke="#999"/><line x1="60" y1="116" x2="410" y2="116" stroke="#999"/>
      <rect x="50" y="76" width="10" height="58" fill="#fff" stroke="#333" stroke-width="2"/><rect x="410" y="76" width="10" height="58" fill="#fff" stroke="#333" stroke-width="2"/>
      <line x1="55" y1="182" x2="415" y2="182" stroke="#6b7280"/><text x="234" y="202" font-size="11" text-anchor="middle" fill="#4d4d4d">${num(a.lengthMm)}</text></svg>
      ${parts.map((x, i) => `<button class="ob-ref" style="left:${[200, 22, 300][i % 3]}px;top:${[40, 40, 150][i % 3]}px" data-goto-sel="${e(x.mark)}">${e(x.mark)} ×${x.qty}</button>`).join('')}</div>`;
  }

  function partPanel(pid, found, siblings) {
    const { part: x, assembly: a, phase: ph } = found;
    const idx = siblings.indexOf(x.mark);
    const job = x.nest && Data.job(x.nest.jobId);
    const status = x.nest ? jobStatus(x.nest.jobId, x.nest.status) : null;
    const isI = /^(IPE|HE[ABM]|UB|UC)/.test(x.profile);
    let nesting;
    if (!x.nest) {
      nesting = `<div class="ob-nestline"><span class="ob-muted">Not nested yet</span><a class="ob-link ob-link--13" href="#/p/${pid}/nesting/select?pick=${encodeURIComponent(ph.id + '|' + a.mark + '/' + x.mark)}">Nest this part ${arrow(13.33)}</a></div>`;
    } else {
      const layout = job && (job.layouts || []).find((l) => l.id.toLowerCase() === String(x.nest.slot).toLowerCase());
      let bar = '';
      if (layout && layout.pieces) {
        const W = 464, scale = W / layout.stockMm;
        const pieces = layout.pieces.map((pc) => `<span class="ob-piece${pc.mark === x.mark ? ' is-me' : ''}" style="width:${Math.round(pc.lengthMm * scale)}px">${e(pc.mark)}</span><span class="ob-kerf"></span>`).join('');
        bar = `<div class="ob-barlayout">${pieces}<span class="ob-scrap"></span></div>
          <p class="ob-cap">${e(layout.id)} / ${job.stockCount} · stock ${e(layout.profile)} × ${num(layout.stockMm)} · kerf 2 × ${layout.pieces.length * 4} · scrap ${num(layout.scrapMm || 0)} mm</p>`;
      } else if (job && (job.status === 'calculating' || job.stockCount == null)) {
        bar = `<p class="ob-cap">${job.status === 'calculating' ? 'Layout follows when the calculation is done' : 'Open the job for its layout'}</p>`;
      } else if (job) {
        const fill = Math.round((job.efficiency || 0.8) * 100);
        bar = `<div class="ob-barlayout ob-barlayout--generic"><span class="ob-piece is-me" style="width:${Math.round(464 * 0.35)}px">${e(x.mark)}</span><span class="ob-kerf"></span><span class="ob-piece" style="width:${Math.round(464 * (fill / 100 - 0.36))}px">other parts</span><span class="ob-scrap"></span></div>
          <p class="ob-cap">${x.nest.slot ? e(x.nest.slot) + ' · ' : ''}${job.stockCount} ${job.kind === 'plate' ? 'plates' : 'bars'} in job · ${fill}% material use</p>`;
      }
      nesting = `<div class="ob-nestline"><a class="ob-link ob-link--13m" href="#/p/${pid}/nesting/${e(x.nest.jobId)}">Nested in ${e(x.nest.jobId)}${x.nest.slot ? ' · ' + e(x.nest.slot) : ''} ${arrow(13.33)}</a>${pill(status)}</div>${bar}`;
    }
    return `<div class="ob-detail">${locator(pid, a.mark, a.mark)}
      <section class="ob-dbody">${tabs('part', x.mark, a.mark)}
        <div class="ob-dhead"><div class="ob-dhead__main"><span class="ob-over">PART · PHASE ${ph.no} · ASSEMBLY ${e(a.mark)}</span>
          <div class="ob-dhead__row"><h2 class="ob-dmark ob-dmark--24">${e(x.mark)}</h2><span class="ob-xsec">${isI ? img('section-ipe.svg', 23) : '<svg width="23" height="23" viewBox="0 0 23 23"><rect x="3" y="8" width="17" height="7" fill="none" stroke="#333" stroke-width="1.5"/></svg>'}</span></div>
          <p class="ob-dsub">${e(x.description || x.name)} · ${e(x.profile)} · ${e(x.material)} · ${num(x.lengthMm)} mm</p></div>
          ${navBox(idx, siblings.length)}</div>
        <div class="ob-drawing">${x.mark === 'P-4011' ? `<img src="${A}drawing-p4011.png" alt="Part drawing ${e(x.mark)}" width="450" height="202">` : partDrawing(x)}
          <p>${e(x.ops || (/^PL/.test(x.profile) ? 'Plate cut · drill 4 × Ø18' : 'Saw 2 × 90° · drill 8 × Ø22 in 2 hole groups'))}</p></div>
        <div class="ob-nesting"><span class="ob-over">NESTING</span>${nesting}</div>
        ${x.warnings && x.warnings.length ? `<div class="ob-note ob-note--warn">${img('warning-sm.svg', 14)}<span>${e(x.warnings.join(' · '))}</span></div>` : ''}
        <div class="ob-dfoot"><a class="ob-link ob-link--13" href="#/p/${pid}/model?sel=${encodeURIComponent(a.mark)}">Show in model ${arrow(13.33)}</a>
          <a class="ob-link ob-link--13" href="#" data-goto-sel="${e(a.mark)}">Assembly ${e(a.mark)} ${arrow(13.33)}</a>
          <a class="ob-link ob-link--13" href="#/p/${pid}/bom?phase=${ph.id}">Phase ${ph.no} · ${e(ph.name)} ${arrow(13.33)}</a></div>
      </section></div>`;
  }

  function asmPanel(pid, found, siblings) {
    const { assembly: a, phase: ph } = found;
    const idx = siblings.indexOf(a.mark);
    const parts = partsOf(pid, a);
    const nParts = parts.reduce((s, x) => s + x.qty, 0);
    const over = a.name.includes(',') ? a.name.split(',').slice(1).join(',').trim().toUpperCase() : e(a.profile);
    const desc = a.mark === 'B-401' ? 'Rafter · left half of portal frame' : a.name.split(',')[0];
    const thumb = (x) => (x.mark === 'P-4011' ? 'thumb-p4011.svg' : x.mark === 'P-4012' ? 'thumb-p4012.svg' : x.mark === 'P-4013' ? 'thumb-p4013.svg' : x.mark === 'P-4014' ? 'thumb-p4014.svg'
      : /^PL/.test(x.profile) ? 'thumb-p4012.svg' : 'thumb-p4011.svg');
    const drawing = a.mark === 'B-401'
      ? `<div class="ob-adraw"><img src="${A}drawing-b401.png" width="468" height="214.5" alt="B-401 elevation">
          <button class="ob-ref ob-ref--hit" style="left:208px;top:27px;width:72px" data-goto-sel="P-4011" title="P-4011"></button>
          <button class="ob-ref ob-ref--hit" style="left:23px;top:21px;width:72px" data-goto-sel="P-4012" title="P-4012"></button>
          <button class="ob-ref ob-ref--hit" style="left:282px;top:35px;width:72px" data-goto-sel="P-4013" title="P-4013"></button>
          <button class="ob-ref ob-ref--hit" style="left:74px;top:167px;width:72px" data-goto-sel="P-4014" title="P-4014"></button></div>`
      : asmDrawing(pid, a);
    const fact = (l, v, cls) => `<div class="ob-fact"><span>${l}</span><b class="${cls || ''}">${v}</b></div>`;
    return `<div class="ob-detail">${locator(pid, a.mark, a.mark)}
      <section class="ob-dbody ob-dbody--asm">${tabs('assembly', parts[0] && parts[0].mark, a.mark)}
        <div class="ob-dhead"><div class="ob-dhead__main"><span class="ob-over">ASSEMBLY · PHASE ${ph.no} · ${over}</span>
          <h2 class="ob-dmark">${e(a.mark)}</h2>
          <p class="ob-dsub">${e(desc)} · ${nParts} parts · ${num(a.weightKg)} kg</p></div>
          ${navBox(idx, siblings.length)}</div>
        ${drawing}
        <div class="ob-facts"><div>${fact('Main profile', e(a.profile))}${fact('Material', e(a.material))}${fact('Length', num(a.lengthMm) + ' mm')}${fact('Weight', num(a.weightKg) + ' kg')}</div>
          <div>${fact('Parts', `${nParts} (${parts.length} marks)`)}${fact('Phase', `<a href="#/p/${pid}/bom?phase=${ph.id}">${ph.no} · ${e(ph.name)}</a>`, 'ob-red')}
          ${a.warnings && a.warnings.length ? fact('Warnings', e(a.warnings.join(' · ')), 'ob-warntext') : ''}</div></div>
        <div class="ob-plist"><span class="ob-over">PARTS IN ${e(a.mark)} (${nParts})</span>
          ${parts.map((x) => {
            const st = x.nest ? jobStatus(x.nest.jobId, x.nest.status) : null;
            return `<div class="ob-prt"><span class="ob-prt__thumb">${img(thumb(x), 64, 48)}</span>
              <span class="ob-prt__txt"><span class="ob-prt__row"><a class="ob-link ob-link--13m" href="#" data-goto-sel="${e(x.mark)}">${e(x.mark)} ${arrow(13.33)}</a><span class="ob-muted12">×${x.qty}</span>
                ${x.warnings && x.warnings.length ? img('warning-xs.svg', 12) : ''}</span>
                <span class="ob-muted12">${e(x.name)} · ${e(x.profile)} × ${num(x.lengthMm)}</span></span>
              <span class="ob-prt__nest">${x.nest ? `<a href="#/p/${pid}/nesting/${e(x.nest.jobId)}">${e(x.nest.jobId)}${x.nest.slot ? ' · ' + e(x.nest.slot) : ''}</a>${pill(st)}` : '<span class="ob-muted12">Not nested</span>'}</span></div>`;
          }).join('')}</div>
        <div class="ob-dfoot"><a class="ob-link ob-link--13" href="#/p/${pid}/model?sel=${encodeURIComponent(a.mark)}">Show in model ${arrow(13.33)}</a>
          <a class="ob-link ob-link--13" href="#/p/${pid}/bom?phase=${ph.id}">Phase ${ph.no} · ${e(ph.name)} ${arrow(13.33)}</a>
          <a class="ob-link ob-link--13" href="#/p/${pid}/nesting">Nesting jobs ${arrow(13.33)}</a></div>
      </section></div>`;
  }

  function bomView({ params, query }) {
    const p = project(params.pid);
    if (!p) return { redirect: '/projects' };
    Shell.touchProject(p.id);
    const pid = p.id;
    const phs = phasesOf(p);
    const t = totalsOf(p, phs);
    const st = stateFor(pid, phs);
    if (query.warnings === '1') st.warnings = true;
    if (query.unnested === '1') st.notNested = true;
    if (query.phase && phs.some((ph) => ph.id === query.phase)) st.expanded.add(query.phase);
    const sel = query.sel || '';
    const found = sel ? findMark(pid, sel) : null;
    if (found) {
      st.expanded.add(found.phase.id);
      if (found.kind === 'part') st.expandedAsm.add(found.assembly.mark);
    }

    // siblings for the "n of m" navigation in the panel
    let siblings = [];
    if (found && found.kind === 'part') {
      siblings = [];
      filteredRows(pid, found.phase, st).forEach((a) => partsOf(pid, a).forEach((x) => siblings.push(x.mark)));
      if (!siblings.includes(sel)) siblings = partsOf(pid, found.assembly).map((x) => x.mark);
    } else if (found) {
      siblings = filteredRows(pid, found.phase, st).map((a) => a.mark);
      if (!siblings.includes(sel)) siblings = [sel];
    }

    let panel = null;
    if (found) panel = found.kind === 'part' ? partPanel(pid, found, siblings) : asmPanel(pid, found, siblings);
    else if (!st.panelHidden) panel = modelPane(pid, phs, st, '');

    const gbLabel = { phase: 'Phase', profile: 'Profile', none: 'None' }[st.groupBy];
    const html = `<div class="ob-bom">
      <div class="ob-toolbar">
        <label class="ob-search">${img('search.svg', 18)}<input type="search" placeholder="Search mark or profile" value="${e(st.search)}" data-search aria-label="Search mark or profile"></label>
        <button class="ob-tbtn ob-tbtn--icon${st.notNested ? ' is-on' : ''}" data-filter title="Filters">${img('filter.svg', 18)}</button>
        <button class="ob-tbtn${st.profiles.size ? ' is-on' : ''}" data-profile-filter aria-haspopup="true"><span class="ob-muted13">Profile</span><b data-pf-label>${st.profiles.size ? (st.profiles.size === 1 ? e(Array.from(st.profiles)[0]) : st.profiles.size + ' selected') : 'All'}</b>${img('chevron-down-sm.svg', 13.33)}</button>
        <button class="ob-tbtn" data-groupby><span class="ob-muted13">Group by</span><b>${gbLabel}</b>${img('chevron-down-sm.svg', 13.33)}</button>
        <div class="ob-seg" data-mode><button data-m="assemblies" class="${st.mode === 'assemblies' ? 'is-active' : ''}">Assemblies</button><button data-m="parts" class="${st.mode === 'parts' ? 'is-active' : ''}">Parts</button></div>
        <label class="ob-check"><input type="checkbox" data-warnings ${st.warnings ? 'checked' : ''}><span>Only with warnings</span></label>
        <span class="ob-sp"></span>
        ${st.panelHidden && !found ? `<button class="ob-link ob-link--13" data-show-panel>Show 3D ${arrow(12.5)}</button>` : ''}
        <a class="ob-toggle" href="#/p/${pid}/bom/phases"><span class="ob-switch"></span><span>Edit phases</span></a>
      </div>
      <div class="ob-table" data-table>
        <div class="ob-row ob-row--head"><span class="c-chk"><input type="checkbox" class="ob-cb" data-check-all aria-label="Select all"></span><span class="c-mark">Mark</span><span class="c-name">Name</span><span class="c-prof">Profile</span><span class="c-mat">Material</span>
          <span class="c-r c-len">Length (mm)</span><span class="c-r">Qty</span><span class="c-r">Weight (kg)</span><span>Nesting</span><span></span></div>
        <div data-tbody>${tableBody(pid, p, phs, st, sel)}</div>
      </div>
      <div class="ob-summary" data-summary></div>
      <div class="ob-nestbar" data-nestbar aria-live="polite"></div>
    </div>`;

    return {
      crumbs: crumbs(p), title: p.name, tabs: { projectId: pid, active: 'bom' }, html, panel,
      panelClass: 'ob-panel', keepScroll: true,
      mount(root) {
        const tbody = root.querySelector('[data-tbody]');
        const summary = root.querySelector('[data-summary]');
        const allBox = root.querySelector('[data-check-all]');
        const nestBar = root.querySelector('[data-nestbar]');
        const refresh = () => { tbody.innerHTML = tableBody(pid, p, phs, st, sel); sync(); };
        const phaseBoxes = () => tbody.querySelectorAll('[data-check-phase]').forEach((cb) => {
          const ph = phs.find((x) => x.id === cb.dataset.checkPhase); if (!ph) return;
          const keys = phaseKeys(pid, ph, st), n = keys.filter((k) => st.checked.has(k)).length;
          cb.checked = keys.length > 0 && n === keys.length; cb.indeterminate = n > 0 && n < keys.length;
        });
        const sync = () => {
          const vis = visibleMarks(pid, phs, st);
          const n = vis.filter((m) => st.checked.has(m)).length;
          allBox.checked = vis.length > 0 && n === vis.length;
          allBox.indeterminate = n > 0 && n < vis.length;
          phaseBoxes();
          const checked = st.checked.size;
          summary.innerHTML = `<span>Phases <b>${t.phases}</b></span><span>Assemblies <b>${num(t.assemblies)}</b></span><span>Parts <b>${num(t.parts)}</b></span>
            <span>Nested <b>${num(t.nested)} (${t.nestedPct}%)</b></span><span>Total weight <b>${UI.fmt.tonnes(t.weightKg)}</b></span><span class="ob-sp"></span>
            <a class="ob-link ob-link--13" href="#/p/${pid}/nesting">Nesting jobs (${jobsOf(pid).length}) ${arrow(12.5)}</a>`;
          nestBar.innerHTML = checked ? nestBarHtml(pid, phs, st) : '';
          nestBar.classList.toggle('is-on', !!checked);
          root.classList.toggle('ob-has-nestbar', !!checked);
        };
        sync();
        // a link pointed at a mark this BOM cannot show: say so instead of silently showing the 3D pane
        if (sel && !found && missingSel !== pid + '|' + sel) { missingSel = pid + '|' + sel; UI.toast(`${sel} is not in the loaded BOM rows. Search for it or open the nesting job.`, 'error'); }

        // search: re-render rows only, keep focus
        let timer;
        root.querySelector('[data-search]').addEventListener('input', (ev) => {
          clearTimeout(timer);
          timer = setTimeout(() => { st.search = ev.target.value; refresh(); }, 120);
        });
        root.querySelector('[data-warnings]').addEventListener('change', (ev) => {
          st.warnings = ev.target.checked;
          if (!st.warnings && query.warnings) { Router.setQuery({ warnings: null }); return; }
          refresh();
        });
        UI.on(root, 'click', '[data-mode] button', (ev, b) => { st.mode = b.dataset.m; st.checked.clear(); UI.$$('[data-mode] button', root).forEach((x) => x.classList.toggle('is-active', x === b)); refresh(); });
        UI.on(root, 'click', '[data-groupby]', (ev, b) => menu(b, {
          items: [{ label: 'Phase', value: 'phase', active: st.groupBy === 'phase' }, { label: 'Profile', value: 'profile', active: st.groupBy === 'profile' }, { label: 'None', value: 'none', active: st.groupBy === 'none' }],
          width: 180, onPick: (it) => { st.groupBy = it.value; b.querySelector('b').textContent = it.label; refresh(); },
        }));
        // profile filter: popover with a checkbox per profile (multi-select, applies live)
        const pfBtn = root.querySelector('[data-profile-filter]');
        const pfLabel = () => {
          const lb = pfBtn.querySelector('[data-pf-label]');
          lb.textContent = st.profiles.size ? (st.profiles.size === 1 ? Array.from(st.profiles)[0] : st.profiles.size + ' selected') : 'All';
          pfBtn.classList.toggle('is-on', !!st.profiles.size);
        };
        let pfPop = null;
        const pfClose = () => { if (!pfPop) return; pfPop.remove(); pfPop = null; pfBtn.setAttribute('aria-expanded', 'false'); document.removeEventListener('mousedown', pfOutside, true); document.removeEventListener('keydown', pfKey, true); };
        const pfOutside = (ev) => { if (pfPop && !pfPop.contains(ev.target) && !pfBtn.contains(ev.target)) pfClose(); };
        const pfKey = (ev) => { if (ev.key === 'Escape') { ev.stopPropagation(); pfClose(); pfBtn.focus(); } };
        const pfRender = () => {
          const list = profileCounts(pid, phs), fq = (pfPop.dataset.q || '').toLowerCase();
          pfPop.querySelector('[data-pf-list]').innerHTML = list.filter(([pr]) => !fq || String(pr).toLowerCase().includes(fq)).map(([pr, nn]) => `<label class="ob-pf__row"><input type="checkbox" class="ob-cb" data-pf="${e(pr)}" ${st.profiles.has(pr) ? 'checked' : ''}><span>${e(pr)}</span><small>${num(nn)}</small></label>`).join('') || '<div class="ob-pf__empty">No profile matches</div>';
          pfPop.querySelector('[data-pf-clear]').disabled = !st.profiles.size;
        };
        pfBtn.addEventListener('click', () => {
          if (pfPop) return pfClose();
          closeMenu();
          pfPop = document.createElement('div');
          pfPop.className = 'ob-menu ob-pf'; pfPop.setAttribute('role', 'dialog'); pfPop.setAttribute('aria-label', 'Filter by profile');
          pfPop.innerHTML = `<div class="ob-menu__title">Filter by profile</div><input type="search" class="ob-pf__q" placeholder="Find profile" aria-label="Find profile">
            <div class="ob-pf__list" data-pf-list></div><div class="ob-pf__foot"><button type="button" class="ob-link" data-pf-clear>Clear</button><button type="button" class="btn btn--secondary btn--sm" data-pf-done>Done</button></div>`;
          document.body.appendChild(pfPop);
          const r = pfBtn.getBoundingClientRect();
          pfPop.style.top = r.bottom + 6 + window.scrollY + 'px'; pfPop.style.left = Math.min(r.left, window.innerWidth - 268) + window.scrollX + 'px';
          pfRender();
          pfPop.querySelector('.ob-pf__q').addEventListener('input', (ev) => { pfPop.dataset.q = ev.target.value; pfRender(); });
          pfPop.addEventListener('change', (ev) => {
            const cb = ev.target.closest('[data-pf]'); if (!cb) return;
            cb.checked ? st.profiles.add(cb.dataset.pf) : st.profiles.delete(cb.dataset.pf);
            // expand matching phases so the result is visible
            if (st.profiles.size) phs.forEach((ph) => { if (filteredRows(pid, ph, st).length) st.expanded.add(ph.id); });
            pfLabel(); pfRender(); refresh();
          });
          pfPop.addEventListener('click', (ev) => {
            if (ev.target.closest('[data-pf-clear]')) { st.profiles.clear(); pfLabel(); pfRender(); refresh(); }
            if (ev.target.closest('[data-pf-done]')) { pfClose(); pfBtn.focus(); }
          });
          pfBtn.setAttribute('aria-expanded', 'true');
          document.addEventListener('mousedown', pfOutside, true); document.addEventListener('keydown', pfKey, true);
          pfPop.querySelector('.ob-pf__q').focus();
        });
        UI.on(root, 'click', '[data-filter]', (ev, b) => menu(b, {
          title: 'Filter rows', width: 220,
          items: [{ label: (st.warnings ? '✓ ' : '') + 'Only with warnings', value: 'w' }, { label: (st.notNested ? '✓ ' : '') + 'Only not nested', value: 'n' }, { sep: true }, { label: 'Clear filters', value: 'c' }],
          onPick: (it) => {
            if (it.value === 'w') st.warnings = !st.warnings;
            if (it.value === 'n') st.notNested = !st.notNested;
            if (it.value === 'c') { st.warnings = false; st.notNested = false; st.profiles.clear(); st.search = ''; root.querySelector('[data-search]').value = ''; pfLabel(); }
            root.querySelector('[data-warnings]').checked = st.warnings;
            b.classList.toggle('is-on', st.notNested);
            refresh();
          },
        }));
        UI.on(root, 'click', '[data-clear-filters]', () => {
          st.warnings = false; st.notNested = false; st.profiles.clear(); st.search = ''; pfLabel();
          root.querySelector('[data-search]').value = ''; root.querySelector('[data-warnings]').checked = false; refresh();
        });

        // table interactions
        UI.on(root, 'click', '[data-tbody] [data-toggle-phase]', (ev, row) => {
          if (ev.target.closest('[data-stop]')) return;
          const id = row.dataset.togglePhase;
          st.expanded.has(id) ? st.expanded.delete(id) : st.expanded.add(id);
          refresh();
        });
        UI.on(root, 'click', '[data-tbody] [data-toggle-profile]', (ev, row) => {
          st.collapsedProfiles = st.collapsedProfiles || new Set();
          const k = row.dataset.toggleProfile;
          st.collapsedProfiles.has(k) ? st.collapsedProfiles.delete(k) : st.collapsedProfiles.add(k);
          refresh();
        });
        UI.on(root, 'click', '[data-toggle-asm]', (ev, b) => {
          ev.stopPropagation();
          const m = b.dataset.toggleAsm;
          st.expandedAsm.has(m) ? st.expandedAsm.delete(m) : st.expandedAsm.add(m);
          refresh();
        });
        UI.on(root, 'click', '[data-showall]', (ev, b) => {
          st.showAll.add(b.dataset.showall); refresh();
          UI.toast('Loaded all assemblies of this phase');
        });
        UI.on(root, 'change', '[data-check]', (ev, cb) => {
          cb.checked ? st.checked.add(cb.dataset.check) : st.checked.delete(cb.dataset.check);
          const row = cb.closest('.ob-row'); if (row) row.classList.toggle('is-checked', cb.checked);
          sync();
        });
        UI.on(root, 'click', '[data-check]', (ev) => ev.stopPropagation());
        UI.on(root, 'change', '[data-check-phase]', (ev, cb) => {
          const ph = phs.find((x) => x.id === cb.dataset.checkPhase); if (!ph) return;
          const keys = phaseKeys(pid, ph, st);
          keys.forEach((k) => (cb.checked ? st.checked.add(k) : st.checked.delete(k)));
          if (cb.checked) { st.showAll.add(ph.id); }
          refresh();
        });
        allBox.addEventListener('change', () => {
          const vis = visibleMarks(pid, phs, st);
          vis.forEach((m) => (allBox.checked ? st.checked.add(m) : st.checked.delete(m)));
          refresh();
        });
        UI.on(root, 'click', '[data-clear-checked]', () => { st.checked.clear(); refresh(); });
        UI.on(root, 'click', '[data-nest-create]', () => {
          const picks = Array.from(st.checked).map((k) => { const [phaseId, rest] = k.split('|'); const [asm, part] = rest.split('/'); return { phaseId, asm, part }; });
          st.checked.clear();
          NestFlow.start(pid, picks);
        });
        UI.on(root, 'click', '[data-tbody] .ob-row[data-sel]', (ev, row) => {
          if (ev.target.closest('a, button, input, [data-stop]')) return;
          const m = row.dataset.sel;
          Router.setQuery({ sel: m === sel ? null : m }, { push: true });
        });
        UI.on(root, 'click', '[data-kebab]', (ev, b) => {
          ev.stopPropagation();
          const mark = b.dataset.kebab;
          const f = findMark(pid, mark);
          const asmMark = f ? (f.kind === 'part' ? f.assembly.mark : mark) : mark;
          const ref = f && (f.kind === 'part' ? (f.part.nest && f.part.nest.jobId) : (asmNest(pid, f.assembly) || {}).jobId);
          menu(b, {
            width: 220,
            items: [{ label: 'Show details', value: 'sel' }, { label: 'View in model', value: 'model' },
              { label: ref ? `Open ${ref}` : 'Not nested yet', value: 'job', disabled: !ref }, { label: 'Create nesting job with this', value: 'nest' },
              { sep: true }, { label: 'Copy mark', value: 'copy' }],
            onPick: (it) => {
              if (it.value === 'sel') Router.setQuery({ sel: mark }, { push: true });
              if (it.value === 'model') Router.go(`/p/${pid}/model?sel=${encodeURIComponent(asmMark)}`);
              if (it.value === 'job') Router.go(`/p/${pid}/nesting/${ref}`);
              if (it.value === 'nest') Router.go(f ? `/p/${pid}/nesting/select?pick=${encodeURIComponent(f.phase.id + '|' + asmMark + (f.kind === 'part' ? '/' + mark : ''))}` : `/p/${pid}/bom`);
              if (it.value === 'copy') { try { navigator.clipboard.writeText(mark); } catch (x) { /* ignore */ } UI.toast(`${mark} copied`); }
            },
          });
        });

        // right panel
        UI.on(root, 'click', '[data-goto-sel]', (ev, a) => {
          ev.preventDefault();
          if (a.dataset.gotoSel) Router.setQuery({ sel: a.dataset.gotoSel }, { push: true });
        });
        UI.on(root, 'click', '[data-step]', (ev, b) => {
          const i = siblings.indexOf(sel) + +b.dataset.step;
          if (siblings[i]) Router.setQuery({ sel: siblings[i] }, { push: false });
        });
        UI.on(root, 'click', '[data-close-sel]', () => Router.setQuery({ sel: null }, { push: true }));
        UI.on(root, 'click', '[data-hide-panel]', () => { st.panelHidden = true; Router.resolve(); });
        UI.on(root, 'click', '[data-show-panel]', () => { st.panelHidden = false; Router.resolve(); });
        UI.on(root, 'click', '[data-pane-mode] button', (ev, b) => { st.colorMode = b.dataset.mode; Router.resolve(); });
        UI.on(root, 'click', '[data-legend]', (ev, b) => {
          st.expanded.add(b.dataset.legend);
          refresh();
          const head = root.querySelector(`[data-toggle-phase="${b.dataset.legend}"]`);
          if (head) head.scrollIntoView({ block: 'center', behavior: 'smooth' });
          UI.$$('[data-legend]', root).forEach((x) => x.classList.toggle('is-active', x === b));
        });
        // focus-hovered: hovering an assembly row updates the label in the 3D pane
        const tag = root.querySelector('[data-hover-tag]');
        if (tag) {
          root.addEventListener('mouseover', (ev) => {
            const row = ev.target.closest('.ob-row--asm, .ob-row--part');
            if (row && row.dataset.sel) tag.textContent = row.dataset.sel;
          });
        }
        const keys = (ev) => {
          if (!sel || /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
          if (ev.key === 'Escape') Router.setQuery({ sel: null }, { push: true });
          if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
            const i = siblings.indexOf(sel) + (ev.key === 'ArrowDown' ? 1 : -1);
            if (siblings[i]) { ev.preventDefault(); Router.setQuery({ sel: siblings[i] }); }
          }
        };
        document.addEventListener('keydown', keys);
        return () => { document.removeEventListener('keydown', keys); closeMenu(); pfClose(); };
      },
    };
  }

  /* ================================================================== 07 · BOM · phase editing */
  let ed = null;
  const clone = (o) => JSON.parse(JSON.stringify(o));

  function initEditor(p) {
    const phs = phasesOf(p);
    ed = {
      pid: p.id, keep: false,
      phases: phs.map((ph) => Object.assign({}, ph)),
      rows: {}, // phaseId -> assembly rows (loaded lazily)
      showAll: [], touched: [], changes: {}, history: [],
      selPhase: (phs.find((ph) => ph.status === 'in-progress') || phs[0] || {}).id,
      checked: [], drawerOpen: true, form: null,
    };
    resetForm();
  }
  const edPhase = (id) => ed.phases.find((ph) => ph.id === id);
  function edRows(ph) {
    if (!ed.rows[ph.id]) ed.rows[ph.id] = clone(rowsFor(ed.pid, ph, ed.showAll.includes(ph.id)));
    return ed.rows[ph.id];
  }
  function snapshot() { ed.history.push(JSON.stringify({ phases: ed.phases, rows: ed.rows, changes: ed.changes, touched: ed.touched })); if (ed.history.length > 50) ed.history.shift(); }
  function undo() {
    const s = ed.history.pop();
    if (!s) return;
    const o = JSON.parse(s);
    ed.phases = o.phases; ed.rows = o.rows; ed.changes = o.changes; ed.touched = o.touched;
    if (!edPhase(ed.selPhase)) ed.selPhase = ed.phases[0] && ed.phases[0].id;
    ed.checked = [];
    resetForm();
  }
  function resetForm() {
    const ph = edPhase(ed.selPhase);
    ed.form = ph ? { name: ph.name, due: ph.due, color: ph.color, order: ed.phases.indexOf(ph) + 1 } : null;
  }
  const change = (key, text) => { ed.changes[key] = text; };
  function moveRows(marks, fromId, toId) {
    const from = edPhase(fromId), to = edPhase(toId);
    const src = edRows(from), dst = edRows(to);
    const moving = src.filter((a) => marks.includes(a.mark));
    if (!moving.length) return 0;
    ed.rows[fromId] = src.filter((a) => !marks.includes(a.mark));
    moving.forEach((a) => { a.phaseId = toId; dst.unshift(a); });
    const parts = moving.reduce((s, a) => s + partCount(ed.pid, a) * (a.qty || 1), 0);
    const w = moving.reduce((s, a) => s + a.weightKg * (a.qty || 1), 0);
    from.assemblies -= moving.length; to.assemblies += moving.length;
    from.parts = Math.max(0, from.parts - parts); to.parts += parts;
    from.weightKg = Math.max(0, from.weightKg - w); to.weightKg += w;
    const wm = moving.filter((a) => a.warnings && a.warnings.length).length;
    from.warnings = Math.max(0, from.warnings - wm); to.warnings += wm;
    [fromId, toId].forEach((id) => { if (!ed.touched.includes(id)) ed.touched.push(id); });
    ed.changes.moved = (ed.changes.moved || 0) + moving.length;
    return moving.length;
  }
  function changeSummary() {
    const items = [];
    Object.keys(ed.changes).forEach((k) => { if (k !== 'moved') items.push(ed.changes[k]); });
    const n = ed.changes.moved || 0;
    if (n) items.push(`moved ${n} assembl${n === 1 ? 'y' : 'ies'}`);
    return items;
  }
  function newPhase(afterId, name) {
    const maxNo = Math.max(0, ...ed.phases.map((ph) => ph.no));
    const ids = new Set(ed.phases.map((ph) => ph.id));
    let k = ed.phases.length + 1; while (ids.has('ph' + k)) k++;
    const last = ed.phases[ed.phases.length - 1];
    const ph = {
      id: 'ph' + k, no: maxNo + 1, name: name || 'New phase', due: last ? isoAdd(last.due, 14) : new Date().toISOString().slice(0, 10),
      status: 'planned', shownStatus: 'planned', color: PALETTE[maxNo % PALETTE.length], assemblies: 0, parts: 0, nestedPct: 0, nestedParts: 0,
      warnings: 0, weightKg: 0, source: 'LogicSteel', isNew: true, prefixed: ed.phases.some((x) => x.prefixed),
    };
    ed.rows[ph.id] = [];
    const i = afterId ? ed.phases.findIndex((x) => x.id === afterId) + 1 : ed.phases.length;
    ed.phases.splice(i, 0, ph);
    renumber();
    change('add:' + ph.id, `added ${ph.name}`);
    return ph;
  }
  function renumber() { ed.phases.forEach((x, i) => { x.no = i + 1; }); }
  function reorder(id, toIndex) {
    const i = ed.phases.findIndex((x) => x.id === id);
    if (i < 0 || toIndex === i || toIndex < 0 || toIndex >= ed.phases.length) return false;
    const [ph] = ed.phases.splice(i, 1);
    ed.phases.splice(toIndex, 0, ph);
    change('order:' + id, `reordered ${ph.name}`);
    renumber();
    return true;
  }

  function save(p) {
    Store.update((db) => {
      const proj = db.projects.find((x) => x.id === p.id);
      const orig = {};
      (proj.phases || []).forEach((ph) => { orig[ph.id] = ph; });
      proj.phases = ed.phases.map((ph) => {
        const o = Object.assign({}, orig[ph.id] || {});
        const name = ph.prefixed ? `Phase ${ph.no} · ${ph.name}` : ph.name;
        return Object.assign(o, {
          id: ph.id, no: ph.no, name, due: ph.due, status: o.status || ph.status, color: ph.color, colorSet: true,
          assemblies: ph.assemblies, parts: ph.parts, nestedPct: ph.basePct != null ? ph.basePct : ph.parts ? Math.round(ph.nestedParts / ph.parts * 100) || ph.nestedPct : 0,
          warnings: ph.warnings, weightKg: Math.round(ph.weightKg), source: ph.source,
        });
      });
      const next = proj.phases.find((ph) => ph.status !== 'complete');
      proj.next = next ? `Phase ${next.no} · ${String(next.name).replace(/^Phase\s*\d+\s*·\s*/, '')} · due ${UI.fmt.dateShort(next.due)}` : null;
      // assemblies: write the loaded rows of every touched phase (materialises generated filler so moves persist)
      db.bom = db.bom || {};
      const list = db.bom[p.id] = db.bom[p.id] || [];
      ed.touched.forEach((phId) => {
        (ed.rows[phId] || []).forEach((a) => {
          const row = Object.assign({}, a, { phaseId: phId });
          delete row._ob;
          const i = list.findIndex((x) => x.mark === a.mark);
          if (i >= 0) list[i] = Object.assign(list[i], { phaseId: phId }); else list.push(row);
        });
      });
    });
  }

  function phaseCard(ph, i) {
    const sel = ph.id === ed.selPhase;
    const p = project(ed.pid);
    const rows = sel ? edRows(ph) : [];
    const loadedAll = ed.showAll.includes(ph.id) || allLoaded(rows, ph);
    const shown = sel ? rows.slice(0, ed.showAll.includes(ph.id) ? rows.length : 6) : [];
    return `<div class="ob-pcard${sel ? ' is-selected' : ''}" data-card="${ph.id}" style="--ph:${ph.color}" draggable="false">
      <div class="ob-pcard__row" data-select-phase="${ph.id}">
        <span class="ob-drag" data-drag title="Drag to reorder">${img('drag.svg', 18)}</span>
        ${badgeNo(ph)}
        <label class="ob-pin${sel ? ' is-focus' : ''}"><input value="${e(ph.name)}" data-pname="${ph.id}" aria-label="Phase name">${img('edit.svg', 11.67)}</label>
        <label class="ob-date"><input type="date" value="${e(ph.due || '')}" data-pdue="${ph.id}" aria-label="Due date"></label>
        <span class="ob-pcount"><b>${num(ph.assemblies)} asm</b><small>${num(ph.parts)} parts</small></span>
        ${warnBadge(ph.warnings)}
        <span class="ob-sp"></span>
        <button class="ob-ib ob-ib--box" data-up="${ph.id}" title="Move up" ${i === 0 ? 'disabled' : ''}>${img('move-up.svg', 16)}</button>
        <button class="ob-ib ob-ib--box" data-down="${ph.id}" title="Move down" ${i === ed.phases.length - 1 ? 'disabled' : ''}>${img('move-down.svg', 16)}</button>
        <button class="ob-ib" data-pkebab="${ph.id}" title="More">${img('kebab-phase.svg', 16)}</button>
      </div>
      ${sel ? `<div class="ob-pcard__head"><span>ASSEMBLIES IN THIS PHASE</span><span class="ob-sp"></span><span>${num(ph.assemblies)}</span></div>
        ${shown.map((a) => {
          const on = ed.checked.includes(a.mark);
          return `<label class="ob-arow${on ? ' is-on' : ''}"><input type="checkbox" class="ob-cb" data-acheck="${e(a.mark)}" ${on ? 'checked' : ''}>
            <b>${e(a.mark)}</b><span class="ob-arow__name">${e(a.name)}</span><span class="ob-arow__prof">${e(a.profile)}</span><span class="ob-sp"></span>
            <span class="ob-arow__kg">${num(a.weightKg)} kg</span><a class="ob-ib" href="#/p/${p.id}/model?sel=${encodeURIComponent(a.mark)}" title="View in model">${img('cube-sm.svg', 14)}</a></label>`;
        }).join('') || '<div class="ob-arow ob-arow--empty">No assemblies yet. Select assemblies in another phase and use “Move to phase”.</div>'}
        ${(!loadedAll || rows.length > shown.length) ? `<div class="ob-arow ob-arow--more"><button class="ob-link ob-link--12" data-pshowall="${ph.id}">Show all ${num(fromFile(rows) ? rows.length : ph.assemblies)} assemblies ${arrow(12.5)}</button></div>` : ''}` : ''}
    </div>`;
  }

  function drawer(p) {
    const ph = edPhase(ed.selPhase);
    if (!ph || !ed.drawerOpen) return null;
    const i = ed.phases.indexOf(ph);
    const f = ed.form;
    const jobs = phaseJobs(p.id, ph.id);
    return `<div class="ob-drawer">
      <div class="ob-drawer__top"><span class="ob-muted12">${i + 1} of ${ed.phases.length}</span><span class="ob-sp"></span>
        <button class="ob-ib" data-dnav="-1" ${i === 0 ? 'disabled' : ''} title="Previous phase">${img('nav-up.svg', 16)}</button>
        <button class="ob-ib" data-dnav="1" ${i === ed.phases.length - 1 ? 'disabled' : ''} title="Next phase">${img('nav-down.svg', 16)}</button>
        <button class="ob-ib" data-dclose title="Close">${img('close.svg', 16)}</button></div>
      <div class="ob-drawer__title"><span class="ob-over">PHASE ${ph.no} · FROM ${e((ph.source || 'Tekla').toUpperCase())}</span>
        <div class="ob-drawer__name">${badgeNo(Object.assign({}, ph, { color: f.color }), 24)}<h2>${e(f.name)}</h2></div>${pill(ph.shownStatus)}</div>
      <label class="ob-field"><span>Phase name</span><span class="ob-pin ob-pin--wide is-focus"><input value="${e(f.name)}" data-fname>${img('edit.svg', 11.67)}</span></label>
      <div class="ob-drawer__pair">
        <label class="ob-field"><span>Due date</span><span class="ob-date ob-date--lg"><input type="date" value="${e(f.due || '')}" data-fdue></span></label>
        <div class="ob-field"><span>Construction order</span><span class="ob-stepper"><b>${f.order} of ${ed.phases.length}</b>
          <button class="ob-ib" data-forder="-1" ${f.order <= 1 ? 'disabled' : ''} title="Earlier">${img('step-up.svg', 14)}</button>
          <button class="ob-ib" data-forder="1" ${f.order >= ed.phases.length ? 'disabled' : ''} title="Later">${img('step-down.svg', 14)}</button></span></div>
      </div>
      <div class="ob-field"><span>Colour</span><span class="ob-swatches">${PALETTE.map((c) => `<button class="${c === f.color ? 'is-on' : ''}" style="background:${c}" data-fcolor="${c}" aria-label="Colour ${c}"></button>`).join('')}</span></div>
      <div class="ob-stats"><span><small>Assemblies</small><b>${num(ph.assemblies)}</b></span><span><small>Parts</small><b>${num(ph.parts)}</b></span>
        <span><small>Nested</small><b>${ph.nestedPct}%</b></span><span><small>Weight</small><b>${UI.fmt.tonnes(ph.weightKg)}</b></span></div>
      <div class="ob-djobs"><div class="ob-djobs__head"><b>Nesting jobs in this phase</b><span class="ob-sp"></span><a class="ob-link ob-link--12" href="#/p/${p.id}/nesting">All jobs ${arrow(12.5)}</a></div>
        ${jobs.map((j) => { const m = Data.machine(j.machineId) || { name: '' }; return `<div class="ob-djob"><a href="#/p/${p.id}/nesting/${e(j.id)}">${e(j.id)}</a><span class="ob-muted12">${e(m.name.replace('Voortman ', ''))} ${e((m.type || '').toLowerCase())}</span><span class="ob-sp"></span>${pill(j.status)}</div>`; }).join('')
          || '<div class="ob-djob"><span class="ob-muted12">No nesting jobs yet.</span><span class="ob-sp"></span><a class="ob-link ob-link--12" href="#/p/' + p.id + '/nesting/select?phase=' + ph.id + '">Nest this phase ' + arrow(12.5) + '</a></div>'}</div>
      <div class="ob-note"><svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><circle cx="9" cy="9" r="7" fill="none" stroke="#0070ce" stroke-width="1.4"/><path d="M9 8v4.5M9 5.6v.1" stroke="#0070ce" stroke-width="1.6" stroke-linecap="round"/></svg><span>Renaming or moving assemblies changes LogicSteel only. The Tekla model is not changed.</span></div>
      <span class="ob-sp"></span>
      <div class="ob-drawer__actions"><span class="ob-sp"></span>
        <button class="btn btn--secondary" data-fcancel>Cancel</button><button class="btn btn--secondary" data-fapply>Apply</button></div>
    </div>`;
  }

  function phasesView({ params, query }) {
    const p = project(params.pid);
    if (!p) return { redirect: '/projects' };
    if (!ed || ed.pid !== p.id || !ed.keep) initEditor(p);
    ed.keep = false;
    if (query.add === '1') {
      const ph = newPhase();
      ed.selPhase = ph.id; resetForm();
      history.replaceState(null, '', `#/p/${p.id}/bom/phases`);
    }
    const pid = p.id;
    const sel = edPhase(ed.selPhase);
    const changes = changeSummary();
    const nChecked = ed.checked.length;

    const html = `<div class="ob-edit">
      <div class="ob-ebar">
        <button class="ob-ib ob-ib--box" data-eclose title="Close phase editing">${img('close.svg', 16)}</button>
        <div class="ob-ebar__txt"><b>Edit phases</b><span>${ed.phases.length} phases · ${changes.length ? `${changes.length} unsaved change${changes.length === 1 ? '' : 's'}: ${e(changes.join(', '))}` : 'no unsaved changes'}</span></div>
        <span class="ob-sp"></span>
        <button class="btn btn--tertiary" data-undo ${ed.history.length ? '' : 'disabled'}>Undo</button>
        <button class="btn btn--secondary" data-discard>Discard</button>
        <button class="btn btn--primary" data-save>Save changes</button>
      </div>
      <div class="ob-esplit">
        <div class="ob-elist">
          <div class="ob-elist__head"><span class="ob-over">PHASES · CONSTRUCTION ORDER</span><span class="ob-sp"></span>
            <button class="btn btn--tertiary" data-addphase>${UI.icon('plus')}<span>Add phase</span></button></div>
          <div class="ob-cards" data-cards>${ed.phases.map(phaseCard).join('')}</div>
        </div>
        <section class="ob-focus">
          <header>${sel ? badgeNo(sel) : ''}<b>${sel ? `Editing Phase ${sel.no} · ${e(sel.name)}` : 'No phase selected'}</b><span class="ob-sp"></span>
            <a class="ob-ib ob-ib--box" href="#/p/${pid}/model" title="Open model">${img('expand.svg', 16)}</a></header>
          <div class="ob-focus__vp"><div class="ob-focus__model">${realSvg(pid, {}) ? `<div class="ob-focus__real">${realSvg(pid, { width: 400, height: 300, highlight: sel ? (Data.assemblies(pid, sel.id) || []).map((r) => sel.id + ':' + r.mark) : [], hlColor: sel ? sel.color : null, selected: ed.checked[0] })}</div>` : img('model-edit-phase2.svg', 389.28, 288.96)}
            ${nChecked ? `<span class="ob-focus__tag">${e(ed.checked[0])}${nChecked > 1 ? ` + ${nChecked - 1} selected` : ' selected'}</span>` : ''}</div></div>
          <div class="ob-focus__legend"><span><i style="background:${sel ? sel.color : '#0070ce'}"></i>Phase ${sel ? sel.no : ''} (editing)</span><span><i style="background:#c9cdd2"></i>Other phases</span><span><i style="background:#b1051d"></i>Selected (${nChecked})</span></div>
        </section>
      </div>
      ${nChecked ? `<div class="ob-selbar"><b>${nChecked} assembl${nChecked === 1 ? 'y' : 'ies'} selected</b><span class="ob-selbar__sep"></span>
        <button class="ob-selbar__move" data-moveto>Move to phase ${img('chevron-down-sm.svg', 13.33)}</button>
        <button class="ob-selbar__btn" data-split>${img('split.svg', 16)}Split into new phase</button>
        <button class="ob-selbar__btn" data-clearsel>${img('close-white.svg', 16)}Clear</button></div>` : ''}
    </div>`;

    return {
      crumbs: crumbs(p), title: p.name, tabs: { projectId: pid, active: 'bom' }, html,
      panel: drawer(p), panelClass: 'ob-panel', keepScroll: true,
      mount(root) {
        const rerender = () => { ed.keep = true; Router.resolve(); };
        const leave = (msg) => { ed = null; Router.go(`/p/${pid}/bom`); if (msg) UI.toast(msg, 'success'); };
        const dirty = () => Object.keys(ed.changes).length > 0;
        const confirmLeave = () => {
          if (!dirty()) return leave();
          UI.modal({
            title: 'Discard phase changes?', body: `<p>${e(changeSummary().join(', '))}. These changes are not saved yet.</p>`,
            actions: [{ label: 'Keep editing' }, { label: 'Discard', kind: 'primary', onClick: (close) => { close(); leave(); } }],
          });
        };
        UI.on(root, 'click', '[data-eclose], [data-discard]', confirmLeave);
        UI.on(root, 'click', '[data-save]', (ev, b) => {
          if (!dirty()) return leave();
          const bad = ed.phases.find((ph) => !ph.name.trim() || !ph.due);
          if (bad) return UI.toast('Every phase needs a name and a due date', 'error');
          b.disabled = true; b.innerHTML = '<span>Saving…</span>';
          const n = changeSummary().length;
          new Promise((r) => setTimeout(r, 450)).then(() => { save(p); leave(`Phases saved · ${n} change${n === 1 ? '' : 's'}`); });
        });
        UI.on(root, 'click', '[data-undo]', () => { undo(); rerender(); });
        UI.on(root, 'click', '[data-addphase]', () => {
          snapshot();
          const ph = newPhase();
          ed.selPhase = ph.id; ed.checked = []; ed.drawerOpen = true; resetForm(); rerender();
          setTimeout(() => { const i = document.querySelector(`[data-pname="${ph.id}"]`); if (i) { i.focus(); i.select(); } }, 30);
        });

        // card interactions
        UI.on(root, 'click', '[data-select-phase]', (ev, row) => {
          if (ev.target.closest('input, button, a, [data-drag]')) return;
          if (ed.selPhase === row.dataset.selectPhase && ed.drawerOpen) return;
          ed.selPhase = row.dataset.selectPhase; ed.checked = []; ed.drawerOpen = true; resetForm(); rerender();
        });
        UI.on(root, 'focusin', '[data-pname], [data-pdue]', (ev, inp) => {
          const id = inp.dataset.pname || inp.dataset.pdue;
          if (ed.selPhase !== id) { ed.selPhase = id; ed.checked = []; resetForm(); }
        });
        UI.on(root, 'change', '[data-pname]', (ev, inp) => {
          const ph = edPhase(inp.dataset.pname);
          const v = inp.value.trim();
          if (!v) { inp.value = ph.name; return UI.toast('Phase name cannot be empty', 'error'); }
          if (v === ph.name) return;
          snapshot(); change('name:' + ph.id, `renamed Phase ${ph.no}`); ph.name = v; resetForm(); rerender();
        });
        UI.on(root, 'keydown', '[data-pname]', (ev, inp) => { if (ev.key === 'Enter') inp.blur(); });
        UI.on(root, 'change', '[data-pdue]', (ev, inp) => {
          const ph = edPhase(inp.dataset.pdue);
          if (!inp.value || inp.value === ph.due) return;
          snapshot(); change('due:' + ph.id, `new due date for Phase ${ph.no}`); ph.due = inp.value; resetForm(); rerender();
        });
        UI.on(root, 'click', '[data-up], [data-down]', (ev, b) => {
          const id = b.dataset.up || b.dataset.down;
          const i = ed.phases.findIndex((x) => x.id === id);
          snapshot();
          if (reorder(id, i + (b.dataset.up ? -1 : 1))) { if (ed.selPhase === id) resetForm(); rerender(); } else ed.history.pop();
        });
        UI.on(root, 'click', '[data-pkebab]', (ev, b) => {
          const ph = edPhase(b.dataset.pkebab);
          menu(b, {
            width: 230,
            items: [{ label: 'Rename', value: 'rename' }, { label: 'Open in BOM', value: 'bom' },
              { label: ph.assemblies ? 'Delete (move assemblies first)' : 'Delete phase', value: 'delete', disabled: !!ph.assemblies || ed.phases.length <= 1 }],
            onPick: (it) => {
              if (it.value === 'rename') { const i = root.querySelector(`[data-pname="${ph.id}"]`); if (i) { i.focus(); i.select(); } }
              if (it.value === 'bom') Router.go(`/p/${pid}/bom?phase=${ph.id}`);
              if (it.value === 'delete') {
                snapshot();
                ed.phases = ed.phases.filter((x) => x.id !== ph.id); renumber();
                if (ph.isNew) delete ed.changes['add:' + ph.id]; else change('del:' + ph.id, `deleted ${ph.name}`);
                if (ed.selPhase === ph.id) { ed.selPhase = ed.phases[0].id; resetForm(); }
                rerender();
              }
            },
          });
        });
        UI.on(root, 'change', '[data-acheck]', (ev, cb) => {
          const m = cb.dataset.acheck;
          ed.checked = cb.checked ? ed.checked.concat(m) : ed.checked.filter((x) => x !== m);
          rerender();
        });
        UI.on(root, 'click', '[data-pshowall]', (ev, b) => {
          const id = b.dataset.pshowall;
          if (!ed.showAll.includes(id)) ed.showAll.push(id);
          const ph = edPhase(id);
          const have = new Set(edRows(ph).map((a) => a.mark));
          if (!ph.isNew) clone(rowsFor(pid, ph, true)).forEach((a) => { if (!have.has(a.mark) && !ed.phases.some((x) => x.id !== id && (ed.rows[x.id] || []).some((r) => r.mark === a.mark))) ed.rows[id].push(a); });
          rerender();
        });

        // selection bar
        const doMove = (toId) => {
          snapshot();
          const n = moveRows(ed.checked, ed.selPhase, toId);
          const to = edPhase(toId);
          ed.checked = [];
          rerender();
          UI.toast(`Moved ${n} assembl${n === 1 ? 'y' : 'ies'} to ${to.name}`);
        };
        UI.on(root, 'click', '[data-moveto]', (ev, b) => {
          menu(b, {
            up: true, width: 262, title: `MOVE ${ed.checked.length} ASSEMBL${ed.checked.length === 1 ? 'Y' : 'IES'} TO`,
            items: ed.phases.map((ph) => ({
              value: ph.id, disabled: ph.id === ed.selPhase,
              html: `${badgeNo(ph, 18)}<span class="${ph.id === ed.selPhase ? 'ob-muted' : ''}">${e(ph.name)}</span>`,
              sub: ph.id === ed.selPhase ? 'current' : 'Due ' + UI.fmt.dateShort(ph.due).slice(0, 5),
            })).concat([{ sep: true }, { value: '__new', accent: true, html: '<span class="ob-plus">+</span><span>New phase…</span>' }]),
            onPick: (it) => {
              if (it.value === '__new') { snapshot(); const ph = newPhase(ed.selPhase); ed.history.pop(); doMove(ph.id); ed.selPhase = ph.id; resetForm(); rerender(); return; }
              doMove(it.value);
            },
          });
        });
        UI.on(root, 'click', '[data-split]', () => {
          const cur = edPhase(ed.selPhase);
          snapshot();
          const ph = newPhase(cur.id, `${cur.name} (split)`);
          ed.history.pop();
          doMove(ph.id);
          ed.selPhase = ph.id; resetForm(); rerender();
        });
        UI.on(root, 'click', '[data-clearsel]', () => { ed.checked = []; rerender(); });

        // drag & drop reorder (handle only)
        const cards = root.querySelector('[data-cards]');
        let dragId = null;
        let indicator = null;
        const clearInd = () => { if (indicator) { indicator.remove(); indicator = null; } };
        UI.on(cards, 'mousedown', '[data-drag]', (ev, h) => { h.closest('[data-card]').setAttribute('draggable', 'true'); });
        cards.addEventListener('dragstart', (ev) => {
          const c = ev.target.closest('[data-card]');
          if (!c) return;
          dragId = c.dataset.card; c.classList.add('is-dragging');
          ev.dataTransfer.effectAllowed = 'move';
          try { ev.dataTransfer.setData('text/plain', dragId); } catch (x) { /* ignore */ }
        });
        cards.addEventListener('dragover', (ev) => {
          if (!dragId) return;
          ev.preventDefault();
          const c = ev.target.closest('[data-card]');
          if (!c || c.dataset.card === dragId) return;
          const r = c.getBoundingClientRect();
          const before = ev.clientY < r.top + r.height / 2;
          if (!indicator) { indicator = document.createElement('div'); indicator.className = 'ob-dropline'; }
          indicator.dataset.target = c.dataset.card; indicator.dataset.before = before ? '1' : '0';
          c.parentNode.insertBefore(indicator, before ? c : c.nextSibling);
        });
        cards.addEventListener('drop', (ev) => {
          ev.preventDefault();
          if (!dragId || !indicator) return;
          const target = indicator.dataset.target, before = indicator.dataset.before === '1';
          clearInd();
          const from = ed.phases.findIndex((x) => x.id === dragId);
          let to = ed.phases.findIndex((x) => x.id === target) + (before ? 0 : 1);
          if (from < to) to--;
          snapshot();
          if (reorder(dragId, to)) { if (ed.selPhase === dragId) resetForm(); } else ed.history.pop();
          dragId = null; rerender();
        });
        cards.addEventListener('dragend', () => {
          clearInd();
          UI.$$('[data-card]', cards).forEach((c) => { c.classList.remove('is-dragging'); c.setAttribute('draggable', 'false'); });
          dragId = null;
        });

        // drawer (right panel): edits a form copy, Apply commits it to the draft
        const ph = edPhase(ed.selPhase);
        UI.on(root, 'input', '[data-fname]', (ev, i) => { ed.form.name = i.value; const h = root.querySelector('.ob-drawer__name h2'); if (h) h.textContent = i.value; });
        UI.on(root, 'change', '[data-fdue]', (ev, i) => { ed.form.due = i.value; });
        UI.on(root, 'click', '[data-fcolor]', (ev, b) => { ed.form.color = b.dataset.fcolor; rerender(); });
        UI.on(root, 'click', '[data-forder]', (ev, b) => { ed.form.order = Math.max(1, Math.min(ed.phases.length, ed.form.order + +b.dataset.forder)); rerender(); });
        UI.on(root, 'click', '[data-fcancel]', () => { resetForm(); rerender(); });
        UI.on(root, 'click', '[data-fapply]', () => {
          if (!ph) return;
          const f = ed.form;
          if (!f.name.trim()) return UI.toast('Phase name cannot be empty', 'error');
          snapshot();
          let any = false;
          if (f.name.trim() !== ph.name) { change('name:' + ph.id, `renamed Phase ${ph.no}`); ph.name = f.name.trim(); any = true; }
          if (f.due && f.due !== ph.due) { change('due:' + ph.id, `new due date for Phase ${ph.no}`); ph.due = f.due; any = true; }
          if (f.color !== ph.color) { change('color:' + ph.id, `recoloured Phase ${ph.no}`); ph.color = f.color; any = true; }
          if (f.order - 1 !== ed.phases.indexOf(ph)) { reorder(ph.id, f.order - 1); any = true; }
          if (!any) { ed.history.pop(); return UI.toast('Nothing to apply'); }
          resetForm(); rerender();
          UI.toast('Applied to draft · Save changes to keep it');
        });
        UI.on(root, 'click', '[data-dnav]', (ev, b) => {
          const i = ed.phases.indexOf(ph) + +b.dataset.dnav;
          if (ed.phases[i]) { ed.selPhase = ed.phases[i].id; ed.checked = []; resetForm(); rerender(); }
        });
        UI.on(root, 'click', '[data-dclose]', () => { ed.drawerOpen = false; rerender(); });

        const keys = (ev) => {
          if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z' && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) { ev.preventDefault(); undo(); rerender(); }
        };
        document.addEventListener('keydown', keys);
        return () => { document.removeEventListener('keydown', keys); closeMenu(); };
      },
    };
  }

  Router.add('/p/:pid/overview', overviewView);
  Router.add('/p/:pid/bom', bomView);
  Router.add('/p/:pid/bom/phases', phasesView);
})();
