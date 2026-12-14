/*
 * Core seed data shared by every screen: projects + their phases + user prefs.
 * Area-specific data (BOM assemblies/parts, nesting jobs, model, import) lives in its own data/<area>.js
 * and references projects by id and phases by id.
 *
 * Phase status: 'complete' | 'in-progress' | 'planned'
 */
Seed.register('prefs', {
  pinned: ['hall-b', 'sports-hall'],
  recent: ['parking-p2', 'warehouse-ext', 'station-canopy'],
  navCollapsed: false,
  projectsView: 'grid',
});

Seed.register('projects', [
  {
    id: 'hall-b', name: 'Hall B – DC Zwolle', client: 'Bouwbedrijf Kramer', city: 'Zwolle',
    file: 'DC_Zwolle_HallB.ifc', source: 'Tekla Structures', importedAt: '2026-12-02T09:12:00Z', openedAt: '2026-12-13T08:00:00Z',
    status: 'active', assemblies: 312, parts: 32423, weightKg: 186400, warnings: 16, nestedPct: 40,
    thumb: 'color',
    phases: [
      { id: 'ph1', no: 1, name: 'Stability core', status: 'complete', due: '2026-11-21', color: '#1f5fa8', assemblies: 52, parts: 5412, nestedPct: 100, warnings: 0 },
      { id: 'ph2', no: 2, name: 'Bays 2–4', status: 'in-progress', due: '2026-12-18', color: '#2f80ed', assemblies: 94, parts: 6038, nestedPct: 85, warnings: 2 },
      { id: 'ph3', no: 3, name: 'Bays 4–6', status: 'planned', due: '2027-01-08', color: '#5aa3e8', assemblies: 56, parts: 4976, nestedPct: 40, warnings: 4 },
      { id: 'ph4', no: 4, name: 'Gable & roof bracing', status: 'planned', due: '2027-01-22', color: '#8b5cf6', assemblies: 48, parts: 5870, nestedPct: 10, warnings: 3 },
      { id: 'ph5', no: 5, name: 'Mezzanine', status: 'planned', due: '2027-02-05', color: '#f59e0b', assemblies: 30, parts: 4655, nestedPct: 0, warnings: 6 },
      { id: 'ph6', no: 6, name: 'Stairs & handrails', status: 'planned', due: '2027-02-19', color: '#16a36a', assemblies: 32, parts: 5472, nestedPct: 0, warnings: 1 },
    ],
    next: 'Phase 2 · Bays 2–4 · due 18/12/2026',
  },
  {
    id: 'warehouse-ext', name: 'Warehouse extension', client: 'Logistiek Twente', city: 'Hengelo',
    file: 'WH_Hengelo_ext.ifc', source: 'Tekla Structures', importedAt: '2026-11-18T10:00:00Z', openedAt: '2026-12-12T10:00:00Z',
    status: 'active', assemblies: 164, parts: 8702, weightKg: 98200, warnings: 0, nestedPct: 72,
    phases: [
      { id: 'ph1', name: 'Phase 1 · Main frames', status: 'complete', due: '2026-11-28', color: '#16a36a' },
      { id: 'ph2', name: 'Phase 2 · Loading docks', status: 'in-progress', due: '2026-12-19', color: '#e0526a' },
      { id: 'ph3', name: 'Phase 3 · Canopy', status: 'planned', due: '2027-01-08', color: '#e0e0e0' },
    ],
    next: 'Phase 2 · Loading docks · due 19/12/2026',
  },
  {
    id: 'parking-p2', name: 'Parking deck P2', client: 'MST Hospital', city: 'Enschede',
    file: 'P2_deck_rev4.ifc', source: 'Tekla Structures', importedAt: '2026-11-12T10:00:00Z', openedAt: '2026-12-10T10:00:00Z',
    status: 'active', assemblies: 540, parts: 21310, weightKg: 412700, warnings: 3, nestedPct: 18,
    phases: [
      { id: 'ph1', name: 'Phase 1 · Columns level 0', status: 'in-progress', due: '2027-01-09', color: '#e0526a' },
      { id: 'ph2', name: 'Phase 2 · Level 1', status: 'planned', due: '2027-01-30', color: '#e0e0e0' },
      { id: 'ph3', name: 'Phase 3 · Level 2', status: 'planned', due: '2027-02-20', color: '#e0e0e0' },
      { id: 'ph4', name: 'Phase 4 · Level 3', status: 'planned', due: '2027-03-13', color: '#e0e0e0' },
      { id: 'ph5', name: 'Phase 5 · Ramps', status: 'planned', due: '2027-04-03', color: '#e0e0e0' },
      { id: 'ph6', name: 'Phase 6 · Stairs', status: 'planned', due: '2027-04-24', color: '#e0e0e0' },
    ],
    next: 'Phase 1 · Columns level 0 · due 09/01/2027',
  },
  {
    id: 'station-canopy', name: 'Station canopy', client: 'ProRail', city: 'Apeldoorn',
    file: 'Canopy_APD.ifc', source: 'Tekla Structures', importedAt: '2026-11-04T10:00:00Z', openedAt: '2026-12-06T10:00:00Z',
    status: 'active', assemblies: 58, parts: 2240, weightKg: 21500, warnings: 0, nestedPct: 100,
    phases: [
      { id: 'ph1', name: 'Phase 1 · Columns', status: 'complete', due: '2026-11-20', color: '#16a36a' },
      { id: 'ph2', name: 'Phase 2 · Roof', status: 'complete', due: '2026-12-04', color: '#16a36a' },
    ],
    next: null,
  },
  {
    id: 'office-atrium', name: 'Office atrium', client: 'Deventer Bouwgroep', city: 'Deventer',
    file: 'Atrium_DV.ifc', source: 'Tekla Structures', importedAt: '2026-10-28T10:00:00Z', openedAt: '2026-11-29T10:00:00Z',
    status: 'active', assemblies: 96, parts: 4418, weightKg: 37900, warnings: 4, nestedPct: 55,
    phases: [
      { id: 'ph1', name: 'Phase 1 · Columns', status: 'complete', due: '2026-11-14', color: '#16a36a' },
      { id: 'ph2', name: 'Phase 2 · Roof grid', status: 'in-progress', due: '2027-01-16', color: '#e0526a' },
      { id: 'ph3', name: 'Phase 3 · Glazing frames', status: 'planned', due: '2027-02-06', color: '#e0e0e0' },
    ],
    next: 'Phase 2 · Roof grid · due 16/01/2027',
  },
  {
    id: 'sports-hall', name: 'Sports hall', client: 'Gemeente Raalte', city: 'Raalte',
    file: 'Sporthal_Raalte.ifc', source: 'Tekla Structures', importedAt: '2026-10-15T10:00:00Z', openedAt: '2026-11-29T10:00:00Z',
    status: 'active', assemblies: 122, parts: 5506, weightKg: 64000, warnings: 0, nestedPct: 0,
    phases: [
      { id: 'ph1', name: 'Phase 1 · Main frames', status: 'planned', due: '2027-01-30', color: '#e0e0e0' },
      { id: 'ph2', name: 'Phase 2 · Roof', status: 'planned', due: '2027-02-27', color: '#e0e0e0' },
    ],
    next: 'Phase 1 · Main frames · due 30/01/2027',
  },
  {
    id: 'bridge-kampen', name: 'Footbridge Kampen', client: 'Gemeente Kampen', city: 'Kampen',
    file: 'Footbridge_KMP.ifc', source: 'Tekla Structures', importedAt: '2026-06-02T10:00:00Z', openedAt: '2026-08-11T10:00:00Z',
    status: 'archived', assemblies: 34, parts: 980, weightKg: 18200, warnings: 0, nestedPct: 100,
    phases: [{ id: 'ph1', name: 'Phase 1 · Bridge deck', status: 'complete', due: '2026-07-10', color: '#16a36a' }],
    next: null,
  },
]);
