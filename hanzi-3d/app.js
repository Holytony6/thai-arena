// Hanzi 3D: conversational Mandarin character inspector.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/RoomEnvironment.js';
import { glyphShapes, extrude, GeoCache } from './glyph.js';

const VERSION = '1.1.0';
const NS = 'h3d.';
const $ = s => document.querySelector(s);
const store = {
  get(k, d) { try { const v = localStorage.getItem(NS + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(NS + k, JSON.stringify(v)); } catch (e) { /* storage full or blocked */ } },
};
const VOC = window.H3D_VOCAB;
const WORDS = VOC.words;
const BYS = new Map(WORDS.map(w => [w.s, w]));

// ---------------------------------------------------------------- settings & progress
const S = Object.assign({ mat: 'gold', depth: 120, light: 1, spin: false, py: false, en: false, trad: false, rate: 0.8, libPy: true, libEn: true }, store.get('settings', {}));
const P = Object.assign({ fav: [], hard: [], seen: {}, last: null }, store.get('progress', {}));
const saveS = () => store.set('settings', S);
const saveP = () => store.set('progress', P);

// ---------------------------------------------------------------- fonts
const FONT_FILES = { sc: 'fonts/NotoSansSC-Bold.otf', tc: 'fonts/NotoSansTC-Bold.otf' };
const FONT_NAMES = { sc: 'Noto Sans CJK SC Bold', tc: 'Noto Sans CJK TC Bold' };
const fonts = {}; const fontJobs = {};
function loadFont(v, onProgress) {
  if (fontJobs[v]) return fontJobs[v];
  fontJobs[v] = (async () => {
    const r = await fetch(FONT_FILES[v]);
    if (!r.ok) throw new Error('font ' + r.status);
    const total = +r.headers.get('content-length') || 0;
    let buf;
    if (r.body && total && onProgress) {
      const rd = r.body.getReader(); const parts = []; let got = 0;
      for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; onProgress(got / total); }
      buf = new Uint8Array(got); let o = 0; for (const p of parts) { buf.set(p, o); o += p.length; } buf = buf.buffer;
    } else buf = await r.arrayBuffer();
    fonts[v] = opentype.parse(buf);
    return fonts[v];
  })();
  fontJobs[v].catch(() => { delete fontJobs[v]; });
  return fontJobs[v];
}
const variant = () => (S.trad ? 'tc' : 'sc');

// ---------------------------------------------------------------- renderer (one, reused)
const canvas = $('#gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance', preserveDrawingBuffer: !!window.H3D_TEST });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
const camera = new THREE.PerspectiveCamera(32, 1, 0.01, 200);
camera.position.set(0, 0, 4);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true; controls.dampingFactor = 0.09;
controls.rotateSpeed = 0.9; controls.zoomSpeed = 1.1; controls.panSpeed = 0.9;
controls.screenSpacePanning = true;
controls.minDistance = 0.12; controls.maxDistance = 30;
controls.autoRotateSpeed = 2.2;
controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
const key = new THREE.DirectionalLight(0xfff4e0, 2.2); key.position.set(2.5, 3, 4); scene.add(key);
const rim = new THREE.DirectionalLight(0x9fc4ff, 1.1); rim.position.set(-3, 1.5, -3); scene.add(rim);
const fill = new THREE.HemisphereLight(0xdde6ff, 0x0a0f1e, 0.35); scene.add(fill);
const MATS = {
  gold:   () => new THREE.MeshPhysicalMaterial({ color: 0xe2b34a, metalness: 1, roughness: 0.26, clearcoat: 0.4, clearcoatRoughness: 0.2 }),
  jade:   () => new THREE.MeshPhysicalMaterial({ color: 0x14684a, metalness: 0, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.06, sheen: 0.25, sheenColor: new THREE.Color(0x6fdcab), specularIntensity: 0.7 }),
  silver: () => new THREE.MeshPhysicalMaterial({ color: 0xd4d8de, metalness: 1, roughness: 0.2, clearcoat: 0.3 }),
  ivory:  () => new THREE.MeshPhysicalMaterial({ color: 0xf1e7d0, metalness: 0, roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.3 }),
  matte:  () => new THREE.MeshStandardMaterial({ color: 0xb9bfca, metalness: 0, roughness: 0.95 }),
};
const MAT_LABEL = { gold: 'Gold', jade: 'Jade', silver: 'Silver', ivory: 'Ivory', matte: 'Matte' };
let material = MATS[S.mat] ? MATS[S.mat]() : MATS.gold();
const TEST_MAT = new THREE.MeshBasicMaterial({ color: 0xffffff });
function applyLight() {
  key.intensity = 2.2 * S.light; rim.intensity = 1.1 * S.light; fill.intensity = 0.35 * S.light;
  scene.environmentIntensity = 0.9 * S.light; dirty = true;
}
function setMaterial(name) {
  S.mat = name; saveS(); const old = material; material = MATS[name]();
  group.traverse(o => { if (o.isMesh) o.material = window.H3D_FLAT ? TEST_MAT : material; }); old.dispose(); dirty = true;
}

