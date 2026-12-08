// Hanzi 3D: turns real font outlines (opentype.js) into Three.js extruded solids.
import * as THREE from 'three';

const CURVE_STEPS = 8;   // flattening used only for classification (containment / winding)

// Split an opentype.js glyph path (font units, y up) into contours of commands.
function contoursOf(glyph) {
  const out = []; let cur = null;
  for (const c of glyph.path.commands) {
    if (c.type === 'M') { cur = [c]; out.push(cur); }
    else if (c.type === 'Z') { cur = null; }
    else if (cur) cur.push(c);
  }
  return out.filter(c => c.length > 2 || (c.length === 2 && c[1].type !== 'L'));
}

// Flatten a contour to a polygon (array of [x, y]) for classification.
function flatten(cmds) {
  const pts = []; let x = 0, y = 0;
  for (const c of cmds) {
    if (c.type === 'M' || c.type === 'L') { x = c.x; y = c.y; pts.push([x, y]); }
    else if (c.type === 'Q') {
      for (let i = 1; i <= CURVE_STEPS; i++) { const t = i / CURVE_STEPS, u = 1 - t;
        pts.push([u*u*x + 2*u*t*c.x1 + t*t*c.x, u*u*y + 2*u*t*c.y1 + t*t*c.y]); }
      x = c.x; y = c.y;
    } else if (c.type === 'C') {
      for (let i = 1; i <= CURVE_STEPS; i++) { const t = i / CURVE_STEPS, u = 1 - t;
        pts.push([u*u*u*x + 3*u*u*t*c.x1 + 3*u*t*t*c.x2 + t*t*t*c.x, u*u*u*y + 3*u*u*t*c.y1 + 3*u*t*t*c.y2 + t*t*t*c.y]); }
      x = c.x; y = c.y;
    }
  }
  if (pts.length > 1) { const a = pts[0], b = pts[pts.length - 1]; if (a[0] === b[0] && a[1] === b[1]) pts.pop(); }
  return pts;
}
const area = p => { let s = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) s += (p[j][0] - p[i][0]) * (p[j][1] + p[i][1]); return s / 2; };
function inside(pt, poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (((yi > pt[1]) !== (yj > pt[1])) && (pt[0] < (xj - xi) * (pt[1] - yi) / (yj - yi) + xi)) c = !c;
  }
  return c;
}
// Is polygon a inside polygon b? Majority vote over several vertices (robust when outlines touch).
function contains(b, a) {
  const n = Math.min(9, a.length); let yes = 0;
  for (let k = 0; k < n; k++) if (inside(a[Math.floor(k * a.length / n)], b)) yes++;
  return yes * 2 > n;
}

// dx/dy: a sub-visible nudge (hundredths of a font unit) applied to holes, so that hole edges are never exactly
// collinear with the outer contour; exact collinearity makes the earcut hole-bridge leave hairline cracks once the
// bevel insets both outlines onto the same line.
function toPath(cmds, path, dx = 0, dy = 0) {
  for (const c of cmds) {
    if (c.type === 'M') path.moveTo(c.x + dx, c.y + dy);
    else if (c.type === 'L') path.lineTo(c.x + dx, c.y + dy);
    else if (c.type === 'Q') path.quadraticCurveTo(c.x1 + dx, c.y1 + dy, c.x + dx, c.y + dy);
    else if (c.type === 'C') path.bezierCurveTo(c.x1 + dx, c.y1 + dy, c.x2 + dx, c.y2 + dy, c.x + dx, c.y + dy);
  }
  return path;
}

