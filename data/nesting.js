/*
 * Shared nesting data: machines + nesting jobs, keyed by project id.
 * Job status lifecycle (status → label in UI):
 *   'calculating' → "Calculating"   (created via New nesting job flow, simulated)
 *   'review'      → "Ready for review"  (draft result: approve / edit / decline)
 *   'approved'    → "Approved"      (can be sent to machine)
 *   'rejected'    → "Declined"      (declined, with reason in activity)
 *   'sent'        → "Sent to machine"
 *   'closed'      → "Closed"
 * Job schema:
 *   { id, projectId, status, machineId, kind: 'bar'|'plate', phaseIds: ['ph2'], material, stockCount, weightKg,
 *     efficiency (0..1), parts, nested, createdAt, activity: [{ at, who, text }],
 *     layouts: [{ id: 'Bar 12', profile: 'IPE 450', stockMm: 15000, fill: 0.99, pieces: [{ mark, lengthMm }] }] }
 */
Seed.register('machines', [
  { id: 'v808', name: 'Voortman V808', type: 'Beam drilling', kind: 'bar' },
  { id: 'v630', name: 'Voortman V630', type: 'Saw line', kind: 'bar' },
  { id: 'v310', name: 'Voortman V310', type: 'Plate cutting', kind: 'plate' },
]);

Seed.register('nestingJobs', [
  { id: 'NJ-006', projectId: 'hall-b', status: 'review', machineId: 'v630', kind: 'bar', phaseIds: ['ph2', 'ph4'], material: 'S355J2', stockCount: 18, weightKg: 4200, efficiency: 0.79, parts: 138, nested: 131, createdAt: '2026-12-11T14:20:00Z',
    activity: [{ at: '2026-12-11T14:20:00Z', who: 'S. de Vries', text: 'Created from BOM · Phase 2, Phase 4' }, { at: '2026-12-11T14:23:00Z', who: 'System', text: 'Nesting calculated · 79% efficiency' }] },
  { id: 'NJ-005', projectId: 'hall-b', status: 'rejected', machineId: 'v310', kind: 'plate', phaseIds: ['ph2', 'ph6'], material: 'S355J2', stockCount: 11, weightKg: 3600, efficiency: 0.67, parts: 212, nested: 189, createdAt: '2026-12-09T09:10:00Z',
    activity: [{ at: '2026-12-09T09:10:00Z', who: 'S. de Vries', text: 'Created from BOM · Phase 2, Phase 6' }, { at: '2026-12-10T11:02:00Z', who: 'M. Jansen', text: 'Declined · Efficiency too low, combine with NJ-003 plates' }] },
  { id: 'NJ-004', projectId: 'hall-b', status: 'approved', machineId: 'v808', kind: 'bar', phaseIds: ['ph1', 'ph2', 'ph3'], material: 'IPE 450 / HEA 400 · S355J2', stockCount: 58, weightKg: 24900, efficiency: 0.92, parts: 190, nested: 190, createdAt: '2026-12-04T08:00:00Z',
    activity: [{ at: '2026-12-04T08:00:00Z', who: 'S. de Vries', text: 'Created from BOM · Phase 1–3' }, { at: '2026-12-05T10:30:00Z', who: 'M. Jansen', text: 'Approved' }],
    layouts: [
      { id: 'Bar 7', profile: 'HEA 400', stockMm: 15000, fill: 0.86 }, { id: 'Bar 8', profile: 'HEA 400', stockMm: 15000, fill: 0.99 },
      { id: 'Bar 9', profile: 'HEA 400', stockMm: 15000, fill: 0.87 }, { id: 'Bar 10', profile: 'IPE 450', stockMm: 15000, fill: 1.0 },
      { id: 'Bar 11', profile: 'IPE 450', stockMm: 15000, fill: 0.91 },
      { id: 'Bar 12', profile: 'IPE 450', stockMm: 15000, fill: 0.99, pieces: [{ mark: 'P-4011', lengthMm: 12240 }, { mark: 'P-4116', lengthMm: 2180 }], scrapMm: 564 },
    ] },
  { id: 'NJ-003', projectId: 'hall-b', status: 'review', machineId: 'v310', kind: 'plate', phaseIds: ['ph2', 'ph3'], material: 'S355J2', stockCount: 9, weightKg: 3100, efficiency: 0.84, parts: 248, nested: 236, createdAt: '2026-12-08T13:00:00Z',
    activity: [{ at: '2026-12-08T13:00:00Z', who: 'S. de Vries', text: 'Created from BOM · Phase 2, Phase 3' }] },
  { id: 'NJ-002', projectId: 'hall-b', status: 'closed', machineId: 'v630', kind: 'bar', phaseIds: ['ph1'], material: 'S355J2', stockCount: 42, weightKg: 18600, efficiency: 0.88, parts: 226, nested: 226, createdAt: '2026-11-20T08:00:00Z',
    activity: [{ at: '2026-11-20T08:00:00Z', who: 'S. de Vries', text: 'Created' }, { at: '2026-11-28T16:00:00Z', who: 'System', text: 'All parts produced · closed' }] },
  { id: 'NJ-001', projectId: 'hall-b', status: 'approved', machineId: 'v310', kind: 'plate', phaseIds: ['ph1'], material: 'S355J2', stockCount: 6, weightKg: 2400, efficiency: 0.91, parts: 186, nested: 186, createdAt: '2026-11-18T08:00:00Z',
    activity: [{ at: '2026-11-18T08:00:00Z', who: 'S. de Vries', text: 'Created' }, { at: '2026-11-19T09:00:00Z', who: 'M. Jansen', text: 'Approved' }] },
]);