// ---------------------------------------------------------------- glyph meshes
const cache = new GeoCache(24);
const group = new THREE.Group(); scene.add(group);
let dirty = true;
let current = null;   // { text, items:[{ch, mesh, x, w}], focus: -1|index, missing:[] }
const EM = 1000, BEVEL = (window.H3D_BEVEL ?? 6);
function geoFor(font, v, ch, depth) {
  return cache.get(v + '|' + depth + '|' + ch, () => {
    const g = font.charToGlyph(ch);
    const shapes = glyphShapes(g);
    if (!shapes.length) return null;
    return extrude(shapes, depth, BEVEL);
  });
}
function clearGroup() {
  for (const o of [...group.children]) { group.remove(o); if (o.geometry) { o.geometry.userData.inUse = false; cache.release(o.geometry); } }
}
function supported(font, ch) {
  if (/\s/.test(ch)) return true;
  return font.charToGlyphIndex(ch) > 0;
}
function layout(text) {
  const font = fonts[variant()], v = variant();
  clearGroup();
  const chars = [...text]; const items = []; const missing = [];
  const asc = font.ascender, desc = font.descender, cy = (asc + desc) / 2;
  let x = 0;
  for (const ch of chars) {
    const ok = supported(font, ch);
    if (!ok) { missing.push(ch); items.push({ ch, mesh: null, x, w: 0, missing: true }); continue; }
    const glyph = font.charToGlyph(ch);
    const adv = glyph.advanceWidth || EM;
    const geo = /\s/.test(ch) ? null : geoFor(font, v, ch, S.depth);
    let mesh = null;
    if (geo) {
      geo.userData.inUse = true;
      mesh = new THREE.Mesh(geo, window.H3D_FLAT ? TEST_MAT : material);
      mesh.position.set(x, -cy, 0); mesh.userData.idx = items.length;
      group.add(mesh);
    }
    items.push({ ch, mesh, x, w: adv });
    x += adv;
  }
  // centre the whole line; font units -> world units (1 em = 1)
  group.scale.setScalar(1 / EM);
  group.position.set(-x / 2 / EM, 0, 0);
  current = { text, items, width: x, focus: -1, missing };
  dirty = true;
  return current;
}
function showFocus(i) {
  if (!current) return;
  current.focus = i;
  for (const it of current.items) if (it.mesh) it.mesh.visible = i < 0 || it.mesh.userData.idx === i;
  const it = i >= 0 ? current.items[i] : null;
  // keep the focused character centred
  const cx = it ? (it.x + it.w / 2) : current.width / 2;
  group.position.x = -cx / EM;
  frame(true);
  renderChips();
}
function bounds() {
  const box = new THREE.Box3(); group.updateMatrixWorld(true);
  for (const o of group.children) if (o.visible) box.expandByObject(o);
  if (box.isEmpty()) box.set(new THREE.Vector3(-0.5, -0.5, -0.1), new THREE.Vector3(0.5, 0.5, 0.1));
  return box;
}

// ---------------------------------------------------------------- camera presets (smooth)
let tween = null;
const VIEWS = { front: [0, 0, 1], back: [0, 0, -1], left: [-1, 0, 0], right: [1, 0, 0], top: [0, 1, 0.0001], persp: [0.62, 0.42, 0.85] };
function fitDistance(box, dir) {
  const size = box.getSize(new THREE.Vector3());
  const aspect = Math.max(0.2, camera.aspect);
  const vfov = THREE.MathUtils.degToRad(camera.fov);
  const hfov = 2 * Math.atan(Math.tan(vfov / 2) * aspect);
  let w, h;
  if (Math.abs(dir[1]) > 0.9) { w = size.x; h = size.z; }
  else if (Math.abs(dir[0]) > 0.9) { w = size.z; h = size.y; }
  else { w = Math.max(size.x, size.z * 0.5); h = size.y; }
  const m = 1.32;
  return Math.max((h * m / 2) / Math.tan(vfov / 2), (w * m / 2) / Math.tan(hfov / 2), 0.6) + size.z / 2;
}
function view(name, instant) {
  const box = bounds(); const c = box.getCenter(new THREE.Vector3());
  const d = new THREE.Vector3(...VIEWS[name]).normalize();
  const dist = fitDistance(box, VIEWS[name]);
  const to = c.clone().add(d.multiplyScalar(dist));
  const up = name === 'top' ? new THREE.Vector3(0, 0, -1) : new THREE.Vector3(0, 1, 0);
  if (name === 'top') camera.up.set(0, 0, -1); else camera.up.set(0, 1, 0);
  if (instant) { camera.position.copy(to); controls.target.copy(c); camera.lookAt(c); controls.update(); dirty = true; tween = null; return; }
  tween = { t0: performance.now(), dur: 520, p0: camera.position.clone(), p1: to, c0: controls.target.clone(), c1: c, up };
  curView = name; markView();
}
let curView = 'front';
function frame(instant) { view(curView === 'persp' ? 'persp' : 'front', instant); if (curView !== 'persp') curView = 'front'; markView(); }
function stepTween(now) {
  if (!tween) return;
  let t = Math.min(1, (now - tween.t0) / tween.dur); const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  // move along a sphere around the target for a natural orbit
  const c = tween.c0.clone().lerp(tween.c1, e);
  const a = tween.p0.clone().sub(tween.c0), b = tween.p1.clone().sub(tween.c1);
  const la = a.length(), lb = b.length();
  const dir = a.clone().normalize().lerp(b.clone().normalize(), e);
  if (dir.lengthSq() < 1e-6) dir.copy(b).normalize();
  dir.normalize().multiplyScalar(la + (lb - la) * e);
  camera.position.copy(c).add(dir); controls.target.copy(c); camera.lookAt(c);
  dirty = true;
  if (t >= 1) tween = null;
}

