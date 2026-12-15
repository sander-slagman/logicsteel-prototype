/*
 * Shared BOM data: assemblies and parts per project, keyed by project id.
 * Schema:
 *   assembly: { mark, name, profile, material, lengthMm, qty, weightKg, phaseId, nesting: [jobRef], warnings: [] , parts: [part] }
 *   part:     { mark, name, profile, material, lengthMm, qty, weightKg, nest: { jobId, slot, kind: 'bar'|'plate', status } | null, warnings: [] }
 *     nest.status mirrors the job status: 'approved' | 'review' | 'rejected' | 'closed'
 * Only Hall B (Phase 2) is fully detailed – matching the Figma BOM screens. Other phases/projects get
 * generated filler rows via Data.assemblies(projectId, phaseId).
 */
Seed.register('bom', {
  'hall-b': [
    {
      mark: 'B-401', name: 'Rafter, frame grid 4', profile: 'IPE 450', material: 'S355J2', lengthMm: 12240, qty: 1, weightKg: 1064, phaseId: 'ph2',
      warnings: [],
      parts: [
        { mark: 'P-4011', name: 'Rafter', profile: 'IPE 450', material: 'S355J2', lengthMm: 12240, qty: 1, weightKg: 949.8, nest: { jobId: 'NJ-004', slot: 'bar 12', kind: 'bar', status: 'approved' }, description: 'Rafter main member', ops: 'Saw 2 × 90° · drill 24 × Ø22 in 4 hole groups (H1–H4)' },
        { mark: 'P-4012', name: 'End plate', profile: 'PL 25×300', material: 'S355J2', lengthMm: 720, qty: 2, weightKg: 42.4, nest: { jobId: 'NJ-005', slot: 'plate 3', kind: 'plate', status: 'rejected' } },
        { mark: 'P-4013', name: 'Stiffener', profile: 'PL 12×95', material: 'S355J2', lengthMm: 420, qty: 4, weightKg: 3.8, nest: { jobId: 'NJ-005', slot: 'plate 3', kind: 'plate', status: 'rejected' } },
        { mark: 'P-4014', name: 'Haunch web', profile: 'PL 10', material: 'S355J2', lengthMm: 640, qty: 2, weightKg: 7.1, nest: { jobId: 'NJ-003', slot: 'plate 1', kind: 'plate', status: 'review' } },
      ],
    },
    { mark: 'B-402', name: 'Rafter, frame grid 3', profile: 'IPE 450', material: 'S355J2', lengthMm: 12240, qty: 1, weightKg: 1064, phaseId: 'ph2', warnings: [], nestJob: 'NJ-004', nestStatus: 'approved' },
    { mark: 'C-401', name: 'Column grid 3/A', profile: 'HEA 400', material: 'S355J2', lengthMm: 7560, qty: 1, weightKg: 1012, phaseId: 'ph2', warnings: [], nestJob: 'NJ-004', nestStatus: 'approved' },
    { mark: 'C-402', name: 'Column grid 3/F', profile: 'HEA 400', material: 'S355J2', lengthMm: 7560, qty: 1, weightKg: 1012, phaseId: 'ph2', warnings: [], nestJob: 'NJ-004', nestStatus: 'approved' },
    { mark: 'PU-410', name: 'Purlin bay 2–3', profile: 'UNP 160', material: 'S355J2', lengthMm: 6000, qty: 24, weightKg: 113, phaseId: 'ph2', warnings: [], nestJob: 'NJ-006', nestStatus: 'review' },
    { mark: 'ER-420', name: 'Eaves beam', profile: 'HEA 200', material: 'S355J2', lengthMm: 6000, qty: 2, weightKg: 254, phaseId: 'ph2', warnings: ['Profile HEA 200 not mapped to a stock length'], nestJob: null },
    { mark: 'WR-430', name: 'Wall rail', profile: 'RHS 120×80×5', material: 'S235JR', lengthMm: 6000, qty: 12, weightKg: 89, phaseId: 'ph2', warnings: ['Material S235JR differs from phase default S355J2'], nestJob: 'NJ-006', nestStatus: 'review' },
    // Phase 1 haunch whose part P-4116 shares Bar 12 of NJ-004 with P-4011 (see data/nesting.js)
    {
      mark: 'HA-116', name: 'Haunch, frame grid 1', profile: 'IPE 450', material: 'S355J2', lengthMm: 2180, qty: 1, weightKg: 172, phaseId: 'ph1',
      warnings: [],
      parts: [
        { mark: 'P-4116', name: 'Haunch', profile: 'IPE 450', material: 'S355J2', lengthMm: 2180, qty: 1, weightKg: 169.2, nest: { jobId: 'NJ-004', slot: 'bar 12', kind: 'bar', status: 'approved' } },
      ],
    },
  ],
});

