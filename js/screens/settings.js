/*
 * Settings screens (no Figma design: inferred from the design language).
 *   #/settings/:section   application settings (general, machines, stock, profiles, users, integrations)
 *   #/account             personal account settings
 *   #/p/:pid/settings     project settings (details save + archive/delete work, rest is visual only)
 * Mostly non-functional: inputs and toggles respond, "Save" shows a toast.
 */
(function () {
  'use strict';
  const { html, esc } = UI;

  const SECTIONS = [
    { id: 'general', label: 'General', desc: 'Company, units and defaults' },
    { id: 'machines', label: 'Machines', desc: 'Connected Voortman machines' },
    { id: 'stock', label: 'Stock & materials', desc: 'Stock lengths, plates and grades' },
    { id: 'profiles', label: 'Profile mapping', desc: 'Map CAD profile names to stock' },
    { id: 'users', label: 'Users & roles', desc: 'Who can approve nesting jobs' },
    { id: 'integrations', label: 'Integrations', desc: 'CAD, ERP and MES connections' },
  ];

  /* ---------- small form helpers ---------- */
  /** label the row's control for screen readers (the visible label is not a <label for>) */
  const named = (label, control) => String(control).replace(/<(input|select)\b(?![^>]*aria-label)/, `<$1 aria-label="${esc(label)}"`);
  const row = (label, control, hint) => `<div class="st-row"><div class="st-row__label"><span>${esc(label)}</span>${hint ? `<small>${esc(hint)}</small>` : ''}</div><div class="st-row__control">${named(label, control)}</div></div>`;
  const input = (value, attrs = '') => `<input class="input" value="${esc(value)}" ${attrs}>`;
  const select = (opts, value, attrs = '') => `<select class="select" ${attrs}>${opts.map((o) => `<option ${o === value ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
  const toggle = (on, attrs = '') => `<label class="st-toggle"><input type="checkbox" ${on ? 'checked' : ''} ${attrs}><span></span></label>`;
  const card = (title, body, desc, extra = '') => `<section class="card st-card"><header class="st-card__head"><div><h2>${esc(title)}</h2>${desc ? `<p>${esc(desc)}</p>` : ''}</div>${extra}</header>${body}</section>`;
  const saveBar = (label = 'Save changes') => `<div class="st-savebar">${UI.button({ label: 'Cancel', kind: 'tertiary', attrs: 'data-st-cancel' })}${UI.button({ label, kind: 'primary', attrs: 'data-st-save' })}</div>`;

  const layout = (nav, body) => `<div class="st-layout"><nav class="st-nav card">${nav}</nav><div class="st-body">${body}</div></div>`;

  const commonMount = (root) => {
    UI.on(root, 'click', '[data-st-save]', () => UI.toast('Settings saved', 'success'));
    UI.on(root, 'click', '[data-st-cancel]', () => { Router.resolve(); UI.toast('Changes discarded'); });
    UI.on(root, 'click', '[data-st-fake]', (e, el) => UI.toast(el.dataset.stFake));
  };

  const ICON_BAR = '<svg width="22" height="22" viewBox="0 0 22 22" fill="none" aria-hidden="true"><path d="M5 4h12M5 18h12M11 4v14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  const ICON_PLATE = '<svg width="22" height="22" viewBox="0 0 22 22" fill="none" aria-hidden="true"><rect x="3.5" y="5.5" width="15" height="11" rx="1" stroke="currentColor" stroke-width="1.6"/><circle cx="8" cy="11" r="2" stroke="currentColor" stroke-width="1.4"/><path d="M12.5 9h3.5v4h-3.5z" stroke="currentColor" stroke-width="1.4"/></svg>';

  /* ---------- application settings sections ---------- */
  const sectionBody = {
    general: () => card('Company', [
      row('Company name', input('Voortman Steel Construction')),
      row('Default units', select(['Millimetres (mm)', 'Inches (in)'], 'Millimetres (mm)')),
      row('Weight units', select(['Kilogram / tonne', 'Pound / ton'], 'Kilogram / tonne')),
      row('Language', select(['English', 'Nederlands', 'Deutsch'], 'English')),
      row('Date format', select(['DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD'], 'DD/MM/YYYY')),
    ].join('')) + card('Nesting defaults', [
      row('Default kerf (saw)', input('3', 'type="number"') + '<span class="st-unit">mm</span>'),
      row('Default kerf (plate)', input('2', 'type="number"') + '<span class="st-unit">mm</span>'),
      row('Minimum remnant length', input('1000', 'type="number"') + '<span class="st-unit">mm</span>', 'Shorter offcuts are counted as scrap'),
      row('Target efficiency', input('85', 'type="number"') + '<span class="st-unit">%</span>', 'Jobs below this are flagged for review'),
      row('Require approval before sending to machine', toggle(true)),
      row('Group jobs by phase automatically', toggle(true)),
    ].join('')) + saveBar(),

    machines: () => {
      const machines = Store.db.machines || [];
      const list = machines.map((m, i) => `<div class="st-machine">
          <div class="st-machine__icon">${m.kind === 'plate' ? ICON_PLATE : ICON_BAR}</div>
          <div class="st-machine__main"><strong>${esc(m.name)}</strong><span>${esc(m.type)} · ${m.kind === 'plate' ? 'Plates up to 3,000 × 12,000 mm' : 'Bars up to 18,000 mm'}</span></div>
          ${UI.badge(i === 1 ? 'Idle' : 'Online', i === 1 ? 'neutral' : 'success')}
          <span class="st-muted">${i === 1 ? 'Last job 2 h ago' : 'Queue: ' + (i + 2) + ' jobs'}</span>
          ${UI.button({ label: 'Configure', kind: 'secondary', size: 'sm', attrs: `data-st-fake="Machine configuration is not part of this prototype"` })}
        </div>`).join('');
      return card('Machines', list, 'Machines receive approved nesting jobs as NC files.',
        UI.button({ label: 'Add machine', kind: 'secondary', icon: 'plus', size: 'sm', attrs: 'data-st-fake="Adding machines is not part of this prototype"' }).toString())
        + card('NC export', [
          row('NC format', select(['DSTV (.nc1)', 'DSTV+ ', 'Voortman XML'], 'DSTV (.nc1)')),
          row('Export folder', input('\\\\fileserver\\production\\nc')),
          row('Include part marking', toggle(true)),
          row('Send directly via VACAM', toggle(true), 'Otherwise files are only downloaded'),
        ].join('')) + saveBar();
    },

    stock: () => {
      const bars = [['IPE 450', 'S355J2', '12,000 / 15,000 / 18,000', 46], ['HEA 400', 'S355J2', '12,000 / 15,000', 31], ['HEA 200', 'S355J2', '12,000', 0],
        ['UNP 160', 'S355J2', '6,000 / 12,000', 88], ['RHS 120×80×5', 'S235JR', '6,000 / 12,000', 24], ['L 100×10', 'S235JR', '6,000', 52]];
      const plates = [['PL 10', 'S355J2', '2,000 × 6,000', 14], ['PL 12', 'S355J2', '2,000 × 6,000', 9], ['PL 25', 'S355J2', '2,500 × 6,000', 4]];
      const t = (rows, cols) => `<table class="table st-table"><thead><tr>${cols.map((c) => `<th>${c}</th>`).join('')}<th></th></tr></thead><tbody>${rows.map((r) =>
        `<tr>${r.map((v, i) => `<td>${i === 3 ? (v ? v + ' in stock' : UI.badge('Not stocked', 'warning')) : esc(v)}</td>`).join('')}<td class="st-right"><button type="button" class="icon-btn" title="Edit ${esc(r[0])}" aria-label="Edit ${esc(r[0])}" data-st-fake="Editing stock is not part of this prototype">⋯</button></td></tr>`).join('')}</tbody></table>`;
      return card('Bar stock', t(bars, ['Profile', 'Grade', 'Stock lengths (mm)', 'Availability']), 'Lengths the nesting engine may use for bars.',
        UI.button({ label: 'Add profile', kind: 'secondary', icon: 'plus', size: 'sm', attrs: 'data-st-fake="Not part of this prototype"' }).toString())
        + card('Plate stock', t(plates, ['Thickness', 'Grade', 'Sheet size (mm)', 'Availability']))
        + card('Material grades', [row('Accepted substitutes for S235JR', select(['S355J2', 'None'], 'S355J2')), row('Allow mixing grades in one job', toggle(false))].join('')) + saveBar();
    },

    profiles: () => {
      const maps = [['HE400A', 'HEA 400', 'Tekla'], ['IPE450', 'IPE 450', 'Tekla'], ['U160', 'UNP 160', 'Tekla'], ['HEA200', '—', 'Tekla'], ['RHS120*80*5', 'RHS 120×80×5', 'Tekla'], ['PL25*300', 'PL 25', 'Tekla']];
      return card('Profile mapping', `<table class="table st-table"><thead><tr><th>Name in CAD file</th><th>Maps to stock profile</th><th>Source</th></tr></thead><tbody>${maps.map(([a, b, c]) =>
        `<tr><td><code>${esc(a)}</code></td><td>${select(['—', 'HEA 400', 'HEA 200', 'IPE 450', 'UNP 160', 'RHS 120×80×5', 'PL 25'], b, 'style="height:32px"')}</td><td>${esc(c)}</td></tr>`).join('')}</tbody></table>`,
        'Mappings are applied automatically on import. Unmapped profiles show an import warning.') + saveBar();
    },

    users: () => {
      const users = [['S. de Vries', 'Work preparation', 'Admin'], ['M. Jansen', 'Production lead', 'Approver'], ['R. Bakker', 'Operator V808', 'Operator'], ['L. Visser', 'Engineering', 'Viewer']];
      return card('Users', `<table class="table st-table"><thead><tr><th>Name</th><th>Function</th><th>Role</th><th>Last active</th></tr></thead><tbody>${users.map(([n, f, r], i) =>
        `<tr><td><strong>${esc(n)}</strong></td><td>${esc(f)}</td><td>${select(['Admin', 'Approver', 'Planner', 'Operator', 'Viewer'], r, 'style="height:32px"')}</td><td class="st-muted">${['Now', '1 h ago', 'Yesterday', '3 days ago'][i]}</td></tr>`).join('')}</tbody></table>`,
        'Approvers can approve or decline nesting jobs.', UI.button({ label: 'Invite user', kind: 'secondary', icon: 'plus', size: 'sm', attrs: 'data-st-fake="Invitations are not part of this prototype"' }).toString())
        + card('Roles', ['Admin: all settings, all projects', 'Approver: approve / decline nesting jobs, send to machine', 'Planner: import projects, edit phases, create nesting jobs', 'Operator: view jobs, download NC files', 'Viewer: read only']
          .map((r) => { const [role, what] = r.split(': '); return `<div class="st-row st-row--role"><strong>${esc(role)}</strong><span>${esc(what.charAt(0).toUpperCase() + what.slice(1))}</span></div>`; }).join('')) + saveBar();
    },

    integrations: () => {
      const items = [['Tekla Structures', 'Import IFC / Tekla models directly from a Tekla model share', true], ['Autodesk Advance Steel', 'Import via IFC export', false],
        ['ERP (Ridder iQ)', 'Sync stock levels and purchase orders', true], ['VACAM', 'Send NC files to Voortman machines', true], ['MES feedback', 'Receive produced-part feedback from machines', false]];
      return card('Integrations', items.map(([n, d, on]) => `<div class="st-integration"><div><strong>${esc(n)}</strong><span>${esc(d)}</span></div>
          ${on ? UI.badge('Connected', 'success') : UI.badge('Not connected', 'neutral')}${toggle(on, `aria-label="${esc(n)} connection"`)}</div>`).join('')) + saveBar();
    },
  };

  Router.add('/settings', () => ({ redirect: '/settings/general' }));
  Router.add('/settings/:section', ({ params }) => {
    const sec = SECTIONS.find((s) => s.id === params.section) || SECTIONS[0];
    const nav = SECTIONS.map((s) => `<a class="st-nav__item ${s.id === sec.id ? 'is-active' : ''}" href="#/settings/${s.id}"><strong>${s.label}</strong><span>${s.desc}</span></a>`).join('');
    return {
      crumbs: [{ label: 'Settings', href: '#/settings' }, { label: sec.label }],
      title: 'Settings',
      html: layout(nav, sectionBody[sec.id]()),
      mount: commonMount,
    };
  });

  /* ---------- account ---------- */
  Router.add('/account', () => ({
    crumbs: [{ label: 'Account settings' }],
    title: 'Account settings',
    html: layout(`<a class="st-nav__item is-active" href="#/account"><strong>Profile</strong><span>Name, language, notifications</span></a>
        <a class="st-nav__item" href="#/settings/general"><strong>Application settings</strong><span>Company-wide settings</span></a>`,
      card('Profile', `<div class="st-profile"><img src="assets/avatar.png" alt=""><div>${UI.button({ label: 'Change photo', kind: 'secondary', size: 'sm', attrs: 'data-st-fake="Not part of this prototype"' })}</div></div>`
        + [row('Name', input('S. de Vries')), row('E-mail', input('s.devries@example.com', 'type="email"')), row('Function', input('Work preparation')),
          row('Language', select(['English', 'Nederlands', 'Deutsch'], 'English'))].join(''))
      + card('Notifications', [row('Nesting job ready for review', toggle(true)), row('Nesting job approved or declined', toggle(true)),
        row('Import finished with warnings', toggle(true)), row('Daily summary e-mail', toggle(false))].join(''))
      + card('Security', [row('Password', UI.button({ label: 'Change password', kind: 'secondary', size: 'sm', attrs: 'data-st-fake="Not part of this prototype"' }).toString()),
        row('Two-factor authentication', toggle(true))].join('')) + saveBar()),
    mount: commonMount,
  }));

  /* ---------- project settings ---------- */
  Router.add('/p/:pid/settings', ({ params }) => {
    const p = Store.project(params.pid);
    if (!p) return { redirect: '/projects' };
    const archived = p.status === 'archived';
    return {
      crumbs: [{ label: 'Projects', href: '#/projects' }, { label: p.name, href: `#/p/${p.id}/overview` }, { label: 'Project settings' }],
      title: p.name,
      subtitle: `${p.file} · ${p.source} · imported ${UI.fmt.date(p.importedAt)}`,
      tabs: { projectId: p.id, active: null },
      html: `<div class="st-single">
        ${card('Project details', [
          row('Project name', input(p.name, 'data-f="name"')), row('Client', input(p.client, 'data-f="client"')), row('Location', input(p.city, 'data-f="city"')),
          row('Status', archived ? UI.badge('Archived', 'neutral').toString() : UI.badge('Active', 'success').toString()),
        ].join('') + `<div class="st-savebar">${UI.button({ label: 'Save details', kind: 'primary', attrs: 'data-st-save-project' })}</div>`)}
        ${card('Model & imports', `<table class="table st-table"><thead><tr><th>File</th><th>Source</th><th>Imported</th><th class="st-right">Warnings</th></tr></thead><tbody>
          <tr><td><strong>${esc(p.file)}</strong> ${UI.badge('Current', 'info')}</td><td>${esc(p.source)}</td><td>${UI.fmt.date(p.importedAt)}</td><td class="st-right">${p.warnings || 0}</td></tr>
          <tr><td class="st-muted">${esc(p.file.replace(/(\.\w+)$/, '_rev1$1'))}</td><td>${esc(p.source)}</td><td>${UI.fmt.date(new Date(new Date(p.importedAt) - 9 * 864e5))}</td><td class="st-right">${(p.warnings || 0) + 7}</td></tr>
          </tbody></table>`, 'Re-importing keeps phases and nesting jobs where marks still match.',
          UI.button({ label: 'Re-import model', kind: 'secondary', size: 'sm', attrs: 'data-st-fake="Re-import is not part of this prototype"' }).toString())}
        ${card('Nesting defaults for this project', [row('Default machine for bars', select((Store.db.machines || []).filter((m) => m.kind === 'bar').map((m) => m.name), 'Voortman V808')),
          row('Default machine for plates', select((Store.db.machines || []).filter((m) => m.kind === 'plate').map((m) => m.name), 'Voortman V310')),
          row('Use company defaults for kerf and remnants', toggle(true))].join('') + saveBar('Save defaults'))}
        ${card('Archive or delete', `<div class="st-danger">
            <div><strong>${archived ? 'Restore project' : 'Archive project'}</strong><span>${archived ? 'Move the project back to the active list.' : 'Hide the project from the active list. Nothing is deleted.'}</span></div>
            ${UI.button({ label: archived ? 'Restore' : 'Archive', kind: 'secondary', attrs: 'data-st-archive' })}
          </div><div class="st-danger">
            <div><strong>Delete project</strong><span>Removes the project, its BOM and nesting jobs from this demo.</span></div>
            ${UI.button({ label: 'Delete project…', kind: 'secondary', attrs: 'data-st-delete' })}
          </div>`)}
      </div>`,
      mount(root) {
        commonMount(root);
        UI.on(root, 'click', '[data-st-save-project]', () => {
          Store.update((db) => {
            const proj = db.projects.find((x) => x.id === p.id);
            UI.$$('[data-f]', root).forEach((el) => { if (el.value.trim()) proj[el.dataset.f] = el.value.trim(); });
          });
          Router.resolve();
          UI.toast('Project details saved', 'success');
        });
        UI.on(root, 'click', '[data-st-archive]', () => {
          Store.update((db) => { db.projects.find((x) => x.id === p.id).status = archived ? 'active' : 'archived'; });
          Router.resolve();
          UI.toast(archived ? 'Project restored' : 'Project archived', 'success');
        });
        UI.on(root, 'click', '[data-st-delete]', () => UI.modal({
          title: `Delete ${p.name}?`,
          body: `<p>This removes the project, its BOM and its nesting jobs from this demo. Use "Reset demo data" in the side nav to bring it back.</p>`,
          actions: [{ label: 'Cancel' }, {
            label: 'Delete project', kind: 'primary', onClick: (close) => {
              close();
              Store.update((db) => {
                db.projects = db.projects.filter((x) => x.id !== p.id);
                db.nestingJobs = (db.nestingJobs || []).filter((j) => j.projectId !== p.id);
                if (db.bom) delete db.bom[p.id];
                if (db.geometry) delete db.geometry[p.id];
                ['pinned', 'recent'].forEach((k) => { db.prefs[k] = (db.prefs[k] || []).filter((x) => x !== p.id); });
              });
              Router.go('/projects');
              UI.toast('Project deleted');
            },
          }],
        }));
      },
    };
  });
})();