// ---------------------------------------------------------------- render loop (renders only when something changed)
let frames = 0, fpsT = performance.now(), fps = 0;
function resize() {
  const r = canvas.getBoundingClientRect();
  const w = Math.max(1, r.width), h = Math.max(1, r.height);
  // cap pixel ratio and total pixels (battery + memory on phones)
  let pr = Math.min(window.devicePixelRatio || 1, 2);
  const maxPx = 3.2e6; if (w * h * pr * pr > maxPx) pr = Math.sqrt(maxPx / (w * h));
  renderer.setPixelRatio(pr); renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix(); dirty = true;
}
new ResizeObserver(() => { resize(); }).observe(canvas);
window.addEventListener('orientationchange', () => setTimeout(() => { resize(); frame(true); }, 250));
function loop(now) {
  requestAnimationFrame(loop);
  stepTween(now);
  const moved = controls.update();
  if (moved || dirty || controls.autoRotate) {
    renderer.render(scene, camera); dirty = false; frames++;
  }
  if (now - fpsT > 1000) { fps = Math.round(frames * 1000 / (now - fpsT)); frames = 0; fpsT = now; const f = $('#fps'); if (f) f.textContent = fps ? fps + ' fps while moving' : 'idle (no redraws)'; }
}

// ---------------------------------------------------------------- personal collections (all local)
// words are keyed by their simplified form, phrases by their simplified text
const PHRASES = VOC.phrases;
const pkey = p => p.w.join('');
const PBYK = new Map(PHRASES.map(p => [pkey(p), p]));
for (const k of ['fav', 'hard', 'favP', 'sel', 'selP', 'excl', 'exclP']) if (!Array.isArray(P[k])) P[k] = [];
const SETS = {};
function syncSets() { for (const k of ['fav', 'hard', 'favP', 'sel', 'selP', 'excl', 'exclP']) SETS[k] = new Set(P[k]); }
syncSets();
function setFlag(k, key, on) {
  const s = SETS[k]; if (on) s.add(key); else s.delete(key);
  P[k] = [...s]; saveP();
}
const has = (k, key) => SETS[k].has(key);
const activeWords = () => WORDS.filter(w => !has('excl', w.s));
const phraseItem = p => ({ s: pkey(p), t: p.wt.join(''), py: p.py, en: p.en, phrase: p, isPhrase: true });

// ---------------------------------------------------------------- vocabulary queue
let queue = [], qi = 0, qctx = null;   // qctx: { kind: 'words'|'phrase'|'custom'|'collection', name }
let sub = null;                        // a word of the current phrase shown on its own (does not change the queue)
function itemText(it) { return S.trad ? (it.t || it.s) : it.s; }
async function show(it, opts = {}) {
  await ensureFont();
  const text = it.custom ? it.s : itemText(it);
  layout(text);
  curView = curView === 'persp' ? 'persp' : 'front';
  frame(!opts.animate);
  if (!it.custom && it.s && !it.isPhrase) { P.seen[it.s] = (P.seen[it.s] || 0) + 1; P.last = it.s; saveP(); }
  renderInfo(it); renderChips(); renderNav();
}
function cur() { return sub || queue[qi]; }
function go(d) { if (!queue.length) return; sub = null; qi = (qi + d + queue.length) % queue.length; show(queue[qi]); }
function openWords(list, i) { sub = null; queue = list; qi = Math.max(0, i); qctx = { kind: 'words' }; show(cur()); }
function openPhraseToken(p, ti) {
  sub = null;
  const toks = p.w.map((w, i) => ({ s: w, t: p.wt[i], py: p.tp[i], en: p.g[i], phrase: p })).filter(x => x.py);
  const idx = toks.findIndex(x => x.s === p.w[ti]);
  queue = toks; qi = Math.max(0, idx); qctx = { kind: 'phrase', phrase: p }; show(cur());
}
function openCustom(text) { sub = null; queue = [{ s: text, custom: true }]; qi = 0; qctx = { kind: 'custom' }; show(cur()); }
// a study session over a personal collection: prev/next stay inside it
function collection(name) {
  const W = k => WORDS.filter(w => has(k, w.s) && !has('excl', w.s));
  const Ph = k => PHRASES.filter(p => has(k, pkey(p)) && !has('exclP', pkey(p))).map(phraseItem);
  switch (name) {
    case 'starW': return W('fav');
    case 'starP': return Ph('favP');
    case 'sel': return [...W('sel'), ...Ph('selP')];
    case 'hard': return W('hard');
    default: return [];
  }
}
const COLL_LABEL = { starW: 'Starred words', starP: 'Starred phrases', sel: 'My study selection', hard: 'Difficult words', excl: 'Excluded' };
function studyCollection(name) {
  const list = collection(name); if (!list.length) return false;
  sub = null; queue = list; qi = 0; qctx = { kind: 'collection', name }; show(cur());
  if (!wide()) closeSheets();
  return true;
}