/* Helpers shared by every screen that needs BOM data. */
window.Data = window.Data || {};
(function (Data) {
  const PROFILES = [
    ['HEA 300', 'S355J2', 88.3], ['IPE 360', 'S355J2', 57.1], ['HEB 240', 'S355J2', 83.2], ['UNP 200', 'S355J2', 25.3],
    ['RHS 150×100×6', 'S355J2', 21.4], ['CHS 168×8', 'S355J2', 31.6], ['L 100×10', 'S235JR', 15.0],
  ];
  const NAMES = ['Column', 'Beam', 'Brace', 'Purlin', 'Rafter', 'Strut', 'Girt', 'Tie'];
  const PREFIX = { Column: 'C', Beam: 'B', Brace: 'BR', Purlin: 'PU', Rafter: 'R', Strut: 'S', Girt: 'G', Tie: 'T' };

  /** Deterministic pseudo-random so generated rows are stable across reloads */
  function rng(seed) { let s = 0; for (const c of seed) s = (s * 31 + c.charCodeAt(0)) >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32); }

  /** Assemblies for a project phase: seeded rows if present, else 8 generated filler rows */
  Data.assemblies = function (projectId, phaseId) {
    const seeded = ((Store.db.bom || {})[projectId] || []).filter((a) => a.phaseId === phaseId);
    if (seeded.length) return seeded;
    // a project read from a file shows only what the file had: no filler rows
    const proj = Store.project(projectId);
    if ((proj && proj.uploaded) || (Store.db.geometry || {})[projectId]) return [];
    const r = rng(projectId + phaseId);
    const phases = (Store.project(projectId) || { phases: [] }).phases;
    const idx = phases.findIndex((p) => p.id === phaseId);
    const no = (phases[idx] && phases[idx].no) || idx + 1 || 1;
    return Array.from({ length: 8 }, (_, i) => {
      const name = NAMES[Math.floor(r() * NAMES.length)];
      const [profile, material, kgm] = PROFILES[Math.floor(r() * PROFILES.length)];
      const lengthMm = Math.round((2000 + r() * 10000) / 10) * 10;
      const qty = r() > 0.7 ? Math.ceil(r() * 12) : 1;
      return {
        mark: `${PREFIX[name]}-${no}${String(i + 1).padStart(2, '0')}`, name: `${name} ${i + 1}`, profile, material, lengthMm, qty,
        weightKg: Math.round(kgm * lengthMm / 1000), phaseId, warnings: [], nestJob: null, generated: true,
      };
    });
  };

  /** Find a part (and its assembly) by mark within a project */
  Data.findPart = function (projectId, mark) {
    for (const a of (Store.db.bom || {})[projectId] || []) {
      const p = (a.parts || []).find((x) => x.mark === mark);
      if (p) return { part: p, assembly: a };
    }
    return null;
  };
  Data.findAssembly = function (projectId, mark) {
    return ((Store.db.bom || {})[projectId] || []).find((a) => a.mark === mark) || null;
  };
})(window.Data);
