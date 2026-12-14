/*
 * Lightweight IFC (STEP / ISO-10303-21) reader for the prototype. No dependencies, runs from file://.
 * It reads steel elements and turns them into the prototype's BOM schema plus a wireframe for previews.
 *
 *   const r = IFC.parse(text)
 *   r = {
 *     schema, application, unitScale (to mm), counts: { IFCBEAM: n, … },
 *     parts:      [{ id, type, mark, name, profile, material, lengthMm, weightKg, phase, assemblyId, seg: [x1,y1,z1,x2,y2,z2] }],
 *     assemblies: [{ mark, name, profile, material, lengthMm, qty, weightKg, phase, parts: [part rows] }],
 *     phases:     ['1', '2', …]  (from Tekla "Phase" property, else building storeys, else one phase)
 *     profiles, materials, warnings: [{ kind, text, count }]
 *   }
 *
 * Tekla Structures exports are the main target (IfcElementAssembly + IfcBeam/IfcColumn/IfcPlate/IfcMember with
 * "Tekla Assembly" / "Tekla Common" / "Tekla Quantity" property sets), but generic exports work too: missing data
 * is derived (marks from names, length from geometry, weight from profile tables) and reported as warnings.
 */
(function () {
  'use strict';

  const ELEMENT_TYPES = ['IFCBEAM', 'IFCCOLUMN', 'IFCMEMBER', 'IFCPLATE', 'IFCFASTENER', 'IFCMECHANICALFASTENER', 'IFCDISCRETEACCESSORY',
    'IFCBEAMSTANDARDCASE', 'IFCCOLUMNSTANDARDCASE', 'IFCMEMBERSTANDARDCASE', 'IFCPLATESTANDARDCASE'];
  const MAX_CONTEXT = 6000;
  const MAIN_TYPES = ['IFCBEAM', 'IFCCOLUMN', 'IFCMEMBER', 'IFCPLATE', 'IFCBEAMSTANDARDCASE', 'IFCCOLUMNSTANDARDCASE', 'IFCMEMBERSTANDARDCASE', 'IFCPLATESTANDARDCASE'];

  /* ------------------------------------------------------------------ STEP tokenizer */
  /** Parse the argument list of one entity into nested JS values.
   *  #12 → {ref:12}, 'abc' → 'abc', $ / * → null, .T. → '.T.', 12. → 12, (a,b) → [a,b], IFCLABEL('x') → {type:'IFCLABEL', args:['x']} */
  function parseArgs(s) {
    let i = 0;
    function value() {
      while (s[i] === ' ') i++;
      const c = s[i];
      if (c === '(') { i++; const list = []; while (s[i] !== ')') { list.push(value()); while (s[i] === ' ') i++; if (s[i] === ',') i++; } i++; return list; }
      if (c === "'") {
        let out = ''; i++;
        for (;;) {
          if (s[i] === "'") { if (s[i + 1] === "'") { out += "'"; i += 2; continue; } i++; break; }
          if (i >= s.length) break;
          out += s[i++];
        }
        return decodeStepString(out);
      }
      if (c === '#') { i++; let n = ''; while (/[0-9]/.test(s[i])) n += s[i++]; return { ref: +n }; }
      if (c === '$' || c === '*') { i++; return null; }
      if (c === '.') { let n = '.'; i++; while (s[i] !== '.' && i < s.length) n += s[i++]; i++; return n + '.'; }
      if (/[A-Z]/i.test(c)) { // typed value, e.g. IFCLENGTHMEASURE(12.)
        let t = ''; while (/[A-Z0-9_]/i.test(s[i])) t += s[i++];
        while (s[i] === ' ') i++;
        if (s[i] === '(') { i++; const args = []; while (s[i] !== ')' && i < s.length) { args.push(value()); while (s[i] === ' ') i++; if (s[i] === ',') i++; } i++; return { type: t.toUpperCase(), args }; }
        return t;
      }
      let n = ''; while (i < s.length && /[-+0-9.Ee]/.test(s[i])) n += s[i++];
      return n === '' ? (i++, null) : parseFloat(n);
    }
    const out = [];
    while (i < s.length) { out.push(value()); while (s[i] === ' ') i++; if (s[i] === ',') i++; else if (i < s.length && s[i] !== ',') i++; }
    return out;
  }
  /** STEP string escapes: \X2\00E9\X0\ (UTF-16 hex), \X\E9 (ISO-8859-1), \S\ … */
  function decodeStepString(str) {
    if (str.indexOf('\\') < 0) return str;
    return str
      .replace(/\\X2\\([0-9A-F]+)\\X0\\/gi, (_, h) => h.match(/.{4}/g).map((x) => String.fromCharCode(parseInt(x, 16))).join(''))
      .replace(/\\X\\([0-9A-F]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
      .replace(/\\S\\(.)/g, (_, ch) => String.fromCharCode(ch.charCodeAt(0) + 128));
  }

  /** Split DATA section into entities. Only entities whose type passes `want` are fully parsed (speed). */
  function index(text) {
    const ents = new Map();
    const header = {};
    const hs = text.indexOf('HEADER;');
    const ds = text.indexOf('DATA;');
    const head = text.slice(hs, ds > 0 ? ds : 4000);
    const schema = /FILE_SCHEMA\s*\(\s*\(\s*'([^']+)'/i.exec(head);
    header.schema = schema ? schema[1].toUpperCase() : 'unknown';
    const fname = /FILE_NAME\s*\(([\s\S]*?)\);/i.exec(head);
    if (fname) { const a = parseArgs(fname[1]); header.application = [a[5], a[6]].filter(Boolean).join(' · '); }
    const body = text.slice(ds > 0 ? ds + 5 : 0);
    // statements end with ';' outside of strings
    let start = 0, inStr = false;
    for (let i = 0; i < body.length; i++) {
      const c = body.charCodeAt(i);
      if (c === 39) { inStr = !inStr; continue; } // '
      if (c === 59 && !inStr) { // ;
        const stmt = body.slice(start, i).trim();
        start = i + 1;
        if (stmt.charCodeAt(0) !== 35) continue; // #
        const eq = stmt.indexOf('=');
        const paren = stmt.indexOf('(', eq);
        if (eq < 0 || paren < 0) continue;
        const id = +stmt.slice(1, eq);
        const type = stmt.slice(eq + 1, paren).trim().toUpperCase();
        ents.set(id, { id, type, raw: stmt.slice(paren + 1, stmt.lastIndexOf(')')) });
      }
    }
    return { ents, header };
  }

  /* ------------------------------------------------------------------ geometry helpers */
  const V = {
    sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
    mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k],
    dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    len: (a) => Math.hypot(a[0], a[1], a[2]),
    norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  };
  /** 4x3 affine transform as {o, x, y, z} (origin + axes) */
  const IDENT = { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
  const apply = (t, p) => V.add(t.o, V.add(V.mul(t.x, p[0]), V.add(V.mul(t.y, p[1]), V.mul(t.z, p[2] || 0))));
  const applyDir = (t, d) => V.add(V.mul(t.x, d[0]), V.add(V.mul(t.y, d[1]), V.mul(t.z, d[2] || 0)));
  const compose = (parent, child) => ({ o: apply(parent, child.o), x: applyDir(parent, child.x), y: applyDir(parent, child.y), z: applyDir(parent, child.z) });

  /* ------------------------------------------------------------------ main parse */
  function parse(text) {
    const t0 = Date.now();
    const { ents, header } = index(text);
    const cache = new Map();
    const get = (ref) => {
      const id = ref && ref.ref != null ? ref.ref : ref;
      if (cache.has(id)) return cache.get(id);
      const e = ents.get(id);
      if (!e) return null;
      const out = { id, type: e.type, a: parseArgs(e.raw) };
      cache.set(id, out);
      return out;
    };
    const byType = (types) => { const out = []; ents.forEach((e) => { if (types.includes(e.type)) out.push(get(e.id)); }); return out; };

    const counts = {};
    ents.forEach((e) => { if (ELEMENT_TYPES.includes(e.type) || e.type === 'IFCELEMENTASSEMBLY') counts[e.type] = (counts[e.type] || 0) + 1; });

    /* units: scale factor from file length unit to mm */
    let unitScale = 1000; // IFC default is metre
    const assigned = new Set();
    byType(['IFCUNITASSIGNMENT']).forEach((ua) => (ua.a[0] || []).forEach((r) => r && assigned.add(r.ref)));
    byType(['IFCSIUNIT']).filter((u) => !assigned.size || assigned.has(u.id)).forEach((u) => {
      if (u.a[1] === '.LENGTHUNIT.') {
        const prefix = u.a[2];
        unitScale = prefix === '.MILLI.' ? 1 : prefix === '.CENTI.' ? 10 : prefix === '.DECI.' ? 100 : prefix === '.KILO.' ? 1e6 : 1000;
      }
    });
    byType(['IFCCONVERSIONBASEDUNIT']).filter((u) => !assigned.size || assigned.has(u.id)).forEach((u) => { if (u.a[1] === '.LENGTHUNIT.' && /FOOT/i.test(u.a[2] || '')) unitScale = 304.8; if (u.a[1] === '.LENGTHUNIT.' && /INCH/i.test(u.a[2] || '')) unitScale = 25.4; });

    /* properties + quantities per object */
    const props = new Map(); // objId → { lowercased name → value }
    const addProp = (objId, name, val) => {
      if (val == null || name == null) return;
      let m = props.get(objId); if (!m) props.set(objId, (m = {}));
      const k = String(name).toLowerCase();
      if (m[k] === undefined) m[k] = val;
    };
    const valueOf = (v) => (v && v.type ? v.args[0] : v);
    byType(['IFCRELDEFINESBYPROPERTIES']).forEach((rel) => {
      const objs = rel.a[4] || [];
      const def = get(rel.a[5]);
      if (!def) return;
      const items = def.type === 'IFCELEMENTQUANTITY' ? def.a[5] : def.type === 'IFCPROPERTYSET' ? def.a[4] : null;
      if (!items) return;
      const psetName = String(def.a[2] || '');
      items.forEach((ref) => {
        const p = get(ref);
        if (!p) return;
        let name = p.a[0], val = null;
        if (p.type === 'IFCPROPERTYSINGLEVALUE') val = valueOf(p.a[2]);
        else if (/^IFCQUANTITY/.test(p.type)) val = p.a[3];
        if (val == null) return;
        objs.forEach((o) => { addProp(o.ref, name, val); addProp(o.ref, psetName + '.' + name, val); });
      });
    });
    const prop = (id, keys) => { const m = props.get(id); if (!m) return null; for (const k of keys) { const v = m[k.toLowerCase()]; if (v != null && v !== '') return v; } return null; };

    /* materials */
    const material = new Map();
    byType(['IFCRELASSOCIATESMATERIAL']).forEach((rel) => {
      const name = materialName(get(rel.a[5]), get);
      if (name) (rel.a[4] || []).forEach((o) => { if (!material.has(o.ref)) material.set(o.ref, name); });
    });

    /* type objects (IfcBeamType etc. often carry the profile name) */
    const typeName = new Map();
    byType(['IFCRELDEFINESBYTYPE']).forEach((rel) => {
      const t = get(rel.a[5]); if (!t) return;
      (rel.a[4] || []).forEach((o) => typeName.set(o.ref, t.a[2]));
    });

    /* assemblies (IfcRelAggregates with an IfcElementAssembly as whole) */
    const partOf = new Map();
    byType(['IFCRELAGGREGATES', 'IFCRELNESTS']).forEach((rel) => {
      const whole = get(rel.a[4]);
      if (!whole || whole.type !== 'IFCELEMENTASSEMBLY') return;
      (rel.a[5] || []).forEach((o) => partOf.set(o.ref, whole.id));
    });

    /* storeys (phase fallback) */
    const storeyOf = new Map();
    byType(['IFCRELCONTAINEDINSPATIALSTRUCTURE']).forEach((rel) => {
      const s = get(rel.a[5]);
      if (!s || s.type !== 'IFCBUILDINGSTOREY') return;
      (rel.a[4] || []).forEach((o) => storeyOf.set(o.ref, s.a[2] || 'Storey ' + s.id));
    });

    /* placements → world transforms */
    const placementCache = new Map();
    const axis2 = (ref) => {
      const a = get(ref); if (!a) return IDENT;
      const loc = point(get(a.a[0]));
      if (a.type === 'IFCAXIS2PLACEMENT2D') { const x = a.a[1] ? dir(get(a.a[1])) : [1, 0, 0]; return { o: loc, x: V.norm(x), y: V.norm([-x[1], x[0], 0]), z: [0, 0, 1] }; }
      const z = a.a[1] ? V.norm(dir(get(a.a[1]))) : [0, 0, 1];
      let x = a.a[2] ? dir(get(a.a[2])) : (Math.abs(z[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]);
      if (!a.a[2]) x = Math.abs(z[0]) > 0.9 ? [0, 1, 0] : [1, 0, 0];
      x = V.norm(V.sub(x, V.mul(z, V.dot(x, z))));
      return { o: loc, x, y: V.cross(z, x), z };
    };
    const world = (ref) => {
      const id = ref && ref.ref; if (!id) return IDENT;
      if (placementCache.has(id)) return placementCache.get(id);
      const lp = get(id);
      let t = IDENT;
      if (lp && lp.type === 'IFCLOCALPLACEMENT') t = compose(lp.a[0] ? world(lp.a[0]) : IDENT, axis2(lp.a[1]));
      placementCache.set(id, t);
      return t;
    };
    function point(p) { if (!p) return [0, 0, 0]; const c = p.a[0] || []; return [c[0] || 0, c[1] || 0, c[2] || 0]; }
    function dir(d) { if (!d) return [1, 0, 0]; const c = d.a[0] || []; return [c[0] || 0, c[1] || 0, c[2] || 0]; }

    /** Representation → { profile, length, seg (local), pts (local sample) } */
    function shapeInfo(repRef, withBox) {
      const info = { profile: null, depth: null, seg: null, pts: [], box: !!withBox };
      const pds = get(repRef); if (!pds) return info;
      const reps = (pds.a[2] || []).map(get).filter(Boolean);
      // prefer body representation
      reps.sort((a, b) => (String(b.a[1]).toLowerCase() === 'body') - (String(a.a[1]).toLowerCase() === 'body'));
      for (const rep of reps) {
        for (const itemRef of rep.a[3] || []) walkItem(get(itemRef), IDENT, info, 0);
        if (info.seg || info.pts.length) break;
      }
      return info;
    }
    function walkItem(item, t, info, depth) {
      if (!item || depth > 6) return;
      switch (item.type) {
        case 'IFCMAPPEDITEM': {
          const map = get(item.a[0]); if (!map) return;
          const origin = axis2(map.a[0]);
          const target = get(item.a[1]);
          let tt = compose(t, origin);
          if (target && target.a[2]) tt = compose(tt, { o: point(get(target.a[2])), x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] });
          const rep = get(map.a[1]);
          (rep && rep.a[3] || []).forEach((r) => walkItem(get(r), tt, info, depth + 1));
          return;
        }
        case 'IFCBOOLEANCLIPPINGRESULT': case 'IFCBOOLEANRESULT':
          walkItem(get(item.a[1]), t, info, depth + 1); return;
        case 'IFCEXTRUDEDAREASOLID': case 'IFCEXTRUDEDAREASOLIDTAPERED': {
          const prof = get(item.a[0]);
          if (prof && !info.profile) info.profile = profileName(prof);
          const pos = compose(t, axis2(item.a[1]));
          const d = V.norm(dir(get(item.a[2])));
          const depthLen = item.a[3] || 0;
          const a = apply(pos, [0, 0, 0]);
          const b = apply(pos, V.mul(d, depthLen));
          if (!info.seg || depthLen > (info.depth || 0)) { info.seg = [a, b]; info.depth = depthLen; info.profileDef = prof; }
          if (info.box && info.pts.length < 400) {
            const ext = V.mul(d, depthLen);
            profileOutline(prof).forEach((q) => { info.pts.push(apply(pos, q)); info.pts.push(apply(pos, V.add(q, ext))); });
          }
          return;
        }
        case 'IFCFACETEDBREP': case 'IFCFACEBASEDSURFACEMODEL': case 'IFCSHELLBASEDSURFACEMODEL': case 'IFCPOLYGONALFACESET': case 'IFCTRIANGULATEDFACESET': {
          collectPoints(item, t, info.pts, 0); return;
        }
        default:
          if (item.type === 'IFCCARTESIANPOINTLIST3D') collectPoints(item, t, info.pts, 0);
      }
    }
    function collectPoints(e, t, out, depth) {
      if (!e || depth > 6 || out.length > 400) return;
      if (e.type === 'IFCCARTESIANPOINT') { out.push(apply(t, point(e))); return; }
      if (e.type === 'IFCCARTESIANPOINTLIST3D') { (e.a[0] || []).slice(0, 400).forEach((c) => out.push(apply(t, c))); return; }
      if (e.type === 'IFCTRIANGULATEDFACESET' || e.type === 'IFCPOLYGONALFACESET') { collectPoints(get(e.a[0]), t, out, depth + 1); return; }
      for (const v of e.a) {
        if (Array.isArray(v)) v.forEach((x) => x && x.ref && collectPoints(get(x), t, out, depth + 1));
        else if (v && v.ref) collectPoints(get(v), t, out, depth + 1);
      }
    }
    /** 2D outline of a profile definition, as points in the extrusion's local frame (z = 0) */
    function profileOutline(prof) {
      if (!prof) return [];
      const d = prof.a;
      const place = prof.type === 'IFCARBITRARYCLOSEDPROFILEDEF' || prof.type === 'IFCARBITRARYPROFILEDEFWITHVOIDS' ? IDENT : (d[2] ? axis2(d[2]) : IDENT);
      let pts2 = [];
      const rect = (w, h) => [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];
      if (prof.type === 'IFCARBITRARYCLOSEDPROFILEDEF' || prof.type === 'IFCARBITRARYPROFILEDEFWITHVOIDS') {
        const c = get(d[2]);
        if (c && c.type === 'IFCPOLYLINE') pts2 = (c.a[0] || []).map((r) => point(get(r)));
        else if (c && c.type === 'IFCINDEXEDPOLYCURVE') { const pl = get(c.a[0]); pts2 = pl ? (pl.a[0] || []).map((x) => [x[0], x[1], 0]) : []; }
        return pts2.slice(0, 64).map((q) => [q[0], q[1], 0]);
      }
      if (/CIRCLE/.test(prof.type)) { const r = d[3] || 0; pts2 = rect(2 * r, 2 * r); }
      else if (typeof d[3] === 'number' && typeof d[4] === 'number') pts2 = rect(d[3], d[4]);
      else if (typeof d[3] === 'number') pts2 = rect(d[3], d[3]);
      return pts2.map((q) => apply(place, [q[0], q[1], 0]));
    }
    /** Longest axis through a point cloud: farthest-from-centroid, then farthest-from-that */
    function axisFromPoints(pts) {
      if (pts.length < 2) return null;
      const c = V.mul(pts.reduce((s, p) => V.add(s, p), [0, 0, 0]), 1 / pts.length);
      let a = pts[0], best = -1;
      pts.forEach((p) => { const d = V.len(V.sub(p, c)); if (d > best) { best = d; a = p; } });
      let b = pts[0]; best = -1;
      pts.forEach((p) => { const d = V.len(V.sub(p, a)); if (d > best) { best = d; b = p; } });
      return [a, b];
    }

    /* elements */
    const MARK = ['Tekla Common.Part mark', 'Part mark', 'PART_POS', 'Part position', 'Mark', 'Position', 'Piece mark', 'Tag'];
    const ASM_MARK = ['Tekla Assembly.Assembly/Cast unit Mark', 'Assembly/Cast unit Mark', 'Assembly mark', 'ASSEMBLY_POS', 'Assembly position', 'Cast unit mark'];
    const PROFILE = ['Tekla Common.Profile', 'Profile', 'PROFILE', 'Profile name', 'Section', 'ProfileName', 'Reference'];
    const MATERIAL = ['Tekla Common.Material', 'Material', 'MATERIAL', 'Grade', 'Steel grade'];
    const LENGTH = ['Tekla Quantity.Length', 'Length', 'LENGTH', 'NetLength', 'Net length'];
    const WEIGHT = ['Tekla Quantity.Weight', 'Weight', 'Net weight', 'NetWeight', 'Mass', 'GrossWeight', 'WEIGHT'];
    const PHASE = ['Tekla Common.Phase', 'Phase', 'PHASE', 'Construction phase', 'Erection phase'];
    const NAME = ['Tekla Common.Name', 'Name'];

    const parts = [];
    const warnings = { noProfile: 0, noMaterial: 0, estimatedWeight: 0, noMark: 0, noPhase: 0 };
    const elements = byType(MAIN_TYPES);
    elements.forEach((el) => {
      const id = el.id;
      const shape = shapeInfo(el.a[6]);
      const tr = world(el.a[5]);
      let seg = null;
      if (shape.seg) seg = [apply(tr, shape.seg[0]), apply(tr, shape.seg[1])];
      else if (shape.pts.length) { const s = axisFromPoints(shape.pts.map((p) => apply(tr, p))); if (s) seg = s; }

      const isPlate = /PLATE/.test(el.type);
      let profile = prop(id, PROFILE) || shape.profile || (typeName.get(id) && looksLikeProfile(typeName.get(id)) ? typeName.get(id) : null) || (looksLikeProfile(el.a[4]) ? el.a[4] : null);
      if (!profile && isPlate && shape.profileDef) profile = 'PL ' + Math.round(Math.min(...plateDims(shape.profileDef, shape.depth)) * unitScale);
      if (!profile) warnings.noProfile++;
      const mat = prop(id, MATERIAL) || material.get(id) || null;
      if (!mat) warnings.noMaterial++;

      let lengthMm = num(prop(id, LENGTH));
      if (lengthMm != null && lengthMm < 100 && unitScale === 1000) lengthMm *= 1000; // metres in a mm-ish file
      if (lengthMm == null && seg) lengthMm = V.len(V.sub(seg[1], seg[0])) * unitScale;
      else if (lengthMm != null && lengthMm < 50) lengthMm *= unitScale;
      lengthMm = lengthMm != null ? Math.round(lengthMm) : null;

      let weightKg = num(prop(id, WEIGHT));
      if (weightKg == null) { weightKg = estimateWeight(profile, lengthMm, shape.profileDef, unitScale); if (weightKg != null) warnings.estimatedWeight++; }

      let mark = prop(id, MARK);
      if (!mark) { warnings.noMark++; }
      const phase = prop(id, PHASE) ?? (partOf.has(id) ? prop(partOf.get(id), PHASE) : null) ?? storeyOf.get(id) ?? (partOf.has(id) ? storeyOf.get(partOf.get(id)) : null);
      if (phase == null) warnings.noPhase++;

      parts.push({
        id, type: el.type.replace('STANDARDCASE', ''), mark: mark ? String(mark) : null,
        name: String(prop(id, NAME) || el.a[2] || el.type.replace('IFC', '').toLowerCase()),
        profile: profile ? normProfile(profile) : null, material: mat ? String(mat) : null,
        lengthMm, weightKg: weightKg != null ? Math.round(weightKg * 10) / 10 : null,
        phase: phase != null ? String(phase) : null, assemblyId: partOf.get(id) || null,
        seg: seg ? seg[0].concat(seg[1]).map((v) => Math.round(v * unitScale)) : null,
      });
    });

    /* generate marks where missing: prefix by type + running number per profile */
    const prefix = { IFCBEAM: 'B', IFCCOLUMN: 'C', IFCMEMBER: 'M', IFCPLATE: 'P' };
    const seen = {};
    parts.forEach((p) => {
      if (p.mark) return;
      const key = p.type + '|' + p.profile + '|' + p.lengthMm;
      if (!seen[key]) seen[key] = `${prefix[p.type] || 'X'}${Object.keys(seen).filter((k) => k.startsWith(p.type)).length + 1}`;
      p.mark = seen[key];
    });

    /* assemblies: real ones from IfcElementAssembly, else each main part is its own assembly */
    const asmMap = new Map();
    parts.forEach((p) => {
      const key = p.assemblyId || 'single-' + p.id;
      if (!asmMap.has(key)) {
        const ae = p.assemblyId ? get(p.assemblyId) : null;
        asmMap.set(key, {
          key, mark: (ae && (prop(ae.id, ASM_MARK) || prop(ae.id, MARK) || ae.a[7])) || null,
          name: ae ? String(prop(ae.id, NAME) || ae.a[2] || 'Assembly') : p.name,
          phase: ae ? (prop(ae.id, PHASE) ?? p.phase) : p.phase, members: [],
        });
      }
      asmMap.get(key).members.push(p);
    });
    // main part = heaviest; assembly mark falls back to main part mark
    const assembliesRaw = Array.from(asmMap.values()).map((a) => {
      const main = a.members.slice().sort((x, y) => (y.weightKg || 0) - (x.weightKg || 0))[0];
      const groups = new Map(); // same mark → qty
      a.members.forEach((m) => {
        const g = groups.get(m.mark);
        if (g) { g.qty++; } else groups.set(m.mark, { mark: m.mark, name: m.name, profile: m.profile || '—', material: m.material || '—', lengthMm: m.lengthMm || 0, qty: 1, weightKg: m.weightKg || 0, nest: null });
      });
      return {
        mark: String(a.mark || main.mark), name: a.name === main.name || !a.name ? titleCase(main.name) : titleCase(a.name),
        profile: main.profile || '—', material: main.material || '—', lengthMm: main.lengthMm || 0, qty: 1,
        weightKg: Math.round(a.members.reduce((s, m) => s + (m.weightKg || 0), 0) * 10) / 10,
        phase: a.phase != null ? String(a.phase) : null,
        warnings: [!main.profile && 'Profile missing in file', !main.material && 'No material grade'].filter(Boolean),
        parts: Array.from(groups.values()),
        segs: a.members.map((m) => m.seg).filter(Boolean),
      };
    });
    // identical assemblies (same mark) → qty
    const assemblies = [];
    const byMark = new Map();
    assembliesRaw.forEach((a) => {
      const k = a.mark + '|' + a.phase;
      if (byMark.has(k) && a.mark && !/^single-/.test(a.mark)) { const t = byMark.get(k); t.qty++; t.segs.push(...a.segs); return; }
      byMark.set(k, a); assemblies.push(a);
    });

    /* context: walls, slabs, ducts, proxies… everything else placed in the building, as world-aligned boxes (mm) */
    const CONTEXT_SKIP = new Set(MAIN_TYPES.concat(['IFCELEMENTASSEMBLY', 'IFCFASTENER', 'IFCMECHANICALFASTENER', 'IFCDISCRETEACCESSORY', 'IFCOPENINGELEMENT',
      'IFCSPACE', 'IFCSPATIALZONE', 'IFCSITE', 'IFCBUILDING', 'IFCBUILDINGSTOREY', 'IFCFACILITY', 'IFCFACILITYPART', 'IFCANNOTATION', 'IFCGRID', 'IFCVIRTUALELEMENT', 'IFCPROJECT']));
    const productIds = new Set();
    byType(['IFCRELCONTAINEDINSPATIALSTRUCTURE']).forEach((rel) => (rel.a[4] || []).forEach((o) => o && productIds.add(o.ref)));
    byType(['IFCRELAGGREGATES']).forEach((rel) => (rel.a[5] || []).forEach((o) => o && productIds.add(o.ref)));
    const partIds = new Set(parts.map((p) => p.id));
    const context = [];
    const contextTypes = {};
    productIds.forEach((id) => {
      if (context.length >= MAX_CONTEXT || partIds.has(id)) return;
      const el = get(id);
      if (!el || CONTEXT_SKIP.has(el.type) || !el.a[6] || !el.a[6].ref || !el.a[5] || !el.a[5].ref) return;
      const shape = shapeInfo(el.a[6], true);
      const tr = world(el.a[5]);
      let pts = shape.pts.map((q) => apply(tr, q));
      if (!pts.length && shape.seg) pts = [apply(tr, shape.seg[0]), apply(tr, shape.seg[1])];
      if (pts.length < 2) return;
      const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      pts.forEach((q) => { for (let k = 0; k < 3; k++) { if (q[k] < lo[k]) lo[k] = q[k]; if (q[k] > hi[k]) hi[k] = q[k]; } });
      if (!isFinite(lo[0])) return;
      const t = el.type.replace('STANDARDCASE', '');
      contextTypes[t] = (contextTypes[t] || 0) + 1;
      context.push({ type: t, box: lo.concat(hi).map((v) => Math.round(v * unitScale)) });
    });

    const phases = Array.from(new Set(assemblies.map((a) => a.phase).filter((x) => x != null)))
      .sort((a, b) => (parseFloat(a) - parseFloat(b)) || String(a).localeCompare(String(b)));
    const profiles = countBy(parts, 'profile');
    const materials = countBy(parts, 'material');

    const W = [];
    if (warnings.noMaterial) W.push({ kind: 'material', count: warnings.noMaterial, text: `${warnings.noMaterial} parts without material grade` });
    if (warnings.noProfile) W.push({ kind: 'profile', count: warnings.noProfile, text: `${warnings.noProfile} parts without a recognisable profile` });
    if (warnings.noPhase && phases.length) W.push({ kind: 'phase', count: warnings.noPhase, text: `${warnings.noPhase} parts without phase` });
    if (warnings.estimatedWeight) W.push({ kind: 'weight', count: warnings.estimatedWeight, text: `${warnings.estimatedWeight} part weights estimated from profile` });
    if (warnings.noMark) W.push({ kind: 'mark', count: warnings.noMark, text: `${warnings.noMark} parts without part mark (generated)` });

    return {
      schema: header.schema, application: header.application || '', unitScale, counts,
      parts, assemblies, phases, profiles, materials, warnings: W, context, contextTypes,
      totals: { parts: parts.length, assemblies: assemblies.reduce((s, a) => s + a.qty, 0), weightKg: Math.round(parts.reduce((s, p) => s + (p.weightKg || 0), 0)) },
      ms: Date.now() - t0,
    };
  }

  /* ------------------------------------------------------------------ helpers */
  function num(v) { if (v == null) return null; const n = typeof v === 'number' ? v : parseFloat(String(v).replace(',', '.')); return isFinite(n) ? n : null; }
  function titleCase(s) { s = String(s || ''); return s === s.toUpperCase() ? s.charAt(0) + s.slice(1).toLowerCase() : s; }
  function countBy(arr, k) { const m = {}; arr.forEach((x) => { const v = x[k] || '—'; m[v] = (m[v] || 0) + 1; }); return m; }
  /** Normalise CAD profile names to catalogue style: HEA400 → HEA 400, PL25*400 → PL 25×400, L100*10 → L 100×10 */
  function normProfile(s) {
    if (!s) return s;
    let p = String(s).trim().toUpperCase().replace(/\s+/g, ' ');
    p = p.replace(/^HE(\d+)([ABM])$/, 'HE$2 $1').replace(/^(HE[ABM]A?|IPE|IPN|UNP|UPE|UPN|HD|CHS|RHS|SHS|PL|FL|L)\s?(\d)/, '$1 $2');
    return p.replace(/(\d)\s?[*X]\s?(\d)/g, '$1×$2');
  }
  function looksLikeProfile(s) { return !!s && /^(HE[ABM]|HD|IPE|IPN|UNP|UPE|UPN|U\d|L\s?\d|RHS|SHS|CHS|HSS|W\d|PL|PLT|FL|BL|TUB|RO|C\d|Z\d|SFB|IPEA|IPEO|HEAA)/i.test(String(s).trim()); }
  function materialName(m, get) {
    if (!m) return null;
    if (m.type === 'IFCMATERIAL') return m.a[0];
    if (m.type === 'IFCMATERIALLAYERSETUSAGE') return materialName(get(m.a[0]), get);
    if (m.type === 'IFCMATERIALLAYERSET' || m.type === 'IFCMATERIALLIST') { const first = (m.a[0] || [])[0]; return first ? materialName(get(first), get) : null; }
    if (m.type === 'IFCMATERIALLAYER') return materialName(get(m.a[0]), get);
    if (m.type === 'IFCMATERIALPROFILESETUSAGE') return materialName(get(m.a[0]), get);
    if (m.type === 'IFCMATERIALPROFILESET') { const first = (m.a[2] || [])[0]; return first ? materialName(get(first), get) : null; }
    if (m.type === 'IFCMATERIALPROFILE') return materialName(get(m.a[2]), get);
    return null;
  }
  function profileName(p) {
    if (!p) return null;
    const name = p.a[1];
    if (name && String(name).trim()) return String(name).trim();
    return null;
  }
  function plateDims(prof, depth) {
    if (prof && prof.type === 'IFCRECTANGLEPROFILEDEF') return [prof.a[3], prof.a[4], depth || Infinity].filter((x) => x > 0);
    return [depth || 0];
  }
  /** kg/m for common European profiles (subset) – used when the file has no weight */
  const KGM = { 'HEA 100': 16.7, 'HEA 120': 19.9, 'HEA 140': 24.7, 'HEA 160': 30.4, 'HEA 180': 35.5, 'HEA 200': 42.3, 'HEA 220': 50.5, 'HEA 240': 60.3, 'HEA 260': 68.2, 'HEA 280': 76.4, 'HEA 300': 88.3, 'HEA 320': 97.6, 'HEA 340': 105, 'HEA 360': 112, 'HEA 400': 125, 'HEA 450': 140, 'HEA 500': 155,
    'HEB 100': 20.4, 'HEB 120': 26.7, 'HEB 140': 33.7, 'HEB 160': 42.6, 'HEB 180': 51.2, 'HEB 200': 61.3, 'HEB 220': 71.5, 'HEB 240': 83.2, 'HEB 260': 93, 'HEB 280': 103, 'HEB 300': 117, 'HEB 400': 155,
    'IPE 100': 8.1, 'IPE 120': 10.4, 'IPE 140': 12.9, 'IPE 160': 15.8, 'IPE 180': 18.8, 'IPE 200': 22.4, 'IPE 220': 26.2, 'IPE 240': 30.7, 'IPE 270': 36.1, 'IPE 300': 42.2, 'IPE 330': 49.1, 'IPE 360': 57.1, 'IPE 400': 66.3, 'IPE 450': 77.6, 'IPE 500': 90.7, 'IPE 600': 122,
    'UNP 100': 10.6, 'UNP 120': 13.4, 'UNP 140': 16, 'UNP 160': 18.8, 'UNP 180': 22, 'UNP 200': 25.3, 'UNP 220': 29.4, 'UNP 240': 33.2, 'UNP 300': 46.2 };
  function estimateWeight(profile, lengthMm, profDef, unitScale) {
    if (!lengthMm) return null;
    const key = String(profile || '').toUpperCase().replace(/^(HE)(\d+)(A|B|M)$/, 'HE$3 $2').replace(/^([A-Z]+)\s*(\d+)$/, '$1 $2');
    if (KGM[key]) return KGM[key] * lengthMm / 1000;
    // profile definition dimensions → area × length × 7850
    if (profDef) {
      const d = profDef.a, s = unitScale / 1000; // to metres
      let area = null;
      if (profDef.type === 'IFCRECTANGLEPROFILEDEF') area = d[3] * d[4] * s * s;
      if (profDef.type === 'IFCISHAPEPROFILEDEF') area = (2 * d[3] * d[6] + (d[4] - 2 * d[6]) * d[5]) * s * s;
      if (profDef.type === 'IFCRECTANGLEHOLLOWPROFILEDEF') area = (d[3] * d[4] - (d[3] - 2 * d[5]) * (d[4] - 2 * d[5])) * s * s;
      if (profDef.type === 'IFCCIRCLEHOLLOWPROFILEDEF') area = Math.PI * (d[3] * d[3] - (d[3] - d[4]) * (d[3] - d[4])) * s * s;
      if (profDef.type === 'IFCLSHAPEPROFILEDEF') area = (d[3] + (d[4] || d[3]) - d[5]) * d[5] * s * s;
      if (profDef.type === 'IFCUSHAPEPROFILEDEF') area = (2 * d[4] * d[6] + (d[3] - 2 * d[6]) * d[5]) * s * s;
      if (area) return area * (lengthMm / 1000) * 7850;
    }
    return null;
  }

  /* ------------------------------------------------------------------ wireframe → SVG */
  /**
   * Isometric SVG of segments. segs: [[x1,y1,z1,x2,y2,z2], …] (mm, z up). groups: [{ segs, color, id }]
   * Returns an SVG string sized to fit width×height.
   */
  function wireframeSVG(groups, { width = 600, height = 400, stroke = 1.6, rotation = 0, background = 'none', selected = null } = {}) {
    const all = [];
    groups.forEach((g) => g.segs.forEach((s) => all.push(s)));
    if (!all.length) return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}"><text x="50%" y="50%" text-anchor="middle" fill="#6b7280" font-size="13">No 3D geometry in this file</text></svg>`;
    const rot = (rotation * Math.PI) / 180;
    const cos30 = Math.cos(Math.PI / 6), sin30 = 0.5;
    const proj = (x, y, z) => {
      const rx = x * Math.cos(rot) - y * Math.sin(rot), ry = x * Math.sin(rot) + y * Math.cos(rot);
      return [(rx - ry) * cos30, -(z) - (rx + ry) * sin30];
    };
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    const projected = groups.map((g) => ({ ...g, lines: g.segs.map((s) => { const a = proj(s[0], s[1], s[2]), b = proj(s[3], s[4], s[5]); [a, b].forEach((p) => { minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]); minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]); }); return [a, b]; }) }));
    const pad = 16;
    const k = Math.min((width - 2 * pad) / ((maxX - minX) || 1), (height - 2 * pad) / ((maxY - minY) || 1));
    const ox = pad + ((width - 2 * pad) - (maxX - minX) * k) / 2, oy = pad + ((height - 2 * pad) - (maxY - minY) * k) / 2;
    const T = (p) => `${(ox + (p[0] - minX) * k).toFixed(1)},${(oy + (p[1] - minY) * k).toFixed(1)}`;
    const body = projected.map((g) => `<g data-asm="${g.id || ''}" stroke="${g.color || '#8a8f98'}" stroke-width="${g.id && g.id === selected ? stroke * 2.2 : stroke * (g.weight || 1)}" stroke-linecap="round">${g.lines.map(([a, b]) => `<path d="M${T(a)}L${T(b)}"/>`).join('')}</g>`).join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="100%" height="100%" preserveAspectRatio="xMidYMid meet" style="background:${background}">${body}</svg>`;
  }

  /** Fit-to-box isometric projection. Returns { groups: [{...g, lines: [[x1,y1,x2,y2]]}], screen(x,y,z) → [sx,sy] } */
  function projectFit(groups, { width = 600, height = 400, pad = 16, rotation = 0 } = {}) {
    const rot = (rotation * Math.PI) / 180, cos30 = Math.cos(Math.PI / 6);
    const proj = (x, y, z) => { const rx = x * Math.cos(rot) - y * Math.sin(rot), ry = x * Math.sin(rot) + y * Math.cos(rot); return [(rx - ry) * cos30, -z - (rx + ry) * 0.5]; };
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    const raw = groups.map((g) => g.segs.map((s) => { const a = proj(s[0], s[1], s[2]), b = proj(s[3], s[4], s[5]); [a, b].forEach((q) => { minX = Math.min(minX, q[0]); maxX = Math.max(maxX, q[0]); minY = Math.min(minY, q[1]); maxY = Math.max(maxY, q[1]); }); return [a, b]; }));
    const k = Math.min((width - 2 * pad) / ((maxX - minX) || 1), (height - 2 * pad) / ((maxY - minY) || 1));
    const ox = pad + ((width - 2 * pad) - (maxX - minX) * k) / 2, oy = pad + ((height - 2 * pad) - (maxY - minY) * k) / 2;
    const T = (q) => [+(ox + (q[0] - minX) * k).toFixed(1), +(oy + (q[1] - minY) * k).toFixed(1)];
    return { groups: groups.map((g, i) => ({ ...g, lines: raw[i].map(([a, b]) => T(a).concat(T(b))) })), screen: (x, y, z) => T(proj(x, y, z)) };
  }

  window.IFC = { parse, normProfile, projectFit, sniff: (text) => /^\s*ISO-10303-21;/.test(text), wireframeSVG, _parseArgs: parseArgs };
})();