// ---------------------------------------------------------------- UI rendering
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function renderInfo(it) {
  const pyEl = $('#py'), enEl = $('#en'), ctx = $('#ctx'), msg = $('#msg');
  const custom = it.custom;
  pyEl.textContent = custom ? '' : (it.py || ''); enEl.textContent = custom ? '' : (it.en || '');
  pyEl.classList.toggle('hid', !S.py); enEl.classList.toggle('hid', !S.en);
  $('#tPy').classList.toggle('on', S.py); $('#tEn').classList.toggle('on', S.en);
  const p = it.phrase || (qctx && qctx.kind === 'phrase' ? qctx.phrase : null);
  if (p) {
    ctx.innerHTML = '<span class="who">' + (p.who === 'me' ? 'You say' : 'You hear') + '</span>' +
      (S.trad ? p.wt : p.w).map((w, i) => p.tp[i] ? `<button class="tok${!it.isPhrase && p.w[i] === it.s ? ' on' : ''}" data-ti="${i}">${esc(w)}</button>` : `<span>${esc(w)}</span>`).join('') +
      (sub ? '<button class="tok whole" data-whole="1">全句</button>' : '') +
      `<div class="pen">${esc(p.en)}</div>`;
    ctx.hidden = false;
  } else ctx.hidden = true;
  const miss = current && current.missing.length ? current.missing : [];
  if (miss.length) { msg.textContent = 'Not in ' + FONT_NAMES[variant()] + ': ' + [...new Set(miss)].join(' ') + ' — not shown (no substitute is drawn).'; msg.hidden = false; }
  else msg.hidden = true;
  const word = !custom && !it.isPhrase && it.s, phr = it.isPhrase;
  $('#bFav').classList.toggle('on', phr ? has('favP', it.s) : (!!word && has('fav', it.s)));
  $('#bHard').classList.toggle('on', !!word && has('hard', it.s));
  $('#bFav').disabled = !(word || phr); $('#bHard').disabled = !word;
}
function renderChips() {
  const el = $('#chips'); if (!current) return;
  const real = current.items.map((x, i) => [x, i]).filter(([x]) => x.mesh);
  if (real.length < 2) { el.innerHTML = ''; el.hidden = true; return; }
  el.hidden = false;
  el.innerHTML = `<button class="chip${current.focus < 0 ? ' on' : ''}" data-ci="-1">${real.length > 3 ? 'All' : esc(current.text.replace(/\s+/g, ''))}</button>` +
    real.map(([x, i]) => `<button class="chip ch${current.focus === i ? ' on' : ''}" data-ci="${i}">${esc(x.ch)}</button>`).join('');
}
function renderNav() {
  const SHORT = { starW: '★', starP: '★', sel: '✓', hard: '⚑' };
  const lbl = qctx && qctx.kind === 'collection' ? SHORT[qctx.name] + ' ' : '';
  $('#pos').textContent = queue.length > 1 || lbl ? lbl + (qi + 1) + ' / ' + queue.length : '';
}
function markView() { document.querySelectorAll('[data-view]').forEach(b => b.classList.toggle('on', b.dataset.view === curView)); }

// ---- library sheet
let tab = 'words', cat = 'All', selMode = false, coll = 'starW';
const fold = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, '').toLowerCase();
function filtered() {   // words shown in the Words tab (excluded words are hidden)
  const q = $('#q').value.trim().toLowerCase();
  let list = activeWords();
  if (cat !== 'All') list = list.filter(w => w.c === cat);
  if (q) { const qn = fold(q); list = list.filter(w => w.s.includes(q) || (w.t || '').includes(q) || w.en.toLowerCase().includes(q) || fold(w.py).includes(qn)); }
  return list;
}
function filteredPhrases() {
  const q = $('#q').value.trim().toLowerCase();
  return PHRASES.filter(p => !has('exclP', pkey(p))).filter(p => !q || p.w.join('').includes(q) || p.wt.join('').includes(q) || p.en.toLowerCase().includes(q) || fold(p.py).includes(fold(q)));
}
const wordRow = (w, i, opt = {}) => `<div class="row${selMode && !opt.restore ? ' selm' : ''}${has('sel', w.s) && selMode ? ' picked' : ''}" data-wi="${i}"${opt.coll ? ` data-coll="${opt.coll}"` : ''}>` +
  (selMode && !opt.restore ? `<i class="cb">${has('sel', w.s) ? '✓' : ''}</i>` : '') +
  `<b>${esc(S.trad ? w.t : w.s)}</b><span class="rp">${esc(w.py)}</span><span class="re">${esc(w.en)}</span>` +
  `<span class="ra">${has('hard', w.s) ? '<i class="mk h">⚑</i>' : ''}` +
  (opt.restore ? `<button class="rb" data-restore-w="${esc(w.s)}">Restore</button>` :
   (opt.coll === 'sel' ? `<button class="rb" data-unsel-w="${esc(w.s)}" aria-label="Remove from selection">✕</button>` : '') +
   `<button class="rb star${has('fav', w.s) ? ' on' : ''}" data-star-w="${esc(w.s)}" aria-label="${has('fav', w.s) ? 'Remove star' : 'Star'}">${has('fav', w.s) ? '★' : '☆'}</button><button class="rb ex" data-ex-w="${esc(w.s)}" aria-label="Exclude">⊘</button>`) + '</span></div>';
