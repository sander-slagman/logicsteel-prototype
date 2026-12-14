/* Boot: init store + shell, register fallback routes, resolve the current hash. Loaded last. */
(function () {
  'use strict';
  Store.init();
  Shell.init();

  // Fallbacks for project tabs that a screen module has not registered (yet)
  const has = (p) => Router.routes.some((r) => r.pattern === p);
  const stub = (tab) => ({ params }) => {
    const p = Store.project(params.pid);
    if (!p) return { redirect: '/projects' };
    return {
      crumbs: [{ label: 'Projects', href: '#/projects' }, { label: p.name }],
      title: p.name, subtitle: `${p.file} · ${p.source} · imported ${UI.fmt.date(p.importedAt)}`,
      tabs: { projectId: p.id, active: tab },
      html: `<div class="todo">The ${tab} screen is not built yet.</div>`,
    };
  };
  ['overview', 'bom', 'model', 'nesting'].forEach((t) => { if (!has('/p/:pid/' + t)) Router.add('/p/:pid/' + t, stub(t)); });
  if (!has('/p/:pid')) Router.add('/p/:pid', ({ params }) => ({ redirect: `/p/${params.pid}/overview` }));
  if (!has('/projects')) Router.add('/projects', () => ({ crumbs: [{ label: 'Projects' }], title: 'Projects', html: '<div class="todo">Projects screen not built yet.</div>' }));
  Router.add('/', () => ({ redirect: '/projects' }));

  window.addEventListener('hashchange', Router.resolve);
  Router.resolve();
})();