window.Data = window.Data || {};
(function (Data) {
  Data.JOB_STATUS = {
    calculating: { label: 'Calculating', tone: 'info' },
    review: { label: 'Ready for review', tone: 'warning' },
    approved: { label: 'Approved', tone: 'success' },
    rejected: { label: 'Declined', tone: 'danger' },
    sent: { label: 'Sent to machine', tone: 'success' },
    closed: { label: 'Closed', tone: 'neutral' },
  };
  Data.jobs = (projectId) => (Store.db.nestingJobs || []).filter((j) => j.projectId === projectId);
  Data.job = (id) => (Store.db.nestingJobs || []).find((j) => j.id === id);

  /**
   * Nesting jobs created in the app (they carry partKeys / partMarks) → which BOM rows they contain.
   * Data.nestRef(pid, phaseId, asmMark, partMark?) → { jobId, status, kind } | null. Newest job wins; a job that took the
   * whole assembly covers its parts too. Seeded rows keep their own nest info when no app-created job covers them.
   */
  const nestIdx = {};
  Data.nestRef = function (pid, phaseId, asm, part) {
    // a discarded job (unlinked) returns its parts to the BOM unnested
    const jobs = Data.jobs(pid).filter((j) => !j.unlinked && (Array.isArray(j.partKeys) || Array.isArray(j.partMarks)));
    const sig = jobs.map((j) => j.id + ':' + j.status + ':' + (j.partKeys || j.partMarks).length).join(',');
    let ix = nestIdx[pid];
    if (!ix || ix.sig !== sig) {
      const map = new Map();
      jobs.slice().sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''))).forEach((j) => {
        const ref = { jobId: j.id, status: j.status, kind: j.kind };
        const put = (k) => { if (!map.has(k)) map.set(k, ref); };
        if (Array.isArray(j.partKeys)) j.partKeys.forEach((k) => { put(k); const i = k.indexOf('/'); if (i > 0) put(k.slice(0, i) + '/*'); });
        else (j.phaseIds || []).forEach((ph) => j.partMarks.forEach((m) => put(ph + '|~' + m))); // older jobs: marks only
      });
      ix = nestIdx[pid] = { sig, map };
    }
    const m = ix.map;
    return (part && (m.get(phaseId + '|' + asm + '/' + part) || m.get(phaseId + '|~' + part))) || m.get(phaseId + '|' + asm) || m.get(phaseId + '|~' + asm) || null;
  };
  /**
   * Parts nested by app-created jobs on top of the seeded progress (seeded nestedPct stays the baseline).
   * Data.nestExtra(pid) → { total, byPhase: { phId: qty } }: quantities of BOM parts held by a live job
   * (not declined, not discarded) that were not already nested in the seed data.
   */
  const extraCache = {};
  Data.nestExtra = function (pid) {
    const jobs = Data.jobs(pid).filter((j) => !j.unlinked && Array.isArray(j.partKeys));
    const sig = jobs.map((j) => j.id + ':' + j.status + ':' + j.partKeys.length).join(',');
    if (extraCache[pid] && extraCache[pid].sig === sig) return extraCache[pid].val;
    const val = { total: 0, byPhase: {} };
    const seen = new Set();
    const live = jobs.filter((j) => j.status !== 'rejected');
    const add = (ph, q) => { val.byPhase[ph] = (val.byPhase[ph] || 0) + q; val.total += q; };
    live.forEach((j) => j.partKeys.forEach((k) => {
      const i = k.indexOf('|'); const ph = k.slice(0, i); const rest = k.slice(i + 1); const s = rest.indexOf('/');
      const asmMark = s < 0 ? rest : rest.slice(0, s); const partMark = s < 0 ? null : rest.slice(s + 1);
      const a = ((Data.assemblies && Data.assemblies(pid, ph)) || []).find((x) => x.mark === asmMark);
      if (!a) { if (!seen.has(k)) { seen.add(k); add(ph, 1); } return; }
      const seeded = (x) => x && x.nest && !(Data.job(x.nest.jobId) || {}).unlinked;
      const parts = a.parts && a.parts.length ? a.parts : null;
      if (!parts) { // assembly without part list: count the assembly quantity once
        const key = ph + '|' + asmMark;
        if (seen.has(key)) return; seen.add(key);
        if (!(a.nestJob && !(Data.job(a.nestJob) || {}).unlinked && a.nestJob !== j.id)) add(ph, a.qty || 1);
        return;
      }
      (partMark ? parts.filter((x) => x.mark === partMark) : parts).forEach((x) => {
        const key = ph + '|' + asmMark + '/' + x.mark;
        if (seen.has(key)) return; seen.add(key);
        if (!seeded(x)) add(ph, x.qty || 1);
      });
    }));
    extraCache[pid] = { sig, val };
    return val;
  };
  /** Uploaded projects: the BOM read from the file is complete, so measure against its own part quantities */
  const fileQty = (pid, phId) => {
    const pr = Store.project && Store.project(pid);
    if (!pr || !pr.uploaded) return null;
    const rows = (Data.assemblies && Data.assemblies(pid, phId)) || [];
    return rows.reduce((s, a) => s + (a.parts && a.parts.length ? a.parts.reduce((t, x) => t + (x.qty || 1), 0) : a.qty || 1), 0) || null;
  };
  /** Phase progress with app-created jobs added: { nestedParts, nestedPct } from the seeded baseline */
  Data.phaseNested = function (pid, phId, parts, basePct) {
    const own = fileQty(pid, phId);
    if (own) {
      const n = Math.min(own, (Data.nestExtra(pid).byPhase[phId]) || 0);
      return { nestedParts: Math.round((parts || own) * n / own), nestedPct: Math.round(n / own * 100) };
    }
    const base = Math.floor((parts || 0) * (basePct || 0) / 100);
    const extra = (Data.nestExtra(pid).byPhase[phId]) || 0;
    if (!extra || !parts) return { nestedParts: base, nestedPct: basePct || 0 };
    const nestedParts = Math.min(parts, base + extra);
    return { nestedParts, nestedPct: Math.max(basePct || 0, Math.min(100, Math.round(nestedParts / parts * 100)) || 1) };
  };
  /** Project progress with app-created jobs added */
  Data.projectNestedPct = function (p) {
    if (p.uploaded) {
      let all = 0, done = 0;
      (p.phases || []).forEach((ph) => { const q = fileQty(p.id, ph.id) || 0; all += q; done += Math.min(q, Data.nestExtra(p.id).byPhase[ph.id] || 0); });
      if (all) return Math.round(done / all * 100);
    }
    const base = p.nestedPct || 0; const extra = Data.nestExtra(p.id).total;
    if (!extra || !p.parts) return base;
    return Math.max(base, Math.min(100, Math.round((Math.floor(p.parts * base / 100) + extra) / p.parts * 100)) || 1);
  };
  /** Any app-created job holding the assembly or at least one of its parts (for assembly chips) */
  Data.asmNestRef = (pid, phaseId, asm) => Data.nestRef(pid, phaseId, asm) || (Data.nestRef(pid, phaseId, asm + '/*', null) || null);
  /** Where a BOM part is nested: the newest app-created job that holds it, else its seeded nest info, else null */
  Data.partNest = function (pid, a, pt) {
    const r = pid && a && a.phaseId ? Data.nestRef(pid, a.phaseId, a.mark, pt.mark) : null;
    if (r) return { jobId: r.jobId, slot: null, kind: r.kind, status: r.status };
    return pt.nest && !(Data.job(pt.nest.jobId) || {}).unlinked ? pt.nest : null;
  };
  /** The assembly's parts with Data.partNest applied (new objects; the stored BOM is not changed) */
  Data.partsWithNest = (pid, a, parts) => parts.map((pt) => { const n = Data.partNest(pid, a, pt); return n === pt.nest ? pt : Object.assign({}, pt, { nest: n }); });
  Data.machine = (id) => (Store.db.machines || []).find((m) => m.id === id);
  Data.nextJobId = () => {
    const n = Math.max(0, ...(Store.db.nestingJobs || []).map((j) => +j.id.replace(/\D/g, '') || 0)) + 1;
    return 'NJ-' + String(n).padStart(3, '0');
  };
  /** Status badge with a coloured dot, as in the Figma tables */
  Data.jobBadge = (status) => {
    const s = Data.JOB_STATUS[status] || { label: status, tone: 'neutral' };
    return UI.raw(`<span class="badge badge--${s.tone} badge--dot">${UI.esc(s.label)}</span>`);
  };
})(window.Data);