const phraseRow = (p, opt = {}) => { const k = pkey(p);
  return `<div class="prow${selMode && !opt.restore ? ' selm' : ''}${has('selP', k) && selMode ? ' picked' : ''}" data-pk="${esc(k)}"${opt.coll ? ` data-coll="${opt.coll}"` : ''}>` +
  (selMode && !opt.restore ? `<i class="cb">${has('selP', k) ? '✓' : ''}</i>` : '') +
  `<div class="pmain"><div class="pw">${(S.trad ? p.wt : p.w).map((w, ti) => p.tp[ti] ? `<button class="tok" data-pk="${esc(k)}" data-ti="${ti}">${esc(w)}</button>` : `<span>${esc(w)}</span>`).join('')}</div>` +
  `<div class="ppy">${esc(p.py)}</div><div class="pe"><span class="who">${p.who === 'me' ? 'You say' : 'You hear'}</span> <span class="pen2">${esc(p.en)}</span></div></div>` +
  `<span class="ra">` + (opt.restore ? `<button class="rb" data-restore-p="${esc(k)}">Restore</button>` :
   (opt.coll === 'sel' ? `<button class="rb" data-unsel-p="${esc(k)}" aria-label="Remove from selection">✕</button>` : '') +
   `<button class="rb star${has('favP', k) ? ' on' : ''}" data-star-p="${esc(k)}" aria-label="${has('favP', k) ? 'Remove star' : 'Star'}">${has('favP', k) ? '★' : '☆'}</button><button class="rb ex" data-ex-p="${esc(k)}" aria-label="Exclude">⊘</button>`) + '</span></div>'; };
