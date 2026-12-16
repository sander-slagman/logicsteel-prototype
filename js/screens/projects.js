/*
 * Screen module: projects (grid / list), project loading, new project + import (N1–N6).
 * Owned files: this file, css/screens/projects.css, assets/projects/.
 *
 * Routes:
 *   #/projects               grid (or list when prefs.projectsView === 'list')
 *   #/projects?view=list     list view; ?sel=<id> selects the row shown in the right panel (?sel=none hides it)
 *   #/p/:pid/loading         loading state, continues to #/p/:pid/overview after ~1.2 s
 *   #/new-project            new project wizard; step + files live in module state (np)
 */
(function () {
  'use strict';

  const e = UI.esc;

  /* ================================================================== small inline icons */
  const SVG = {
    upload: '<svg width="20" height="20" viewBox="0 0 20 20" fill="none"><path d="M10 13V3.5M6 7.2 10 3.3l4 3.9M3.5 12.5v3.2c0 .4.3.8.8.8h11.4c.5 0 .8-.4.8-.8v-3.2" stroke="#333" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    uploadLg: '<svg width="28" height="28" viewBox="0 0 20 20" fill="none"><path d="M10 13V3.5M6 7.2 10 3.3l4 3.9M3.5 12.5v3.2c0 .4.3.8.8.8h11.4c.5 0 .8-.4.8-.8v-3.2" stroke="#333" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    error: '<svg width="18" height="18" viewBox="0 0 18 18" fill="none"><circle cx="9" cy="9" r="6.75" stroke="#B1051D" stroke-width="1.35"/><path d="M9 5.6v4.1M9 12.2v.1" stroke="#B1051D" stroke-width="1.6" stroke-linecap="round"/></svg>',
    ok: '<svg width="18" height="18" viewBox="0 0 18 18" fill="none"><circle cx="9" cy="9" r="6.75" stroke="#16A36A" stroke-width="1.35"/><path d="m6.1 9.2 2 2 3.8-4" stroke="#16A36A" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    warn: '<svg width="18" height="18" viewBox="0 0 18 18" fill="none"><path d="M9 2.6 2.1 14.6h13.8L9 2.6Z" stroke="#E08600" stroke-width="1.35" stroke-linejoin="round"/><path d="M9 7.5v3.2M9 12.6v.1" stroke="#E08600" stroke-width="1.35" stroke-linecap="round"/></svg>',
    check: '<svg width="14" height="14" viewBox="0 0 14 14" fill="none"><path d="m3 7.3 2.6 2.6L11 4.4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    close: '<svg width="20" height="20" viewBox="0 0 20 20" fill="none"><path d="m5 5 10 10M15 5 5 15" stroke="#333" stroke-width="1.6" stroke-linecap="round"/></svg>',
    chevUp: '<svg width="14" height="14" viewBox="0 0 14 14" fill="none"><path d="m3.5 8.8 3.5-3.5 3.5 3.5" stroke="#333" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    chevDown: '<svg width="14" height="14" viewBox="0 0 14 14" fill="none"><path d="m3.5 5.3 3.5 3.5 3.5-3.5" stroke="#333" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    gear: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z" stroke="#333" stroke-width="2"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" stroke="#333" stroke-width="2"/></svg>',
  };

  /* ================================================================== helpers */
  const thumbSrc = (p) => 'assets/projects/hall-' + (p && p.thumb === 'color' ? 'color' : 'grey') + '.svg';
  const isComplete = (ph) => ph.status === 'complete';
  const completeCount = (p) => (p.phases || []).filter(isComplete).length;
  const allComplete = (p) => (p.phases || []).length > 0 && completeCount(p) === p.phases.length;
  const shortDate = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  const GREY = '#e6e6e6';

  /** Segment colour/opacity: complete = phase colour, in progress (or partly nested) = 45 %, untouched = grey */
  const segStyle = (ph, p) => {
    if (isComplete(ph)) return `background:${ph.color}`;
    const grey = /^#e[0-9a-f]e[0-9a-f]e[0-9a-f]$/i.test(ph.color || '');
    if (!grey && (ph.status === 'in-progress' || (p ? phasePct(p, ph) : ph.nestedPct) > 0)) return `background:${ph.color};opacity:.45`;
    return `background:${GREY}`;
  };
  const phaseLabel = (ph) => ph.no ? `${ph.no} · ${ph.name}` : String(ph.name || '').replace(/^Phase\s+/, '');
  const phaseLong = (ph) => ph.no ? `Phase ${ph.no} · ${ph.name}` : ph.name;
  const phaseBase = (p, ph) => ph.nestedPct != null ? ph.nestedPct : isComplete(ph) ? 100 : ph.status === 'in-progress' ? (p.nestedPct || 0) : 0;
  const phasePct = (p, ph) => Data.phaseNested(p.id, ph.id, ph.parts != null ? ph.parts : Math.round((p.parts || 0) / Math.max(1, p.phases.length)), phaseBase(p, ph)).nestedPct;

  /** { date: 'dd/mm/yyyy', label: 'Phase 2 · Bays 2–4' } or null when everything is complete */
  const nextDue = (p) => {
    if (p.next) {
      const m = String(p.next).split(' · due ');
      return { label: m[0], date: m[1] || '' };
    }
    const ph = (p.phases || []).find((x) => !isComplete(x));
    return ph ? { label: phaseLong(ph), date: UI.fmt.dateShort(ph.due) } : null;
  };
  const deadline = (p) => p.deadline || ((p.phases || []).slice(-1)[0] || {}).due;

  const lastOpened = (d) => {
    if (!d) return '—';
    const dt = new Date(d);
    const today = new Date();
    if (dt.toDateString() === today.toDateString()) return 'Today ' + dt.toTimeString().slice(0, 5);
    const r = UI.fmt.relative(d);
    return r.charAt(0).toUpperCase() + r.slice(1);
  };

  /** Like UI.simulate, but timer based so progress keeps running in background tabs / headless captures */
  const sim = (ms, onTick) => new Promise((resolve) => {
    const start = Date.now();
    const step = () => {
      const p = Math.min(1, Math.max(0, (Date.now() - start) / ms));
      onTick && onTick(p);
      if (p < 1) setTimeout(step, 40); else resolve();
    };
    step();
  });

  const warnBadge = (n) => n ? `<span class="pj-warn">${UI.icon('warning', 14)}${n}</span>` : '';

  /* ================================================================== projects: filters (module state) */
  const F = { status: 'active', warn: false, q: '', sort: 'opened' };
  const SORTS = { opened: 'Last opened', name: 'Name', imported: 'Imported' };

  const filtered = () => {
    const q = F.q.trim().toLowerCase();
    let list = (Store.db.projects || []).filter((p) => {
      if (F.status !== 'all' && (p.status || 'active') !== F.status) return false;
      if (F.warn && !(p.warnings > 0)) return false;
      if (q && ![p.name, p.client, p.city, p.file].some((v) => String(v || '').toLowerCase().includes(q))) return false;
      return true;
    });
    const t = (d) => (d ? new Date(d).getTime() : 0);
    if (F.sort === 'name') list.sort((a, b) => a.name.localeCompare(b.name));
    else if (F.sort === 'imported') list.sort((a, b) => t(b.importedAt) - t(a.importedAt));
    else list.sort((a, b) => t(b.openedAt) - t(a.openedAt));
    return list;
  };

  const toolbar = (view) => `
    <div class="pj-toolbar">
      <label class="pj-search">${UI.icon('search', 18)}
        <input type="search" data-pj-q placeholder="Search projects, clients or files" value="${e(F.q)}" autocomplete="off"></label>
      <div class="pj-seg" role="group" aria-label="Project status">
        ${['active', 'archived', 'all'].map((s) => `<button type="button" data-pj-status="${s}" class="${F.status === s ? 'is-active' : ''}" aria-pressed="${F.status === s}">${s.charAt(0).toUpperCase() + s.slice(1)}</button>`).join('')}
      </div>
      <label class="pj-chip"><input type="checkbox" data-pj-warn ${F.warn ? 'checked' : ''}><span>Only with import warnings</span></label>
      <div class="pj-spacer"></div>
      <label class="pj-sort"><span class="pj-sort__k">Sort by</span><span class="pj-sort__v" data-pj-sortlabel>${SORTS[F.sort]}</span>${UI.icon('chevron-down-sm', 14)}
        <select data-pj-sort aria-label="Sort by">${Object.keys(SORTS).map((k) => `<option value="${k}" ${F.sort === k ? 'selected' : ''}>${SORTS[k]}</option>`).join('')}</select></label>
      <div class="pj-seg pj-seg--icons" role="group" aria-label="View">
        <a href="#/projects?view=grid" data-pj-view="grid" class="${view === 'grid' ? 'is-active' : ''}" title="Cards" aria-label="Show as cards">${UI.icon('view-grid', 18)}</a>
        <a href="#/projects?view=list" data-pj-view="list" class="${view === 'list' ? 'is-active' : ''}" title="List" aria-label="Show as list">${UI.icon('view-list', 18)}</a>
      </div>
    </div>`;

  /* ---------------------------------------------------------------- grid */
  const card = (p) => {
    const nd = nextDue(p);
    const n = p.phases.length;
    const pct = Data.projectNestedPct(p);
    return `<a class="pj-card" href="#/p/${e(p.id)}/loading" data-pid="${e(p.id)}">
      <div class="pj-card__thumb">${Data.modelThumb(p)}</div>
      <div class="pj-card__body">
        <div class="pj-card__title"><span class="pj-card__name" title="${e(p.name)}">${e(p.name)}</span>${warnBadge(p.warnings)}</div>
        <div class="pj-card__client">${e([p.client, p.city].filter(Boolean).join(' · '))}</div>
        <div class="pj-stats">
          <div><span>Assemblies</span><b>${UI.fmt.num(p.assemblies)}</b></div>
          <div><span>Parts</span><b>${UI.fmt.num(p.parts)}</b></div>
          <div><span>Weight</span><b>${UI.fmt.tonnes(p.weightKg)}</b></div>
        </div>
        <div class="pj-meter">
          <div class="pj-meter__head"><span>Phases</span><b>${completeCount(p)} of ${n} complete</b></div>
          <div class="pj-segs">${p.phases.map((ph) => `<i style="${segStyle(ph, p)}" title="${e(phaseLong(ph))}"></i>`).join('')}</div>
        </div>
        <div class="pj-meter">
          <div class="pj-meter__head"><span>Parts nested</span><b>${pct}%</b></div>
          <div class="pj-track"><i style="width:${pct}%;${pct >= 100 ? 'background:var(--status-success)' : ''}"></i></div>
        </div>
        ${nd ? `<div class="pj-next">${UI.icon('calendar', 14)}<span>Next: ${e(nd.label)}${nd.date ? ' · due ' + e(nd.date) : ''}</span></div>`
          : `<div class="pj-next pj-next--done">${SVG.check}<span>All phases complete</span></div>`}
        <div class="pj-card__foot">
          <span class="pj-card__file">${e(p.file)} · ${shortDate(p.importedAt)}</span>
          <span class="pj-card__opened">Opened ${e(UI.fmt.relative(p.openedAt))}</span>
          <span class="pj-card__open">Open project ${UI.icon('arrow-right', 16)}</span>
        </div>
      </div>
    </a>`;
  };

  /* ---------------------------------------------------------------- list */
  const row = (p, sel) => {
    const nd = nextDue(p);
    const pct = Data.projectNestedPct(p);
    return `<div class="pj-row ${sel ? 'is-selected' : ''}" data-pj-row="${e(p.id)}" tabindex="0">
      <div class="pj-c pj-c--project">
        <span class="pj-row__thumb">${Data.modelThumb(p)}</span>
        <span class="pj-row__name"><a href="#/p/${e(p.id)}/loading" data-open title="${e(p.name)}">${e(p.name)}</a><small title="${e(p.file)}">${e(p.file)}</small></span>
        ${p.warnings ? `<span class="pj-row__warn" title="${p.warnings} import warning${p.warnings > 1 ? 's' : ''}">${warnBadge(p.warnings)}</span>` : ''}
      </div>
      <div class="pj-c pj-c--client" title="${e(p.client)}">${e(p.client)}</div>
      <div class="pj-c pj-c--phases"><span class="pj-minisegs">${p.phases.map((ph) => `<i style="${segStyle(ph, p)}"></i>`).join('')}</span><span class="pj-muted">${completeCount(p)}/${p.phases.length}</span></div>
      <div class="pj-c pj-c--parts">${UI.fmt.num(p.parts)}</div>
      <div class="pj-c pj-c--nested"><span class="pj-track pj-track--sm"><i style="width:${pct}%;${pct >= 100 ? 'background:var(--status-success)' : ''}"></i></span><b>${pct}%</b></div>
      <div class="pj-c pj-c--next">${nd ? `<span><b>${e(nd.date)}</b><small>${e(nd.label)}</small></span>` : '<span><b>—</b><small class="pj-ok">All phases complete</small></span>'}</div>
      <div class="pj-c pj-c--warn">${p.warnings ? warnBadge(p.warnings) : '<span class="pj-muted">—</span>'}</div>
      <div class="pj-c pj-c--opened">${e(lastOpened(p.openedAt))}</div>
    </div>`;
  };

  const listFooter = (shown) => {
    const all = Store.db.projects || [];
    const archived = all.filter((p) => p.status === 'archived').length;
    let s = `${shown} of ${all.length} projects`;
    if (F.status === 'active' && archived) s += ` · ${archived} archived project${archived > 1 ? 's' : ''} hidden`;
    if (F.warn) s += ' · only with import warnings';
    if (F.q.trim()) s += ` · matching “${F.q.trim()}”`;
    return s;
  };

  const emptyState = () => `<div class="pj-empty"><b>No projects match these filters</b>
    <span>Try another search, or show all projects.</span>
    <button type="button" class="btn btn--secondary btn--sm" data-pj-clear>Clear filters</button></div>`;

  const results = (view, selId) => {
    const list = filtered();
    if (view === 'grid') return list.length ? `<div class="pj-grid">${list.map(card).join('')}</div>` : emptyState();
    return `<div class="pj-table">
      <div class="pj-row pj-row--head">
        <div class="pj-c pj-c--project">Project</div><div class="pj-c pj-c--client">Client</div><div class="pj-c pj-c--phases">Phases</div>
        <div class="pj-c pj-c--parts">Parts</div><div class="pj-c pj-c--nested">Nested</div><div class="pj-c pj-c--next">Next due</div>
        <div class="pj-c pj-c--warn">Warnings</div><div class="pj-c pj-c--opened">Last opened</div>
      </div>
      ${list.length ? list.map((p) => row(p, p.id === selId)).join('') : emptyState()}
      <div class="pj-table__foot">${e(listFooter(list.length))}</div>
    </div>`;
  };

  /* ---------------------------------------------------------------- list: right panel */
  const detailPanel = (p) => {
    const jobs = window.Data && Data.jobs ? Data.jobs(p.id) : [];
    const review = jobs.filter((j) => j.status === 'review').length;
    const archived = p.status === 'archived';
    return `<div class="pj-panel">
      <div class="pj-panel__head">
        <div><h2>${e(p.name)}</h2><div class="pj-panel__sub">${e([p.client, p.city, p.file].filter(Boolean).join(' · '))}</div></div>
        <button type="button" class="icon-btn" data-pj-close title="Close">${SVG.close}</button>
      </div>
      <a class="pj-panel__model" href="#/p/${e(p.id)}/model" data-touch="${e(p.id)}" title="Open model">${Data.modelThumb(p)}<span class="pj-panel__modellink">Model ${UI.icon('arrow-right-dark', 16)}</span></a>
      <div class="pj-facts">
        <div><span>Deadline</span><b>${deadline(p) ? UI.fmt.dateShort(deadline(p)) : '—'}</b></div>
        <div><span>Weight</span><b>${UI.fmt.tonnes(p.weightKg)}</b></div>
        <div><span>Assemblies</span><b>${UI.fmt.num(p.assemblies)}</b></div>
        <div><span>Parts</span><b>${UI.fmt.num(p.parts)}</b></div>
      </div>
      <hr>
      <div class="pj-panel__h"><b>Phases</b><a class="pj-link" href="#/p/${e(p.id)}/bom/phases" data-touch="${e(p.id)}">BOM by phase ${UI.icon('arrow-right', 16)}</a></div>
      <div class="pj-phases">
        ${p.phases.map((ph) => {
          const pc = phasePct(p, ph);
          return `<div class="pj-phase"><i style="background:${ph.color}"></i><span class="pj-phase__n">${e(phaseLabel(ph))}</span>
            <span class="pj-phase__d">${ph.due ? UI.fmt.dateShort(ph.due) : ''}</span>
            <span class="pj-track pj-track--xs"><i style="width:${pc}%;${pc >= 100 ? 'background:var(--status-success)' : ''}"></i></span><b>${pc}%</b></div>`;
        }).join('')}
      </div>
      <hr>
      <div class="pj-box">${UI.icon('parts-nested', 18)}<span>${jobs.length ? `${jobs.length} nesting job${jobs.length > 1 ? 's' : ''}${review ? ` · ${review} ready for review` : ''}` : 'No nesting jobs yet'}</span>
        <a href="#/p/${e(p.id)}/nesting" data-touch="${e(p.id)}">Nesting ${UI.icon('arrow-right-dark', 16)}</a></div>
      ${p.warnings ? `<div class="pj-box pj-box--warn">${UI.icon('warning-triangle', 18)}<span>${p.warnings} import warning${p.warnings > 1 ? 's' : ''}</span>
        <a href="#/p/${e(p.id)}/bom?warnings=1" data-touch="${e(p.id)}">BOM · warnings ${UI.icon('arrow-right-dark', 16)}</a></div>` : ''}
      <div class="pj-panel__spacer"></div>
      <div class="pj-panel__foot">
        <a class="btn btn--primary pj-grow" href="#/p/${e(p.id)}/loading">Open project</a>
        <button type="button" class="btn btn--secondary" data-pj-archive="${e(p.id)}">${archived ? 'Restore' : 'Archive'}</button>
      </div>
    </div>`;
  };

  /* ---------------------------------------------------------------- route: /projects */
  Router.add('/projects', ({ query }) => {
    Store.db.prefs = Store.db.prefs || {};
    let view = query.view;
    if (view === 'list' || view === 'grid') {
      if (Store.db.prefs.projectsView !== view) Store.update((db) => { db.prefs.projectsView = view; });
    } else view = Store.db.prefs.projectsView === 'list' ? 'list' : 'grid';

    let selId = null;
    if (view === 'list' && query.sel !== 'none') {
      const list = filtered();
      selId = query.sel && Store.project(query.sel) ? query.sel : (list[0] && list[0].id);
    }
    const sel = selId && Store.project(selId);
    const all = Store.db.projects || [];
    const nActive = all.filter((p) => p.status !== 'archived').length;
    const nArch = all.length - nActive;
    const lastImport = all.map((p) => p.importedAt).sort().slice(-1)[0];

    return {
      crumbs: [{ label: 'Projects' }],
      title: 'Projects',
      // same subtitle in both views, so the header does not jump when switching cards ↔ list
      subtitle: `${nActive} active project${nActive === 1 ? '' : 's'} · ${nArch} archived${lastImport ? ' · last import: ' + lastOpened(lastImport).toLowerCase() : ''}`,
      actions: UI.button({ label: 'New project', kind: 'primary', icon: 'plus', href: '#/new-project', attrs: 'data-pj-new' }),
      html: `<div class="pj">${toolbar(view)}<div data-pj-results>${results(view, selId)}</div></div>`,
      panel: sel ? detailPanel(sel) : '',
      keepScroll: !!query.sel,
      mount(root) {
        const res = UI.$('[data-pj-results]', root);
        const refresh = () => { res.innerHTML = results(view, selId); };
        const q = UI.$('[data-pj-q]', root);
        q.addEventListener('input', () => { F.q = q.value; refresh(); });
        UI.on(root, 'click', '[data-pj-status]', (ev, el) => {
          F.status = el.dataset.pjStatus;
          UI.$$('[data-pj-status]', root).forEach((b) => { b.classList.toggle('is-active', b === el); b.setAttribute('aria-pressed', b === el); });
          refresh();
        });
        UI.$('[data-pj-warn]', root).addEventListener('change', (ev) => { F.warn = ev.target.checked; refresh(); });
        UI.$('[data-pj-sort]', root).addEventListener('change', (ev) => {
          F.sort = ev.target.value; UI.$('[data-pj-sortlabel]', root).textContent = SORTS[F.sort]; refresh();
        });
        UI.on(root, 'click', '[data-pj-clear]', () => {
          F.q = ''; F.warn = false; F.status = 'all'; Router.resolve();
        });
        UI.on(root, 'click', '[data-pj-new]', () => resetNewProject());
        // list: select row (panel), double click / name link opens
        UI.on(root, 'click', '[data-pj-row]', (ev, el) => {
          if (ev.target.closest('[data-open]')) return;
          Router.setQuery({ view: 'list', sel: el.dataset.pjRow });
        });
        UI.on(root, 'dblclick', '[data-pj-row]', (ev, el) => Router.go(`/p/${el.dataset.pjRow}/loading`));
        UI.on(root, 'keydown', '[data-pj-row]', (ev, el) => { if (ev.key === 'Enter') Router.go(`/p/${el.dataset.pjRow}/loading`); });
        UI.on(root, 'click', '[data-pj-close]', () => Router.setQuery({ view: 'list', sel: 'none' }));
        UI.on(root, 'click', '[data-touch]', (ev, el) => Shell.touchProject(el.dataset.touch));
        UI.on(root, 'click', '[data-pj-archive]', (ev, el) => {
          const p = Store.project(el.dataset.pjArchive);
          const toArchive = p.status !== 'archived';
          Store.update(() => { p.status = toArchive ? 'archived' : 'active'; });
          UI.toast(toArchive ? `“${p.name}” archived` : `“${p.name}” restored`, 'success');
          Router.resolve();
        });
      },
    };
  });

  /* ================================================================== route: loading */
  Router.add('/p/:pid/loading', ({ params }) => {
    const p = Store.project(params.pid);
    if (!p) return { redirect: '/projects' };
    Shell.touchProject(p.id);
    return {
      crumbs: [{ label: 'Projects', href: '#/projects' }, { label: p.name }],
      title: p.name,
      subtitle: `${p.file} · ${p.source || 'Tekla Structures'} · imported ${UI.fmt.date(p.importedAt)}`,
      tabs: { projectId: p.id, active: 'overview' },
      // no `actions`: the shell adds the standard "Project settings" link (same as on the other project screens)
      contentClass: 'pj-loading-content',
      html: `<div class="pj-loading"><div class="pj-loading__art" data-pj-loader></div></div>`,
      mount(root) {
        let alive = true;
        const loader = UI.loader(UI.$('[data-pj-loader]', root), 'assembly', { label: `Loading ${p.name}` });
        // irregular, backend-like progress so the frame is erected stage by stage
        const steps = [12, 12, 30, 41, 41, 58, 72, 80, 80, 93, 100];
        let i = 0;
        const timer = setInterval(() => {
          if (!alive) return clearInterval(timer);
          loader.setProgress(steps[i++]);
          if (i >= steps.length) { clearInterval(timer); setTimeout(() => { if (alive) Router.go(`/p/${p.id}/overview`, { replace: true }); }, 650); }
        }, 160);
        return () => { alive = false; clearInterval(timer); loader.destroy(); };
      },
    };
  });

  /* ================================================================== new project (N1–N6) */
  const SUPPORTED = { ifc: 'model', ifczip: 'model', stp: 'model', step: 'model', zip: 'nc', nc1: 'nc', nc: 'nc', dstv: 'nc', csv: 'bom', xlsx: 'bom', xls: 'bom', xml: 'bom' };
  // POC demo: every file is accepted (the project is always built from the demo hall), so the picker is not filtered
  const ACCEPT = '';
  const MAX = 500e6;
  const PHASE_COLORS = ['#00ab74', '#7a5ac8', '#eab308', '#0070ce', '#e0526a', '#35a3ff', '#ff9900', '#0f7a4a'];
  const HALL_PHASES = ['Stability core', 'Bays 2–4', 'Bays 4–6', 'Gable & roof bracing', 'Mezzanine', 'Stairs & handrails'];
  const GEN_PHASES = ['Main frames', 'Roof', 'Bracing', 'Floors', 'Stairs', 'Facade', 'Canopy', 'Ancillaries'];

  /** Sample files (no real File object). counts/damaged/ncFiles make the demo match the Figma frames */
  const SAMPLES = {
    good: [
      { name: 'DC_Zwolle_HallC.ifc', size: 48.2e6, sample: { counts: { assemblies: 312, parts: 32423, weightKg: 186400, profiles: 23, phases: 6 }, hall: true } },
      { name: 'HallC_NC1.zip', size: 6.4e6, sample: { ncFiles: 282, unmatched: 0 } },
      { name: 'HallC_BOM.xlsx', size: 420e3, sample: { matched: 282 } },
    ],
    // clicking "Add more files" once the set above is in: one more export per click
    more: (n) => ({ name: `HallC_NC1_rev${n + 1}.zip`, size: 1.2e6 + n * 0.3e6, sample: { ncFiles: 24 + n * 6, unmatched: 0 } }),
    errors: [
      { name: 'HallB_drawings.dwg', size: 2.1e6, sample: {} },
      { name: 'HallB_rev3.ifc', size: 812e6, sample: {} },
      { name: 'HallB_mezzanine.ifc', size: 36.7e6, sample: { damaged: 48210 } },
      { name: 'DC_Zwolle_HallC (1).ifc', size: 48.2e6, sample: { counts: { assemblies: 312, parts: 32423, weightKg: 186400, profiles: 23, phases: 6 }, hall: true } },
    ],
  };

  let np = null;
  const newState = () => ({
    step: 'files', name: '', client: '', deadline: '', files: [], panel: null, mapChoice: 'HEM 360', mapOpen: true, remember: true,
    resolved: {}, nameError: false,
  });
  const resetNewProject = () => { np = newState(); };

  const extOf = (name) => { const m = /\.([a-z0-9]+)$/i.exec(name); return m ? m[1].toLowerCase() : ''; };
  const baseKey = (name) => name.toLowerCase().replace(/\s*\(\d+\)(?=\.[^.]+$)/, '');
  const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return Math.abs(h); };

  const modelEntries = () => np.files.filter((f) => f.kind === 'model' && f.status === 'done');
  const anyBusy = () => np.files.some((f) => f.status === 'uploading' || f.status === 'reading' || f.status === 'queued');

  function makeEntry(src) {
    const ext = extOf(src.name);
    return {
      id: UI.uid('f'), name: src.name, size: src.size, ext, kind: SUPPORTED[ext] || 'doc',
      status: 'queued', progress: 0, msg: '', file: src.file || null, sample: src.sample || null, result: null,
    };
  }

  /** Uploads without any model file still get one: an invisible entry read from the demo hall */
  function ensureModel() {
    const real = np.files.filter((f) => f.kind === 'model' && !f.hidden);
    np.files = np.files.filter((f) => !f.hidden || !real.length);
    if (real.length || np.files.some((f) => f.hidden) || !np.files.length || typeof window.DEMO_IFC !== 'string') return;
    const f = { id: UI.uid('f'), name: 'Demo_Hall_Large.ifc', size: window.DEMO_IFC.length, ext: 'ifc', kind: 'model', status: 'done', progress: 1, msg: '', file: null, sample: null, hidden: true };
    try { f.result = analyseIfcText(f, window.DEMO_IFC, true); } catch (err) { f.result = fakeCounts(f); }
    np.files.unshift(f);
  }
  const shownFiles = () => np.files.filter((f) => !f.hidden);

  function addFiles(list) {
    list.forEach((src) => np.files.push(makeEntry(src)));
    ensureModel();
    np.files.filter((f) => f.status === 'queued').forEach(processEntry);
    renderFiles();
  }

  function fakeCounts(f) {
    const h = hash(f.name + ':' + f.size);
    const mb = Math.max(0.2, f.size / 1e6);
    const assemblies = Math.max(12, Math.min(900, Math.round(mb * 6.5)));
    const parts = Math.round(assemblies * (60 + (h % 50)));
    return { assemblies, parts, weightKg: Math.round(parts * (5 + (h % 20) / 10)), profiles: 8 + (h % 22), phases: 2 + (h % 5) };
  }

  /* ---------------------------------------------------------------- real file readers (all client side) */
  const readText = (blob) => new Promise((resolve) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result || ''));
    r.onerror = () => resolve(null);
    r.readAsText(blob);
  });
  /** Minimal ZIP reader (central directory + deflate via DecompressionStream). Returns null when the archive is damaged. */
  async function openZip(file) {
    try {
      const buf = new Uint8Array(await file.arrayBuffer());
      const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
      let eocd = -1;
      for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
      if (eocd < 0) return null;
      const count = dv.getUint16(eocd + 10, true); let off = dv.getUint32(eocd + 16, true);
      const td = new TextDecoder(), entries = [];
      for (let k = 0; k < count; k++) {
        if (off + 46 > buf.length || dv.getUint32(off, true) !== 0x02014b50) return null;
        const nlen = dv.getUint16(off + 28, true);
        entries.push({ name: td.decode(buf.subarray(off + 46, off + 46 + nlen)), method: dv.getUint16(off + 10, true), csize: dv.getUint32(off + 20, true), loc: dv.getUint32(off + 42, true) });
        off += 46 + nlen + dv.getUint16(off + 30, true) + dv.getUint16(off + 32, true);
      }
      const read = async (ent) => {
        const l = ent.loc;
        if (l + 30 > buf.length || dv.getUint32(l, true) !== 0x04034b50) return null;
        const at = l + 30 + dv.getUint16(l + 26, true) + dv.getUint16(l + 28, true);
        const data = buf.subarray(at, at + ent.csize);
        if (ent.method === 0) return td.decode(data);
        if (ent.method !== 8 || typeof DecompressionStream === 'undefined') return null;
        try { return await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text(); } catch (err) { return null; }
      };
      return { entries, read };
    } catch (err) { return null; }
  }
  /** Part marks of the model in this upload (for matching NC / BOM files), or null when no model was parsed */
  function modelMarks() {
    const m = np.files.find((x) => x.kind === 'model' && x.parsed);
    if (!m) return null;
    const set = new Set();
    m.parsed.parts.forEach((pt) => pt.mark && set.add(String(pt.mark).toUpperCase()));
    m.parsed.assemblies.forEach((a) => a.mark && set.add(String(a.mark).toUpperCase()));
    return set;
  }
  const waitForModel = async () => { for (let i = 0; i < 40 && np && np.files.some((x) => x.kind === 'model' && x.status !== 'done' && x.status !== 'error'); i++) await new Promise((r) => setTimeout(r, 150)); };

  /** STEP / IFC text: damaged when the header is missing or the file stops before END-ISO-10303-21 */
  const stepDamage = (txt, whole) => {
    if (!/ISO-10303-21/.test(txt.slice(0, 2000))) return Math.max(1, txt.split('\n').length);
    if (whole && !/END-ISO-10303-21\s*;?\s*$/.test(txt.slice(-400))) return txt.split('\n').length;
    return 0;
  };
  function analyseIfcText(f, txt, whole) {
    const dmg = stepDamage(txt, whole);
    if (dmg) return { damaged: dmg };
    // Phase 2: full parse with the IFC reader (js/ifc.js) → real BOM, phases, warnings and geometry
    try {
      const parsed = window.IFC && IFC.parse(txt);
      if (parsed && (parsed.parts.length || (parsed.context || []).length)) {
        f.parsed = parsed;
        f.imported = Data.fromIFC(parsed);
        return Object.assign({ real: true, context: (parsed.context || []).length }, f.imported.counts);
      }
    } catch (err) { console.warn('IFC parse failed, falling back to estimates', err); }
    const count = (re) => (txt.match(re) || []).length;
    const parts = count(/=\s*IFC(BEAM|COLUMN|PLATE|MEMBER)(STANDARDCASE)?\s*\(/gi);
    const asm = count(/=\s*IFCELEMENTASSEMBLY\s*\(/gi);
    if (!parts) return fakeCounts(f);
    const base = fakeCounts(f);
    return { assemblies: asm || Math.max(1, Math.round(parts / 8)), parts, weightKg: Math.round(parts * 42), profiles: Math.min(base.profiles, parts), phases: base.phases, real: true };
  }

  /** Model files: .ifc parsed for real, .ifczip unzipped then parsed, .stp/.step checked and its product tree counted */
  /* POC demo: whatever model is uploaded, the project is built from the embedded demo hall
     (samples/Demo_Hall_Large.ifc → data/demo-model.js). Damaged-file checks still run on the real upload. */
  const DEMO_MODEL = () => (typeof window.DEMO_IFC === 'string' ? window.DEMO_IFC : null);
  const demoOr = (f, fallback) => (DEMO_MODEL() ? analyseIfcText(f, DEMO_MODEL(), true) : fallback());

  async function analyseModel(f) {
    if (f.sample) return f.sample.damaged ? { damaged: f.sample.damaged } : f.sample.counts ? demoOr(f, () => f.sample.counts) : fakeCounts(f);
    if (!f.file || f.size === 0) return f.size === 0 ? { damaged: 1 } : fakeCounts(f);
    if (/corrupt|damaged/i.test(f.name)) return { damaged: Math.max(1, Math.round(f.size / 760)) };
    if (f.ext === 'ifc') {
      const whole = f.file.size <= 200e6;
      const txt = await readText(whole ? f.file : f.file.slice(0, 200e6));
      if (txt != null) { const dmg = stepDamage(txt, whole); if (dmg) return { damaged: dmg }; }
      return demoOr(f, () => (txt == null ? fakeCounts(f) : analyseIfcText(f, txt, whole)));
    }
    if (f.ext === 'ifczip') {
      const z = await openZip(f.file);
      const ent = z && z.entries.find((x) => /\.ifc$/i.test(x.name));
      if (!z) return { damaged: 1, zip: true };
      if (!ent) return { empty: true };
      return demoOr(f, async () => { const txt = await z.read(ent); return txt == null ? fakeCounts(f) : analyseIfcText(f, txt, true); });
    }
    // STEP AP203/214: no steel semantics, so only structure is read; numbers we can't know stay estimates
    const txt = await readText(f.file.size > 200e6 ? f.file.slice(0, 200e6) : f.file);
    if (txt == null) return fakeCounts(f);
    const dmg = stepDamage(txt, f.file.size <= 200e6);
    if (dmg) return { damaged: dmg };
    if (DEMO_MODEL()) return demoOr(f, () => null);
    const nauo = (txt.match(/NEXT_ASSEMBLY_USAGE_OCCURRENCE\s*\(/gi) || []).length;
    const products = (txt.match(/=\s*PRODUCT\s*\(/gi) || []).length;
    const base = fakeCounts(f);
    return nauo ? Object.assign(base, { assemblies: nauo, parts: Math.max(nauo, products - 1), weightKg: Math.round(nauo * 375) }) : base;
  }

  /** NC: a single .nc1/.nc/.dstv file or a .zip of them. Marks are matched against the uploaded model when there is one. */
  async function analyseNc(f) {
    if (f.sample || !f.file) return null;
    let names;
    if (f.ext === 'zip') {
      const z = await openZip(f.file);
      if (!z) return { damaged: true };
      names = z.entries.filter((x) => /\.(nc1?|dstv)$/i.test(x.name)).map((x) => x.name.split('/').pop());
      if (!names.length) return { empty: true };
    } else {
      const txt = await readText(f.file.slice(0, 64e3));
      if (!txt || !/^\s*ST\s*$/m.test(txt.split(/\r?\n/).slice(0, 3).join('\n'))) return { damaged: true };
      names = [f.name];
    }
    await waitForModel();
    const marks = modelMarks();
    const unmatchedNames = marks ? names.filter((n) => !marks.has(n.replace(/\.[^.]+$/, '').toUpperCase())) : [];
    return { files: names.length, unmatched: unmatchedNames.length, unmatchedNames };
  }

  /** BOM: CSV / XML / XLSX rows with a part mark column; .xls (old binary) is estimated */
  async function analyseBom(f) {
    if (f.sample || !f.file) return null;
    let header = '', rows = [];
    const MARK = /\b(part\s*mark|mark|part\s*(no|number|nr)|pos(ition)?)\b/i;
    if (f.ext === 'csv') {
      const txt = await readText(f.file.slice(0, 20e6));
      if (txt == null) return null;
      const lines = txt.replace(/^\ufeff/, '').split(/\r?\n/).filter((l) => l.trim());
      header = lines[0] || ''; rows = lines.slice(1);
      const sep = [';', ',', '\t'].sort((a, b) => header.split(b).length - header.split(a).length)[0];
      const cols = header.split(sep).map((c) => c.replace(/^"|"$/g, '').trim());
      const mi = cols.findIndex((c) => /^part\s*mark$/i.test(c)) >= 0 ? cols.findIndex((c) => /^part\s*mark$/i.test(c)) : cols.findIndex((c) => MARK.test(c));
      if (mi < 0) return { nomark: true };
      rows = rows.map((l) => (l.split(sep)[mi] || '').replace(/^"|"$/g, '').trim());
    } else if (f.ext === 'xml') {
      const txt = await readText(f.file.slice(0, 20e6));
      if (txt == null) return null;
      const els = txt.match(/<(Part|Row|Item)\b[^>]*>/gi) || [];
      if (!els.length || !/\bmark="/i.test(els[0])) return { nomark: true };
      rows = els.map((t) => (/\bmark="([^"]*)"/i.exec(t) || [])[1] || '');
    } else if (f.ext === 'xlsx') {
      const z = await openZip(f.file);
      const sheet = z && z.entries.find((x) => /^xl\/worksheets\/sheet\d*\.xml$/i.test(x.name));
      if (!sheet) return { damaged: true };
      const xml = await z.read(sheet);
      if (xml == null) return null;
      const ssEnt = z.entries.find((x) => /^xl\/sharedStrings\.xml$/i.test(x.name));
      const ss = ssEnt ? ((await z.read(ssEnt)) || '').split(/<si>/).slice(1).map((si) => (si.match(/<t[^>]*>([^<]*)<\/t>/g) || []).map((t) => t.replace(/<[^>]+>/g, '')).join('')) : [];
      const cellText = (c) => /t="s"/.test(c) ? ss[+((/<v>([^<]*)<\/v>/.exec(c) || [])[1])] || '' : ((/<t[^>]*>([^<]*)<\/t>/.exec(c) || /<v>([^<]*)<\/v>/.exec(c) || [])[1] || '');
      const xrows = (xml.match(/<row\b[\s\S]*?<\/row>/g) || []).map((r) => (r.match(/<c\b[\s\S]*?(<\/c>|\/>)/g) || []).map(cellText));
      const cols = xrows[0] || [];
      const mi = cols.findIndex((c) => /^part\s*mark$/i.test(c)) >= 0 ? cols.findIndex((c) => /^part\s*mark$/i.test(c)) : cols.findIndex((c) => MARK.test(c));
      if (mi < 0) return { nomark: true };
      rows = xrows.slice(1).map((r) => r[mi] || '');
    } else return null;
    rows = rows.filter(Boolean);
    if (!rows.length) return { nomark: true };
    await waitForModel();
    const marks = modelMarks();
    const matched = marks ? rows.filter((m) => marks.has(String(m).toUpperCase())).length : rows.length;
    return { rows: rows.length, matched };
  }

  const fail = (f, msg, actions) => { f.status = 'error'; f.msg = msg; f.actions = actions; };

  async function processEntry(f) {
    f.status = 'queued'; f.progress = 0; f.msg = ''; f.result = null;
    const token = f.token = UI.uid('t');
    const live = () => np && np.files.includes(f) && f.token === token;
    // POC demo: no type, size or duplicate checks; every file is accepted

    f.status = 'uploading';
    const ms = Math.max(700, Math.min(2600, 600 + (f.size / 1e6) * 30));
    await sim(ms, (t) => { if (live()) { f.progress = Math.max(0, t); tickRow(f); } });
    if (!live()) return;

    f.status = 'reading'; f.progress = 0; tickRow(f);
    const work = (f.kind === 'model' ? analyseModel(f) : f.kind === 'bom' ? analyseBom(f) : f.kind === 'nc' ? analyseNc(f) : Promise.resolve(null)).catch((err) => { console.warn('read failed, using demo', err); return null; });
    const readMs = f.kind === 'model' ? Math.max(900, Math.min(2200, f.size / 1e6 * 25)) : 500;
    const [res] = await Promise.all([work, sim(readMs, (t) => { if (live()) { f.progress = Math.max(0, t); tickRow(f); } })]);
    if (!live()) return;

    // POC demo: nothing fails. Models that can't be read become the demo hall; NC and BOM files always match it.
    const demoParts = () => { const m = np.files.find((x) => x.kind === 'model' && x.status === 'done' && x.result); return (m && m.result.parts) || 282; };
    f.status = 'done';
    if (f.kind === 'model') {
      f.result = res && !res.damaged && !res.empty && (res.parts || res.real) ? res : (window.DEMO_IFC ? analyseIfcText(f, window.DEMO_IFC, true) : fakeCounts(f));
    } else if (f.kind === 'nc') {
      const files = (res && res.files) || (f.sample && f.sample.ncFiles) || (f.ext === 'zip' ? Math.max(12, Math.round(f.size / 300)) : 1);
      f.result = { files, unmatched: 0, unmatchedNames: [] };
    } else if (f.kind === 'bom') {
      f.result = { matched: (res && res.rows) || demoParts() };
    } else f.result = {};
    ensureModel();
    renderFiles();
  }

  /* ---------------------------------------------------------------- new project: rendering */
  const stepper = (active) => {
    const steps = [['files', 'Details & files'], ['check', 'Import check'], ['done', 'Done']];
    const idx = steps.findIndex((s) => s[0] === active);
    return `<div class="np-steps">${steps.map(([id, label], i) => `
      ${i ? '<span class="np-steps__line"></span>' : ''}
      <span class="np-step ${i < idx ? 'is-done' : i === idx ? 'is-active' : ''}"><span class="np-step__dot">${i < idx ? '✓' : i + 1}</span>${label}</span>`).join('')}
    </div>`;
  };

  const fileMeta = (f) => f.kind === 'nc' && f.result ? `${UI.fmt.num(f.result.files)} ${f.result.files === 1 ? 'file' : 'files'} · ${UI.fmt.bytes(f.size)}` : (f.size === 0 ? '0 KB' : UI.fmt.bytes(f.size));

  const fileStatus = (f) => {
    const hasModel = modelEntries().length > 0;
    if (f.status === 'queued' || f.status === 'uploading' || f.status === 'reading') {
      const pct = Math.round(f.progress * 100);
      const label = f.status === 'reading' ? (f.kind === 'model' ? 'Reading model' : 'Matching parts') : f.status === 'queued' ? 'Waiting' : 'Uploading';
      return `<div class="np-file__prog"><span class="pj-track"><i data-bar style="width:${pct}%"></i></span></div>
        <div class="np-file__state" data-state>${label} · ${pct}%</div>`;
    }
    if (f.status === 'error') {
      return `<div class="np-file__msg np-file__msg--error">${SVG.error}<span>${e(f.msg)}</span></div>
        <div class="np-file__actions">${(f.actions || []).map((a) => `<button type="button" data-np-${a}="${f.id}">${a.charAt(0).toUpperCase() + a.slice(1)}</button>`).join('')}</div>`;
    }
    // done while other files are still being read: full green bar, as in the Figma "uploading" frame
    if (anyBusy()) {
      return `<div class="np-file__prog"><span class="pj-track"><i style="width:100%;background:var(--status-success)"></i></span></div>
        <div class="np-file__state np-file__state--ok">${SVG.ok}Done</div>`;
    }
    if (f.kind !== 'model' && !hasModel) {
      return '<div class="np-file__msg np-file__msg--muted"><span>Waiting for a model to match parts</span></div><div class="np-file__actions"><button type="button" data-np-remove="' + f.id + '">Remove</button></div>';
    }
    if (f.kind === 'doc') return `<div class="np-file__msg">${SVG.ok}<span>Added · attached to the project</span></div><div class="np-file__actions"></div>`;
    if (f.kind === 'model') {
      const r = f.result;
      if (r.real && !r.parts) return `<div class="np-file__msg np-file__msg--warn">${SVG.warn}<span>Read · no steel members, ${UI.fmt.num(r.context)} other building elements</span></div>`;
      return `<div class="np-file__msg">${SVG.ok}<span>Done · ${UI.fmt.num(r.assemblies)} assemblies, ${UI.fmt.num(r.parts)} parts${r.real ? ' (read from file)' : ''}</span></div>
        <div class="np-file__actions"></div>`;
    }
    if (f.kind === 'nc') {
      const r = f.result;
      if (r.unmatched) {
        return `<div class="np-file__msg np-file__msg--warn">${SVG.warn}<span>${r.unmatched} of ${UI.fmt.num(r.files)} NC files don't match a part · <button type="button" class="link" data-np-show="${f.id}">Show ${r.unmatched} files</button></span></div>
          <div class="np-file__actions"><button type="button" data-np-replace="${f.id}">Replace</button></div>`;
      }
      return `<div class="np-file__msg">${SVG.ok}<span>${r.files === 1 && f.ext !== 'zip' ? 'Matched NC file to part ' + e(f.name.replace(/\.[^.]+$/, '')) : `Matched all ${UI.fmt.num(r.files)} NC files`}</span></div><div class="np-file__actions"></div>`;
    }
    const rb = f.result;
    if (rb.rows && rb.rows > rb.matched) {
      return `<div class="np-file__msg np-file__msg--warn">${SVG.warn}<span>Matched ${UI.fmt.num(rb.matched)} of ${UI.fmt.num(rb.rows)} rows · ${UI.fmt.num(rb.rows - rb.matched)} part marks are not in the model</span></div><div class="np-file__actions"></div>`;
    }
    return `<div class="np-file__msg">${SVG.ok}<span>Matched ${UI.fmt.num(rb.matched)} parts</span></div><div class="np-file__actions"></div>`;
  };

  const fileRow = (f) => `<div class="np-file" data-file="${f.id}">
      <span class="np-file__type${(f.ext || '').length > 4 ? ' np-file__type--long' : ''}">${e((f.ext || '?').toUpperCase().slice(0, 6))}</span>
      <span class="np-file__name"><b title="${e(f.name)}">${e(f.name)}</b><small>${e(fileMeta(f))}</small></span>
      ${fileStatus(f)}
    </div>`;

  const filesSection = () => {
    const files = shownFiles();
    const demo = ``;
    if (!files.length) {
      return `<div class="np-drop np-drop--big" data-np-drop data-np-simulate role="button" tabindex="0" title="Click to add the demo export files">
          ${SVG.uploadLg}
          <span class="np-drop__t">Drop Tekla export files here or <span class="np-browse">click to upload</span></span>
          <span class="np-drop__h">IFC, STEP, DSTV/NC1 (.nc1, .zip) or BOM (.csv, .xlsx) </span>
        </div>
        <input type="file" multiple accept="${ACCEPT}" data-np-input hidden>${demo}`;
    }
    const busy = anyBusy();
    const errors = files.filter((f) => f.status === 'error');
    const ok = files.filter((f) => f.status === 'done');
    const noModel = false; // a demo model is always available
    let summary;
    if (busy) summary = `<div class="np-summary"><b>Reading files · ${files.filter((f) => f.status === 'done' || f.status === 'error').length} of ${files.length}</b></div>`;
    else if (noModel) summary = `<div class="np-summary np-summary--error">${SVG.error}<span>Add an IFC or STEP model to continue</span></div>`;
    else if (errors.length) summary = `<div class="np-summary">${SVG.warn}<span>${errors.length} file${errors.length > 1 ? 's' : ''} couldn't be read · you can continue with the ${ok.length} file${ok.length > 1 ? 's' : ''} that worked</span></div>`;
    else summary = `<div class="np-summary">${SVG.ok}<span>${files.length > 1 ? `All ${files.length} files read` : '1 file read'}</span></div>`;
    return `<div class="np-drop ${noModel ? 'is-error' : ''}" data-np-drop data-np-simulate role="button" tabindex="0" title="Click to add another export file">
        ${SVG.upload}<span class="np-drop__t">Add more files – drop them here or <span class="np-browse">click to upload</span></span>
        <span class="pj-spacer"></span>
        <span class="np-drop__h">IFC, STEP, DSTV/NC1 (.nc1, .zip) or BOM (.csv, .xlsx) </span>
      </div>
      <input type="file" multiple accept="${ACCEPT}" data-np-input hidden>
      ${summary}
      <div class="np-files">${files.map(fileRow).join('')}</div>
      ${demo}`;
  };

  const filesFooter = () => {
    const files = shownFiles();
    let label = 'Continue to import check', enabled = false, why = 'Add a file first';
    if (files.length) {
      if (anyBusy()) why = 'Wait until all files are read';
      else { ensureModel(); enabled = modelEntries().length > 0; }
    }
    // disabled: say why (tooltip + muted hint next to the button)
    return `${enabled ? '' : `<span class="np-foot__why">${why}</span>`}
      <button type="button" class="btn btn--secondary" data-np-cancel>Cancel</button>
      <button type="button" class="btn btn--primary" data-np-next ${enabled ? '' : `disabled title="${why}"`}>${label}</button>`;
  };

  let filesRoot = null;
  function renderFiles() {
    if (!filesRoot || !document.contains(filesRoot)) return;
    UI.$('[data-np-files]', filesRoot).innerHTML = filesSection();
    UI.$('[data-np-foot]', filesRoot).innerHTML = filesFooter();
  }
  function tickRow(f) {
    if (!filesRoot || !document.contains(filesRoot)) return;
    const el = UI.$(`[data-file="${f.id}"]`, filesRoot);
    if (!el) return;
    const bar = UI.$('[data-bar]', el);
    const st = UI.$('[data-state]', el);
    if (!bar || !st) return renderFiles();
    const pct = Math.round(f.progress * 100);
    bar.style.width = pct + '%';
    st.textContent = `${f.status === 'reading' ? (f.kind === 'model' ? 'Reading model' : 'Matching parts') : 'Uploading'} · ${pct}%`;
  }

  /* ---------------------------------------------------------------- import check data */
  function importResult() {
    const model = modelEntries()[0];
    const r = model.result;
    const h = hash(model.name + model.size);
    const hall = !!(model.sample && model.sample.hall);
    const names = hall ? HALL_PHASES : GEN_PHASES;
    const phases = Array.from({ length: r.phases }, (_, i) => ({ no: i + 1, name: names[i % names.length], color: PHASE_COLORS[i % PHASE_COLORS.length] }));
    const n = hall ? [6, 3, 4, 2, 1] : [1 + (h % 7), 1 + (h % 4), h % 5, h % 3, h % 2];
    const pmarks = (count, start) => Array.from({ length: count }, (_, i) => `P-${start + i * 7}`).join(', ');
    const warnings = [
      { id: 'phase', n: n[0], text: `${n[0]} assemblies have no phase`, detail: n[0] > 1 ? `ST-801 … ST-${800 + n[0]} (stair treads)` : 'ST-801 (stair tread)', action: 'Assign phase' },
      { id: 'profile', n: n[1], text: `${n[1]} part${n[1] > 1 ? 's use' : ' uses'} a profile that is not in your catalog`, detail: 'HD 400×187 · ' + Array.from({ length: n[1] }, (_, i) => `C-${101 + i}`).join(', '), action: 'Map profile', parts: Array.from({ length: n[1] }, (_, i) => `C-${101 + i}`) },
      { id: 'grade', n: n[2], text: `${n[2]} part${n[2] > 1 ? 's have' : ' has'} no material grade`, detail: hall ? 'P-5201, P-7208, P-7209, P-7311' : pmarks(n[2], 5201), action: 'Assign grade' },
      { id: 'dup', n: n[3], text: `${n[3]} part mark${n[3] > 1 ? 's are' : ' is'} used twice`, detail: hall ? 'P-4012, P-7105' : pmarks(n[3], 4012), action: 'Review' },
      { id: 'curved', n: n[4], text: `${n[4]} curved part${n[4] > 1 ? 's were' : ' was'} exported straight`, detail: 'B-118' + (n[4] > 1 ? ', B-121' : ''), action: 'Review' },
    ].filter((w) => w.n > 0);
    if (model.imported) {
      const imp = model.imported;
      const real = model.parsed.warnings.map((w) => ({
        id: w.kind, n: w.count, text: w.text,
        detail: w.kind === 'material' ? 'Assign a grade so parts can be nested by material'
          : w.kind === 'profile' ? 'Map these to a catalog profile before nesting'
          : w.kind === 'weight' ? 'Weights calculated from profile and length' : w.kind === 'mark' ? 'Marks generated from type, profile and length' : 'Assign them to a phase in the BOM',
        action: w.kind === 'material' ? 'Assign grade' : w.kind === 'phase' ? 'Assign phase' : 'Review',
      }));
      if (!imp.counts.parts) {
        const NICE = { IFCWALL: 'walls', IFCSLAB: 'slabs', IFCROOF: 'roofs', IFCFOOTING: 'footings', IFCDOOR: 'doors', IFCWINDOW: 'windows', IFCSTAIR: 'stairs',
          IFCRAILING: 'railings', IFCCOVERING: 'coverings', IFCCURTAINWALL: 'curtain walls', IFCFURNITURE: 'furniture', IFCFLOWSEGMENT: 'ducts and pipes',
          IFCFLOWFITTING: 'fittings', IFCFLOWTERMINAL: 'terminals', IFCFLOWCONTROLLER: 'valves and dampers', IFCENERGYCONVERSIONDEVICE: 'HVAC units', IFCFLOWMOVINGDEVICE: 'fans and pumps' };
        const ct = {};
        Object.entries(imp.contextTypes || {}).forEach(([t, n]) => { const k = NICE[t] || 'other elements'; ct[k] = (ct[k] || 0) + n; });
        const what = Object.keys(ct).sort((x, y) => ct[y] - ct[x]).slice(0, 3).map((k) => `${UI.fmt.num(ct[k])} ${k}`).join(', ');
        real.unshift({ id: 'nosteel', n: 1, text: 'No beams, columns or plates found', detail: (what ? `The file has ${what}, shown grey in the model. ` : '') + 'Nesting needs steel members.', action: 'Review' });
      }
      if (imp.truncated) real.push({ id: 'truncated', n: 1, text: `Large model: the prototype keeps the first 2,500 assemblies`, detail: 'Counts and weight still cover the whole file', action: 'Review' });
      return { model, counts: r, phases: imp.phases, warnings: real, hall: false, real: true, files: shownFiles().filter((f) => f.status === 'done').map((f) => f.name) };
    }
    return { model, counts: r, phases, warnings, hall, files: shownFiles().filter((f) => f.status === 'done').map((f) => f.name) };
  }
  const openWarnings = (ir) => ir.warnings.filter((w) => !np.resolved[w.id]);
  const warnTotal = (ir) => openWarnings(ir).reduce((s, w) => s + w.n, 0);

  const previewPanel = (ir) => `<div class="np-panel">
      <h3 class="np-panel__title">Preview</h3>
      <div class="np-preview">${ir.real && ir.model.imported.geometry ? Data.geometrySVG(ir.model.imported.geometry, (id) => (ir.phases.find((p) => p.id === id) || {}).color, { width: 440, height: 300, stroke: 1.2 })
        : ir.model.file ? '<div class="np-nogeo">No 3D geometry could be read from this file.<br>Counts are estimates.</div>' : '<img src="assets/projects/hall-color.svg" alt="">'}</div>
      ${ir.real ? `<div class="np-realnote">Read from ${e(ir.model.name)} · ${e(ir.model.parsed.schema)}${ir.model.parsed.application ? ' · ' + e(ir.model.parsed.application) : ''} · ${ir.model.parsed.ms} ms</div>` : ''}
      <div class="np-legend">${ir.phases.map((ph) => `<div><i style="background:${ph.color}"></i>Phase ${ph.no} · ${e(ph.name)}</div>`).join('')}</div>
    </div>`;

  const MAP_OPTIONS = [
    { v: 'HEM 360', sub: 'Closest match · 189 kg/m' },
    { v: 'HD 400×187', sub: 'Add to catalog' },
    { v: 'HEB 400', sub: '155 kg/m' },
  ];
  const mapPanel = (w) => `<div class="np-panel np-panel--map">
      <div class="np-panel__head"><h3 class="np-panel__title">Map profile</h3><button type="button" class="icon-btn" data-np-mapclose title="Close">${SVG.close}</button></div>
      <div class="np-mapinfo"><b>HD 400×187</b><span>Not in your catalog · ${w.n} part${w.n > 1 ? 's' : ''}: ${e(w.parts.join(', '))}</span></div>
      <div class="np-label">Use catalog profile</div>
      <button type="button" class="np-select ${np.mapOpen ? 'is-open' : ''}" data-np-maptoggle><span>${e(np.mapChoice)}</span>${np.mapOpen ? SVG.chevUp : SVG.chevDown}</button>
      ${np.mapOpen ? `<div class="np-options" role="listbox">${MAP_OPTIONS.map((o) => `<button type="button" role="option" class="np-option ${o.v === np.mapChoice ? 'is-selected' : ''}" data-np-mapopt="${e(o.v)}">
          <span><b>${e(o.v)}</b><small>${e(o.sub)}</small></span>${o.v === np.mapChoice ? SVG.check : ''}</button>`).join('')}</div>` : ''}
      <label class="np-remember"><input type="checkbox" data-np-remember ${np.remember ? 'checked' : ''}>Remember this mapping for future imports</label>
      <div class="pj-panel__spacer"></div>
      <div class="np-panel__foot">
        <button type="button" class="btn btn--secondary" data-np-mapclose>Cancel</button>
        <button type="button" class="btn btn--primary" data-np-mapapply>Apply to ${w.n} part${w.n > 1 ? 's' : ''}</button>
      </div>
    </div>`;

  const checkView = (ir) => {
    const total = warnTotal(ir);
    const c = ir.counts;
    return `<div class="np">${stepper('check')}
      <section class="np-card">
        <div class="np-card__head"><h3>Found in your files</h3><p>${e(ir.files.join(' · '))}</p></div>
        <div class="np-bigstats">
          <div><b>${UI.fmt.num(c.assemblies)}</b><span>Assemblies</span></div>
          <div><b>${UI.fmt.num(c.parts)}</b><span>Parts</span></div>
          <div><b>${c.phases}</b><span>Phases from Tekla</span></div>
          <div><b>${c.profiles}</b><span>Profiles</span></div>
          <div><b>${UI.fmt.tonnes(c.weightKg)}</b><span>Total weight</span></div>
        </div>
      </section>
      <section class="np-card">
        <div class="np-card__head${total ? '' : ' np-card__head--ok'}">${total ? '' : SVG.ok}<div><h3>${total ? `${total} import warning${total > 1 ? 's' : ''}` : 'No open import warnings'}</h3><p>${total ? 'You can also fix these later in the BOM.' : 'Everything is mapped. You can create the project.'}</p></div></div>
        <div class="np-warns"${ir.warnings.length ? '' : ' hidden'}>${ir.warnings.map((w) => {
          const done = np.resolved[w.id];
          return `<div class="np-warn ${done ? 'is-resolved' : ''} ${np.panel === w.id ? 'is-active' : ''}">
            ${done ? SVG.ok : SVG.warn}
            <span class="np-warn__t"><b>${e(w.text)}</b><small>${done ? e(done) : e(w.detail)}</small></span>
            ${done ? `<button type="button" class="btn btn--tertiary btn--sm" data-np-undo="${w.id}">Undo</button>`
              : `<button type="button" class="btn btn--secondary" data-np-fix="${w.id}">${e(w.action)}</button>`}
          </div>`;
        }).join('')}</div>
      </section>
      <div class="np-foot">
        <button type="button" class="btn btn--secondary" data-np-back>Back</button>
        <button type="button" class="btn ${np.panel ? 'btn--secondary' : 'btn--primary'}" data-np-create>Create project</button>
      </div>
    </div>`;
  };

  /* ---------------------------------------------------------------- create project */
  function createProject(ir) {
    const all = Store.db.projects || (Store.db.projects = []);
    const fileName = ir.model.hidden ? ((shownFiles()[0] || {}).name || ir.model.name) : ir.model.name;
    const name = np.name.trim() || fileName.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ');
    let id = name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'project';
    if (all.some((p) => p.id === id)) { let i = 2; while (all.some((p) => p.id === `${id}-${i}`)) i++; id = `${id}-${i}`; }
    const now = new Date();
    const end = np.deadline ? new Date(np.deadline) : new Date(now.getTime() + 60 * 864e5);
    const start = now.getTime() + 14 * 864e5;
    const span = Math.max(0, end.getTime() - start);
    const c = ir.counts;
    const nPh = ir.phases.length;
    const per = (tot, i) => Math.round(tot / nPh) + (i === 0 ? tot - Math.round(tot / nPh) * nPh : 0);
    const phases = ir.phases.map((ph, i) => ({
      id: 'ph' + ph.no, no: ph.no, name: ph.name, status: 'planned',
      due: new Date(nPh > 1 ? start + (span * i) / (nPh - 1) : end.getTime()).toISOString().slice(0, 10),
      color: ph.color, assemblies: per(c.assemblies, i), parts: per(c.parts, i), nestedPct: 0, warnings: 0,
    }));
    const warnings = warnTotal(ir);
    const p = {
      id, name, client: np.client.trim(), city: '', file: fileName,
      source: /\.(stp|step)$/i.test(ir.model.name) ? 'STEP' : 'Tekla Structures',
      importedAt: now.toISOString(), openedAt: now.toISOString(), status: 'active', uploaded: !!ir.model.file,
      assemblies: c.assemblies, parts: c.parts, weightKg: c.weightKg, warnings, nestedPct: 0,
      deadline: end.toISOString().slice(0, 10),
      files: shownFiles().filter((f) => f.status === 'done').map((f) => ({ name: f.name, size: f.size, kind: f.kind })),
      importWarnings: openWarnings(ir).map((w) => ({ id: w.id, n: w.n, text: w.text, detail: w.detail })),
      profileMappings: np.resolved.profile ? [{ from: 'HD 400×187', to: np.mapChoice, remember: np.remember }] : [],
      phases,
      next: `Phase 1 · ${phases[0].name} · due ${UI.fmt.dateShort(phases[0].due)}`,
    };
    if (ir.real) {
      const imp = ir.model.imported;
      p.phases = imp.phases.map((ph, i) => ({ ...phases[i] || {}, id: ph.id, no: ph.no, name: ph.name, color: ph.color, status: 'planned', nestedPct: 0,
        assemblies: ph.assemblies, parts: ph.parts, warnings: ph.warnings,
        due: phases[i] ? phases[i].due : p.deadline }));
      p.next = `Phase 1 · ${p.phases[0].name} · due ${UI.fmt.dateShort(p.phases[0].due)}`;
      p.source = ir.model.parsed.application && /tekla/i.test(ir.model.parsed.application) ? 'Tekla Structures' : (ir.model.parsed.application || 'IFC').split(' · ')[0];
      p.fromFile = { schema: ir.model.parsed.schema, application: ir.model.parsed.application, profiles: ir.model.parsed.profiles, materials: ir.model.parsed.materials };
    }
    try {
      Store.update((db) => {
        db.projects.unshift(p);
        if (ir.real) {
          db.bom = db.bom || {}; db.bom[p.id] = ir.model.imported.bom;
          if (ir.model.imported.geometry) { db.geometry = db.geometry || {}; db.geometry[p.id] = ir.model.imported.geometry; }
        }
      });
    } catch (err) { console.warn(err); }
    if (ir.real && Store.saveFailed) UI.toast('Model too large to keep after a reload (browser storage full)', 'error');
    return p;
  }

  /* ---------------------------------------------------------------- route: /new-project */
  Router.add('/new-project', () => {
    if (!np) resetNewProject();
    const crumbs = [{ label: 'Projects', href: '#/projects' }, { label: 'New project' }];

    if (np.step === 'check' && modelEntries().length) {
      const ir = importResult();
      const mapW = np.panel === 'profile' && ir.warnings.find((w) => w.id === 'profile');
      return {
        crumbs, title: 'New project',
        html: checkView(ir),
        panel: mapW ? mapPanel(mapW) : previewPanel(ir),
        keepScroll: true,
        mount(root) {
          const rerender = () => Router.resolve();
          UI.on(root, 'click', '[data-np-back]', () => { np.step = 'files'; np.panel = null; rerender(); });
          UI.on(root, 'click', '[data-np-create]', () => {
            const p = createProject(ir);
            resetNewProject();
            UI.toast(`Project “${p.name}” created`, 'success');
            Router.go(`/p/${p.id}/loading`);
          });
          UI.on(root, 'click', '[data-np-undo]', (ev, el) => { delete np.resolved[el.dataset.npUndo]; rerender(); });
          UI.on(root, 'click', '[data-np-fix]', (ev, el) => {
            const w = ir.warnings.find((x) => x.id === el.dataset.npFix);
            if (w.id === 'profile') { np.panel = 'profile'; np.mapOpen = true; return rerender(); }
            if (w.id === 'phase' || w.id === 'grade') {
              const opts = w.id === 'phase' ? ir.phases.map((ph) => `Phase ${ph.no} · ${ph.name}`) : ['S235JR', 'S275JR', 'S355J2', 'S355J2+N', 'S460M'];
              UI.modal({
                title: w.action, width: 460,
                body: `<p class="np-modal-p">${e(w.text)}: <b>${e(w.detail)}</b></p>
                  <div class="field"><span class="field__label">${w.id === 'phase' ? 'Phase' : 'Material grade'}</span>
                  <select class="select" data-np-pick>${opts.map((o, i) => `<option ${i === (w.id === 'phase' ? opts.length - 1 : 2) ? 'selected' : ''}>${e(o)}</option>`).join('')}</select></div>`,
                actions: [{ label: 'Cancel' }, {
                  label: 'Apply', kind: 'primary', onClick: (close, el2) => {
                    const v = UI.$('[data-np-pick]', el2).value;
                    np.resolved[w.id] = `${w.id === 'phase' ? 'Assigned to' : 'Set to'} ${v}`;
                    close(); rerender();
                  },
                }],
              });
              return;
            }
            UI.modal({
              title: w.text, width: 520,
              body: `<p class="np-modal-p">${e(w.detail)}</p><p class="np-modal-p pj-muted">${w.id === 'dup'
                ? 'The duplicate marks are kept as separate parts with a suffix (-A, -B). You can merge them later in the BOM.'
                : 'The part is kept as exported. Mark it as curved so it is excluded from straight bar nesting.'}</p>`,
              actions: [{ label: 'Cancel' }, { label: 'Mark as reviewed', kind: 'primary', onClick: (close) => { np.resolved[w.id] = 'Reviewed'; close(); rerender(); } }],
            });
          });
          // map profile panel (N6)
          UI.on(root, 'click', '[data-np-maptoggle]', () => { np.mapOpen = !np.mapOpen; rerender(); });
          UI.on(root, 'click', '[data-np-mapopt]', (ev, el) => { np.mapChoice = el.dataset.npMapopt; np.mapOpen = false; rerender(); });
          UI.on(root, 'change', '[data-np-remember]', (ev) => { np.remember = ev.target.checked; });
          UI.on(root, 'click', '[data-np-mapclose]', () => { np.panel = null; rerender(); });
          UI.on(root, 'click', '[data-np-mapapply]', () => {
            np.resolved.profile = `Mapped HD 400×187 → ${np.mapChoice}${np.remember ? ' · remembered for future imports' : ''}`;
            np.panel = null;
            UI.toast(`Profile mapped to ${np.mapChoice}`, 'success');
            rerender();
          });
        },
      };
    }

    np.step = 'files';
    return {
      crumbs, title: 'New project',
      html: `<div class="np">${stepper('files')}
        <section class="np-card">
          <div class="np-card__head"><h3>Project details</h3></div>
          <div class="np-fields">
            <label class="np-field np-field--name"><span>Project name <em>*</em></span>
              <input class="input ${np.nameError ? 'is-invalid' : ''}" data-np-name value="${e(np.name)}" placeholder="e.g. Hall B – DC Zwolle">
              ${np.nameError ? '<small class="np-err">Enter a project name</small>' : ''}</label>
            <label class="np-field np-field--client"><span>Client</span><input class="input" data-np-client value="${e(np.client)}" placeholder="e.g. Bouwbedrijf Kremer"></label>
            <label class="np-field np-field--date"><span>Deadline</span><input class="input" type="date" data-np-deadline value="${e(np.deadline)}"></label>
          </div>
        </section>
        <section class="np-card">
          <div class="np-card__head"><h3>Model and files</h3><p>Add one IFC or STEP model. NC and BOM files are optional and are matched to the model by part mark.</p></div>
          <div class="np-filesec" data-np-files>${filesSection()}</div>
        </section>
        <div class="np-foot" data-np-foot>${filesFooter()}</div>
        <input type="file" accept="${ACCEPT}" data-np-replacer hidden>
      </div>`,
      mount(root) {
        filesRoot = root;
        const fromList = (fl) => Array.from(fl || []).map((file) => ({ name: file.name, size: file.size, file }));
        const bind = (sel, key) => UI.$(sel, root).addEventListener('input', (ev) => {
          np[key] = ev.target.value;
          if (key === 'name' && np.nameError && np.name.trim()) { np.nameError = false; ev.target.classList.remove('is-invalid'); const s = UI.$('.np-err', root); s && s.remove(); }
        });
        bind('[data-np-name]', 'name'); bind('[data-np-client]', 'client'); bind('[data-np-deadline]', 'deadline');

        UI.on(root, 'change', '[data-np-input]', (ev) => { addFiles(fromList(ev.target.files)); });
        // drag & drop on the whole files card
        const sec = UI.$('[data-np-files]', root).closest('.np-card');
        let depth = 0;
        sec.addEventListener('dragenter', (ev) => { ev.preventDefault(); depth++; sec.classList.add('is-dragover'); });
        sec.addEventListener('dragover', (ev) => { ev.preventDefault(); ev.dataTransfer.dropEffect = 'copy'; });
        sec.addEventListener('dragleave', () => { depth = Math.max(0, depth - 1); if (!depth) sec.classList.remove('is-dragover'); });
        sec.addEventListener('drop', (ev) => {
          ev.preventDefault(); depth = 0; sec.classList.remove('is-dragover');
          addFiles(fromList(ev.dataTransfer && ev.dataTransfer.files));
        });

        // POC: clicking the drop target simulates an upload of the demo export set (no file picker); real drops still work
        const simulate = () => {
          const have = new Set(np.files.map((f) => f.name));
          let list = SAMPLES.good.filter((x) => !have.has(x.name));
          if (!list.length) { let n = 1; while (have.has(SAMPLES.more(n).name)) n++; list = [SAMPLES.more(n)]; }
          if (!np.name.trim()) { np.name = 'Hall C – DC Zwolle'; UI.$('[data-np-name]', root).value = np.name; if (np.nameError) { np.nameError = false; UI.$('[data-np-name]', root).classList.remove('is-invalid'); const er = UI.$('.np-err', root); er && er.remove(); } }
          if (!np.client.trim()) { np.client = 'Bouwbedrijf Kremer'; UI.$('[data-np-client]', root).value = np.client; }
          if (!np.deadline) { np.deadline = '2027-01-20'; UI.$('[data-np-deadline]', root).value = np.deadline; }
          addFiles(list.map((x) => Object.assign({}, x)));
        };
        UI.on(root, 'click', '[data-np-simulate]', (ev) => { ev.preventDefault(); simulate(); });
        UI.on(root, 'keydown', '[data-np-simulate]', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); simulate(); } });
        UI.on(root, 'click', '[data-np-sample]', (ev, el) => {
          ev.preventDefault();
          const kind = el.dataset.npSample;
          const list = kind === 'good' ? SAMPLES.good
            : kind === 'errors' ? SAMPLES.errors.concat(np.files.some((f) => f.name === 'DC_Zwolle_HallB.ifc') ? [] : SAMPLES.good)
            : SAMPLES.errors.slice(0, 3).concat(SAMPLES.good.slice(1));
          if (!np.name.trim() && kind !== 'nomodel') { np.name = 'Hall C – DC Zwolle'; UI.$('[data-np-name]', root).value = np.name; }
          if (!np.client.trim()) { np.client = 'Bouwbedrijf Kremer'; UI.$('[data-np-client]', root).value = np.client; }
          if (!np.deadline) { np.deadline = '2027-01-20'; UI.$('[data-np-deadline]', root).value = np.deadline; }
          const have = new Set(np.files.map((f) => f.name));
          addFiles(list.filter((s) => !have.has(s.name)).map((s) => Object.assign({}, s)));
        });
        UI.on(root, 'click', '[data-np-remove]', (ev, el) => {
          np.files = np.files.filter((f) => f.id !== el.dataset.npRemove);
          // a removed original may un-duplicate another file: re-check duplicates
          np.files.filter((f) => f.status === 'error' && /^Same file as/.test(f.msg)).forEach(processEntry);
          renderFiles();
        });
        UI.on(root, 'click', '[data-np-retry]', (ev, el) => { const f = np.files.find((x) => x.id === el.dataset.npRetry); processEntry(f); renderFiles(); });
        const replacer = UI.$('[data-np-replacer]', root);
        UI.on(root, 'click', '[data-np-replace]', (ev, el) => { replacer.dataset.target = el.dataset.npReplace; replacer.value = ''; replacer.click(); });
        replacer.addEventListener('change', () => {
          const file = replacer.files && replacer.files[0];
          const i = np.files.findIndex((f) => f.id === replacer.dataset.target);
          if (!file || i < 0) return;
          const entry = makeEntry({ name: file.name, size: file.size, file });
          np.files.splice(i, 1, entry);
          processEntry(entry); renderFiles();
        });
        UI.on(root, 'click', '[data-np-show]', (ev, el) => {
          const f = np.files.find((x) => x.id === el.dataset.npShow);
          const names = f.result.unmatchedNames || Array.from({ length: f.result.unmatched }, (_, i) => `P-${9100 + i * 3}.nc1`);
          UI.modal({
            title: `${f.result.unmatched} NC files don't match a part`, width: 480,
            body: `<p class="np-modal-p pj-muted">These files have a part mark that is not in the model. They are skipped; re-export them from Tekla or ignore them.</p>
              <ul class="np-modal-list">${names.map((n) => `<li>${e(n)}</li>`).join('')}</ul>`,
            actions: [{ label: 'Close', kind: 'primary' }],
          });
        });
        UI.on(root, 'click', '[data-np-cancel]', () => {
          const go = () => { resetNewProject(); Router.go('/projects'); };
          if (!np.files.length && !np.name) return go();
          UI.modal({
            title: 'Cancel new project?', body: '<p>The details and files you added are discarded.</p>',
            actions: [{ label: 'Keep editing' }, { label: 'Discard', kind: 'primary', onClick: (close) => { close(); go(); } }],
          });
        });
        UI.on(root, 'click', '[data-np-next]', () => {
          if (!np.name.trim()) {
            np.nameError = true; Router.resolve();
            const n = document.querySelector('[data-np-name]'); n && n.focus();
            return;
          }
          np.step = 'check'; np.panel = null;
          Router.resolve();
        });
        return () => { filesRoot = null; };
      },
    };
  });
})();
