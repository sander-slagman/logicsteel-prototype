/*
 * Core of the prototype: UI helpers, data store, router and app shell.
 * Plain classic scripts (no modules, no build) so the folder works when index.html is opened from disk (file://).
 *
 * Globals defined here: UI, Seed, Store, Router, Shell
 */
(function () {
  'use strict';

  /* ================================================================== UI helpers */
  const UI = {};

  UI.esc = (v) => String(v == null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  /** Tagged template that escapes interpolations unless wrapped with UI.raw(). Arrays are joined. */
  UI.html = (strings, ...vals) => {
    let out = '';
    strings.forEach((s, i) => {
      out += s;
      if (i < vals.length) out += UI._val(vals[i]);
    });
    return UI.raw(out);
  };
  UI._val = (v) => {
    if (v == null || v === false) return '';
    if (Array.isArray(v)) return v.map(UI._val).join('');
    if (v && v.__raw) return v.__raw;
    return UI.esc(v);
  };
  UI.raw = (s) => ({ __raw: String(s), toString() { return this.__raw; } });
  UI.str = (v) => UI._val(v);
  /** Treat a plain string as trusted HTML (view.html, view.panel, modal body); UI.raw passes through */
  UI.asHtml = (v) => (v == null || v === false ? '' : v.__raw != null ? v.__raw : Array.isArray(v) ? v.map(UI.asHtml).join('') : String(v));

  /** <img> for an icon in assets/icons (name without .svg), or a path containing "/" */
  UI.icon = (name, size, extra) => {
    const src = name.includes('/') ? name : 'assets/icons/' + name + '.svg';
    const s = size ? ` width="${size}" height="${size}" style="width:${size}px;height:${size}px"` : '';
    return UI.raw(`<img src="${src}" alt=""${s}${extra ? ' ' + extra : ''}>`);
  };

  /** Button. kind: primary | secondary | tertiary. href makes it a link. attrs: raw attribute string */
  UI.button = ({ label, kind = 'secondary', icon, href, attrs = '', size, disabled, className } = {}) => {
    const cls = `btn btn--${kind}${size ? ' btn--' + size : ''}${disabled ? ' is-disabled' : ''}${className ? ' ' + className : ''}`;
    const inner = `${icon ? UI.icon(icon) : ''}<span>${UI.esc(label)}</span>`;
    return UI.raw(href
      ? `<a class="${cls}" href="${href}" ${attrs}>${inner}</a>`
      : `<button type="button" class="${cls}" ${disabled ? 'disabled' : ''} ${attrs}>${inner}</button>`);
  };

  UI.badge = (label, tone = 'neutral') => UI.raw(`<span class="badge badge--${tone}">${UI.esc(label)}</span>`);

  UI.fmt = {
    num: (n) => Number(n).toLocaleString('en-GB'),
    tonnes: (kg) => (kg / 1000).toFixed(1) + ' t',
    bytes: (b) => b > 1e9 ? (b / 1e9).toFixed(1) + ' GB' : b > 1e6 ? (b / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1e3)) + ' KB',
    date: (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }),
    dateShort: (d) => new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' }),
    relative: (d) => {
      const days = Math.round((Date.now() - new Date(d).getTime()) / 864e5);
      if (days <= 0) return 'today';
      if (days === 1) return 'yesterday';
      if (days < 7) return days + ' days ago';
      if (days < 14) return 'last week';
      if (days < 60) return Math.round(days / 7) + ' weeks ago';
      return Math.round(days / 30) + ' months ago';
    },
  };

  UI.uid = (prefix = 'id') => prefix + '-' + Math.random().toString(36).slice(2, 9);
  UI.$ = (sel, root = document) => root.querySelector(sel);
  UI.$$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  /** Delegated event: UI.on(root, 'click', '[data-x]', (e, el) => ...) */
  UI.on = (root, type, sel, fn) => root.addEventListener(type, (e) => {
    const el = e.target.closest(sel);
    if (el && root.contains(el)) fn(e, el);
  });

  UI.toast = (msg, tone) => {
    let host = UI.$('.toasts');
    if (!host) { host = document.createElement('div'); host.className = 'toasts'; document.body.appendChild(host); }
    const t = document.createElement('div');
    t.className = 'toast' + (tone ? ' toast--' + tone : '');
    t.textContent = msg;
    host.appendChild(t);
    while (host.children.length > 3) host.firstChild.remove();
    setTimeout(() => t.remove(), 3200);
  };

  /**
   * Modal dialog. Returns { el, close }. actions: [{label, kind, onClick(close) }]
   * body may be a string of HTML (already escaped) or UI.raw.
   */
  UI.modal = ({ title, body = '', actions = [], width, onClose } = {}) => {
    const scrim = document.createElement('div');
    scrim.className = 'scrim';
    scrim.innerHTML = `<div class="modal" role="dialog" aria-modal="true" ${width ? `style="width:${width}px"` : ''}>
      <div class="modal__head"><h2 class="modal__title">${UI.esc(title)}</h2>
        <button class="icon-btn" data-close aria-label="Close">✕</button></div>
      <div class="modal__body">${UI.asHtml(body)}</div>
      ${actions.length ? `<div class="modal__foot">${actions.map((a, i) =>
        `<button type="button" class="btn btn--${a.kind || 'secondary'}" data-action="${i}">${UI.esc(a.label)}</button>`).join('')}</div>` : ''}
    </div>`;
    const opener = document.activeElement;
    const close = () => {
      scrim.remove(); document.removeEventListener('keydown', onKey); onClose && onClose();
      if (opener && opener.isConnected && opener.focus) opener.focus({ preventScroll: true });
    };
    const onKey = (e) => {
      if (e.key === 'Escape') return close();
      // Enter = primary action, unless typing in a textarea/select or a button already has focus (it clicks itself)
      if (e.key === 'Enter' && !e.shiftKey && scrim.contains(document.activeElement) && !/^(TEXTAREA|SELECT|BUTTON|A)$/.test(document.activeElement.tagName)) {
        const primary = scrim.querySelector('.modal__foot .btn--primary:not([disabled])');
        if (primary) { e.preventDefault(); primary.click(); }
      }
    };
    scrim.addEventListener('click', (e) => {
      if (e.target === scrim || e.target.closest('[data-close]')) return close();
      const b = e.target.closest('[data-action]');
      if (b) { const a = actions[+b.dataset.action]; a.onClick ? a.onClick(close, scrim) : close(); }
    });
    document.addEventListener('keydown', onKey);
    document.body.appendChild(scrim);
    // focus the first field, else the primary button (callers may move focus afterwards)
    setTimeout(() => {
      if (scrim.contains(document.activeElement)) return;
      const first = scrim.querySelector('.modal__body input:not([type=hidden]):not([disabled]), .modal__body select, .modal__body textarea') || scrim.querySelector('.modal__foot .btn--primary') || scrim.querySelector('[data-close]');
      if (first) first.focus({ preventScroll: true });
    }, 0);
    return { el: scrim, close };
  };

  /** Simulated async work (uploads, calculations). Calls onTick(0..1) and resolves after ms. */
  /**
   * Steel loader (js/steel-loaders.js): UI.loader(el, 'assembly' | 'plate' | 'beam', { label }) → loader with
   * setProgress(0–100), setLabel(), destroy(). Loaders whose element leaves the page are destroyed automatically.
   */
  const liveLoaders = [];
  let loaderSweep = null;
  /** Caption for the beam/plate steel loader from a nesting job, e.g. "HEA 400  ·  S355J2" / "PLATE  ·  PL 12  ·  S355J2" */
  UI.loaderCaption = (job) => {
    if (!job || !job.material) return undefined;
    const txt = String(job.material).replace(/\s*·\s*/g, '  ·  ').toUpperCase();
    return job.kind === 'plate' && !/^PL/.test(txt) ? 'PLATE  ·  ' + txt : txt;
  };
  UI.loader = (el, type, opts) => {
    if (!el || !window.SteelLoaders3D) return { setProgress() { return this; }, setLabel() { return this; }, destroy() {}, reset() { return this; } };
    const l = SteelLoaders3D.create(el, type, Object.assign({ sway: 6 }, opts));
    l._gone = 0;
    liveLoaders.push(l);
    if (!loaderSweep) loaderSweep = setInterval(() => {
      for (let i = liveLoaders.length - 1; i >= 0; i--) {
        const x = liveLoaders[i];
        x._gone = x.root.isConnected ? 0 : x._gone + 1;
        if (x._gone >= 2) { x.destroy(); liveLoaders.splice(i, 1); }
      }
      if (!liveLoaders.length) { clearInterval(loaderSweep); loaderSweep = null; }
    }, 500);
    return l;
  };

  UI.simulate = (ms, onTick) => new Promise((resolve) => {
    // setInterval (not requestAnimationFrame) so progress keeps running in background tabs
    const start = Date.now();
    onTick && onTick(0);
    const t = setInterval(() => {
      const p = Math.max(0, Math.min(1, (Date.now() - start) / ms));
      onTick && onTick(p);
      if (p >= 1) { clearInterval(t); resolve(); }
    }, 40);
  });

  /* ================================================================== Seed + Store */
  /**
   * Seed data is registered per area by data/*.js files: Seed.register('projects', [...]).
   * The Store keeps one DB object in localStorage. Keys missing from storage are filled from the seed,
   * so adding a new seed file never needs a reset. Store.reset() restores everything.
   */
  const Seed = { _data: {} };
  Seed.register = (key, value) => { Seed._data[key] = value; };
  Seed.clone = () => JSON.parse(JSON.stringify(Seed._data));

  const STORAGE_KEY = 'logicsteel-proto-v1';
  /** Bump when data/*.js changes in a way old saved demo data would contradict */
  const SEED_VERSION = 2;
  const Store = { db: null, _subs: [] };
  Store.init = () => {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null'); } catch (e) { saved = null; }
    if (saved && saved._seed !== SEED_VERSION) saved = null; // demo data changed since this browser last saved it
    
    const seed = Seed.clone();
    Store.db = Object.assign(seed, saved || {});
    Store.db._seed = SEED_VERSION;
    // fill keys that exist in seed but not in saved
    Object.keys(Seed._data).forEach((k) => { if (Store.db[k] === undefined) Store.db[k] = JSON.parse(JSON.stringify(Seed._data[k])); });
    // phase colours changed (phases 1–4: green, purple, yellow, blue): move seeded phases still on an old default colour
    const OLD = ['#1f5fa8', '#2f80ed', '#5aa3e8', '#8b5cf6', '#f59e0b', '#16a36a'];
    (Seed._data.projects || []).forEach((sp) => {
      const p = (Store.db.projects || []).find((x) => x.id === sp.id);
      if (p && p !== sp) (p.phases || []).forEach((ph) => {
        const s = (sp.phases || []).find((x) => x.id === ph.id);
        if (s && s.color !== ph.color && OLD.includes(String(ph.color).toLowerCase()) && !OLD.includes(s.color)) ph.color = s.color;
      });
    });
  };
  Store.save = () => {
    // storage can be missing (sandboxed/hosted preview): the prototype then simply runs in memory
    Store.saveFailed = false;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(Store.db)); }
    catch (e) { Store.saveFailed = Store.hasStorage; console.warn('Store: could not persist', e); }
    Store._subs.forEach((fn) => fn(Store.db));
  };
  /** Store.update(db => { db.projects.push(...) }) mutates and persists */
  Store.update = (fn) => { fn(Store.db); Store.save(); };
  Store.get = (key) => Store.db[key];
  Store.subscribe = (fn) => Store._subs.push(fn);
  Store.reset = () => { try { localStorage.removeItem(STORAGE_KEY); } catch (e) { /* no storage */ } Store.init(); Store.save(); };
  Store.hasStorage = (() => { try { const k = '__ls_test'; localStorage.setItem(k, '1'); localStorage.removeItem(k); return true; } catch (e) { return false; } })();
  /** Export / import the whole DB as JSON (handy for sharing a demo state) */
  Store.exportJSON = () => JSON.stringify(Store.db, null, 2);
  Store.importJSON = (txt) => { Store.db = JSON.parse(txt); Store.save(); };

  // Convenience lookups used across screens
  Store.project = (id) => (Store.db.projects || []).find((p) => p.id === id);

  /* ================================================================== Router */
  /**
   * Hash router. Router.add('/p/:pid/bom', handler). Handler receives ctx { params, query, path }
   * and returns a view object (see Shell.render). Router.go('/projects') navigates.
   */
  const Router = { routes: [], notFound: null };
  Router.add = (pattern, handler) => {
    const keys = [];
    const re = new RegExp('^' + pattern.replace(/\/:(\w+)/g, (_, k) => { keys.push(k); return '/([^/]+)'; }) + '/?$');
    Router.routes.push({ pattern, re, keys, handler });
  };
  Router.parse = () => {
    const h = location.hash.replace(/^#/, '') || '/projects';
    const [path, qs] = h.split('?');
    const query = Object.fromEntries(new URLSearchParams(qs || ''));
    return { path, query };
  };
  Router.go = (to, { replace } = {}) => {
    const h = '#' + to;
    if (replace) history.replaceState(null, '', h); else location.hash = h;
    if (replace || location.hash === h) Router.resolve();
  };
  /** Merge query params into the current route and re-render without a new history entry */
  Router.setQuery = (patch, { push } = {}) => {
    const { path, query } = Router.parse();
    const q = Object.assign({}, query, patch);
    Object.keys(q).forEach((k) => (q[k] == null || q[k] === '') && delete q[k]);
    const s = new URLSearchParams(q).toString();
    Router.go(path + (s ? '?' + s : ''), { replace: !push });
  };
  Router.resolve = () => {
    const { path, query } = Router.parse();
    for (const r of Router.routes) {
      const m = path.match(r.re);
      if (m) {
        const params = {};
        r.keys.forEach((k, i) => (params[k] = decodeURIComponent(m[i + 1])));
        return Shell.render(r.handler({ params, query, path }), { path, query, params });
      }
    }
    Shell.render(Router.notFound ? Router.notFound({ path, query }) : {
      crumbs: [{ label: 'Not found' }], title: 'Not found', html: `<div class="todo">No screen for <code>${UI.esc(path)}</code></div>`,
    });
  };

  /* ================================================================== Shell */
  /**
   * View object returned by route handlers:
   * {
   *   nav: 'projects',                       // active side-nav item (only one for now)
   *   crumbs: [{label, href}],               // breadcrumb, last = current page
   *   title, subtitle,                       // page header
   *   tabs: { projectId, active }            // project tabs: overview | bom | model | nesting
   *   actions: UI.raw / html string          // right side of page header
   *   header: false                          // hide page header entirely (custom header in html)
   *   html: string | UI.raw                  // content area
   *   contentClass: 'content--flush'         // extra class on .content (e.g. no padding)
   *   panel: string | UI.raw                 // optional right panel (504px, full height under top nav)
   *   mount(root) / unmount()                // wire up events after render; cleanup before next route
   * }
   */
  const Shell = { _unmount: null };
  Shell.TABS = [
    { id: 'overview', label: 'Overview', path: 'overview' },
    { id: 'bom', label: 'BOM', path: 'bom' },
    { id: 'model', label: 'Model', path: 'model' },
    { id: 'nesting', label: 'Nesting', path: 'nesting' },
  ];

  Shell.sidenav = () => {
    const prefs = Store.db.prefs || {};
    const projects = Store.db.projects || [];
    const pinned = (prefs.pinned || []).map((id) => projects.find((p) => p.id === id)).filter(Boolean);
    const recent = (prefs.recent || []).filter((id) => !(prefs.pinned || []).includes(id))
      .map((id) => projects.find((p) => p.id === id)).filter(Boolean).slice(0, 3);
    const current = Router.parse().path.split('/')[2];
    const link = (p, isPinned) => `<a class="sidenav__link ${current === p.id ? 'is-active' : ''}" href="#/p/${p.id}/overview" title="${UI.esc(p.name)}">
        <span>${UI.esc(p.name)}</span>
        <button class="sidenav__pin" data-pin="${p.id}" title="${isPinned ? 'Unpin' : 'Pin'}">${isPinned ? 'Unpin' : 'Pin'}</button></a>`;
    return `
      <div class="sidenav__logo"><a href="#/projects"><img src="assets/logo.svg" alt="LogicSteel"></a></div>
      <div class="sidenav__overline">Nesting</div>
      <a class="sidenav__item ${Router.parse().path.startsWith('/p') || Router.parse().path.startsWith('/projects') || Router.parse().path.startsWith('/new') ? 'is-active' : ''}" href="#/projects">
        ${UI.icon('file-lines')}<span>Projects</span></a>
      <div class="sidenav__group">
        ${pinned.length ? `<div class="sidenav__label">Pinned</div>${pinned.map((p) => link(p, true)).join('')}` : ''}
        ${recent.length ? `<div class="sidenav__label sidenav__label--recent">Recent</div>${recent.map((p) => link(p, false)).join('')}` : ''}
      </div>
      <div class="sidenav__footer">
        <span>Prototype · placeholder data</span>
        <button data-reset-demo>Reset demo data</button>
      </div>
      <button class="sidenav__collapse" data-collapse aria-label="Collapse navigation">${UI.icon('arrow-left-to-line')}</button>`;
  };

  Shell.topnav = (crumbs = []) => {
    const parts = crumbs.map((c, i) => i < crumbs.length - 1
      ? `<a href="${c.href}">${UI.esc(c.label)}</a><span class="breadcrumb__sep">/</span>`
      : `<span class="breadcrumb__current">${UI.esc(c.label)}</span>`).join('');
    return `<nav class="breadcrumb">${parts}</nav>
      <div class="topnav__spacer"></div>
      <div class="topnav__actions">
        <button class="topnav__icon" data-popover="notifications" title="Notifications">${UI.icon('bell')}${Shell.unread() ? '<span class="topnav__dot"></span>' : ''}</button>
        <a class="topnav__icon topnav__icon--gear" href="#/settings" title="Settings">${UI.icon('gear')}</a>
        <button class="topnav__avatar" data-popover="account" title="Account"><img src="assets/avatar.png" alt=""><span class="chev">${UI.icon('chevron-down')}</span></button>
      </div>`;
  };

  Shell.header = (v) => {
    if (v.header === false) return '';
    const tabs = v.tabs ? `<nav class="page-header__tabs">${Shell.TABS.map((t) =>
      `<a class="page-header__tab ${t.id === v.tabs.active ? 'is-active' : ''}" href="#/p/${v.tabs.projectId}/${t.path}">${t.label}</a>`).join('')}</nav>` : '';
    return `<header class="page-header">
      <div class="page-header__grid"></div>
      <div class="page-header__title-block">
        <img class="page-header__tick" src="assets/cut-tick.svg" alt="">
        <h1 class="page-header__title">${UI.esc(v.title || '')}</h1>
        ${v.subtitle ? `<div class="page-header__subtitle">${UI.esc(v.subtitle)}</div>` : ''}
      </div>
      ${tabs}
      <div class="page-header__spacer"></div>
      <div class="page-header__actions">${UI.asHtml(v.actions !== undefined || !v.tabs ? v.actions
        : UI.button({ label: 'Project settings', kind: 'tertiary', icon: 'settings-sliders', href: `#/p/${v.tabs.projectId}/settings`,
          className: 'page-header__settings', attrs: `title="Project settings"${/\/settings$/.test(Router.parse().path) ? ' aria-current="page"' : ''}` }))}</div>
    </header>`;
  };

  Shell.render = (view, route) => {
    if (Shell._unmount) { try { Shell._unmount(); } catch (e) { console.error(e); } Shell._unmount = null; }
    if (!view) return;
    if (view.redirect) return Router.go(view.redirect, { replace: true });
    const app = UI.$('#app');
    app.classList.toggle('is-collapsed', !!(Store.db.prefs && Store.db.prefs.navCollapsed));
    UI.$('.sidenav', app).innerHTML = Shell.sidenav();
    UI.$('.topnav', app).innerHTML = Shell.topnav(view.crumbs);
    // Fresh .body element per render so listeners attached in a previous mount() can never pile up
    const oldBody = UI.$('.body', app);
    const body = oldBody.cloneNode(false);
    oldBody.replaceWith(body);
    body.innerHTML = `<div class="body__main">${Shell.header(view)}
        <main class="content ${view.contentClass || ''}">${UI.asHtml(view.html)}</main></div>
      ${view.panel ? `<aside class="body__panel ${view.panelClass || ''}">${UI.asHtml(view.panel)}</aside>` : ''}`;
    body.classList.toggle('has-panel', !!view.panel);
    document.title = (view.title ? view.title + ' · ' : '') + 'LogicSteel prototype';
    if (!view.keepScroll) window.scrollTo(0, 0);
    if (view.mount) {
      const res = view.mount(body, route);
      if (typeof res === 'function') Shell._unmount = res;
    }
    if (view.unmount) Shell._unmount = view.unmount;
  };

  /** Track a project as recently opened (feeds the side nav "Recent" list and "Opened x ago") */
  Shell.touchProject = (id) => {
    const p = Store.project(id);
    if (!p) return;
    Store.db.prefs = Store.db.prefs || { pinned: [], recent: [] };
    const r = (Store.db.prefs.recent || []).filter((x) => x !== id);
    r.unshift(id);
    Store.db.prefs.recent = r.slice(0, 8);
    p.openedAt = new Date().toISOString();
    Store.save();
  };

  Shell.init = () => {
    const app = UI.$('#app');
    UI.on(app, 'click', '[data-collapse]', () => {
      Store.update((db) => { db.prefs.navCollapsed = !db.prefs.navCollapsed; });
      app.classList.toggle('is-collapsed', !!Store.db.prefs.navCollapsed);
    });
    UI.on(app, 'click', '[data-pin]', (e, el) => {
      e.preventDefault(); e.stopPropagation();
      const id = el.dataset.pin;
      Store.update((d) => {
        const p = d.prefs.pinned || (d.prefs.pinned = []);
        const i = p.indexOf(id);
        i >= 0 ? p.splice(i, 1) : p.push(id);
      });
      UI.$('.sidenav', app).innerHTML = Shell.sidenav();
    });
    UI.on(app, 'click', '[data-reset-demo]', () => {
      UI.modal({
        title: 'Reset demo data?',
        body: '<p>All changes made in this browser (uploaded projects, edits, nesting jobs) are removed and the original placeholder data comes back.</p>',
        actions: [{ label: 'Cancel' }, { label: 'Reset', kind: 'primary', onClick: (close) => { close(); Store.reset(); Router.go('/projects'); UI.toast('Demo data reset'); } }],
      });
    });
    UI.on(app, 'click', '[data-popover]', (e, el) => { e.stopPropagation(); Shell.popover(el); });
    document.addEventListener('click', (e) => { if (!e.target.closest('.popover')) Shell.closePopover(); });
    window.addEventListener('hashchange', () => Shell.closePopover());
  };

  /* ---------- Top-nav popovers: notifications + account menu ---------- */
  Shell.unread = () => (Store.db.nestingJobs || []).some((j) => j.status === 'review' && !(Store.db.prefs.seenNotifications || []).includes(j.id));
  Shell.closePopover = () => { const p = UI.$('.popover'); if (p) p.remove(); };
  Shell.popover = (anchor) => {
    const kind = anchor.dataset.popover;
    const open = UI.$('.popover');
    Shell.closePopover();
    if (open && open.dataset.kind === kind) return;
    const pop = document.createElement('div');
    pop.className = 'popover popover--' + kind;
    pop.dataset.kind = kind;
    if (kind === 'account') {
      pop.innerHTML = `<div class="popover__user"><img src="assets/avatar.png" alt=""><div><strong>S. de Vries</strong><span>Work preparation · demo account</span></div></div>
        <a class="popover__item" href="#/account">Account settings</a>
        <a class="popover__item" href="#/settings">Application settings</a>
        <a class="popover__item" href="#/settings/machines">Machines</a>
        <button class="popover__item" data-help>Help &amp; documentation</button>
        <div class="popover__sep"></div>
        <button class="popover__item" data-signout>Sign out</button>`;
    } else {
      const jobs = (Store.db.nestingJobs || []).slice().sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      const items = jobs.filter((j) => ['review', 'rejected', 'approved', 'sent', 'calculating'].includes(j.status)).slice(0, 6).map((j) => {
        const p = Store.project(j.projectId) || { name: '' };
        const s = (window.Data && Data.JOB_STATUS[j.status]) || { label: j.status };
        return `<a class="popover__note" href="#/p/${j.projectId}/nesting/${j.id}"><span class="popover__note-dot popover__note-dot--${j.status}"></span>
          <span><strong>${UI.esc(j.id)}</strong> · ${UI.esc(s.label)}<br><small>${UI.esc(p.name)} · ${UI.fmt.relative(j.createdAt)}</small></span></a>`;
      }).join('');
      pop.innerHTML = `<div class="popover__head"><strong>Notifications</strong><button class="link" data-mark-read>Mark all as read</button></div>${items || '<div class="popover__empty">No notifications</div>'}`;
    }
    document.body.appendChild(pop);
    const r = anchor.getBoundingClientRect();
    pop.style.top = r.bottom + 8 + 'px';
    pop.style.right = Math.max(8, window.innerWidth - r.right) + 'px';
    pop.addEventListener('click', (e) => {
      if (e.target.closest('[data-mark-read]')) {
        Store.update((d) => { d.prefs.seenNotifications = (d.nestingJobs || []).map((j) => j.id); });
        UI.$$('.topnav__dot').forEach((x) => x.remove());
        Shell.closePopover();
      } else if (e.target.closest('[data-signout]')) {
        Shell.closePopover(); UI.toast('Signed out (prototype: nothing happens)');
      } else if (e.target.closest('[data-help]')) {
        Shell.closePopover(); UI.toast('Documentation is not part of this prototype');
      } else if (e.target.closest('a')) Shell.closePopover();
    });
  };

  window.UI = UI;
  window.Seed = Seed;
  window.Store = Store;
  window.Router = Router;
  window.Shell = Shell;
})();