// Build THREE.Shapes for a glyph with correct holes, using the font's nonzero fill rule:
// a contour is a hole when its direction is opposite to the smallest contour that contains it.
export function glyphShapes(glyph, stats) {
  const cs = contoursOf(glyph).map(cmds => { const poly = flatten(cmds); return { cmds, poly, a: area(poly) }; })
    .filter(c => c.poly.length >= 3 && Math.abs(c.a) > 1);
  for (const c of cs) {
    c.parent = null;
    for (const o of cs) if (o !== c && Math.abs(o.a) > Math.abs(c.a) && contains(o.poly, c.poly))
      if (!c.parent || Math.abs(o.a) < Math.abs(c.parent.a)) c.parent = o;
  }
  // winding depth along the parent chain decides fill (nonzero)
  for (const c of cs) {
    let w = 0, p = c; while (p) { w += Math.sign(p.a); p = p.parent; }
    c.w = w;
    c.hole = !!c.parent && Math.sign(c.a) !== Math.sign(c.parent.a) && w === 0;
  }
  // Always rebuild the outline as a strictly-simple nonzero union (Clipper). This merges strokes that overlap or
  // abut, removes self-touching spikes inside a contour, and gives earcut clean input. The triangulated area is then
  // checked against the outline area; the direct contour build is only a fallback.
  const merged = unionIfNeeded(cs, true);
  if (stats) stats.merged = !!merged;
  if (merged && triangulationOK(merged)) return merged;
  if (stats) stats.fallback = true;
  return buildDirect(cs);
}
function triangulationOK(shapes) {
  for (const s of shapes) {
    const { shape, holes } = s.extractPoints(12);
    const want = Math.abs(THREE.ShapeUtils.area(shape)) - holes.reduce((a, h) => a + Math.abs(THREE.ShapeUtils.area(h)), 0);
    const tris = THREE.ShapeUtils.triangulateShape(shape, holes);   // (drops duplicated end points first)
    const all = shape.concat(...holes);
    let got = 0;
    for (const [a, b, c] of tris) {
      const p = all[a], q = all[b], r = all[c];
      got += Math.abs((q.x - p.x) * (r.y - p.y) - (r.x - p.x) * (q.y - p.y)) / 2;
    }
    if (Math.abs(got - want) > Math.max(2, want * 0.0005)) return false;
  }
  return true;
}
function buildDirect(cs) {
  const shapes = new Map();
  for (const c of cs) if (!c.hole) shapes.set(c, toPath(c.cmds, new THREE.Shape()));
  let n = 0;
  for (const c of cs) if (c.hole) {
    const s = shapes.get(c.parent); n++;
    if (s) s.holes.push(toPath(c.cmds, new THREE.Path(), 0.037 * (1 + n % 3), 0.029 * (1 + n % 5)));
  }
  return [...shapes.values()];
}

export function extrude(shapes, depth, bevel) {
  const b = Math.min(bevel, depth / 3);
  const g = new THREE.ExtrudeGeometry(shapes, {
    depth: Math.max(1, depth - 2 * b), curveSegments: 12, steps: 1,
    bevelEnabled: b > 0.5, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 2,
  });
  g.translate(0, 0, -depth / 2 + b);   // centre the solid on z = 0, front face towards +z
  g.computeVertexNormals();
  return g;
}

// Small LRU cache of geometries; evicted geometries are disposed.
export class GeoCache {
  constructor(max = 48) { this.max = max; this.m = new Map(); }
  get(key, make) {
    let g = this.m.get(key);
    if (g) { this.m.delete(key); this.m.set(key, g); return g; }
    g = make(); this.m.set(key, g);
    while (this.m.size > this.max) { const [k, old] = this.m.entries().next().value; this.m.delete(k); if (old && !old.userData.inUse) old.dispose(); else if (old) old.userData.dispose = true; }
    return g;
  }
  release(g) { if (g && g.userData.dispose && !g.userData.inUse) g.dispose(); }
  clear() { for (const g of this.m.values()) g && g.dispose(); this.m.clear(); }
  get size() { return this.m.size; }
}