let shownWords = [], shownPhrases = [];
function renderList() {
  const el = $('#list');
  document.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  const lib = tab !== 'saved';
  if (!lib) selMode = false;
  document.body.classList.toggle('lib-nopy', !S.libPy); document.body.classList.toggle('lib-noen', !S.libEn);
  $('#lPy').classList.toggle('on', S.libPy); $('#lEn').classList.toggle('on', S.libEn);
  $('#bSel').hidden = !lib; $('#bSel').classList.toggle('on', selMode); $('#bSel').textContent = selMode ? 'Done' : 'Select';
  $('#q').hidden = !lib;
  $('#cats').hidden = tab !== 'words';
  $('#cats').innerHTML = ['All', ...VOC.cats].map(c => `<button class="cat${c === cat ? ' on' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('');
  const nSel = SETS.sel.size + SETS.selP.size;
  $('#selbar').hidden = !(lib && selMode);
  $('#selN').textContent = nSel + ' selected';
  $('#bStudySel').textContent = 'Study Selected (' + collection('sel').length + ')';
  $('#bStudySel').disabled = !collection('sel').length;
  $('#colls').hidden = lib;
  if (tab === 'phrases') {
    shownPhrases = filteredPhrases();
    el.innerHTML = shownPhrases.map(p => phraseRow(p)).join('') || '<p class="empty">No phrases match.</p>';
    el.dataset.n = shownPhrases.length; return;
  }
  if (tab === 'words') {
    shownWords = filtered();
    el.innerHTML = shownWords.map((w, i) => wordRow(w, i)).join('') || '<p class="empty">No words match. Use “Inspect” to view any Chinese text.</p>';
    el.dataset.n = shownWords.length; return;
  }
  // ---- Saved: five collections
  const counts = { starW: collection('starW').length, starP: collection('starP').length, sel: collection('sel').length, hard: collection('hard').length, excl: SETS.excl.size + SETS.exclP.size };
  $('#colls').innerHTML = Object.keys(COLL_LABEL).map(k => `<button class="cat${coll === k ? ' on' : ''}" data-collpick="${k}">${COLL_LABEL[k]} <span class="cn">${counts[k]}</span></button>`).join('');
  let html = '';
  if (coll === 'excl') {
    const ws = WORDS.filter(w => has('excl', w.s)), ps = PHRASES.filter(p => has('exclP', pkey(p)));
    shownWords = ws;
    html = (ws.length + ps.length ? `<div class="collhead"><span>${ws.length} words · ${ps.length} phrases hidden from study</span><button class="sbtn" id="bRestoreAll">Restore all</button></div>` : '') +
      ws.map((w, i) => wordRow(w, i, { restore: true })).join('') + ps.map(p => phraseRow(p, { restore: true })).join('');
    el.innerHTML = html || '<p class="empty">Nothing excluded. Tap ⊘ beside a word or phrase to hide it from study.</p>';
    el.dataset.n = ws.length + ps.length; return;
  }
  const items = collection(coll);
  shownWords = items.filter(x => !x.isPhrase);
  html = items.length ? `<div class="collhead"><span>${items.length} ${COLL_LABEL[coll].toLowerCase()}</span><button class="sbtn go" data-study="${coll}">Study in 3D</button></div>` : '';
  let wi = 0;
  html += items.map(x => x.isPhrase ? phraseRow(x.phrase, { coll }) : wordRow(x, wi++, { coll })).join('');
  const empty = { starW: 'Tap ☆ beside a word to star it.', starP: 'Tap ☆ beside a phrase to star it.', sel: 'Tap Select in Words or Phrases, then pick entries.', hard: 'Flag words with ⚑ in the 3D viewer.' };
  el.innerHTML = html || `<p class="empty">${empty[coll]}</p>`;
  el.dataset.n = items.length;
}
function refreshAfterChange() { renderList(); const it = cur(); if (it) renderInfo(it); }
function openSheet(id) { closeSheets(); $(id).classList.add('open'); document.body.classList.add('sheet-open'); if (id === '#browse') { renderList(); } }
function closeSheets() { document.querySelectorAll('.sheet').forEach(s => s.classList.remove('open')); document.body.classList.remove('sheet-open'); }
function wide() { return matchMedia('(min-width: 900px) and (orientation: landscape)').matches || matchMedia('(min-width: 1100px)').matches; }

// ---------------------------------------------------------------- speech (built into Safari; no network service)
function speak(text) {
  if (!('speechSynthesis' in window) || !text) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = S.trad ? 'zh-TW' : 'zh-CN'; u.rate = S.rate;
  const vs = speechSynthesis.getVoices();
  const v = vs.find(v => v.lang.replace('_', '-') === u.lang) || vs.find(v => /^zh/i.test(v.lang));
  if (v) u.voice = v;
  speechSynthesis.speak(u);
}

// ---------------------------------------------------------------- settings sheet
function renderSettings() {
  $('#mats').innerHTML = Object.keys(MATS).map(m => `<button class="sw ${m}${S.mat === m ? ' on' : ''}" data-mat="${m}"><i></i>${MAT_LABEL[m]}</button>`).join('');
  $('#depth').value = S.depth; $('#depthV').textContent = Math.round(S.depth / 10) + '% of the character height';
  $('#light').value = S.light; $('#lightV').textContent = Math.round(S.light * 100) + '%';
  $('#spin').checked = S.spin;
}

// ---------------------------------------------------------------- startup
async function ensureFont() {
  const v = variant();
  if (fonts[v]) return fonts[v];
  const ld = $('#loading'); ld.hidden = false;
  $('#ldT').textContent = 'Loading ' + FONT_NAMES[v] + '…';
  try {
    await loadFont(v, p => { $('#ldBar').style.width = Math.round(p * 100) + '%'; });
  } catch (e) {
    $('#ldT').textContent = 'Could not load the font. Connect once to the internet, then it works offline.'; throw e;
  } finally { if (fonts[v]) ld.hidden = true; }
  return fonts[v];
}
function bind() {
  document.addEventListener('click', e => {
    const t = e.target.closest('button, [data-view], [data-wi], .prow'); if (!t) return;
    const d = t.dataset;
    if (d.view) { curView = d.view; view(d.view); return; }
    if (d.ci != null) { showFocus(+d.ci); return; }
    if (d.tab) { tab = d.tab; renderList(); $('#list').scrollTop = 0; return; }
    if (d.cat) { cat = d.cat; renderList(); $('#list').scrollTop = 0; return; }
    if (d.collpick) { coll = d.collpick; renderList(); $('#list').scrollTop = 0; return; }
    if (d.study) { studyCollection(d.study); return; }
    if (d.starW) { setFlag('fav', d.starW, !has('fav', d.starW)); refreshAfterChange(); return; }
    if (d.starP) { setFlag('favP', d.starP, !has('favP', d.starP)); refreshAfterChange(); return; }
    if (d.exW) { setFlag('excl', d.exW, true); setFlag('sel', d.exW, false); refreshAfterChange(); return; }
    if (d.exP) { setFlag('exclP', d.exP, true); setFlag('selP', d.exP, false); refreshAfterChange(); return; }
    if (d.unselW) { setFlag('sel', d.unselW, false); refreshAfterChange(); return; }
    if (d.unselP) { setFlag('selP', d.unselP, false); refreshAfterChange(); return; }
    if (d.restoreW) { setFlag('excl', d.restoreW, false); refreshAfterChange(); return; }
    if (d.restoreP) { setFlag('exclP', d.restoreP, false); refreshAfterChange(); return; }
    if (d.whole) { sub = null; show(queue[qi]); return; }
    const inList = !!t.closest('#list');
    // selection mode: tapping a word row or anywhere on a phrase row toggles it
    if (selMode && inList) {
      const row = t.closest('[data-wi], .prow');
      if (row && row.dataset.wi != null) { const w = shownWords[+row.dataset.wi]; setFlag('sel', w.s, !has('sel', w.s)); }
      else if (row) { const k = row.dataset.pk; setFlag('selP', k, !has('selP', k)); }
      renderList(); return;
    }
    if (d.wi != null) {
      const w = shownWords[+d.wi];
      if (d.coll) { const list = collection(d.coll); sub = null; queue = list; qi = Math.max(0, list.findIndex(x => x.s === w.s)); qctx = { kind: 'collection', name: d.coll }; show(cur()); }
      else openWords(shownWords, +d.wi);
      if (!wide()) closeSheets(); return;
    }
    if (inList && d.pk != null && d.ti != null) { openPhraseToken(PBYK.get(d.pk), +d.ti); if (!wide()) closeSheets(); return; }
    if (inList && t.classList.contains('prow')) {   // a whole phrase in 3D; prev/next move through the listed phrases
      const k = d.pk, list = (tab === 'saved' && coll !== 'excl') ? collection(coll) : shownPhrases.map(phraseItem);
      sub = null; queue = list; qi = Math.max(0, list.findIndex(x => x.s === k));
      qctx = tab === 'saved' ? { kind: 'collection', name: coll } : { kind: 'phrases' }; show(cur());
      if (!wide()) closeSheets(); return;
    }
    if (d.ti != null && t.closest('#ctx')) {
      const it = queue[qi];
      if (qctx && qctx.kind === 'phrase') { openPhraseToken(qctx.phrase, +d.ti); return; }
      const p = (it && it.phrase) || null; if (!p) return;
      sub = { s: p.w[+d.ti], t: p.wt[+d.ti], py: p.tp[+d.ti], en: p.g[+d.ti], phrase: p }; show(sub); return;
    }
    if (t.dataset.mat) { setMaterial(t.dataset.mat); renderSettings(); return; }
    switch (t.id) {
      case 'bPrev': go(-1); break;
      case 'bNext': go(1); break;
      case 'bBrowse': wide() ? (document.body.classList.toggle('side-off'), resize()) : openSheet('#browse'); break;
      case 'bSet': renderSettings(); openSheet('#settings'); break;
      case 'bClose': case 'bClose2': closeSheets(); break;
      case 'bReset': curView = 'front'; view('front'); break;
      case 'bFull': document.body.classList.toggle('full'); resize(); break;
      case 'bST': toggleScript(); break;
      case 'tPy': S.py = !S.py; saveS(); renderInfo(cur()); break;
      case 'tEn': S.en = !S.en; saveS(); renderInfo(cur()); break;
      case 'bSay': { const it = cur(); speak(current && current.focus >= 0 ? current.items[current.focus].ch : (it.custom ? it.s : itemText(it))); break; }
      case 'bFav': toggleMark('fav'); break;
      case 'bHard': toggleMark('hard'); break;
      case 'bGo': { const v = $('#custom').value.trim(); if (v) { openCustom(v); if (!wide()) closeSheets(); } break; }
      case 'bSel': selMode = !selMode; renderList(); break;
      case 'lPy': S.libPy = !S.libPy; saveS(); renderList(); break;
      case 'lEn': S.libEn = !S.libEn; saveS(); renderList(); break;
      case 'bSelAll': if (tab === 'phrases') shownPhrases.forEach(p => SETS.selP.add(pkey(p))); else shownWords.forEach(w => SETS.sel.add(w.s)); P.sel = [...SETS.sel]; P.selP = [...SETS.selP]; saveP(); renderList(); break;
      case 'bSelNone': if (tab === 'phrases') shownPhrases.forEach(p => SETS.selP.delete(pkey(p))); else shownWords.forEach(w => SETS.sel.delete(w.s)); P.sel = [...SETS.sel]; P.selP = [...SETS.selP]; saveP(); renderList(); break;
      case 'bExclSel': for (const k of SETS.sel) SETS.excl.add(k); for (const k of SETS.selP) SETS.exclP.add(k); SETS.sel.clear(); SETS.selP.clear();
        for (const k of ['sel', 'selP', 'excl', 'exclP']) P[k] = [...SETS[k]]; saveP(); refreshAfterChange(); break;
      case 'bStudySel': studyCollection('sel'); break;
      case 'bRestoreAll': SETS.excl.clear(); SETS.exclP.clear(); P.excl = []; P.exclP = []; saveP(); refreshAfterChange(); break;
      case 'bSpin': S.spin = !S.spin; controls.autoRotate = S.spin; saveS(); t.classList.toggle('on', S.spin); break;
    }
  });
  $('#q').addEventListener('input', () => renderList());
  $('#custom').addEventListener('keydown', e => { if (e.key === 'Enter') $('#bGo').click(); });
  $('#depth').addEventListener('input', e => { S.depth = +e.target.value; $('#depthV').textContent = Math.round(S.depth / 10) + '% of the character height'; });
  $('#depth').addEventListener('change', () => { saveS(); const f = current ? current.focus : -1; if (cur()) show(cur()).then(() => f >= 0 && showFocus(f)); });
  $('#light').addEventListener('input', e => { S.light = +e.target.value; $('#lightV').textContent = Math.round(S.light * 100) + '%'; applyLight(); });
  $('#light').addEventListener('change', saveS);
  $('#spin').addEventListener('change', e => { S.spin = e.target.checked; controls.autoRotate = S.spin; $('#bSpin').classList.toggle('on', S.spin); saveS(); });
  document.querySelectorAll('.sheet .scrim').forEach(s => s.addEventListener('click', closeSheets));
  // tap a character in the 3D view to isolate it
  let down = null; const ray = new THREE.Raycaster(); const v2 = new THREE.Vector2();
  canvas.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY, performance.now()]; tween = null; });
  canvas.addEventListener('pointerup', e => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6 || performance.now() - down[2] > 400) return;
    const r = canvas.getBoundingClientRect(); v2.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(v2, camera); const hit = ray.intersectObjects(group.children.filter(o => o.visible))[0];
    if (hit && current && current.items.filter(x => x.mesh).length > 1) showFocus(current.focus === hit.object.userData.idx ? -1 : hit.object.userData.idx);
  });
  controls.addEventListener('start', () => { tween = null; });
  // keyboard (Mac)
  document.addEventListener('keydown', e => {
    if (e.target.matches('input, textarea')) { if (e.key === 'Escape') e.target.blur(); return; }
    const k = e.key;
    if (k === 'ArrowRight' || k === 'j') go(1); else if (k === 'ArrowLeft' || k === 'k') go(-1);
    else if (k === 'f' || k === '0') { curView = 'front'; view('front'); } else if (k === 'b') view('back'); else if (k === 'l') view('left');
    else if (k === 'r') view('right'); else if (k === 't') view('top'); else if (k === 'p') view('persp');
    else if (k === 'a') $('#bSpin').click(); else if (k === 's') toggleScript(); else if (k === '/') { e.preventDefault(); openSheet('#browse'); $('#q').focus(); }
    else if (k === 'Escape') closeSheets(); else if (k === ' ') { e.preventDefault(); $('#bSay').click(); }
    else if (/^[1-9]$/.test(k) && current) { const real = current.items.map((x, i) => [x, i]).filter(([x]) => x.mesh); const r = real[+k - 1]; if (r) showFocus(r[1]); }
    else if (k === 'Backspace') showFocus(-1);
  });
  // keep page scroll / pinch from fighting the viewport
  canvas.addEventListener('touchmove', e => e.preventDefault(), { passive: false });
  document.addEventListener('gesturestart', e => e.preventDefault());
}
function speakMaybe() { /* tapping a chip does not auto-speak; use the speaker button */ }
function toggleMark(kind) {
  const it = cur(); if (!it || it.custom) return;
  const k = it.isPhrase ? (kind === 'fav' ? 'favP' : null) : kind; if (!k) return;
  setFlag(k, it.s, !has(k, it.s));
  renderInfo(it); if ($('#browse').classList.contains('open') || wide()) renderList();
}
async function toggleScript() {
  S.trad = !S.trad; saveS(); $('#bST').textContent = S.trad ? '繁' : '简'; $('#bST').setAttribute('aria-label', S.trad ? 'Traditional (tap for simplified)' : 'Simplified (tap for traditional)');
  const f = current ? current.focus : -1;
  if (cur()) await show(cur()); if (f >= 0) showFocus(f);
  renderList();
}

async function start() {
  bind(); applyLight(); resize(); controls.autoRotate = S.spin; $('#bSpin').classList.toggle('on', S.spin);
  $('#bST').textContent = S.trad ? '繁' : '简';
  requestAnimationFrame(loop);
  const startIdx = Math.max(0, WORDS.findIndex(w => w.s === (P.last || '理解')));
  queue = activeWords(); qi = Math.max(0, queue.findIndex(w => w.s === (P.last || '理解'))); qctx = { kind: 'words' };
  await show(cur());
  if (wide()) renderList();
  $('#ver').textContent = 'v' + VERSION + ' · ' + WORDS.length + ' words · ' + VOC.phrases.length + ' phrases';
  if ('serviceWorker' in navigator && !window.H3D_TEST) {
    const had = !!navigator.serviceWorker.controller, t0 = Date.now();
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && Date.now() - t0 < 15000 && !sessionStorage.getItem('h3d.reloaded')) { sessionStorage.setItem('h3d.reloaded', '1'); location.reload(); } });
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  // fetch the other script's font in the background so switching is instant (and works offline later)
  setTimeout(() => loadFont(S.trad ? 'sc' : 'tc').catch(() => {}), 4000);
}

// test hooks (used by the automated acceptance tests only)
window.H3D = {
  THREE, scene, camera, controls, renderer, group, cache, fonts, loadFont, layout, view, showFocus, glyphShapes, extrude,
  show, openCustom, openWords, go, setMaterial, toggleScript, S, P, get current() { return current; }, get queue() { return queue; }, get qi() { return qi; }, collection, studyCollection, get qctx() { return qctx; }, PHRASES, pkey,
  get fps() { return fps; }, render() { renderer.render(scene, camera); }, MATS: Object.keys(MATS), set dirty(v) { dirty = v; },
};
start().catch(e => { console.error(e); });