// ---- overlap handling (Clipper union, nonzero fill rule, same as the font rasteriser)
const SC = 64;   // Clipper works on integers: 1/64 font unit precision
function fine(cmds) {
  const pts = []; let x = 0, y = 0;
  const steps = (len) => Math.max(4, Math.min(32, Math.ceil(len / 6)));
  for (const c of cmds) {
    if (c.type === 'M' || c.type === 'L') { x = c.x; y = c.y; pts.push([x, y]); }
    else if (c.type === 'Q') { const n = steps(Math.hypot(c.x1 - x, c.y1 - y) + Math.hypot(c.x - c.x1, c.y - c.y1));
      for (let i = 1; i <= n; i++) { const t = i / n, u = 1 - t; pts.push([u*u*x + 2*u*t*c.x1 + t*t*c.x, u*u*y + 2*u*t*c.y1 + t*t*c.y]); } x = c.x; y = c.y; }
    else if (c.type === 'C') { const n = steps(Math.hypot(c.x1 - x, c.y1 - y) + Math.hypot(c.x2 - c.x1, c.y2 - c.y1) + Math.hypot(c.x - c.x2, c.y - c.y2));
      for (let i = 1; i <= n; i++) { const t = i / n, u = 1 - t; pts.push([u*u*u*x + 3*u*u*t*c.x1 + 3*u*t*t*c.x2 + t*t*t*c.x, u*u*u*y + 3*u*u*t*c.y1 + 3*u*t*t*c.y2 + t*t*t*c.y]); } x = c.x; y = c.y; }
  }
  return pts;
}
function unionIfNeeded(cs, force) {
  const CL = globalThis.ClipperLib; if (!CL || !cs.length) return null;
  const paths = cs.map(c => fine(c.cmds).map(([x, y]) => ({ X: Math.round(x * SC), Y: Math.round(y * SC) })));
  const pa = paths.map(p => CL.Clipper.Area(p));
  const cpr = new CL.Clipper(); cpr.StrictlySimple = true;
  cpr.AddPaths(paths, CL.PolyType.ptSubject, true);
  const tree = new CL.PolyTree();
  cpr.Execute(CL.ClipType.ctUnion, tree, CL.PolyFillType.pftNonZero, CL.PolyFillType.pftNonZero);
  const out = CL.Clipper.PolyTreeToPaths(tree);
  // clean outline: same number of contours and the same filled area => nothing overlapped or touched
  const filled = Math.abs(out.reduce((s, p) => s + CL.Clipper.Area(p), 0));
  const orig = Math.abs(cs.reduce((s, c, i) => s + (c.hole ? -1 : 1) * Math.abs(pa[i]), 0));
  const holes0 = cs.filter(c => c.hole).length;
  let outers = 0, holes = 0; (function walk(n) { for (const ch of n.Childs()) { ch.IsHole() ? holes++ : outers++; walk(ch); } })(tree);
  if (!force && outers === cs.length - holes0 && holes === holes0 && Math.abs(filled - orig) < Math.max(8 * SC * SC, orig * 0.00002)) return null;   // within 8 square font units
  const shapes = []; let k = 0;
  const pathOf = (pts, P, dx = 0, dy = 0) => { pts.forEach((p, i) => i ? P.lineTo(p.X / SC + dx, p.Y / SC + dy) : P.moveTo(p.X / SC + dx, p.Y / SC + dy)); return P; };
  (function walk(n) {
    for (const o of n.Childs()) {
      if (o.IsHole()) continue;
      const pts = CL.Clipper.CleanPolygon(o.Contour(), 0.25 * SC);
      if (pts.length < 3) continue;
      const s = pathOf(pts, new THREE.Shape());
      for (const h of o.Childs()) { k++; const hp = CL.Clipper.CleanPolygon(h.Contour(), 0.25 * SC); if (hp.length >= 3) s.holes.push(pathOf(hp, new THREE.Path(), 0.037 * (1 + k % 3), 0.029 * (1 + k % 5))); walk(h); }
      shapes.push(s);
    }
  })(tree);
  return shapes;
}
