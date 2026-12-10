/* Thai Arena. Vanilla JS, no build step. */
'use strict';
(() => {
const APP_V = '2.6.0-zh';
const APP_ID = 'chinese-arena';
/* Each language has its own progress. */
const LANG = 'zh'; /* Chinese Arena is a standalone app: its language is fixed. */
const ZH = LANG === 'zh', SP = LANG === 'es';
const ES = SP || ZH; /* shared non-Thai engine */
const PFX = 'ca.';
/* One-time, idempotent, non-destructive migration from Language Arena ('la.zh.*'). Old keys are never changed or removed. */
(() => { try {
  if (localStorage.getItem(PFX + '_migrated')) return;
  const moved = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith('la.zh.')) { const nk = PFX + k.slice(6); if (localStorage.getItem(nk) == null) moved.push([nk, localStorage.getItem(k)]); }
  }
  for (const [k, v] of moved) localStorage.setItem(k, v);
  localStorage.setItem(PFX + '_migrated', JSON.stringify({ at: Date.now(), keys: moved.map(m => m[0]) }));
} catch (e) { /* storage unavailable: start fresh, nothing lost */ } })();
/* Copy only display preferences, and only into an unused settings slot. */
try {
  if (localStorage.getItem(PFX + 'ui') === null && localStorage.getItem(PFX + 'settings') === null) {
    const ui = localStorage.getItem('la.sharedui');
    if (ui) localStorage.setItem(PFX + 'ui', ui);
  }
} catch (_) { /* Keep existing settings when storage is unavailable. */ }
const SHARED_UI = ['skin', 'fbOk', 'fbBad', 'skip', 'hud', 'sound', 'haptic', 'rcolor', 'aBg', 'aImg', 'aHint'];
function setLang() { /* standalone app: no language switching */ }
const INTERFACE_COLLECTION = 'Personal Digital Environment';
const STARTER = 'Starter deck';

/* ---------------- utils ---------------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rnd = n => Math.floor(Math.random() * n);
const pick = a => a[rnd(a.length)];
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); const t = a[i]; a[i] = a[j]; a[j] = t; } return a; };
const sorted = a => a.slice().sort((x, y) => x - y);
const median = a => { if (!a.length) return 0; const b = sorted(a), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
const p95 = a => { if (!a.length) return 0; const b = sorted(a); return b[Math.min(b.length - 1, Math.floor(b.length * 0.95))]; };
const pct = (a, b) => (b ? Math.round((100 * a) / b) : 0);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const fmtMs = v => (v ? (v < 10 ? v.toFixed(1) : Math.round(v)) + ' ms' : '–');
const fmtS = v => (v ? (v / 1000).toFixed(2) + ' s' : '–');
const stamp = () => new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
const store = {
  get(k, d) { try { const v = localStorage.getItem(PFX + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(PFX + k, JSON.stringify(v)); return true; } catch (e) { toast('Could not save: device storage is full'); return false; } }
};
let toastT = 0;
function toast(msg, ms = 2600) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), ms); }
const mc = new MessageChannel(); const mcq = [];
mc.port1.onmessage = () => { const f = mcq.shift(); if (f) f(); };
const afterPaint = fn => requestAnimationFrame(() => { mcq.push(fn); mc.port2.postMessage(0); });

/* ---------------- constants ---------------- */
const CATS = [['verbs', 'Verbs', 'v'], ['nouns', 'Nouns', 'n'], ['adjectives', 'Adjectives', 'a'], ['connectives', 'Connectives', 'c'], ['expressions', 'Expressions', 'x'],
  ['abstract', 'Abstract', 'ab'], ['institutional', 'Institutional', 'in'], ['emotional', 'Emotional', 'em'], ['investigation', 'Investigation', 'iv'], ['science', 'Science', 'sc'], ['everyday', 'Everyday', 'ev']];
const CODE = Object.fromEntries(CATS.map(c => [c[2], c[0]]));
const CAT_LABEL = Object.fromEntries(CATS.map(c => [c[0], c[1]]));
const POS = new Set(['verbs', 'nouns', 'adjectives', 'connectives', 'expressions']);
const MAIN = ZH ? [['verbs', 'Verbs', '动词'], ['nouns', 'Nouns', '名词'], ['adjectives', 'Adjectives', '形容词']]
  : ES ? [['verbs', 'Verbs', 'verbos'], ['nouns', 'Nouns', 'sustantivos'], ['adjectives', 'Adjectives', 'adjetivos'], ['expressions', 'Expressions', 'expresiones']]
  : [['verbs', 'Verbs', 'คำกริยา'], ['nouns', 'Nouns', 'คำนาม'], ['adjectives', 'Adjectives', 'คำคุณศัพท์']];
const SRC_CODE = { E: 'Everyday life', P: 'Pokémon & games', D: 'Detective & crime', N: 'News & institutions', S: 'Science & docs' };
const MODE_TAG = ZH ? { 1: 'Meaning', 2: 'Pinyin', 3: 'Meaning + pinyin', 4: 'Context', 5: 'English → 汉字' } : ES ? { 1: 'Meaning', 2: 'Definition', 3: 'Meaning + synonym', 4: 'Context', 5: 'English → Spanish' } : { 1: 'Meaning', 2: 'Reading', 3: 'Meaning + reading' };
const KIND_LABEL = ZH ? { meaning: 'Meaning', definition: 'Pinyin', both: 'Meaning + pinyin', context: 'Context', reverse: 'English → 汉字', listen: 'Listening', mixed: 'Mixed' } : ES ? { meaning: 'Meaning', definition: 'Definition', both: 'Meaning + synonym', context: 'Context', reverse: 'English → Spanish', listen: 'Listening', mixed: 'Mixed' } : { meaning: 'Meaning', reading: 'Reading', mixed: 'Mixed' };
const FMT_LABEL = { mc: 'Multiple choice', flash: 'Flashcards', type: 'Typing' };
const MODE_F = ES ? { 1: 1, 2: 1.35, 3: 1.45, 4: 1.6, 5: 1.1 } : { 1: 1, 2: 1.1, 3: 1.45 };
const FAST_MS = 2000, MIN_MS = 300, SLOW_MS = 3200, MASTER_LV = 5;
const IV = [0, 5 * 6e4, 30 * 6e4, 4 * 36e5, 864e5, 3 * 864e5, 8 * 864e5, 21 * 864e5];
const SKINS = [['ella', 'Dark'], ['hyper', 'Hyper'], ['neon', 'Neon'], ['mono', 'Mono']];
const PALETTES = { ella: ['#ffffff', '#64d2ff', '#30d158', '#ffd60a', '#ff9f0a', '#bf5af2'], hyper: ['#f4ebd7', '#e59a2f', '#9fd06a', '#7cc4d9'], neon: ['#00f0ff', '#b44cff', '#39ff88', '#ff4fd8', '#ffe14d'], mono: ['#ffffff', '#d4d4d4', '#a6a6a6'] };
const STOP = new Set(['the', 'and', 'for', 'with', 'someone', 'something', 'that', 'this', 'not', 'one', 'very', 'person', 'noun', 'verb']);

const DEFQ = { digital: '', contextual: 0, types: [], subj: [], subjAll: 0, set: 'all', kind: 'meaning', fmt: 'mc', len: 25, diff: 'normal', hideEn: 0, hideRo: 0, listen: 0, timed: 0, timeSec: 5, auto: 1, hints: 0 };
const DEF = {
  skin: 'ella', fbOk: 150, fbBad: 900, skip: 1, hud: 0, aBg: 1, aImg: 1, aHint: 1,
  rcolor: 0, fontVar: 0, loopless: 0, sound: 0, haptic: 0, speak: 'off', starter: 1, unv: 0,
  quiz: DEFQ, presets: [], wCat: 'all', wFilt: 'all', showRo: 1,
  wSubj: [], wSubjAll: 0, wShow: { es: 1, en: 1, d: 1, syn: 1, ant: 0, ex: 0, au: 1, img: 1 }, restored: [],
  script: 'simp', zv: {}, zw: { ch: 1, py: 1, en: 1, au: 1 }
};
const loadSettings = raw => {
  const s = Object.assign({}, DEF, raw || {});
  s.quiz = Object.assign({}, DEFQ, s.quiz);
  if (!SKINS.some(k => k[0] === s.skin)) s.skin = 'ella';
  if (!Array.isArray(s.presets)) s.presets = [];
  if (!Array.isArray(s.quiz.subj)) s.quiz.subj = [];
  if (!Array.isArray(s.wSubj)) s.wSubj = [];
  if (!Array.isArray(s.restored)) s.restored = [];
  s.wShow = Object.assign({}, DEF.wShow, s.wShow);
  if (!s.zv || typeof s.zv !== 'object') s.zv = {};
  s.zw = Object.assign({}, DEF.zw, s.zw);
  if (s.script !== 'trad') s.script = 'simp';
  if (ES && !['meaning', 'definition', 'both', 'context', 'reverse', 'listen', 'mixed'].includes(s.quiz.kind)) s.quiz.kind = 'meaning';
  if (!ES && !['meaning', 'reading', 'mixed'].includes(s.quiz.kind)) s.quiz.kind = 'meaning';
  return s;
};
const sharedUI = () => { try { return JSON.parse(localStorage.getItem(PFX + 'ui') || 'null'); } catch (e) { return null; } };
let S = (() => {
  let raw = store.get('settings', null);
  let sh = sharedUI();
  if (!sh) { try { const th = null; if (th) sh = Object.fromEntries(SHARED_UI.filter(k => k in th).map(k => [k, th[k]])); } catch (e) { /* ignore */ } }
  if (ES && !raw) raw = Object.assign({ unv: 0 }, sh || {});
  else if (raw && sh) raw = Object.assign({}, raw, sh);
  return loadSettings(raw);
})();
const saveS = () => { try { localStorage.setItem(PFX + 'ui', JSON.stringify(Object.fromEntries(SHARED_UI.map(k => [k, S[k]])))); } catch (e) { /* ignore */ } return store.set('settings', S); };
let STAR = new Set(store.get('stars', []));
let SEL = new Set(store.get('sel', []));
const saveStars = () => store.set('stars', [...STAR]);
/* Chinese: recognition abilities + memory level per word (independent of quiz progress) */
let ZK = ZH ? store.get('zknow', {}) : {};
const saveZK = () => store.set('zknow', ZK);
if (ZH && !S.zSimp1) { S.script = 'simp'; S.zSimp1 = 1; saveS(); }
/* 2.6: once, clear leftover list filters from earlier builds (they could hide every word); display choices are kept */
if (ZH && !S.z26) { S.wFilt = 'all'; S.wSubj = []; S.wSubjAll = 0; S.wLater = ''; S.wCat = S.wCat || 'all'; S.z26 = 1; saveS(); }
const saveSel = () => store.set('sel', [...SEL]);

/* ---------------- vocabulary model ---------------- */
let V = [], BYK = new Map(), STARTER_N = 0, SCHEME = 'learner';
let SETS = store.get('sets', []);

function glossSet(en) {
  return String(en || '').toLowerCase().replace(/\([^)]*\)/g, ' ').split(/[;,/]|\s+or\s+/)
    .map(s => s.replace(/[?!.“”"]/g, '').replace(/\s+/g, ' ').trim().replace(/^(to|be|a|an|the)\s+/, '').trim())
    .filter(Boolean);
}
const romKey = r => String(r || '').toLowerCase().normalize('NFC').replace(/[\s\-‐–—·.'’]/g, '');
const romBase = r => romKey(r).normalize('NFD').replace(/[̀-ͯ]/g, '');

function mkEntry(o, set, ver) {
  const e = {
    th: String(o.th || '').trim(), ro: String(o.ro || '').trim(), en: String(o.en || '').trim(),
    cats: (o.cats || []).filter(Boolean), src: (o.src || []).filter(Boolean), freq: clamp(Math.round(+o.freq) || 3, 1, 5),
    fam: o.fam === 'known' ? 'known' : 'new', img: o.img || '', g: o.g || '', ex: o.ex || '', exEn: o.exEn || '',
    ver: ver !== false, set, digital: o.digital || null
  };
  if (!e.cats.length) e.cats = ['other'];
  if (!e.src.length) e.src = [set];
  e.lvl = clamp(+o.lvl || (e.fam === 'known' && e.freq >= 4 ? 1 : e.freq >= 3 ? 2 : 3), 1, 3);
  e.gl = glossSet(e.en); e.rk = romKey(e.ro); e.rb = romBase(e.ro);
  e.words = new Set(e.gl.join(' ').split(' ').filter(w => w.length > 2 && !STOP.has(w)));
  e.pos = e.cats.find(c => POS.has(c)) || '';
  e.sem = e.cats.filter(c => !POS.has(c));
  e.q = (e.th + ' ' + e.en + ' ' + e.ro + ' ' + e.rb).toLowerCase();
  return e;
}

/* ---------------- Spanish model ---------------- */
const ES_SUBJ = ((ZH ? window.ARENA_PUBLIC_WORDS?.ZH_SUBJECTS : window.ES_SUBJECTS) || []).map(([id, label, icon]) => ({ id, label, icon }));
const SUBJ = Object.fromEntries(ES_SUBJ.map(s => [s.id, s]));
const ES_POS = { n: 'nouns', v: 'verbs', a: 'adjectives', x: 'expressions' };
const ES_LIB = 'Spanish vocabulary', ES_SUP = 'Supplement (off by default)';
const deacc = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const esHead = s => String(s || '').replace(/^(el|la|los|las|lo|un|una)\s+/i, '').trim();
const ICONS = {
  home: 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z', drop: 'M12 3c3 4.5 6 7.6 6 11a6 6 0 0 1-12 0c0-3.4 3-6.5 6-11z',
  bolt: 'M13 2L4 14h7l-1 8 9-12h-7z', wrench: 'M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z',
  doc: 'M6 2h9l5 5v15H6z M15 2v5h5 M9 13h8 M9 17h8', hand: 'M3 12l4-4 5 3 5-3 4 4-9 7z M12 11l3 3', scale: 'M12 3v18 M6 21h12 M4 7h16 M7 7l-3 7h6z M17 7l-3 7h6z',
  badge: 'M12 2l7 3v6c0 5-3 8.5-7 11-4-2.5-7-6-7-11V5z M9 12l2 2 4-4', search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14z M21 21l-5-5',
  alert: 'M12 3l10 18H2z M12 10v5 M12 18v.5', coin: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M15 9.5c0-1.4-1.3-2.5-3-2.5s-3 1-3 2.3c0 3 6 1.7 6 4.7 0 1.4-1.3 2.5-3 2.5s-3-1.1-3-2.5 M12 5.5v13',
  cross: 'M9 3h6v6h6v6h-6v6H9v-6H3V9h6z', skin: 'M4 8c3-2 5 2 8 0s5 2 8 0 M4 13c3-2 5 2 8 0s5 2 8 0 M4 18c3-2 5 2 8 0s5 2 8 0',
  body: 'M12 2a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z M6 9h12 M12 9v6 M8 22l4-7 4 7', dumbbell: 'M6 7v10 M3 9v6 M18 7v10 M21 9v6 M6 12h12',
  leaf: 'M5 19C5 9 11 4 20 4c0 9-5 15-15 15z M5 19l8-8', cup: 'M4 8h13v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z M17 10h2a2 2 0 0 1 0 4h-2 M8 3v2 M12 3v2',
  flag: 'M5 21V4 M5 4h13l-2 4 2 4H5', people: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M3 20a6 6 0 0 1 12 0 M17 11a2.5 2.5 0 1 0 0-5 M21 19a5 5 0 0 0-4-5',
  heart: 'M12 20s-8-5-8-11a4.5 4.5 0 0 1 8-2.5A4.5 4.5 0 0 1 20 9c0 6-8 11-8 11z',
  brain: 'M9 4a3 3 0 0 0-3 3 3 3 0 0 0-2 5 3 3 0 0 0 2 5 3 3 0 0 0 6 1V5a3 3 0 0 0-3-1z M15 4a3 3 0 0 1 3 3 3 3 0 0 1 2 5 3 3 0 0 1-2 5 3 3 0 0 1-6 1',
  quote: 'M4 11h5v6H4v-5c0-3 1-5 4-6 M14 11h5v6h-5v-5c0-3 1-5 4-6', column: 'M4 21h16 M5 18h14 M6 8h12 M4 6l8-3 8 3 M8 8v10 M12 8v10 M16 8v10',
  flagpole: 'M3 21h18 M5 21V10 M19 21V10 M12 3l9 5H3z M9 21v-8 M15 21v-8', scroll: 'M7 4h11a2 2 0 0 1 0 4H9 M7 4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h11V8 M11 12h5 M11 16h5',
  globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M3 12h18 M12 3c3 3 3 15 0 18 M12 3c-3 3-3 15 0 18',
  spark: 'M12 3v4 M12 17v4 M3 12h4 M17 12h4 M6 6l2.5 2.5 M15.5 15.5L18 18 M6 18l2.5-2.5 M15.5 8.5L18 6',
  chip: 'M7 7h10v10H7z M10 3v4 M14 3v4 M10 17v4 M14 17v4 M3 10h4 M3 14h4 M17 10h4 M17 14h4',
  phone: 'M8 2h8a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z M11 18h2', play: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M10 8l6 4-6 4z',
  tag: 'M3 12V4h8l10 10-8 8z M7.5 7.5h.01'
};
const svgIcon = (key, cls = 'ico') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[key] || ICONS.tag}"/></svg>`;
const subjIcon = id => svgIcon((SUBJ[id] || {}).icon || 'tag');

function mkEntryES(o, set) {
  const pos = ES_POS[o.pos] || o.posName || 'expressions';
  const subj = (o.s || []).filter(Boolean);
  const e = {
    id: o.id, th: String(o.es || '').trim(), ro: String(o.d || '').trim(), en: String(o.en || '').replace(/:\s*«[^»]*»\s*$/, '').trim(),
    cats: [pos].concat(subj), src: [o.src || set], freq: 3, fam: 'new', img: '', g: '', ex: o.ex || (String(o.en || '').match(/«([^»]+)»/) || [])[1] || '', exEn: o.exEn || '',
    ver: o.v !== 0 && o.v !== false, set, digital: null, subj, syn: o.syn || [], ant: o.ant || [], synSrc: o.synSrc || '',
    reg: o.reg || '', note: o.note || '', cz: o.cz || '', xw: o.x || ''
  };
  e.excl = !!e.xw && !S.restored.includes(e.xw);
  e.lvl = 2; e.pos = pos; e.sem = subj;
  e.gl = glossSet(e.en); e.rk = deacc(e.ro); e.rb = e.rk;
  e.hd = deacc(esHead(e.th));
  e.words = new Set(e.gl.join(' ').split(' ').filter(w => w.length > 2 && !STOP.has(w)));
  e.alt = e.syn.length ? e.syn[0] : e.ro;
  e.q = deacc(e.th + ' ' + e.en + ' ' + e.ro + ' ' + e.syn.join(' '));
  return e;
}
/* ---------------- Chinese model ---------------- */
const ZH_POS = { v: 'verbs', n: 'nouns', a: 'adjectives' };
const TONE = { 'ā': 'a1', 'á': 'a2', 'ǎ': 'a3', 'à': 'a4', 'ē': 'e1', 'é': 'e2', 'ě': 'e3', 'è': 'e4', 'ī': 'i1', 'í': 'i2', 'ǐ': 'i3', 'ì': 'i4', 'ō': 'o1', 'ó': 'o2', 'ǒ': 'o3', 'ò': 'o4', 'ū': 'u1', 'ú': 'u2', 'ǔ': 'u3', 'ù': 'u4', 'ǖ': 'v1', 'ǘ': 'v2', 'ǚ': 'v3', 'ǜ': 'v4', 'ü': 'v' };
const pyKey = s => String(s || '').toLowerCase().split('/')[0].replace(/[^a-zāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜü0-9]/g, '');
const pyBare = s => pyKey(s).replace(/[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜü]/g, c => TONE[c][0]).replace(/[0-9]/g, '');
const pyNum = s => { /* tone-marked or numbered pinyin → toneless letters + tones in order */ let t = ''; for (const c of pyKey(s)) { if (TONE[c]) t += TONE[c][1] || ''; else if (/[1-5]/.test(c)) t += c === '5' ? '' : c; } return t; };
const isHan = s => /[㐀-鿿豈-﫿]/.test(s);
/* short English: most common meaning in 1-3 words; other common meanings on tap; full definition never shown */
const SENSES = en => String(en || '').split(/;|\//).map(x => x.replace(/\([^)]*\)|\[[^\]]*\]/g, '').replace(/\bCL:.*$/, '').replace(/\b(also pr|variant of|see also|abbr\. for)\b.*$/i, '').replace(/\s+/g, ' ').replace(/^[\s,.]+|[\s,.]+$/g, ''))
  .filter(x => x && !/^(surname|old variant|used in|erhua)/i.test(x));
const nW = x => x.replace(/^to /, '').split(' ').length;
const PREP = /\s+(at|in|on|to|for|with|of|from|about|into|by|over|as|and|or|the|a)$/;
function shortEn(en) {
  const ss = SENSES(en); let s1 = ss.find(x => nW(x) <= 3 && !/^[A-Z]/.test(x)) || ss.find(x => nW(x) <= 3) || (ss[0] || '').split(' ').slice(0, 3).join(' ');
  if (!s1) { /* grammar words whose meanings are all notes, e.g. 了 "(completed action marker)" */
    const notes = (String(en || '').match(/\(([^()]+)\)/g) || []).map(x => x.slice(1, -1).replace(/^(used|bound form)\b.*$/i, '').trim()).filter(Boolean);
    s1 = notes.find(x => x.split(' ').length <= 3) || (notes[0] || '').split(' ').slice(0, 3).join(' ');
  }
  s1 = s1 || String(en || '').split(/[;,]/)[0].split(' ').slice(0, 3).join(' ');
  return s1.replace(PREP, '').replace(PREP, '') || s1;
}
function moreEn(en, first) { const out = []; for (let x of SENSES(en)) { x = x.replace(PREP, ''); if (!x || x === first || /^[A-Z]/.test(x) && x.includes(',') || out.includes(x) || x.split(' ').length > 5) continue; out.push(x); if (out.length >= 3) break; } return out; }
const dispEn = e => (ZH && e.en1) || e.en;
function mkEntryZH(a) {
  const [id, sc, tc, py, en, pos, cat, freq, name, ex, exPy, exEn] = a;
  const topic = SUBJ[cat] ? cat : '';
  const source = window.PRIVATE_WORDS_READY ? 'Private vocabulary' : 'CC-CEDICT';
  const show = S.script === 'trad' && tc ? tc : sc;
  const e = {
    id, th: show, sc, tc: tc || sc, ro: py, en, cats: [ZH_POS[pos] || 'other'], src: [source], freq: Math.min(5, 1 + Math.round(Math.log10(1 + freq))), fam: 'new', img: '', g: '',
    pic: (window.ZH_IMAGES || {})[id] || '', ex: ex || '', exEn: exEn || '', exPy: exPy || '', ver: true, set: source, digital: null, subj: topic ? [topic] : [], syn: [], ant: [], synSrc: '', reg: SUBJ[cat]?.label || cat, note: '', cz: ex ? sc : '', xw: '', name: !!name, nfreq: freq
  };
  e.excl = false; e.lvl = 2; e.pos = ZH_POS[pos] || 'other'; e.sem = [];
  e.en1 = shortEn(en); e.enMore = moreEn(en, e.en1);
  e.gl = glossSet(e.en); e.rk = pyKey(py); e.rb = pyBare(py); e.hd = sc;
  e.words = new Set(e.gl.join(' ').split(' ').filter(w => w.length > 2 && !STOP.has(w)));
  e.alt = py;
  e.q = (sc + ' ' + e.tc + ' ' + py + ' ' + pyBare(py) + ' ' + en).toLowerCase();
  return e;
}
function rebuildVocabZH() {
  const list = [], map = new Map();
  for (const a of window.ZH_VOCAB || []) { const e = mkEntryZH(a); e.k = 'zh:' + a[0]; map.set(e.k, e); list.push(e); }
  V = list; BYK = map; STARTER_N = 0;
}
/* per-scenario display switches */
const ZDEF = { meaning: { ch: 1, py: 0, en: 0, au: 0 }, definition: { ch: 1, py: 0, en: 0, au: 0 }, both: { ch: 1, py: 0, en: 0, au: 0 }, context: { ch: 1, py: 0, en: 0, au: 0 }, reverse: { ch: 1, py: 0, en: 1, au: 0 }, listen: { ch: 1, py: 0, en: 0, au: 1 }, mixed: { ch: 1, py: 0, en: 0, au: 0 } };
const zvis = () => { const k = (SES && SES.cfg && SES.cfg.kind) || 'meaning'; return Object.assign({}, ZDEF[k] || ZDEF.meaning, S.zv[k] || {}); };
function zvisBar() {
  const v = zvis();
  return [['ch', S.script === 'trad' ? '漢字' : '汉字'], ['py', 'Pīnyīn'], ['en', 'EN'], ['au', '🔊']].map(([k, l]) => `<button class="zv${v[k] ? ' on' : ''}" data-zv="${k}" aria-pressed="${v[k] ? 'true' : 'false'}">${l}</button>`).join('') +
    `<button class="zv sc" data-zsc aria-label="Script">${S.script === 'trad' ? '繁' : '简'}</button>`;
}
const zSay = e => say(e.sc);

function rebuildVocabES() {
  if (ZH) return rebuildVocabZH();
  const list = [], map = new Map();
  for (const o of window.ES_VOCAB || []) { const e = mkEntryES(o, o.v ? ES_LIB : ES_SUP); e.k = 'es:' + o.id; map.set(e.k, e); list.push(e); }
  for (const s of SETS) if (!s.off) for (const r of s.rows) {
    const e = mkEntryES({ id: s.name + ':' + r.th, es: r.th, en: r.en, d: r.ro, ex: r.ex, exEn: r.exEn, pos: { verbs: 'v', nouns: 'n', adjectives: 'a' }[(r.cats || [])[0]] || 'x', s: [], v: r.ver === false ? 0 : 1, src: s.name }, s.name);
    if (!e.th || [...map.values()].some(x => x.hd === e.hd && deacc(x.en) === deacc(e.en))) continue;
    e.k = 'es:' + s.name + ':' + e.th; map.set(e.k, e); list.push(e);
  }
  V = list; BYK = map; STARTER_N = 0;
}
const activeES = e => !e.excl;

function starterEntries() {
  const out = [];
  for (const line of String(window.TPA_STARTER || '').split('\n')) {
    const l = line.trim(); if (!l || l[0] === '#') continue;
    const [th, ro, en, cats, src, freq, fam, img, g, ex] = l.split('|');
    const [exTh, exEn] = String(ex || '').split('~');
    out.push(mkEntry({ th, ro, en, cats: String(cats || '').split(' ').map(c => CODE[c]), src: String(src || '').split(' ').map(c => SRC_CODE[c]), freq, fam: fam === 'k' ? 'known' : 'new', img, g, ex: exTh, exEn }, STARTER, true));
  }
  return out;
}

function rebuildVocab() {
  if (ES) return rebuildVocabES();
  const map = new Map(), list = [];
  const put = e => {
    if (!e.th) return;
    const prev = map.get(e.th);
    if (!prev) { e.k = e.th; map.set(e.k, e); list.push(e); return; }
    if (prev.set === STARTER && e.set !== STARTER) { e.k = prev.k; map.set(e.k, e); list[list.indexOf(prev)] = e; return; }
    if (prev.en.toLowerCase() === e.en.toLowerCase()) {
      if (e.digital) prev.digital = e.digital;
      return;
    }
    let n = 2; while (map.has(e.th + '#' + n)) n++;
    e.k = e.th + '#' + n; map.set(e.k, e); list.push(e);
  };
  const st = starterEntries(); STARTER_N = st.length;
  if (S.starter || !SETS.some(s => !s.off)) st.forEach(put);
  for (const s of SETS) if (!s.off) for (const r of s.rows) put(mkEntry(r, s.name, r.ver));
  V = list; BYK = map;
  let h = 0, l = 0;
  for (const e of V) { if (/(^|-)(kh|ph|th)/.test(e.ro)) h++; if (/(^|-)(bp|dt)/.test(e.ro)) l++; }
  SCHEME = h > l ? 'rtgs' : 'learner';
}
const usingStarterOnly = () => !ES && !SETS.some(s => !s.off);

/* ---------------- progress ---------------- */
let ST = store.get('stats', {});
let HIST = store.get('hist', []);
let PERF = store.get('perf', { inp: [], rnd: [], build: 0 });
let saveT = 0;
function saveStats(now) {
  clearTimeout(saveT);
  const f = () => { store.set('stats', ST); store.set('hist', HIST); store.set('perf', PERF); };
  if (now) f(); else saveT = setTimeout(f, 1200);
}
const newStat = () => ({ n: 0, c: 0, s: 0, lv: 0, due: 0, last: 0, rt: 0, lp: 0, an: 0, ac: 0, un: 0, uc: 0, dn: 0, dc: 0, g: 0 });
const isDifficult = s => (s.n >= 2 && s.c / s.n < 0.75) || s.rt > SLOW_MS || (s.lp >= 2 && s.s < 2);
function status(e) { const s = ST[e.k]; if (!s || !s.n) return 'new'; if (isDifficult(s)) return 'difficult'; if (s.lv >= 3) return 'known'; return 'learning'; }

function weight(e, t) {
  const s = ST[e.k];
  if (!s || !s.n) return 2.2;
  let w;
  if (t >= s.due) w = 5 + Math.min(5, (t - s.due) / 864e5);
  else if (s.lv >= MASTER_LV) w = 0.04;
  else if (s.lv >= 3) w = 0.25;
  else w = 1.2;
  if (s.n >= 2 && s.c / s.n < 0.75) w += 3;
  if (s.rt > SLOW_MS) w += 2.5;
  return w;
}

/* ---------------- question engine (unchanged, tested) ---------------- */
const canMode = (e, m) => (ZH ? (m === '4' ? !!e.cz : !!(e.en && e.ro)) : ES ? (m === '1' || m === '5' ? !!e.en : m === '2' ? !!e.ro : m === '3' ? !!(e.en && e.alt) : m === '4' ? !!e.cz : false)
  : m === '1' ? !!e.en : m === '2' ? !!e.ro : !!(e.en && e.ro));
function clashES(e, x, mode) {
  if (x.hd === e.hd || x.th === e.th) return true;
  if (ZH) { if ((mode === '2' || mode === '3') && x.rk === e.rk) return true; if (mode === '5' && x.tc === e.tc) return true; if (mode === '2') return false; }
  if (e.syn.includes(x.th) || x.syn.includes(e.th)) return true;
  if (mode === '2' || mode === '3') { if (x.rk === e.rk || (mode === '3' && deacc(x.alt) === deacc(e.alt))) return true; }
  if (mode === '4') { if (deacc(x.cz) === deacc(e.cz)) return true; }
  if (x.en.toLowerCase() === e.en.toLowerCase()) return true;
  for (const g of x.gl) if (e.gl.includes(g)) return true;
  return false;
}
function clash(e, x, mode) {
  if (ES) return clashES(e, x, mode);
  if (x.th === e.th) return true;
  if (e.g && e.g === x.g) return true;
  if (mode !== '2') {
    if (x.en.toLowerCase() === e.en.toLowerCase()) return true;
    for (const g of x.gl) if (e.gl.includes(g)) return true;
  }
  if (mode !== '1' && x.rk === e.rk) return true;
  return false;
}
function lev(a, b) {
  if (a === b) return 0;
  const m = a.length, n = b.length; if (!m) return n; if (!n) return m;
  let prev = new Array(n + 1), cur = new Array(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    cur[0] = i;
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    const t = prev; prev = cur; cur = t;
  }
  return prev[n];
}
function ranked(e, cands, mode, top) {
  const sc = [], eSyl = e.ro.split('-').length;
  for (const x of cands) {
    let s = Math.random() * 1.2, shared = 0;
    for (const c of x.sem) if (e.sem.includes(c)) shared++;
    s += Math.min(2, shared) * 2;
    if (x.pos && x.pos === e.pos) s += 2;
    if (mode !== '2') { let w = 0; for (const t of x.words) if (e.words.has(t)) w++; s += w * 2.5 + Math.max(0, 1.5 - Math.abs(x.en.length - e.en.length) / 6); }
    if (mode !== '1') { const L = Math.max(e.rb.length, x.rb.length) || 1; s += 5 * (1 - lev(e.rb, x.rb) / L); if (x.ro.split('-').length === eSyl) s += 1; }
    sc.push([s, x]);
  }
  sc.sort((a, b) => b[0] - a[0]);
  return shuffle(sc.slice(0, top).map(p => p[1]));
}
const TONES = ['', '̀', '̂', '́', '̌'];
const COLLOQ = new Set(['mai', 'kao', 'chan', 'kun', 'khao', 'khun']);
function withTone(plain, mark) { const m = plain.match(/[aeiou]/i); return m ? plain.slice(0, m.index + 1) + mark + plain.slice(m.index + 1) : plain; }
function romVariants(ro) {
  if (!ro) return [];
  const syl = ro.normalize('NFD').split('-'), base = romKey(ro), out = new Map();
  const add = (i, ns) => { const s = syl.map((x, j) => (j === i ? ns : x)).join('-').normalize('NFC'); const k = romKey(s); if (k !== base && !out.has(k)) out.set(k, s); };
  for (let i = 0; i < syl.length; i++) {
    const s = syl[i]; if (!/[aeiou]/i.test(s)) continue;
    const cur = (s.match(/[̀́̂̌]/) || [''])[0];
    const plain = s.replace(/[̀́̂̌]/g, ''), pb = plain.toLowerCase();
    for (const t of TONES) {
      if (t === cur) continue;
      if (COLLOQ.has(pb) && ((cur === '̌' && t === '́') || (cur === '́' && t === '̌'))) continue;
      add(i, withTone(plain, t));
    }
    let asp = null;
    if (SCHEME === 'rtgs') { const m = pb.match(/^(kh|ph|th)/); if (m) asp = plain.slice(0, 1) + plain.slice(2); else if (/^[kpt](?!h)/.test(pb)) asp = plain[0] + 'h' + plain.slice(1); }
    else {
      for (const [a, b] of [['bp', 'p'], ['dt', 't'], ['g', 'k'], ['j', 'ch']]) {
        if (pb.startsWith(a)) { asp = b + plain.slice(a.length); break; }
        if (pb.startsWith(b) && !(b === 'p' && pb.startsWith('ph')) && !(b === 't' && pb.startsWith('th'))) { asp = a + plain.slice(b.length); break; }
      }
    }
    if (asp) add(i, withTone(asp, cur));
    let len = null;
    const dbl = pb.match(/(aa|ii|uu|ee|oo)/);
    if (dbl) len = plain.slice(0, dbl.index) + plain[dbl.index] + plain.slice(dbl.index + 2);
    else { const sg = pb.match(/^([^aeiou]*)([aiu])(?=[kptmn])/); if (sg) len = plain.slice(0, sg[1].length) + sg[2] + sg[2] + plain.slice(sg[1].length + 1); }
    if (len) add(i, withTone(len, cur));
  }
  return [...out.values()];
}
const optKey = o => (o.a + '|' + (o.b || '')).toLowerCase();
/* Spanish distractors: same part of speech and subject first; Hard and Extreme add meaning overlap and spelling likeness. */
function rankedES(e, cands, mode, top, diff) {
  const sc = [];
  for (const x of cands) {
    let s = Math.random() * (diff === 'extreme' ? 0.6 : 1.4), shared = 0;
    for (const c of x.subj) if (e.subj.includes(c)) shared++;
    s += Math.min(3, shared) * 2;
    if (x.pos === e.pos) s += diff === 'extreme' ? 4 : 2.5;
    let w = 0; for (const t of x.words) if (e.words.has(t)) w++;
    s += w * 1.5 + Math.max(0, 1.5 - Math.abs(x.en.length - e.en.length) / 8);
    if (ZH) { if (x.hd.length === e.hd.length) s += 2; for (const c of x.hd) if (e.hd.includes(c)) s += 2.5; if (mode === '2' || mode === '3') { const a = e.rb, b = x.rb, L = Math.max(a.length, b.length) || 1; s += 5 * (1 - lev(a, b) / L); } if (x.name !== e.name) s -= 3; }
    else if (mode === '5' || mode === '4') { const a = e.hd, b = x.hd, L = Math.max(a.length, b.length) || 1; s += 4 * (1 - lev(a, b) / L); if (a.slice(-3) === b.slice(-3)) s += 1.5; }
    if (mode === '2') s += Math.max(0, 1 - Math.abs(x.ro.length - e.ro.length) / 40);
    sc.push([s, x]);
  }
  sc.sort((a, b) => b[0] - a[0]);
  return shuffle(sc.slice(0, top).map(p => p[1]));
}
function makeOptionsES(e, mode, diff) {
  const zc = ZH ? zvis() : null, han = x => (zc.ch ? x.th : x.ro);
  const as = x => (ZH ? (mode === '1' ? { a: dispEn(x) } : mode === '2' ? { a: x.ro } : mode === '3' ? { a: dispEn(x), b: x.ro } : { a: han(x), b: zc.ch && zc.py ? x.ro : '' })
    : mode === '1' ? { a: x.en } : mode === '2' ? { a: x.ro } : mode === '3' ? { a: x.en, b: x.alt } : mode === '4' ? { a: x.cz.toLowerCase() } : { a: x.th });
  const correct = Object.assign(as(e), { ok: 1 }, ZH ? { e } : {});
  const opts = [correct], seen = new Set([optKey(correct)]);
  const push = o => { if (!o.a || opts.length >= 4) return false; const k = optKey(o); if (seen.has(k)) return false; seen.add(k); opts.push(o); return true; };
  const pool = SES.dpool.length >= 8 ? SES.dpool : V.filter(activeES);
  const cands = [];
  if (ZH && pool.length > 900) { /* sample: same length / shared characters first, then random */
    const near = SES.zNear || (SES.zNear = new Map());
    let pre = near.get(e.k);
    if (!pre) { pre = []; for (const x of pool) if (x !== e && (x.hd.length === e.hd.length && [...x.hd].some(c => e.hd.includes(c)) || x.rb === e.rb)) pre.push(x); if (pre.length > 300) pre = shuffle(pre).slice(0, 300); near.set(e.k, pre); }
    const seenx = new Set(pre);
    for (let i = 0; i < 600; i++) seenx.add(pool[rnd(pool.length)]);
    for (const x of seenx) if (x !== e && canMode(x, mode) && !clash(e, x, mode)) cands.push(x);
  } else for (const x of pool) if (x !== e && canMode(x, mode) && !clash(e, x, mode)) cands.push(x);
  const asx = ZH ? x => Object.assign(as(x), { e: x }) : as;
  if (diff === 'extreme') for (const x of rankedES(e, cands, mode, 5, diff)) push(asx(x));
  else if (diff === 'hard') for (const x of rankedES(e, cands, mode, 12, diff)) push(asx(x));
  else { const same = cands.filter(x => x.pos === e.pos && (!ZH || x.name === e.name)); let g = 0; while (opts.length < 4 && same.length && g++ < 40) push(asx(same[rnd(same.length)])); }
  let guard = 0;
  while (opts.length < 4 && cands.length && guard++ < 80) push(asx(cands[rnd(cands.length)]));
  return shuffle(opts);
}
function makeOptions(e, mode, diff) {
  if (ES) return makeOptionsES(e, mode, diff);
  const correct = mode === '1' ? { a: dispEn(e), ok: 1 } : mode === '2' ? { a: e.ro, ok: 1 } : { a: dispEn(e), b: e.ro, ok: 1 };
  const opts = [correct], seen = new Set([optKey(correct)]);
  const push = o => { if (!o.a || opts.length >= 4) return false; const k = optKey(o); if (seen.has(k)) return false; seen.add(k); opts.push(o); return true; };
  const asOpt = x => (mode === '1' ? { a: dispEn(x) } : mode === '2' ? { a: x.ro } : { a: dispEn(x), b: x.ro });
  const pool = SES.dpool.length >= 8 ? SES.dpool : V;
  const cands = [];
  for (const x of pool) if (x !== e && canMode(x, mode) && !clash(e, x, mode)) cands.push(x);
  if (diff === 'extreme') {
    if (mode === '2') {
      for (const v of shuffle(romVariants(e.ro)).slice(0, 2)) push({ a: v });
      for (const x of ranked(e, cands, '2', 6)) push({ a: x.ro });
    } else if (mode === '3') {
      const simM = ranked(e, cands, '1', 5), vars = shuffle(romVariants(e.ro));
      if (vars[0]) push({ a: dispEn(e), b: vars[0] });
      if (simM[0]) push({ a: dispEn(simM[0]), b: e.ro });
      for (const x of ranked(e, cands, '2', 6)) if (push({ a: dispEn(x), b: x.ro })) break;
      for (const x of simM.slice(1)) push({ a: dispEn(x), b: x.ro });
    } else {
      for (const x of ranked(e, cands, '1', 7)) push(asOpt(x));
    }
  } else if (diff === 'hard') {
    for (const x of ranked(e, cands, mode, 16)) push(asOpt(x));
  }
  let guard = 0;
  while (opts.length < 4 && cands.length && guard++ < 80) push(asOpt(cands[rnd(cands.length)]));
  return shuffle(opts);
}

const LOOPLESS = new Set(['Noto Sans Thai', 'Sukhumvit Set', 'Leelawadee UI', 'Leelawadee', 'Krungthep']);
const BASEF = () => S.loopless ? 'Noto Sans Thai' : 'Noto Sans Thai Looped';
let FONTS = ['Noto Sans Thai Looped'], ALLF = [];
function detectFonts() {
  const cands = ['Thonburi', 'Sukhumvit Set', 'Ayuthaya', 'Krungthep', 'Silom', 'Sathu', 'Leelawadee UI', 'Leelawadee', 'Tahoma', 'Noto Serif Thai'];
  try {
    const c = document.createElement('canvas').getContext('2d'), txt = 'กขคงจฉชญฎฐณดตถทนบปผพฟภมยรลวศสหอฮ';
    const w = f => { c.font = '40px ' + f; return c.measureText(txt).width; };
    const b1 = w('monospace'), b2 = w('serif');
    ALLF = cands.filter(f => w(`"${f}",monospace`) !== b1 || w(`"${f}",serif`) !== b2);
  } catch (e) { /* keep default */ }
  setFonts();
}
function setFonts() { FONTS = [BASEF()].concat(ALLF.filter(f => S.loopless || !LOOPLESS.has(f))); }
function pickFont() {
  const f = pick(FONTS);
  if (f === 'Noto Sans Thai Looped') return { f: 'var(--thaiF)', w: pick([300, 400, 500, 650, 800]), st: '100%' };
  return f === 'Noto Sans Thai' ? { f: '"Noto Sans Thai"', w: pick([300, 400, 500, 650, 800]), st: pick(['75%', '87.5%', '100%']) } : { f: `"${f}"`, w: pick([400, 700]), st: '100%' };
}
function assistFor(e) {
  if (!SES.hints) return null;
  if (ZH) return S.aHint ? { img: '', svg: '', hint: e.reg, thHint: false, cat: '' } : null;
  if (ES) {
    const svg = S.aImg && e.subj[0] ? subjIcon(e.subj[0]) : '';
    const hint = S.aHint ? [e.subj.map(c => (SUBJ[c] || {}).label || c).slice(0, 3).join(' · '), e.pos.replace(/s$/, '')].filter(Boolean).join(' · ') : '';
    const cat = S.aBg ? e.subj[0] || '' : '';
    if (!svg && !hint && !cat) return null;
    return { img: '', svg, hint, thHint: false, cat };
  }
  const img = S.aImg && e.img ? e.img : '';
  const cat = S.aBg ? e.sem[0] || e.pos || '' : '';
  let hint = '', thHint = false;
  if (S.aHint) {
    if (e.ex) { hint = e.ex; thHint = true; }
    else hint = [e.sem.map(c => CAT_LABEL[c] || c).join(' · '), e.pos ? (CAT_LABEL[e.pos] || '').replace(/s$/, '').toLowerCase() : ''].filter(Boolean).join(' · ');
  }
  if (!img && !hint && !cat) return null;
  return { img, hint, thHint, cat };
}

/* ---------------- quiz pools ---------------- */
const ES_KIND = { meaning: ['1'], definition: ['2'], both: ['3'], context: ['4'], reverse: ['5'], listen: ['1'], mixed: ['1', '2', '3', '4', '5'] };
function quizModes(q) {
  if (ES) {
    let m = (ES_KIND[q.kind] || ['1']).slice();
    if (q.kind === 'mixed') { if (q.hideEn) m = m.filter(x => x === '2' || x === '4'); if (q.hideRo) m = m.filter(x => x !== '2' && x !== '3'); if (!m.length) m = ['1']; }
    if (q.fmt === 'type') m = m.filter(x => x === '1' || x === '4' || x === '5' || (ZH && x === '2'));
    return m.length ? m : ['1'];
  }
  let m = q.kind === 'meaning' ? ['1'] : q.kind === 'reading' ? ['2'] : ['1', '2', '3'];
  if (q.kind === 'mixed') { if (q.hideEn) m = m.filter(x => x === '2'); if (q.hideRo) m = m.filter(x => x === '1'); if (!m.length) m = ['1']; }
  if (q.fmt === 'type') m = m.filter(x => x !== '3');
  return m.length ? m : ['1'];
}
function interfaceMatch(entry, filter, missed) {
  if (!filter) return true;
  const data = entry.digital;
  if (!data) return false;
  if (filter === 'home') return data.locations.some(loc => loc.screen === 'Home Screen');
  if (filter === 'settings') return data.locations.some(loc => loc.application === 'Settings');
  if (filter === 'cross-app') return new Set(data.locations.map(loc => loc.application)).size > 1;
  if (filter === 'frequent') return data.appearances >= 2;
  if (filter === 'missed') return missed.has(entry.k);
  if (filter.startsWith('app:')) return data.locations.some(loc => loc.application === filter.slice(4));
  if (filter.startsWith('screen:')) return data.locations.some(loc => interfaceScreen(loc) === filter.slice(7));
  return filter === 'all';
}
const interfaceScreen = loc => loc.application + ' · ' + loc.screen;

const subjMatch = (e, list, all) => !list.length || (all ? list.every(s => e.subj.includes(s)) : list.some(s => e.subj.includes(s)));
function quizPool(q) {
  if (ES) {
    const modes = quizModes(q), diffSet = q.set === 'difficult' ? new Set(counts().diff) : null;
    return V.filter(e => activeES(e) && (e.ver || S.unv) &&
      (!q.types.length || q.types.includes(e.pos)) && subjMatch(e, q.subj, q.subjAll) &&
      (q.set === 'starred' ? STAR.has(e.k) : q.set === 'selected' ? SEL.has(e.k) : q.set === 'difficult' ? diffSet.has(e.k) : true) &&
      modes.some(m => canMode(e, m)));
  }
  const modes = q.digital && q.contextual ? ['1'] : quizModes(q);
  const missed = q.digital === 'missed' ? new Set(HIST.flatMap(h => h.missed || [])) : null;
  return V.filter(e => (e.ver || S.unv) &&
    (!q.types.length || e.cats.some(c => q.types.includes(c))) &&
    (q.set === 'starred' ? STAR.has(e.k) : q.set === 'selected' ? SEL.has(e.k) : true) &&
    (q.digital ? interfaceMatch(e, q.digital, missed) && (!q.contextual || e.digital.questions.length > 0) : true) &&
    modes.some(m => canMode(e, m)));
}

/* ---------------- session ---------------- */
let SES = null, Q = null, NEXT = null, state = 'idle', fbTimer = 0, qTimer = 0, shownAt = 0, ansAt = 0, LAST_START = null, CUR = 'home';
const el = {};

function startSession(opts) {
  opts = opts || {};
  LAST_START = opts;
  const cfg = Object.assign({}, S.quiz, opts.cfg || {});
  const contextual = !!cfg.digital && !!cfg.contextual && !opts.keys;
  if (contextual) Object.assign(cfg, { kind: 'meaning', fmt: 'mc', listen: 0 });
  const modes = quizModes(cfg);
  let pool = opts.keys ? opts.keys.map(k => BYK.get(k)).filter(Boolean) : quizPool(cfg);
  pool = pool.filter(e => e.th && (!ES || activeES(e)) && modes.some(m => canMode(e, m)));
  if (!pool.length) { toast(cfg.set === 'starred' ? 'No starred words yet. Tap ☆ in Words.' : cfg.set === 'selected' ? 'No words selected. Use Select in Words.' : 'No words match this quiz'); return; }
  let listen = !!cfg.listen || (ES && cfg.kind === 'listen');
  if (listen && !('speechSynthesis' in window)) { listen = false; toast('Listening mode needs speech, which this browser lacks'); }
  else if (listen && !VOICE) toast(ZH ? 'No Chinese voice found: audio may use a default voice' : ES ? 'No Spanish voice found: audio may use a default voice' : 'No Thai voice found: audio may use a default voice');
  SES = {
    cfg, modes, contextual, fmt: cfg.fmt, diff: cfg.diff, auto: !!cfg.auto, timed: !!cfg.timed && cfg.fmt === 'mc', timeSec: +cfg.timeSec || 5,
    listen, hints: !!cfg.hints, hideEn: !!cfg.hideEn, hideRo: !!cfg.hideRo,
    len: opts.len != null ? opts.len : +cfg.len, pool, keys: opts.keys || null,
    rtf: cfg.fmt === 'type' ? 3 : cfg.fmt === 'flash' ? 1.2 : 1,
    dpool: V.filter(e => e.en && e.ro && (!ES || activeES(e)) && (e.ver || S.unv || opts.keys)),
    qn: 0, ok: 0, bad: 0, streak: 0, best: 0, wall0: Date.now(), okRts: [], missed: new Map(), re: [], recent: [],
    guess: 0, as: { n: 0, c: 0 }, un: { n: 0, c: 0 }, inp: [], rnd: [], build: []
  };
  NEXT = null; state = 'idle';
  el.answers.hidden = SES.fmt !== 'mc'; el.flash.hidden = SES.fmt !== 'flash'; el.typer.hidden = SES.fmt !== 'type';
  show('play');
  const q = timedBuild();
  if (!q) { toast('Could not build a question'); show('quiz'); return; }
  renderQ(q); updateHud(); scheduleNext();
  if (SES.fmt === 'type') el.tIn.focus();
}

function pickWord() {
  const t = Date.now(), qn = SES.qn + 1, pool = SES.pool;
  const avoid = new Set(SES.recent.slice(-Math.min(4, Math.max(0, pool.length - 2))));
  for (let i = 0; i < SES.re.length; i++) {
    const r = SES.re[i];
    if (r.at <= qn && !avoid.has(r.k)) { SES.re.splice(i, 1); const e = BYK.get(r.k); if (e) return e; }
  }
  let tot = 0; const ws = new Float64Array(pool.length);
  for (let i = 0; i < pool.length; i++) { const w = avoid.has(pool[i].k) ? 0 : weight(pool[i], t); ws[i] = w; tot += w; }
  if (tot <= 0) return pick(pool);
  let x = Math.random() * tot;
  for (let i = 0; i < ws.length; i++) { x -= ws[i]; if (x <= 0) return pool[i]; }
  return pool[pool.length - 1];
}
function buildQ() {
  const e = pickWord(); if (!e) return null;
  const ok = SES.modes.filter(m => canMode(e, m));
  const mode = ok.length ? pick(ok) : e.en ? '1' : '2';
  const scenario = SES.contextual ? pick(e.digital.questions) : null;
  const opts = scenario ? shuffle(scenario.options.map(a => ({ a, ok: a === e.th }))) :
    SES.fmt === 'mc' ? makeOptions(e, mode, SES.diff) : [];
  return { e, mode, scenario, opts, ci: opts.findIndex(o => o.ok), a: assistFor(e), font: S.fontVar ? pickFont() : null, color: S.rcolor ? pick(PALETTES[S.skin] || PALETTES.ella) : '' };
}
function timedBuild() { const t = performance.now(); const q = buildQ(); SES.build.push(performance.now() - t); return q; }
function scheduleNext() { setTimeout(() => { if (SES && !NEXT && state !== 'idle') NEXT = timedBuild(); }, 0); }

function revealHTML(e, full) {
  if (ZH) {
    let h = '<b class="zh">' + esc(e.th) + '</b>' + (e.tc !== e.sc ? ' <span class="zalt">' + esc(S.script === 'trad' ? e.sc : e.tc) + '</span>' : '') + ' · <span class="ro">' + esc(e.ro) + '</span> · ' + esc(dispEn(e));
    if (full && e.ex) h += '<span class="ex"><span class="zh">' + esc(e.ex) + '</span>' + (e.exPy ? ' · ' + esc(e.exPy) : '') + (e.exEn ? ' · ' + esc(e.exEn) : '') + '</span>';
    return h;
  }
  if (ES) {
    const parts = ['<b>' + esc(e.th) + '</b>'];
    if (!SES.hideEn || full === 'force') parts.push(esc(dispEn(e)));
    let h = parts.join(' · ');
    if ((!SES.hideRo || full === 'force') && e.ro) h += '<span class="ex">' + esc(e.ro) + (e.syn.length ? ' · ≈ ' + esc(e.syn.slice(0, 2).join(', ')) : '') + '</span>';
    if (full && e.ex) h += '<span class="ex">' + esc(e.ex) + (e.exEn && !SES.hideEn ? ' · ' + esc(e.exEn) : '') + '</span>';
    return h;
  }
  const parts = [];
  if (!SES.hideEn || full === 'force') parts.push('<b>' + esc(dispEn(e)) + '</b>');
  if (!SES.hideRo || full === 'force') parts.push('<span class="ro">' + esc(e.ro) + '</span>');
  let h = parts.join(' · ');
  if (full && e.ex) h += '<span class="ex"><span class="thl">' + esc(e.ex) + '</span>' + (e.exEn && !SES.hideEn ? ' · ' + esc(e.exEn) : '') + '</span>';
  return h;
}

function renderQ(q) {
  const t0 = performance.now(), e = q.e, w = el.word;
  SES.qn++;
  if (ZH) { renderQZH(q, t0); return; }
  const blank = ES && q.mode === '4' && e.ex ? e.ex.replace(e.cz, '_____') : '';
  w.textContent = q.scenario ? q.scenario.prompt : ES && q.mode === '5' ? e.en : blank || e.th;
  w.classList.toggle('sent', !!blank || (ES && q.mode === '5' && e.en.length > 22));
  w.lang = ES && q.mode === '5' ? 'en' : ES ? 'es' : 'th';
  const L = w.textContent.length;
  w.style.setProperty('--wf', L <= 4 ? 1 : L <= 7 ? 0.84 : L <= 10 ? 0.66 : L <= 14 ? 0.52 : 0.42);
  if (q.color) w.style.setProperty('--wc', q.color); else w.style.removeProperty('--wc');
  if (q.font) { w.style.setProperty('--thai', q.font.f); w.style.setProperty('--ww', q.font.w); w.style.setProperty('--wst', q.font.st); }
  else { w.style.removeProperty('--thai'); w.style.removeProperty('--ww'); w.style.removeProperty('--wst'); }
  w.classList.toggle('hid', SES.listen);
  el.listen.hidden = !SES.listen;
  el.mTag.textContent = SES.modes.length > 1 || SES.fmt !== 'mc' ? MODE_TAG[q.mode] : '';
  if (q.a) {
    if (q.a.svg) el.aImg.innerHTML = q.a.svg; else el.aImg.textContent = q.a.img; el.hint.textContent = q.a.hint; el.hint.classList.toggle('th', q.a.thHint);
    if (q.a.cat) el.stage.dataset.cat = q.a.cat; else delete el.stage.dataset.cat;
  } else { el.aImg.textContent = ''; el.hint.textContent = ''; delete el.stage.dataset.cat; }
  el.stage.querySelector('.interface-shot')?.remove();
  if (q.scenario?.image) {
    const image = document.createElement('img');
    image.className = 'interface-shot';
    image.src = q.scenario.image;
    image.alt = 'Redacted Thai interface screenshot';
    w.after(image);
  }
  el.reveal.innerHTML = ''; el.cont.classList.remove('on');
  if (SES.fmt === 'mc') {
    for (let i = 0; i < 4; i++) {
      const b = el.btns[i], o = q.opts[i];
      b.className = 'ans';
      if (!o) { b.hidden = true; continue; }
      b.hidden = false; el.a1[i].textContent = o.a; el.a2[i].textContent = o.b || '';
    }
  } else if (SES.fmt === 'flash') { el.fShow.hidden = false; el.fGrade.hidden = true; el.fAgain.className = 'ans again'; el.fGot.className = 'ans got'; }
  else { el.tIn.value = ''; el.tIn.className = ''; el.tIn.placeholder = ES ? (q.mode === '1' ? 'Type the English meaning' : q.mode === '4' ? 'Type the missing word' : 'Escribe la palabra en español') : q.mode === '2' ? 'Type the romanization' : 'Type the English meaning'; }
  Q = q; state = 'q';
  SES.recent.push(e.k); if (SES.recent.length > 8) SES.recent.shift();
  shownAt = t0;
  if (SES.listen) say(e.th);
  if (SES.timed) startTimer();
  afterPaint(() => { if (!SES) return; const t = performance.now(); SES.rnd.push(t - t0); if (Q === q && state === 'q') shownAt = t; });
}

/* Re-render the current question after a display switch: same word, same answer, same position. */
function refreshZH() {
  const q = Q, map = { '1': o => ({ a: dispEn(o.e) }), '2': o => ({ a: o.e.ro }), '3': o => ({ a: dispEn(o.e), b: o.e.ro }) };
  const v = zvis();
  if (SES.fmt === 'mc' && q.opts.length && q.opts[0].e) q.opts = q.opts.map(o => Object.assign(o, map[q.mode] ? map[q.mode](o) : { a: v.ch ? o.e.th : o.e.ro, b: v.ch && v.py ? o.e.ro : '' }));
  const keep = shownAt; SES.qn--; renderQZH(q, performance.now()); shownAt = keep; SES.recent.pop();
}
function renderQZH(q, t0) {
  const e = q.e, w = el.word, v = zvis();
  SES.qn++;
  $('#zVis').innerHTML = zvisBar();
  let main = '', sub = [];
  const chW = e.th, pyW = e.ro;
  if (q.mode === '5') { main = dispEn(e); if (v.py) sub.push(pyW); }
  else if (q.mode === '4') {
    main = (v.ch ? e.ex : e.exPy || e.ex).replace(v.ch ? e.sc : e.ro, '_____');
    if (v.en && e.exEn) sub.push(e.exEn);
  } else {
    main = v.ch ? chW : (v.py && q.mode === '1' ? pyW : '');
    if (v.ch && v.py && q.mode === '1') sub.push(pyW);
    if (v.en && q.mode === '2') sub.push(dispEn(e));
  }
  const audioOnly = !main || q.mode !== '5' && q.mode !== '4' && SES.listen;
  w.textContent = audioOnly ? chW : main;
  w.classList.toggle('hid', audioOnly);
  w.classList.toggle('sent', q.mode === '4' || (q.mode === '5' && dispEn(e).length > 22));
  w.style.setProperty('--zn', Math.max(1, [...w.textContent].length));
  w.lang = q.mode === '5' ? 'en' : S.script === 'trad' ? 'zh-Hant' : 'zh-Hans';
  const L = w.textContent.length;
  w.style.setProperty('--wf', q.mode === '5' ? (L <= 10 ? 0.6 : 0.45) : L <= 2 ? 1 : L <= 4 ? 0.84 : L <= 6 ? 0.66 : 0.5);
  if (q.color) w.style.setProperty('--wc', q.color); else w.style.removeProperty('--wc');
  w.style.removeProperty('--thai'); w.style.removeProperty('--ww'); w.style.removeProperty('--wst');
  el.listen.hidden = !(audioOnly || v.au);
  el.mTag.textContent = SES.modes.length > 1 || SES.fmt !== 'mc' ? MODE_TAG[q.mode] : '';
  if (e.pic && S.pics !== 0 && q.mode !== '5') { el.aImg.innerHTML = '<img class="zpic" alt="" src="' + esc(e.pic) + '">'; } else el.aImg.textContent = ''; delete el.stage.dataset.cat;
  el.hint.textContent = sub.concat(q.a && q.a.hint ? [q.a.hint] : []).join(' · '); el.hint.classList.remove('th');
  el.reveal.innerHTML = ''; el.cont.classList.remove('on');
  if (SES.fmt === 'mc') {
    for (let i = 0; i < 4; i++) {
      const b = el.btns[i], o = q.opts[i];
      b.className = 'ans';
      if (!o) { b.hidden = true; continue; }
      b.hidden = false; el.a1[i].textContent = o.a; el.a2[i].textContent = o.b || '';
      b.lang = q.mode === '4' || q.mode === '5' ? 'zh' : 'en';
    }
  } else if (SES.fmt === 'flash') { el.fShow.hidden = false; el.fGrade.hidden = true; el.fAgain.className = 'ans again'; el.fGot.className = 'ans got'; }
  else { el.tIn.value = ''; el.tIn.className = ''; el.tIn.placeholder = q.mode === '1' ? 'Type the English meaning' : q.mode === '2' || q.mode === '3' && false ? 'Type the pinyin (tones or numbers)' : 'Type the Chinese (汉字 or pinyin)'; }
  Q = q; state = 'q';
  SES.recent.push(e.k); if (SES.recent.length > 8) SES.recent.shift();
  shownAt = t0;
  if ((audioOnly || v.au) && q.mode !== '5' && q.mode !== '4') zSay(e);
  if (SES.timed) startTimer();
  afterPaint(() => { if (!SES) return; const t = performance.now(); SES.rnd.push(t - t0); if (Q === q && state === 'q') shownAt = t; });
}

function startTimer() {
  const f = el.tfill; f.style.transition = 'none'; f.style.transform = 'scaleX(1)'; void f.offsetWidth;
  f.style.transition = `transform ${SES.timeSec}s linear`; f.style.transform = 'scaleX(0)';
  clearTimeout(qTimer); qTimer = setTimeout(() => { if (state === 'q') answer(-1); }, SES.timeSec * 1000);
}
function stopTimer() { clearTimeout(qTimer); const f = el.tfill; f.style.transition = 'none'; f.style.transform = getComputedStyle(f).transform; }

function settle(ok, tIn) {
  state = 'fb'; ansAt = performance.now();
  afterPaint(() => SES && SES.inp.push(performance.now() - tIn));
  updateHud(); fx(ok);
  if (SES.auto) fbTimer = setTimeout(advance, ok ? S.fbOk : Math.max(S.fbBad, SES.fmt === 'type' ? 1400 : 0));
  else el.cont.classList.add('on');
  if (!NEXT) scheduleNext();
}

function answer(i, ev) {
  if (state !== 'q' || !Q || SES.fmt !== 'mc' || (i >= 0 && !Q.opts[i])) return;
  const tIn = ev && ev.timeStamp ? ev.timeStamp : performance.now();
  if (SES.timed) stopTimer();
  const ok = i === Q.ci, rt = Math.max(0, tIn - shownAt);
  if (i >= 0) el.btns[i].classList.add(ok ? 'ok' : 'bad');
  if (!ok) { el.btns[Q.ci].classList.add('ok'); el.reveal.innerHTML = revealHTML(Q.e); }
  else if (ZH) el.reveal.innerHTML = revealHTML(Q.e);
  else if (SES.listen) el.reveal.innerHTML = ES ? '<b>' + esc(Q.e.th) + '</b>' : '<span class="thl">' + esc(Q.e.th) + '</span>';
  if (SES.listen) { el.word.classList.remove('hid'); }
  record(Q, ok, i < 0 ? SES.timeSec * 1000 : rt);
  settle(ok, tIn);
}

let flipRt = 0;
function flip(ev) {
  if (state !== 'q' || SES.fmt !== 'flash') return;
  flipRt = Math.max(0, (ev && ev.timeStamp ? ev.timeStamp : performance.now()) - shownAt);
  state = 'flip';
  el.word.classList.remove('hid');
  el.reveal.innerHTML = revealHTML(Q.e, true) || revealHTML(Q.e, 'force');
  el.fShow.hidden = true; el.fGrade.hidden = false;
  if (!SES.listen && S.speak !== 'off') say(ZH ? Q.e.sc : Q.e.th);
}
function grade(ok, ev) {
  if (state !== 'flip') return;
  const tIn = ev && ev.timeStamp ? ev.timeStamp : performance.now();
  (ok ? el.fGot : el.fAgain).classList.add(ok ? 'ok' : 'bad');
  record(Q, ok, flipRt);
  settle(ok, tIn);
}

function typedOk(e, mode, raw) {
  const s = raw.trim().toLowerCase(); if (!s) return { ok: false };
  if (ZH && mode !== '1') {
    const raw2 = raw.trim();
    if (isHan(raw2)) { const t = raw2.replace(/[\s。，！？、,.!?]/g, ''); return { ok: t === e.sc || t === e.tc }; }
    const k = pyBare(raw2), want = e.ro.split('/').map(p => p.trim());
    for (const w of want) {
      if (!k || k !== pyBare(w)) continue;
      const tn = pyNum(raw2), wn = pyNum(w);
      if (!tn) return { ok: true, tones: true };
      return tn === wn ? { ok: true } : { ok: false };
    }
    return { ok: false };
  }
  if (ES && (mode === '5' || mode === '4')) {
    const want = mode === '4' ? [e.cz] : [e.th, esHead(e.th)].concat(e.syn.filter(() => false));
    const typed = esHead(s.replace(/[¿?¡!.,;:]/g, '').trim());
    for (const w of want) {
      const t = esHead(String(w).toLowerCase().replace(/[¿?¡!.,;:…]/g, '').trim());
      if (typed === t) return { ok: true };
      if (deacc(typed) === deacc(t)) return { ok: true, accents: true };
      if (t.length > 5 && lev(deacc(typed), deacc(t)) <= 1) return { ok: true, typo: true };
    }
    return { ok: false };
  }
  if (mode === '2') {
    const b = romBase(s);
    if (b === e.rb) return { ok: true, tones: romKey(s) !== e.rk };
    return { ok: false };
  }
  const n = s.replace(/[^a-z' ]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^(to|be|a|an|the)\s+/, '');
  for (const g of e.gl) { if (g === n) return { ok: true }; if (n.length > 4 && lev(g, n) <= 1) return { ok: true, typo: true }; }
  return { ok: false };
}
function submitTyped(ev) {
  if (state !== 'q' || SES.fmt !== 'type') return;
  const tIn = ev && ev.timeStamp ? ev.timeStamp : performance.now();
  const r = typedOk(Q.e, Q.mode, el.tIn.value);
  el.tIn.className = r.ok ? 'ok' : 'bad';
  let note = r.ok ? '' : '';
  if (r.ok && r.tones) note = ' · check the tone marks';
  if (r.ok && r.typo) note = ' · small typo accepted';
  if (r.ok && r.accents) note = ' · check the accents';
  if (r.ok && r.tones) note = ' · tones not checked';
  el.reveal.innerHTML = (r.ok ? '' : '') + revealHTML(Q.e, 'force') + (note ? '<span class="ex">' + note.slice(3) + '</span>' : '');
  el.word.classList.remove('hid');
  record(Q, r.ok, Math.max(0, tIn - shownAt));
  settle(r.ok, tIn);
}

function advance() {
  if (state !== 'fb') return;
  clearTimeout(fbTimer);
  if (SES.len && SES.ok + SES.bad >= SES.len) return finish();
  const q = NEXT || timedBuild(); NEXT = null;
  if (!q) return finish();
  renderQ(q); updateHud(); scheduleNext();
}

function record(q, ok, rt) {
  const e = q.e, t = Date.now(), s = ST[e.k] || (ST[e.k] = newStat());
  const rn = rt / MODE_F[q.mode] / SES.rtf;
  const delayed = s.c > 0 && s.last && t - s.last > 20 * 36e5;
  s.n++; if (ok) s.c++;
  if (delayed) { s.dn++; if (ok) s.dc++; }
  if (q.a) { s.an++; SES.as.n++; if (ok) { s.ac++; SES.as.c++; } } else { s.un++; SES.un.n++; if (ok) { s.uc++; SES.un.c++; } }
  if (ok) {
    SES.ok++; SES.streak++; SES.best = Math.max(SES.best, SES.streak); SES.okRts.push(rt);
    s.s++;
    if (rn < MIN_MS) s.g++;
    else {
      s.rt = s.rt ? Math.round(s.rt * 0.6 + rn * 0.4) : Math.round(rn);
      if (rn <= FAST_MS) { if (s.lv === 0 || t >= s.due - 6e4) { s.lv = Math.min(7, s.lv + 1); s.due = t + IV[s.lv]; } }
      else { s.due = t + 6e4; SES.re.push({ k: e.k, at: SES.qn + 7 + rnd(4) }); }
    }
  } else {
    SES.bad++; SES.streak = 0; s.s = 0; s.lp++; s.lv = Math.max(0, s.lv - 2); s.due = t;
    if (rn < 600) SES.guess++;
    SES.missed.set(e.k, (SES.missed.get(e.k) || 0) + 1);
    SES.re.push({ k: e.k, at: SES.qn + 3 + rnd(3) });
  }
  s.last = t;
  saveStats();
}

function updateHud() {
  const n = SES.ok + SES.bad;
  el.hProg.textContent = SES.len ? n + '/' + SES.len : '#' + n;
  el.hScore.textContent = '✓ ' + SES.ok;
  el.hAcc.textContent = n ? pct(SES.ok, n) + '%' : '';
  el.hStreak.textContent = SES.streak > 1 ? '🔥 ' + SES.streak : '';
  el.hPerf.textContent = S.hud && SES.inp.length ? 'tap→color ' + fmtMs(median(SES.inp)) + ' · draw ' + fmtMs(median(SES.rnd)) : '';
}

function finish() {
  clearTimeout(fbTimer); clearTimeout(qTimer); state = 'idle'; NEXT = null;
  if (!SES) return show('home');
  const n = SES.ok + SES.bad;
  if (!n) { SES = null; return show('quiz'); }
  const mins = Math.max((Date.now() - SES.wall0) / 6e4, 1 / 60);
  const c = SES.cfg;
  const sum = {
    at: Date.now(), mode: c.kind, fmt: c.fmt, diff: c.diff, n, ok: SES.ok, acc: pct(SES.ok, n), cpm: +(SES.ok / mins).toFixed(1),
    med: Math.round(median(SES.okRts)), best: SES.best, guess: SES.guess,
    asN: SES.as.n, asC: SES.as.c, unN: SES.un.n, unC: SES.un.c,
    inp: +median(SES.inp).toFixed(1), inp95: +p95(SES.inp).toFixed(1), rnd: +median(SES.rnd).toFixed(1), rnd95: +p95(SES.rnd).toFixed(1),
    build: +median(SES.build).toFixed(2), missed: [...SES.missed.keys()]
  };
  HIST.unshift(sum); if (HIST.length > 300) HIST.length = 300;
  PERF = { inp: SES.inp.slice(-300), rnd: SES.rnd.slice(-300), build: sum.build, at: sum.at };
  saveStats(true);
  renderDone(sum, SES);
  SES = null;
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  show('done');
}

/* ---------------- feedback fx ---------------- */
let AC = null, VOICE = null;
function beep(ok) {
  try {
    AC = AC || new (window.AudioContext || window.webkitAudioContext)();
    const t = AC.currentTime, o = AC.createOscillator(), g = AC.createGain();
    o.type = ok ? 'triangle' : 'sawtooth'; o.frequency.value = ok ? 880 : 150;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(ok ? 0.12 : 0.08, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + (ok ? 0.08 : 0.2));
    o.connect(g).connect(AC.destination); o.start(t); o.stop(t + 0.22);
  } catch (e) { /* audio unavailable */ }
}
function fx(ok) {
  if (S.sound) beep(ok);
  if (S.haptic && navigator.vibrate) navigator.vibrate(ok ? 8 : [25, 30, 25]);
  if (!SES.listen && (S.speak === 'all' || (S.speak === 'miss' && !ok))) say(Q.e.th);
}
function loadVoice() {
  if (!('speechSynthesis' in window)) return;
  const vs = speechSynthesis.getVoices();
  VOICE = ZH ? (vs.find(v => /^zh[-_]CN/i.test(v.lang)) || vs.find(v => /^(zh|cmn)([-_]|$)/i.test(v.lang)) || null) : ES ? (vs.find(v => /^es[-_]CO/i.test(v.lang)) || vs.find(v => /^es[-_](US|MX|419)/i.test(v.lang)) || vs.find(v => /^es([-_]|$)/i.test(v.lang)) || null) : vs.find(v => /^th([-_]|$)/i.test(v.lang)) || null;
}
function say(text) {
  if (!('speechSynthesis' in window)) return toast('Speech is not available here');
  try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.lang = ZH ? (VOICE ? VOICE.lang : 'zh-CN') : ES ? (VOICE ? VOICE.lang : 'es-CO') : 'th-TH'; if (VOICE) u.voice = VOICE; u.rate = ES ? 0.95 : 0.9; speechSynthesis.speak(u); } catch (e) { /* ignore */ }
}

/* ---------------- navigation ---------------- */
const TABS = ['home', 'progress', 'quiz', 'words'];
function show(id) {
  if (!window.ARENA_WORDS_READY && (id === 'words' || id === 'quiz')) id = 'home';
  CUR = id;
  if (applyPendingUpdate()) return; document.body.dataset.screen = id;
  for (const s of $$('.scr')) s.classList.toggle('on', s.id === id);
  for (const b of $$('#tabs button')) b.classList.toggle('on', b.dataset.go === id);
  if (id === 'home') renderHome();
  else if (id === 'progress') renderProgress();
  else if (id === 'quiz') renderQuiz();
  else if (id === 'words') renderWords();
  else if (id === 'settings') renderSettings();
}
function applySkin() { document.documentElement.dataset.skin = S.skin; document.documentElement.dataset.lang = LANG; document.documentElement.classList.toggle('loopless', !!S.loopless); setFonts(); }

function quizSummary(q) {
  let types = q.types.length ? q.types.map(t => (MAIN.find(m => m[0] === t) || [t, CAT_LABEL[t] || t])[1]).join(' + ') : 'All words';
  if (SP && q.subj && q.subj.length) types += ' · ' + q.subj.map(s => (SUBJ[s] || {}).label || s).join(q.subjAll ? ' & ' : ' + ');
  const set = q.set === 'starred' ? ' · starred' : q.set === 'selected' ? ' · selected' : q.set === 'difficult' ? ' · difficult' : '';
  return `${types}${set} · ${KIND_LABEL[q.kind]} · ${FMT_LABEL[q.fmt]} · ${q.len || '∞'} · ${q.diff[0].toUpperCase() + q.diff.slice(1)}`;
}
function counts() {
  const t = Date.now(); let seen = 0, mastered = 0, n = 0, c = 0; const due = [], diff = [];
  for (const e of V) {
    if (!e.ver && !S.unv) continue;
    if (ES && e.excl) continue;
    const s = ST[e.k]; if (!s || !s.n) continue;
    seen++; n += s.n; c += s.c; if (s.lv >= MASTER_LV) mastered++;
    if (t >= s.due) due.push(e.k);
    if (isDifficult(s)) diff.push(e.k);
  }
  return { seen, mastered, n, c, due, diff };
}
const cap = (keys, len) => (len ? Math.min(len, Math.max(10, keys.length * 3)) : 0);

function renderHome() {
  const o = counts(), stars = [...STAR].filter(k => BYK.has(k));
  const last = HIST[0];
  const nConf = SP ? V.filter(e => e.ver && activeES(e)).length : 0;
  const q = quizPool(S.quiz).length ? S.quiz : DEFQ;
  $('#homeBody').innerHTML = `
  <p class="note" id="deckStatus" role="status">${window.ARENA_WORDS_READY ? `${V.length.toLocaleString()} entries · ${window.PRIVATE_WORDS_READY ? 'Private vocabulary' : 'Study vocabulary'} · Build ${APP_V}` : 'Vocabulary could not load. Reopen the app while online.'}</p>
  <button class="hero" id="hPlay" ${window.ARENA_WORDS_READY ? '' : 'disabled'}><b>▶ Practice</b><span>${esc(quizSummary(q))}</span></button>
  <div class="tiles" style="margin-top:10px">
    <button class="tile" data-qk="due" ${o.due.length ? '' : 'disabled'}><b>${o.due.length}</b><span>Due for review</span></button>
    <button class="tile" data-qk="star" ${stars.length ? '' : 'disabled'}><b>${stars.length}</b><span>★ My Words</span></button>
    <button class="tile" data-qk="diff" ${o.diff.length ? '' : 'disabled'}><b>${o.diff.length}</b><span>Difficult</span></button>
  </div>
  ${S.presets.length ? `<div class="lbl">Saved quizzes</div><div class="list">${S.presets.map((p, i) => `<button class="row" data-preset="${i}"><div class="grow">${esc(p.name)}<div class="sub">${esc(quizSummary(p.q))}</div></div><span class="chev">▶</span></button>`).join('')}</div>` : ''}
  <div class="lbl">Today</div>
  <div class="kpis" style="margin-top:0"><div class="kpi"><b>${o.n ? pct(o.c, o.n) + '%' : '–'}</b><span>accuracy</span></div><div class="kpi"><b>${last ? last.cpm : '–'}</b><span>correct / min (last)</span></div><div class="kpi"><b>${o.mastered}</b><span>mastered</span></div></div>
  ${SP ? `<div class="lbl">Subjects</div><div class="subjgrid">${ES_SUBJ.map(s => { const n = V.filter(e => activeES(e) && (e.ver || S.unv) && e.subj.includes(s.id)).length; return n ? `<button class="subj" data-subjgo="${s.id}">${subjIcon(s.id)}<span>${esc(s.label)}</span><small>${n}</small></button>` : ''; }).join('')}</div>
  <p class="note">${nConf} confirmed entries available for study${S.unv ? '' : ` · ${V.filter(e => !e.ver).length} supplement words hidden until reviewed (Settings)`}.</p>` : ''}
  ${usingStarterOnly() ? `<div class="banner">Using the built-in starter deck (${STARTER_N} words), not your HPOS research yet. <button data-go="settings">Import your vocabulary</button></div>` : ''}`;
  $('#hPlay').onclick = () => startSession({ cfg: q });
}
function langSwitch() {
  return '';
  return `<div class="seg langseg" data-langsw><button data-v="es" class="${SP ? 'on' : ''}">Español</button><button data-v="zh" class="${ZH ? 'on' : ''}">中文</button></div>`;
}

/* ---------------- progress ---------------- */
let REV = {};
function renderProgress() {
  const t = Date.now();
  let seen = 0, mastered = 0, n = 0, c = 0, dn = 0, dc = 0, an = 0, ac = 0, un = 0, uc = 0; const rts = [], due = [], weak = [], mast = [];
  for (const e of V) {
    const s = ST[e.k]; if (!s || !s.n) continue;
    seen++; n += s.n; c += s.c; dn += s.dn; dc += s.dc; an += s.an; ac += s.ac; un += s.un; uc += s.uc; if (s.rt) rts.push(s.rt);
    if (s.lv >= MASTER_LV) { mastered++; mast.push(e); }
    if (t >= s.due) due.push(e);
    if (isDifficult(s)) weak.push(e);
  }
  weak.sort((a, b) => { const x = ST[a.k], y = ST[b.k]; return x.c / x.n - y.c / y.n || y.rt - x.rt; });
  const last = (HIST[0] && HIST[0].missed || []).filter(k => BYK.has(k));
  REV = { due: due.map(e => e.k), weak: weak.map(e => e.k), last, mast: mast.map(e => e.k) };
  const kp = (v, l) => `<div class="kpi"><b>${v}</b><span>${l}</span></div>`;
  const cat = MAIN.map(([k, l, th]) => {
    const all = V.filter(e => e.ver && e.cats.includes(k) && (!ES || activeES(e))); const known = all.filter(e => status(e) === 'known').length;
    return `<div class="row"><div class="grow">${l} <span class="thl sub">${th}</span><div class="bar"><i style="width:${pct(known, all.length)}%"></i></div></div><div class="num">${known}/${all.length}</div></div>`;
  }).join('');
  const P = PERF || {};
  $('#progBody').innerHTML = `
  <div class="kpis">${kp(seen, 'words seen')}${kp(mastered, 'mastered')}${kp(n ? pct(c, n) + '%' : '–', 'accuracy')}</div>
  <div class="kpis">${kp(fmtS(median(rts)), 'typical answer time')}${kp(dn ? pct(dc, dn) + '%' : '–', 'retention after 1 day')}${kp(HIST.reduce((m, h) => Math.max(m, h.cpm || 0), 0) || '–', 'best correct/min')}</div>
  <div class="lbl">Practice now</div>
  <div class="list">
    <button class="row" data-rv="due" ${due.length ? '' : 'disabled'}><div class="grow">Due for review</div><span class="num">${due.length}</span><span class="chev">›</span></button>
    <button class="row" data-rv="weak" ${weak.length ? '' : 'disabled'}><div class="grow">Difficult or slow</div><span class="num">${weak.length}</span><span class="chev">›</span></button>
    <button class="row" data-rv="last" ${last.length ? '' : 'disabled'}><div class="grow">Missed last session</div><span class="num">${last.length}</span><span class="chev">›</span></button>
    <button class="row" data-rv="mast" ${mast.length ? '' : 'disabled'}><div class="grow">Mastered check-up</div><span class="num">${mast.length}</span><span class="chev">›</span></button></div>
  <div class="lbl">Known by type</div><div class="list">${cat}</div>
  ${SP ? `<div class="lbl">Known by subject</div><div class="list">${ES_SUBJ.map(s => { const all = V.filter(e => e.ver && activeES(e) && e.subj.includes(s.id)); if (!all.length) return ''; const known = all.filter(e => status(e) === 'known').length; const tried = all.filter(e => ST[e.k] && ST[e.k].n); const nn = tried.reduce((a, e) => a + ST[e.k].n, 0), cc = tried.reduce((a, e) => a + ST[e.k].c, 0); return `<button class="row" data-subjgo="${s.id}">${subjIcon(s.id)}<div class="grow">${esc(s.label)}<div class="bar"><i style="width:${pct(known, all.length)}%"></i></div></div><div class="num">${known}/${all.length}<br>${nn ? pct(cc, nn) + '%' : '–'}</div></button>`; }).join('')}</div>` : ''}
  <div class="lbl">Assisted vs unassisted</div><div class="list"><div class="row"><div class="grow">Without visual hints</div><div class="num">${un ? pct(uc, un) + '%' : '–'}</div></div><div class="row"><div class="grow">With visual hints</div><div class="num">${an ? pct(ac, an) + '%' : '–'}</div></div></div>
  <div class="lbl">Difficult words</div><div class="list">${weak.slice(0, 30).map(e => { const s = ST[e.k]; return `<div class="row"><span class="th">${esc(e.th)}</span><div class="grow">${esc(dispEn(e))}<div class="sub">${esc(e.ro)}</div></div><div class="num">${pct(s.c, s.n)}%<br>${fmtS(s.rt)}</div></div>`; }).join('') || '<div class="row"><div class="grow sub">None yet.</div></div>'}</div>
  <div class="lbl">Recent sessions</div><div class="list">${HIST.slice(0, 10).map(h => `<div class="row"><div class="grow">${new Date(h.at).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}<div class="sub">${KIND_LABEL[h.mode] || h.mode} · ${FMT_LABEL[h.fmt] || 'Multiple choice'} · ${h.diff} · ${h.n} q</div></div><div class="num">${h.acc}% · ${h.cpm}/min<br>${fmtS(h.med)}</div></div>`).join('') || '<div class="row"><div class="grow sub">No sessions yet.</div></div>'}</div>
  <div class="lbl">Measured speed (last session)</div><div class="list">
    <div class="row"><div class="grow">Tap → green/red<div class="sub">target under 50 ms</div></div><div class="num">${fmtMs(median(P.inp || []))}</div></div>
    <div class="row"><div class="grow">Next question drawn<div class="sub">target under 100 ms</div></div><div class="num">${fmtMs(median(P.rnd || []))}</div></div></div>
  <div class="lbl">Backup</div>
  <div class="btn2"><button class="btn" id="bBackup">Export backup</button><button class="btn" id="bRestore">Import backup</button><button class="btn" id="bCsv">Word stats CSV</button><button class="btn" id="bCsvS">Sessions CSV</button></div>
  <p class="note">Move progress between the Strix and iPhone: export a backup, send the file (AirDrop, Dropbox, email), then Import backup on the other device. It merges, keeping the newest record for each word.</p>`;
}

/* ---------------- custom quiz ---------------- */
function renderQuiz() {
  const q = S.quiz, nStar = [...STAR].filter(k => BYK.has(k)).length, nSel = [...SEL].filter(k => BYK.has(k)).length;
  const seg = (k, opts) => `<div class="seg" data-q="${k}">${opts.map(([v, l]) => `<button data-v="${v}" class="${String(q[k]) === String(v) ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  const T = (k, label, sub) => `<div class="row"><div class="grow">${label}${sub ? `<div class="sub">${sub}</div>` : ''}</div><button class="tog${q[k] ? ' on' : ''}" data-qt="${k}" aria-label="${esc(label)}"></button></div>`;
  const locations = V.flatMap(e => e.digital?.locations || []);
  const apps = [...new Set(locations.map(loc => loc.application))].sort();
  const screens = [...new Set(locations.map(interfaceScreen))].sort();
  const interfaceFilters = [['', 'Any source'], ['all', INTERFACE_COLLECTION], ['home', 'Home Screen'],
    ['settings', 'Settings'], ['cross-app', 'Across different apps'], ['frequent', '2+ observed appearances'],
    ['missed', 'Previously missed'], ...apps.map(app => ['app:' + app, app]),
    ...screens.map(screen => ['screen:' + screen, screen])];
  const interfacePicker = `<div class="row"><label class="grow" for="digital-filter">Interface vocabulary</label>
    <select id="digital-filter">${interfaceFilters.map(([v,l]) => `<option value="${esc(v)}" ${q.digital === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>`;
  if (ES) return renderQuizES(seg, T, nStar, nSel);
  $('#quizBody').innerHTML = `
  <div class="lbl">Word types · none = all</div>
  <div class="chips" data-qtypes>${MAIN.map(([k, l, th]) => `<button class="chip${q.types.includes(k) ? ' on' : ''}" data-v="${k}">${l} <span class="thl">${th}</span></button>`).join('')}</div>
  <div class="lbl">Words</div>${seg('set', [['all', 'All'], ['starred', `★ Starred (${nStar})`], ['selected', `Selected (${nSel})`]])}
  ${interfacePicker}
  ${q.digital ? T('contextual', 'Navigation questions', 'Uses verified, redacted interface screenshots') : ''}
  <div class="lbl">Practice</div>${seg('kind', [['meaning', 'Meaning'], ['reading', 'Reading'], ['mixed', 'Mixed']])}
  <div class="lbl">Format</div>${seg('fmt', [['mc', 'Multiple<br>choice'], ['flash', 'Flash-<br>cards'], ['type', 'Typing']])}
  <div class="lbl">Questions</div>${seg('len', [['10', '10'], ['25', '25'], ['50', '50'], ['100', '100'], ['0', '∞']])}
  <div class="lbl">Difficulty${q.fmt !== 'mc' ? ' · multiple choice only' : ''}</div>${seg('diff', [['normal', 'Normal'], ['hard', 'Hard'], ['extreme', 'Extreme']])}
  <div class="lbl">Options</div><div class="list">
    ${T('hideEn', 'Hide English', 'No English in hints and reveals')}
    ${T('hideRo', 'Hide romanization', 'Thai script only')}
    ${T('listen', 'Listening only', 'Hear the word instead of seeing it')}
    ${T('timed', 'Timed questions', 'Multiple choice: an unanswered question counts as a miss')}
    ${q.timed ? `<div class="row"><div class="grow">Seconds per question</div></div>${seg('timeSec', [['3', '3 s'], ['5', '5 s'], ['8', '8 s'], ['12', '12 s']])}` : ''}
    ${T('auto', 'Automatic next question', 'Off: tap to continue after each answer')}
    ${T('hints', 'Visual hints', 'Images, themed backgrounds and context sentences')}</div>
  <div class="lbl">Saved quizzes</div><div class="list">
    ${S.presets.map((p, i) => `<div class="row"><button class="grow" style="text-align:left" data-preset="${i}">${esc(p.name)}<div class="sub">${esc(quizSummary(p.q))}</div></button><button class="icon" data-pdel="${i}" aria-label="Delete">✕</button></div>`).join('')}
    <button class="row" id="qSave"><div class="grow" style="color:var(--acc)">＋ Save this quiz</div></button></div>`;
  $('#digital-filter').onchange = ev => { q.digital = ev.target.value; saveS(); renderQuiz(); };
  const n = quizPool(q).length;
  $('#quizCnt').textContent = n + ' words';
  $('#btnStart').disabled = !n; $('#btnStart').textContent = n ? 'Start' : 'No words match';
}

function subjChips(sel, attr) {
  return ES_SUBJ.map(s => `<button class="chip ichip${sel.includes(s.id) ? ' on' : ''}" ${attr}="${s.id}">${subjIcon(s.id)}${esc(s.label)}</button>`).join('');
}
function renderQuizES(seg, T, nStar, nSel) {
  const q = S.quiz, nDiff = counts().diff.length;
  $('#quizBody').innerHTML = `
  <div class="lbl">Grammar · none = all</div>
  <div class="chips" data-qtypes>${MAIN.map(([k, l, es]) => `<button class="chip${q.types.includes(k) ? ' on' : ''}" data-v="${k}">${l}${ZH ? ' — ' + es : ''}</button>`).join('')}</div>
  ${!ES_SUBJ.length ? '' : `<div class="lbl">Subjects · none = all <button class="txtbtn small" data-qsall>${q.subjAll ? 'Match all' : 'Match any'}</button>${q.subj.length ? ' <button class="txtbtn small" data-qsclear>Clear</button>' : ''}</div>
  <div class="chips wrapchips" data-qsubj>${subjChips(q.subj, 'data-v')}</div>`}
  <div class="lbl">Words</div>${seg('set', [['all', 'All'], ['starred', `★ Starred (${nStar})`], ['selected', `Selected (${nSel})`], ['difficult', `Difficult (${nDiff})`]])}
  <div class="lbl">Recognition mode</div>
  <div class="chips" data-qkind>${(ZH ? [['meaning', '汉字 → English'], ['definition', '汉字 → pinyin'], ['both', 'English + pinyin'], ['context', 'Complete the sentence'], ['reverse', 'English → 汉字'], ['listen', 'Listening'], ['mixed', 'Mixed']] : [['meaning', 'Spanish → English'], ['definition', 'Spanish → definición'], ['both', 'English + sinónimo'], ['context', 'Complete the sentence'], ['reverse', 'English → Spanish'], ['listen', 'Listening'], ['mixed', 'Mixed']]).map(([v, l]) => `<button class="chip${q.kind === v ? ' on' : ''}" data-v="${v}">${l}</button>`).join('')}</div>
  <div class="lbl">Format</div>${seg('fmt', [['mc', 'Multiple<br>choice'], ['flash', 'Flash-<br>cards'], ['type', 'Typing']])}
  <div class="lbl">Questions</div>${seg('len', [['10', '10'], ['25', '25'], ['50', '50'], ['100', '100'], ['250', '250'], ['0', '∞']])}
  <div class="lbl">Difficulty${q.fmt !== 'mc' ? ' · multiple choice only' : ''}</div>${seg('diff', [['normal', 'Normal'], ['hard', 'Hard'], ['extreme', 'Extreme']])}
  <div class="lbl">Options</div><div class="list">
    ${ZH ? '' : T('hideEn', 'Hide English', 'No English in hints and reveals')}
    ${ZH ? '' : T('hideRo', 'Hide definitions', 'No Spanish definitions in reveals')}
    ${T('timed', 'Timed questions', 'Multiple choice: an unanswered question counts as a miss')}
    ${q.timed ? `<div class="row"><div class="grow">Seconds per question</div></div>${seg('timeSec', [['3', '3 s'], ['5', '5 s'], ['8', '8 s'], ['12', '12 s']])}` : ''}
    ${T('auto', 'Automatic next question', 'Off: tap to continue after each answer')}
    ${T('hints', ZH ? 'Category hint' : 'Visual assistance', ZH ? 'Shows the word category under the prompt' : 'Subject icon, subtle background and subject label')}</div>
  ${ZH ? '<p class="note">Characters, pinyin, English and audio switches are on the practice screen, saved for each mode.</p>' : ''}
  <div class="lbl">Saved quizzes</div><div class="list">
    ${S.presets.map((p, i) => `<div class="row"><button class="grow" style="text-align:left" data-preset="${i}">${esc(p.name)}<div class="sub">${esc(quizSummary(p.q))}</div></button><button class="icon" data-pdel="${i}" aria-label="Delete">✕</button></div>`).join('')}
    <button class="row" id="qSave"><div class="grow" style="color:var(--acc)">＋ Save this quiz</div></button></div>`;
  const n = quizPool(q).length;
  $('#quizCnt').textContent = n + ' words';
  $('#btnStart').disabled = !n; $('#btnStart').textContent = n ? 'Start' : 'No words match';
}

/* ---------------- words ---------------- */
let WLIST = [], wT = 0, selMode = false;
function renderWords() {
  if (ES) return renderWordsES();
  $('#wCats').innerHTML = [['all', 'All', 'ทั้งหมด']].concat(MAIN).map(([k, l, th]) => `<button data-v="${k}" class="${S.wCat === k ? 'on' : ''}">${l}<small class="thl">${th}</small></button>`).join('');
  $('#wFilt').innerHTML = [['all', 'All'], ['starred', '★ Starred'], ['known', 'Known'], ['learning', 'Learning'], ['difficult', 'Difficult'], ['ro', S.showRo ? 'Roman ✓' : 'Roman']].map(([k, l]) => `<button class="chip${(k === 'ro' ? S.showRo : S.wFilt === k) ? ' on' : ''}" data-v="${k}">${l}</button>`).join('');
  drawWords();
}
const VIS = [['es', 'Español'], ['en', 'English'], ['d', 'Definición'], ['syn', 'Sinónimos'], ['ant', 'Antónimos'], ['ex', 'Examples'], ['au', 'Audio'], ['img', 'Icons']];
/* ---------- Chinese: tap a word -> more meanings, tense examples, abilities, memory level ---------- */
let ZXOPEN = '', revMode = false;
const ABIL = [['c', 'Characters'], ['p', 'Pronunciation'], ['m', 'Meaning'], ['l', 'Listening']];
const MEMS = [['active', 'Active recall'], ['recog', 'Recognition'], ['fam', 'Familiar'], ['unk', 'Unknown']];
const MEM_SHORT = { active: 'Active', recog: 'Recognize', fam: 'Familiar', unk: 'Unknown' };
const zkGet = k => ZK[k] || {};
function zkSet(k, f, v) { const o = Object.assign({}, ZK[k]); if (v) o[f] = v; else delete o[f]; if (Object.keys(o).length) ZK[k] = o; else delete ZK[k]; saveZK(); }
const assessed = k => !!ZK[k];
/* Mandarin has no conjugation: time is shown with time words and aspect (了 / 正在 / 会). */
const ZV_NOPROG = new Set('知道 认识 喜欢 爱 觉得 认为 相信 希望 想 想要 明白 懂 记得 忘记 怕 害怕 担心 同意 讨厌 羡慕 来 去 到 死 发现 看见 听见 遇到 成功 失败 开始 结束 出现 消失 属于 存在 拥有 具有 了解 理解 感觉 以为 打算 决定 愿意 恨 关心 后悔 满意 习惯 看到 听到 找到 得到 收到 回来 回去 离开 到达 出生'.split(' '));
const ZV_HABIT = new Set('喜欢 爱 觉得 认为 相信 希望 想 想要 怕 害怕 担心 讨厌 羡慕 恨 关心 习惯 感觉 以为 认识 懂 了解'.split(' '));
const ZV_SKIP = new Set('是 叫 姓 像 在 会 能 可以 要 应该 必须 敢 肯 得 该 可 有 没有 给 让 被 把 使 令 当 成为 作为 等于 为 好像 似乎 不能 不要 不会 别 请 需要 值得 叫做 称为 不用 可能 能够 应当 需'.split(' '));
function tenseExamples(e) {
  if (e.pos !== 'verbs' || ZV_SKIP.has(e.sc)) return null;
  const vs = SENSES(e.en).filter(x => /^to \S/.test(x)); const sense = vs.find(x => !PREP.test(x)) || (vs[0] || '').replace(PREP, ''); if (!sense) return null;
  const words = sense.slice(3).replace(/\bsb\b/g, 'someone').replace(/\bsth\b/g, 'something').split(' ');
  const F = (window.ZH_VERB_FORMS || {})[words[0].toLowerCase()]; if (!F) return null;
  const rest = words.slice(1).join(' '), en = (w) => (w + (rest ? ' ' + rest : '')).trim();
  const v = e.sc, vt = e.tc || e.sc, py = e.ro.replace(/\s+/g, '');
  if (ZV_HABIT.has(v)) return [
    ['Past', '我以前' + v + '。', '我以前' + vt + '。', 'Wǒ yǐqián ' + py + '.', 'I used to ' + en(words[0]) + '.'],
    ['Present', '我现在' + v + '。', '我現在' + vt + '。', 'Wǒ xiànzài ' + py + '.', 'Now I ' + en(words[0]) + '.'],
    ['Future', '我以后会' + v + '。', '我以後會' + vt + '。', 'Wǒ yǐhòu huì ' + py + '.', 'Later I will ' + en(words[0]) + '.']];
  return [
    ['Past', '我昨天' + v + '了。', '我昨天' + vt + '了。', 'Wǒ zuótiān ' + py + ' le.', 'Yesterday I ' + en(F[0]) + '.'],
    ZV_NOPROG.has(v) ? ['Present', '我现在' + v + '。', '我現在' + vt + '。', 'Wǒ xiànzài ' + py + '.', 'I ' + en(words[0]) + ' now.']
      : ['Present', '我现在正在' + v + '。', '我現在正在' + vt + '。', 'Wǒ xiànzài zhèngzài ' + py + '.', 'Right now I am ' + en(F[1]) + '.'],
    ['Future', '我明天会' + v + '。', '我明天會' + vt + '。', 'Wǒ míngtiān huì ' + py + '.', 'Tomorrow I will ' + en(words[0]) + '.']];
}
function zxHTML(e) {
  const z = zkGet(e.k), tx = tenseExamples(e), trad = S.script === 'trad';
  const more = e.enMore.length ? e.enMore.map(esc).join(' · ') : 'No other common meanings';
  const ex = tx ? `<details class="wxv"${S.zxOpen ? ' open' : ''}><summary>Past · present · future</summary><div class="wxt"><button class="chip vis${S.zxPy !== 0 ? ' on' : ''}" data-zx="py">${S.zxPy !== 0 ? '◉' : '○'} Pīnyīn</button><button class="chip vis${S.zxEn !== 0 ? ' on' : ''}" data-zx="en">${S.zxEn !== 0 ? '◉' : '○'} English</button></div>` +
    tx.map(([t, sc, tc, py, en]) => `<div class="wxs"><span class="wxl">${t}</span><div><div class="zh">${esc(trad ? tc : sc)}</div>${S.zxPy !== 0 ? `<div class="wxp">${esc(py)}</div>` : ''}${S.zxEn !== 0 ? `<div class="wxe">${esc(en)}</div>` : ''}</div></div>`).join('') +
    '<p class="note">Time words + 了 / 正在 / 会 — Mandarin verbs never change form. Some verbs usually take an object.</p></details>' : '';
  return `<div class="wx" data-k="${esc(e.k)}"><div class="wxm">${more}</div>${ex}` +
    `<div class="wxh">I can…</div><div class="wxa">${ABIL.map(([f, l]) => `<button class="chip ab${z[f] ? ' on' : ''}" data-ab="${f}" aria-pressed="${z[f] ? 'true' : 'false'}">${z[f] ? '✓' : '○'} ${l}</button>`).join('')}</div>` +
    `<div class="wxh">Memory</div><div class="seg wxmem">${MEMS.map(([m, l]) => `<button data-mem="${m}" class="${z.mem === m ? 'on' : ''}">${l}</button>`).join('')}</div></div>`;
}
/* Review: filter by memory level and by each ability independently; unassessed words are kept apart */
function revMatch(e) {
  const R = S.zRev || {}, z = ZK[e.k];
  if ((R.mem || 'all') === 'none') return !z;
  if (!z) return false;
  if (R.mem && R.mem !== 'all' && z.mem !== R.mem) return false;
  for (const [f] of ABIL) { const want = (R.ab || {})[f] || 0; if (want === 1 && !z[f]) return false; if (want === -1 && z[f]) return false; }
  return true;
}
function revChips() {
  const R = S.zRev || {}, m = R.mem || 'all', n = Object.keys(ZK).filter(k => BYK.has(k)).length;
  return '<div class="rrow">' + [['all', 'All assessed · ' + n]].concat(MEMS).concat([['none', 'Unassessed · ' + (V.length - n)]]).map(([k, l]) => `<button class="chip${m === k ? ' on' : ''}" data-rm="${k}">${l}</button>`).join('') + '</div>' +
    (m === 'none' ? '' : '<div class="rrow">' + ABIL.map(([f, l]) => { const w = (R.ab || {})[f] || 0; return `<button class="chip${w ? ' on' : ''}" data-ra="${f}">${w === 1 ? '✓' : w === -1 ? '✗' : '·'} ${l}</button>`; }).join('') + '</div>');
}
function renderWordsZH() {
  $('#wCats').innerHTML = [['all', 'All', '']].concat(MAIN).map(([k, l, z]) => `<button data-v="${k}" class="${S.wCat === k ? 'on' : ''}">${l}${z ? ' <small>' + z + '</small>' : ''}</button>`).join('');
  $('#wSubj').innerHTML = `<button class="chip${S.wSubj.length ? '' : ' on'}" data-ws="">All categories</button>` + subjChips(S.wSubj, 'data-ws');
  $('#wRev').hidden = !revMode;
  $('#wReview').textContent = revMode ? '‹ Words' : 'Review'; $('#wTitle').textContent = revMode ? 'Review' : 'Words';
  $('#wMenuBtn').hidden = revMode;
  if (revMode) $('#wRev').innerHTML = revChips() + '<div class="rrow"><button class="chip" data-wreset>Reset review filters</button></div>';
  $('#wFilt').innerHTML = [['all', 'All'], ['starred', '★ Starred'], ['known', 'Known'], ['learning', 'Learning'], ['difficult', 'Difficult'], ['new', 'New']].map(([k, l]) => `<button class="chip${S.wFilt === k ? ' on' : ''}" data-v="${k}">${l}</button>`).join('');
  $('#wVis').innerHTML = [['ch', S.script === 'trad' ? '漢字' : '汉字'], ['py', 'Pīnyīn'], ['en', 'English'], ['au', 'Audio']].map(([k, l]) => `<button class="chip vis${S.zw[k] ? ' on' : ''}" data-zw="${k}">${S.zw[k] ? '◉' : '○'} ${l}</button>`).join('') +
    `<button class="chip" data-zsc>${S.script === 'trad' ? '繁體 Traditional' : '简体 Simplified'}</button>`;
  $('#wSearch').placeholder = 'Search 汉字, pinyin or English';
  $('#wDeck').textContent = V.length.toLocaleString() + ' words in this deck' + (window.PRIVATE_WORDS_READY ? ' (your private file)' : '') + '. Filters, category and display settings are remembered.';
  drawWords();
}
/* everything that can hide words or information is listed here, with one Reset */
function activeFilters() {
  const out = [];
  if (revMode) return out;
  if (S.wFilt !== 'all') out.push({ starred: '★ Starred', known: 'Known', learning: 'Learning', difficult: 'Difficult', new: 'New' }[S.wFilt] || S.wFilt);
  if (S.wSubj.length) out.push(S.wSubj.map(id => (SUBJ[id] || {}).label || id).join(', '));
  const hid = [['ch', '汉字'], ['py', 'pinyin'], ['en', 'English']].filter(([k]) => !S.zw[k]).map(([, l]) => l);
  if (hid.length) out.push(hid.join(' + ') + ' hidden');
  return out;
}
function resetWordFilters() { S.wFilt = 'all'; S.wSubj = []; S.wSubjAll = 0; S.wCat = 'all'; S.wLater = ''; S.zw = Object.assign({}, DEF.zw); saveS(); $('#wSearch').value = ''; renderWords(); }
let wordPage = 0, wordQuery = '';
function pageWords(list, render) {
  const key = JSON.stringify([$('#wSearch').value, S.wCat, S.wFilt, S.wSubj, S.wSubjAll]);
  if (key !== wordQuery) { wordPage = 0; wordQuery = key; }
  const pageSize = 80;
  const pages = Math.max(1, Math.ceil(list.length / pageSize));
  wordPage = Math.max(0, Math.min(wordPage, pages - 1));
  if (!list.length) return '<p class="note">No words match these filters.</p>';
  const from = wordPage * pageSize;
  const to = Math.min(from + pageSize, list.length);
  const controls = `<div class="row" aria-label="Vocabulary pages"><button class="btn" data-wpage="-1" ${wordPage === 0 ? 'disabled' : ''}>Previous</button><span class="grow" role="status">${from + 1}–${to} of ${list.length.toLocaleString()}</span><button class="btn" data-wpage="1" ${wordPage + 1 >= pages ? 'disabled' : ''}>Next</button></div>`;
  return controls + list.slice(from, to).map(render).join('');
}
function drawWordsZH() {
  const raw = $('#wSearch').value.trim().toLowerCase(), qb = isHan(raw) ? raw : pyBare(raw) || raw;
  let list = V.filter(e => (S.wCat === 'all' || e.pos === S.wCat) && (!raw || e.q.includes(raw) || (!isHan(raw) && e.q.includes(qb))) && (revMode ? revMatch(e) :
    (!S.wSubj.length || S.wSubj.some(id => e.subj.includes(id))) && (S.wFilt === 'all' || (S.wFilt === 'starred' ? STAR.has(e.k) : status(e) === S.wFilt))));
  WLIST = list;
  const act = activeFilters();
  $('#wActive').hidden = !act.length;
  $('#wActive').innerHTML = act.length ? `<span>${esc(act.join(' · '))}</span><button class="txtbtn" data-wreset>Reset</button>` : '';
  const W = S.zw, veil = (on, html) => (on ? html : `<span class="veil">${html}</span>`);
  const row = e => {
    const st = status(e), tag = st === 'known' ? '<span class="wtag k">Known</span>' : st === 'difficult' ? '<span class="wtag d">Difficult</span>' : st === 'learning' ? '<span class="wtag">Learning</span>' : '<span class="wtag"></span>';
    const zk = ZK[e.k], mem = zk && zk.mem ? `<span class="wmem m-${zk.mem}">${MEM_SHORT[zk.mem]}</span>` : '';
    return `<div class="wr${SEL.has(e.k) ? ' picked' : ''}" data-k="${esc(e.k)}"><span class="ck"></span><button class="star${STAR.has(e.k) ? ' on' : ''}" aria-label="Star">${STAR.has(e.k) ? '★' : '☆'}</button><div class="wm"><div class="wt zh">${veil(W.ch, esc(e.th))}</div><div class="wd">${veil(W.py, esc(e.ro))}${mem}</div><div class="we">${veil(W.en, esc(dispEn(e)))}</div></div>${tag}${W.au ? '<button class="say" aria-label="Play">🔊</button>' : ''}</div>` + (ZXOPEN === e.k ? zxHTML(e) : '');
  };
  const wl = $('#wList');
  wl.className = 'wlist es' + (selMode ? ' sel' : '');
  const key = JSON.stringify([raw, S.wCat, S.wFilt, S.wSubj, revMode, S.zRev]);
  if (key !== WKEY) { WKEY = key; WLIM = 120; wl.scrollTop = 0; }
  ZROW = row;
  wl.innerHTML = list.length ? list.slice(0, WLIM).map(row).join('') + (list.length > WLIM ? `<p class="note wmore">${WLIM.toLocaleString()} of ${list.length.toLocaleString()} · scroll for more</p>` : `<p class="note wmore">${list.length.toLocaleString()} word${list.length === 1 ? '' : 's'}</p>`)
    : `<div class="wempty"><p class="note">No words match${act.length || raw || S.wCat !== 'all' ? ' these filters' : ''}.</p>${act.length || raw || S.wCat !== 'all' ? '<button class="go alt" data-wreset>Reset filters</button>' : ''}</div>`;
  updateWordDock();
}
let WKEY = '', WLIM = 120, ZROW = null;
function moreWords() {   /* append the next rows when the list is scrolled near its end */
  const wl = $('#wList'); if (!ZH || !ZROW || WLIM >= WLIST.length) return;
  const from = WLIM; WLIM = Math.min(WLIST.length, WLIM + 200);
  const tail = wl.querySelector('.wmore'); if (tail) tail.remove();
  wl.insertAdjacentHTML('beforeend', WLIST.slice(from, WLIM).map(ZROW).join('') + (WLIST.length > WLIM ? `<p class="note wmore">${WLIM.toLocaleString()} of ${WLIST.length.toLocaleString()} · scroll for more</p>` : `<p class="note wmore">${WLIST.length.toLocaleString()} words</p>`));
}
function renderWordsES() {
  if (ZH) return renderWordsZH();
  $('#wCats').innerHTML = [['all', 'All', '']].concat(MAIN).map(([k, l]) => `<button data-v="${k}" class="${S.wCat === k ? 'on' : ''}">${l}</button>`).join('');
  $('#wSubj').hidden = false; $('#wVis').hidden = false;
  $('#wSubj').innerHTML = `<button class="chip${S.wSubjAll ? ' on' : ''}" data-wsall>${S.wSubjAll ? 'Match all' : 'Match any'}</button>` + subjChips(S.wSubj, 'data-ws');
  $('#wFilt').innerHTML = [['all', 'All'], ['starred', '★ Starred'], ['known', 'Known'], ['learning', 'Learning'], ['difficult', 'Difficult'], ['new', 'New'], ['excluded', 'Excluded']].map(([k, l]) => `<button class="chip${S.wFilt === k ? ' on' : ''}" data-v="${k}">${l}</button>`).join('');
  $('#wVis').innerHTML = VIS.map(([k, l]) => `<button class="chip vis${S.wShow[k] ? ' on' : ''}" data-vis="${k}">${S.wShow[k] ? '◉' : '○'} ${l}</button>`).join('');
  $('#wSearch').placeholder = 'Buscar: español, English o definición';
  drawWords();
}
function drawWordsES() {
  if (ZH) return drawWordsZH();
  const q = deacc($('#wSearch').value.trim());
  const list = V.filter(e => (S.wFilt === 'excluded' ? e.excl : activeES(e)) && (S.wCat === 'all' || e.pos === S.wCat) && subjMatch(e, S.wSubj, S.wSubjAll) &&
    (S.wFilt === 'all' || S.wFilt === 'excluded' || (S.wFilt === 'starred' ? STAR.has(e.k) : status(e) === S.wFilt)) &&
    (!q || e.q.includes(q)));
  WLIST = list;
  const W = S.wShow, veil = (on, html) => (on ? html : `<span class="veil">${html}</span>`);
  const row = e => {
    const st = status(e), tag = e.excl ? `<button class="wtag txtbtn" data-restore="${esc(e.xw)}">Restore</button>` : st === 'known' ? '<span class="wtag k">Known</span>' : st === 'difficult' ? '<span class="wtag d">Difficult</span>' : st === 'learning' ? '<span class="wtag">Learning</span>' : '<span class="wtag"></span>';
    const bits = [];
    bits.push(`<div class="wt es">${veil(W.es, esc(e.th))}</div>`);
    bits.push(`<div class="we">${veil(W.en, esc(dispEn(e)))}</div>`);
    if (e.ro) bits.push(`<div class="wd">${veil(W.d, esc(e.ro))}</div>`);
    if (e.syn.length) bits.push(`<div class="wsyn">${veil(W.syn, '≈ ' + esc(e.syn.join(', ')))}</div>`);
    if (e.ant.length) bits.push(`<div class="want">${veil(W.ant, '≠ ' + esc(e.ant.join(', ')))}</div>`);
    if (e.ex && W.ex) bits.push(`<div class="wex">${esc(e.ex)}${e.exEn ? ' · <i>' + esc(e.exEn) + '</i>' : ''}</div>`);
    const icons = W.img ? `<span class="wico">${e.subj.slice(0, 1).map(subjIcon).join('')}</span>` : '';
    return `<div class="wr${SEL.has(e.k) ? ' picked' : ''}" data-k="${esc(e.k)}"><span class="ck"></span><button class="star${STAR.has(e.k) ? ' on' : ''}" aria-label="Star">${STAR.has(e.k) ? '★' : '☆'}</button>${icons}<div class="wm">${bits.join('')}</div>${tag}${W.au ? '<button class="say" aria-label="Play">🔊</button>' : ''}</div>`;
  };
  const ver = list.filter(e => e.ver), unv = list.filter(e => !e.ver);
  const wl = $('#wList');
  wl.className = 'wlist es' + (selMode ? ' sel' : '');
  wl.innerHTML = pageWords([...ver, ...unv], e => (e.ver ? '' : '<div class="note">Supplement</div>') + row(e));
  updateWordDock();
}
function drawWords() {
  if (ES) return drawWordsES();
  const q = $('#wSearch').value.trim().toLowerCase(), qb = q.normalize('NFD').replace(/[̀-ͯ]/g, '');
  const list = V.filter(e => (S.wCat === 'all' || e.cats.includes(S.wCat)) &&
    (S.wFilt === 'all' || (S.wFilt === 'starred' ? STAR.has(e.k) : status(e) === S.wFilt)) &&
    (!q || e.q.includes(q) || e.q.includes(qb)));
  WLIST = list;
  const row = e => {
    const st = status(e), tag = st === 'known' ? '<span class="wtag k">Known</span>' : st === 'difficult' ? '<span class="wtag d">Difficult</span>' : st === 'learning' ? '<span class="wtag">Learning</span>' : '<span class="wtag"></span>';
    return `<div class="wr${SEL.has(e.k) ? ' picked' : ''}" data-k="${esc(e.k)}"><span class="ck"></span><button class="star${STAR.has(e.k) ? ' on' : ''}" aria-label="Star">${STAR.has(e.k) ? '★' : '☆'}</button><div class="wm"><div class="wt">${esc(e.th)}</div><div class="we">${esc(dispEn(e))}</div><div class="wro">${esc(e.ro)}</div></div>${tag}<button class="say" aria-label="Play">🔊</button></div>`;
  };
  const ver = list.filter(e => e.ver), unv = list.filter(e => !e.ver);
  const wl = $('#wList');
  wl.className = 'wlist' + (S.showRo ? '' : ' nr') + (selMode ? ' sel' : '');
  wl.innerHTML = (ver.length ? `<div>${ver.map(row).join('')}</div>` : '') + (unv.length ? `<div class="sec">Unverified · kept separate · ${unv.length}</div><div>${unv.map(row).join('')}</div>` : '') || '<p class="note">No words here yet.</p>';
  updateWordDock();
}
function updateWordDock() {
  const nSel = [...SEL].filter(k => BYK.has(k)).length;
  $('#wSelect').textContent = selMode ? 'Done' : 'Select';
  $('#wClear').hidden = !selMode || !nSel;
  const go = $('#wGo');
  if (selMode) { go.textContent = nSel ? `Practice selected (${nSel})` : 'Tap words to select'; go.disabled = !nSel; }
  else { const n = WLIST.filter(e => (e.ver || S.unv) && (!ES || activeES(e))).length; go.textContent = `Practice these (${n})`; go.disabled = !n; }
}

/* ---------------- settings ---------------- */
function renderSettings() {
  const T = (k, label, sub) => `<div class="row"><div class="grow">${label}${sub ? `<div class="sub">${sub}</div>` : ''}</div><button class="tog${S[k] ? ' on' : ''}" data-tog="${k}" aria-label="${esc(label)}"></button></div>`;
  const R = (k, label, min, max, step) => `<div class="row"><div class="grow">${label}</div><div class="rng"><input type="range" min="${min}" max="${max}" step="${step}" value="${S[k]}" data-rng="${k}"><output>${S[k]} ms</output></div></div>`;
  const seg = (k, opts) => `<div class="seg" data-k="${k}">${opts.map(([v, l]) => `<button data-v="${v}" class="${String(S[k]) === String(v) ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  const sets = SETS.map(s => { const u = s.rows.filter(r => r.ver === false).length; return `<div class="row"><div class="grow">${esc(s.name)}<div class="sub">${s.rows.length} words${u ? ' · ' + u + ' unverified' : ''}</div></div><button class="tog${s.off ? '' : ' on'}" data-set="${esc(s.name)}" aria-label="Use set"></button><button class="icon" data-del="${esc(s.name)}" aria-label="Remove">✕</button></div>`; }).join('');
  if (ES) return renderSettingsES(T, R, seg);
  $('#setBody').innerHTML = `
  <div class="lbl">Vocabulary</div><div class="list"><a class="row" href="vocabulary-sources.html">Dictionary and example credits</a><button class="row" onclick="window.loadPrivateWords()"><div class="grow">Import private vocabulary (optional)<div class="sub">Stored on this device. Progress stays in place.</div></div></button><p class="note" id="packStatus" role="status">${esc(window.PRIVATE_WORDS_STATUS || '')}</p></div>
  <div class="lbl">Theme</div>${seg('skin', SKINS)}
  <div class="list" style="margin-top:10px">${T('rcolor', 'Random Thai word colour', 'New colour each question, never tied to a word')}${T('fontVar', 'Font variation', 'Random typeface, weight and width. Found: ' + esc(FONTS.join(', ')))}${T('loopless', 'Modern loopless Thai (advanced)', 'Off = traditional looped letters (recommended). On = modern loopless style for advanced reading practice')}</div>
  <div class="lbl">Feedback</div><div class="list">${R('fbOk', 'Correct', 0, 1000, 10)}${R('fbBad', 'Incorrect', 200, 3000, 50)}${T('skip', 'Tap to skip feedback', 'Tap anywhere or press Space')}${T('sound', 'Sound effects')}${T('haptic', 'Haptics', navigator.vibrate ? '' : 'Not supported in iPhone Safari')}${T('hud', 'Show speed meter')}</div>
  <div class="lbl">Pronunciation audio</div>${seg('speak', [['off', 'Off'], ['miss', 'After a miss'], ['all', 'Every answer']])}
  <p class="note">${VOICE ? 'Thai voice: ' + esc(VOICE.name) : 'No Thai voice found. iPhone: Settings › Accessibility › Spoken Content › Voices › Thai.'} <button class="txtbtn" id="bSay" style="font-size:13px">Test 🔊</button></p>
  <div class="lbl">Visual hints show</div><div class="list">${T('aImg', 'Literal images', 'Only where accurate')}${T('aBg', 'Themed backgrounds')}${T('aHint', 'Context sentence or category')}</div>
  <div class="lbl">Vocabulary · ${V.length} words</div><div class="list">${T('starter', `Starter deck (${STARTER_N})`, 'Placeholder until your HPOS files are imported. Your words replace starter words with the same spelling')}${T('unv', 'Include unverified words in quizzes')}${sets}</div>
  <div class="btn2" style="margin-top:8px"><button class="btn" id="bImport">Import vocabulary</button><button class="btn" id="bTemplate">CSV template</button></div>
  <p class="note">CSV, Excel (.xlsx), Markdown or JSON. Columns are detected automatically. Your files stay on this device.</p>
  <button class="btn warn" id="bReset" style="width:100%;margin-top:10px">Reset progress on this device</button>
  <p class="note">v${APP_V} · ${navigator.serviceWorker && navigator.serviceWorker.controller ? 'works offline' : 'offline cache not active yet'}</p>`;
}

function renderSettingsZH(T, R, seg) {
  $('#setBody').innerHTML = `
  <div class="lbl">Vocabulary</div><div class="list"><a class="row" href="vocabulary-sources.html">Dictionary and example credits</a><button class="row" onclick="window.loadPrivateWords()"><div class="grow">Import private vocabulary (optional)<div class="sub">Stored on this device. Progress stays in place.</div></div></button><p class="note" id="packStatus" role="status">${esc(window.PRIVATE_WORDS_STATUS || '')}</p></div>
  <div class="lbl">Characters</div><div class="seg" data-zscript><button data-v="simp" class="${S.script === 'simp' ? 'on' : ''}">简体 Simplified</button><button data-v="trad" class="${S.script === 'trad' ? 'on' : ''}">繁體 Traditional</button></div>
  <p class="note">${V.filter(e => e.tc !== e.sc).length.toLocaleString()} entries have distinct Traditional forms. Example sentences keep their source script.</p>
  <div class="lbl">Theme</div>${seg('skin', SKINS)}
  <div class="list" style="margin-top:10px">${T('rcolor', 'Random word colour', 'New colour each question, never tied to a word')}</div>
  <div class="lbl">Feedback</div><div class="list">${R('fbOk', 'Correct', 0, 1000, 10)}${R('fbBad', 'Incorrect', 200, 3000, 50)}${T('skip', 'Tap to skip feedback', 'Tap anywhere or press Space')}${T('sound', 'Sound effects')}${T('haptic', 'Haptics', navigator.vibrate ? '' : 'Not supported in iPhone Safari')}${T('hud', 'Show speed meter')}</div>
  <div class="lbl">Pronunciation audio after answers</div>${seg('speak', [['off', 'Off'], ['miss', 'After a miss'], ['all', 'Every answer']])}
  <p class="note">${VOICE ? 'Chinese voice: ' + esc(VOICE.name) + ' (' + esc(VOICE.lang) + ')' : 'No Chinese voice found. iPhone: Settings › Accessibility › Spoken Content › Voices › Chinese.'} <button class="txtbtn" id="bSay" style="font-size:13px">Test 🔊</button></p>
  <p class="note">${V.length.toLocaleString()} Chinese entries · ${window.PRIVATE_WORDS_READY ? 'Private vocabulary' : 'CC-CEDICT'}</p>
  <button class="btn warn" id="bReset" style="width:100%;margin-top:10px">Reset Chinese progress on this device</button>
  <p class="note">Progress is stored only in Chinese Arena. v${APP_V} · ${navigator.serviceWorker && navigator.serviceWorker.controller ? 'works offline' : 'offline cache not active yet'}</p>`;
}
function renderSettingsES(T, R, seg) {
  if (ZH) return renderSettingsZH(T, R, seg);
  const conf = V.filter(e => e.ver), sup = V.filter(e => !e.ver), ex = window.ES_EXCLUDED || [];
  $('#setBody').innerHTML = `
  <div class="lbl">Vocabulary</div><div class="list"><a class="row" href="vocabulary-sources.html">Dictionary and example credits</a><button class="row" onclick="window.loadPrivateWords()"><div class="grow">Import private vocabulary (optional)<div class="sub">Stored on this device. Progress stays in place.</div></div></button><p class="note" id="packStatus" role="status">${esc(window.PRIVATE_WORDS_STATUS || '')}</p></div>
  <div class="lbl">Theme</div>${seg('skin', SKINS)}
  <div class="list" style="margin-top:10px">${T('rcolor', 'Random word colour', 'New colour each question, never tied to a word')}</div>
  <div class="lbl">Feedback</div><div class="list">${R('fbOk', 'Correct', 0, 1000, 10)}${R('fbBad', 'Incorrect', 200, 3000, 50)}${T('skip', 'Tap to skip feedback', 'Tap anywhere or press Space')}${T('sound', 'Sound effects')}${T('haptic', 'Haptics', navigator.vibrate ? '' : 'Not supported in iPhone Safari')}${T('hud', 'Show speed meter')}</div>
  <div class="lbl">Pronunciation audio</div>${seg('speak', [['off', 'Off'], ['miss', 'After a miss'], ['all', 'Every answer']])}
  <p class="note">${VOICE ? 'Spanish voice: ' + esc(VOICE.name) + ' (' + esc(VOICE.lang) + ')' : 'No Spanish voice found. iPhone: Settings › Accessibility › Spoken Content › Voices › Spanish.'} <button class="txtbtn" id="bSay" style="font-size:13px">Test 🔊</button></p>
  <div class="lbl">Visual assistance shows</div><div class="list">${T('aImg', 'Subject icons')}${T('aBg', 'Subtle subject backgrounds')}${T('aHint', 'Subject and word-type label')}</div>
  <div class="lbl">Spanish vocabulary · ${V.filter(activeES).length} active</div><div class="list">
    <div class="row"><div class="grow">${ES_LIB}<div class="sub">${conf.length} confirmed entries available for study</div></div></div>
    ${T('unv', `Include supplement (${sup.length})`, 'Claude-authored advanced words for thin subjects. Unverified: kept separate until you review them')}
    ${SETS.map(s => `<div class="row"><div class="grow">${esc(s.name)}<div class="sub">${s.rows.length} imported words</div></div><button class="tog${s.off ? '' : ' on'}" data-set="${esc(s.name)}" aria-label="Use set"></button><button class="icon" data-del="${esc(s.name)}" aria-label="Remove">✕</button></div>`).join('')}</div>
  <div class="lbl">Excluded learning targets · ${ex.length}</div><div class="list">${ex.map(w => { const on = S.restored.includes(w); const has = V.some(e => e.xw === w); return `<div class="row"><div class="grow">${esc(w)}<div class="sub">${on ? 'Restored to practice' : 'Excluded from practice'}${has ? '' : ' · not in current sources'}</div></div><button class="tog${on ? ' on' : ''}" data-restore="${esc(w)}" aria-label="Restore"></button></div>`; }).join('')}</div>
  <div class="btn2" style="margin-top:8px"><button class="btn" id="bImport">Import Spanish vocabulary</button><button class="btn" id="bTemplate">CSV template</button></div>
  <p class="note">CSV, Excel (.xlsx) or JSON with Spanish and English columns (definition optional). Files stay on this device.</p>
  <button class="btn warn" id="bReset" style="width:100%;margin-top:10px">Reset Spanish progress on this device</button>
  <p class="note">Progress is stored only in Spanish Arena. v${APP_V} · ${navigator.serviceWorker && navigator.serviceWorker.controller ? 'works offline' : 'offline cache not active yet'}</p>`;
}

/* ---------------- import: vocabulary ---------------- */
const isThai = s => /[฀-๿]/.test(s);
const TONED = /[àáâǎèéêěìíîǐòóôǒùúûǔ]/i;
const isRoman = s => !isThai(s) && (TONED.test(s) || /^[a-z]+(-[a-z]+)+$/i.test(String(s).trim()));
const isLatin = s => !isThai(s) && /[a-z]/i.test(s);
function colKind(h) {
  const s = String(h || '').toLowerCase().trim(); if (!s) return null;
  if (/(example|sentence|context|usage)/.test(s)) return /(english|translat|meaning|\ben\b)/.test(s) ? 'exEn' : 'ex';
  if (ES && /(definici|definition_es|significado)/.test(s)) return 'ro';
  if (/(roman|translit|pronun|phonetic|rtgs|paiboon|reading|ipa)/.test(s)) return 'ro';
  if (/(english|meaning|definition|gloss|translation|^en$|^eng$)/.test(s)) return 'en';
  if (/(synonym)/.test(s)) return 'g';
  if (/(emoji|image|icon|picture)/.test(s)) return 'img';
  if (/(verif|review|status|confiden|checked|reliab)/.test(s)) return 'ver';
  if (/(familiar|known|recogni|spoken)/.test(s)) return 'fam';
  if (/(freq|rank|common)/.test(s)) return 'freq';
  if (/(difficult|level|cefr)/.test(s)) return 'lvl';
  if (/(source|origin|show|media|entertain|franchise|series)/.test(s)) return 'src';
  if (/(categor|^pos$|part.?of.?speech|^type$|group|^class$|word.?class|topic|theme|tag)/.test(s)) return 'cat';
  if (/(thai|^word$|^th$|ไทย|คำ)/.test(s)) return 'th';
  if (ES && /(spanish|español|espanol|^es$|term|palabra)/.test(s)) return 'th';
  return null;
}
function mapCats(raw) {
  const s = String(raw || '').toLowerCase(); if (!s.trim()) return [];
  const R = [[/verb|กริยา/, 'verbs'], [/noun|thing|object|people|place|animal|food|body|นาม/, 'nouns'], [/adj|descri|quality|คุณศัพท์/, 'adjectives'], [/conj|connect|particle|linking|preposition|discourse/, 'connectives'],
    [/express|phrase|idiom|greeting|saying|slang|polite|question/, 'expressions'], [/abstract|concept|idea/, 'abstract'], [/institution|government|politic|law|legal|official|admin|military|econom|news/, 'institutional'],
    [/emotion|feeling|mood/, 'emotional'], [/investig|crime|detective|police|mystery|forensic/, 'investigation'], [/scien|tech|medic|bio|chem|physic|math|space/, 'science'], [/everyday|daily|basic|home|household|survival|travel|shopping/, 'everyday']];
  const out = new Set(); for (const [re, c] of R) if (re.test(s)) out.add(c);
  if (!out.size) for (const p of s.split(/[;,/|]/)) { const t = p.trim(); if (t) out.add(t.slice(0, 32)); }
  return [...out];
}
function mapFreq(v) {
  const s = String(v || '').trim().toLowerCase(); if (!s) return 3;
  const n = parseFloat(s);
  if (!isNaN(n)) { if (n <= 5) return clamp(Math.round(n), 1, 5); if (n <= 10) return clamp(Math.round(n / 2), 1, 5); return n <= 500 ? 5 : n <= 1500 ? 4 : n <= 3000 ? 3 : n <= 6000 ? 2 : 1; }
  if (/very (high|common)|top|core/.test(s)) return 5; if (/high|common|frequent/.test(s)) return 4; if (/med|mid|moderate/.test(s)) return 3; if (/rare|very low/.test(s)) return 1; if (/low|uncommon/.test(s)) return 2;
  return 3;
}
function mapFam(v) { const s = String(v || '').trim().toLowerCase(); if (!s) return null; if (/^(y|yes|true|1|✓|✔|x)$|known|familiar|spoken|heard|recogn/.test(s) && !/unknown|unfamiliar/.test(s)) return 'known'; return 'new'; }
function mapVer(v) { const s = String(v || '').trim().toLowerCase(); if (!s) return true; return !/unverif|pending|todo|draft|need|check|doubt|\?|^no$|^false$|^0$|^x$|low|unsure|flag|reject|unconfirmed|guess/.test(s); }
function mapLvl(v) { const s = String(v || '').trim().toLowerCase(); if (!s) return 0; const n = parseInt(s, 10); if (n >= 1 && n <= 3) return n; if (/a1|a2|begin|basic|easy/.test(s)) return 1; if (/b1|b2|inter|medium/.test(s)) return 2; if (/c1|c2|adv|hard|expert/.test(s)) return 3; return 0; }
const isEmoji = s => { const t = String(s || '').trim(); return t && t.length <= 12 && !/[a-z0-9฀-๿]/i.test(t); };

function mapTable(rows, fname, hint) {
  rows = rows.map(r => r.map(c => String(c == null ? '' : c).trim())).filter(r => r.some(Boolean));
  if (!rows.length) return [];
  let hdr = -1, cols = {};
  for (let i = 0; i < Math.min(5, rows.length); i++) {
    const kinds = {}; rows[i].forEach((h, j) => { const k = colKind(h); if (k && kinds[k] == null && !isThai(h.replace(/ไทย|คำ(ศัพท์)?/g, ''))) kinds[k] = j; });
    if (Object.keys(kinds).length >= 2 && (kinds.th != null || kinds.en != null || kinds.ro != null)) { hdr = i; cols = kinds; break; }
  }
  const data = rows.slice(hdr + 1);
  const width = Math.max(...data.map(r => r.length));
  const share = (j, fn) => { let a = 0, b = 0; for (const r of data) { if (r[j]) { b++; if (fn(r[j])) a++; } } return b ? a / b : 0; };
  const used = new Set(Object.values(cols));
  if (cols.th == null) { let best = -1, bs = 0.4; for (let j = 0; j < width; j++) { if (used.has(j)) continue; const s = share(j, isThai); if (s > bs) { bs = s; best = j; } } if (best >= 0) { cols.th = best; used.add(best); } }
  if (cols.th == null) return [];
  if (cols.ro == null) { let best = -1, bs = 0.3; for (let j = 0; j < width; j++) { if (used.has(j)) continue; const s = share(j, isRoman); if (s > bs) { bs = s; best = j; } } if (best >= 0) { cols.ro = best; used.add(best); } }
  if (cols.en == null || cols.ro == null) {
    const lat = []; for (let j = 0; j < width; j++) if (!used.has(j) && share(j, isLatin) > 0.5) lat.push(j);
    if (cols.ro == null && cols.en == null && lat.length >= 2) { cols.ro = lat[0]; cols.en = lat[1]; }
    else if (cols.en == null && lat.length) cols.en = lat[0];
  }
  const knownFile = /known|familiar/i.test(fname);
  const out = [];
  for (const r of data) {
    const g = k => (cols[k] != null ? r[cols[k]] || '' : '');
    const th = g('th'); if (!th || !(ZH ? isHan(th) : ES ? isLatin(th) : isThai(th))) continue;
    const en = g('en'), ro = g('ro');
    const cats = mapCats(g('cat') || hint);
    const src = g('src') ? g('src').split(/[;,/|]/).map(s => s.trim()).filter(Boolean) : [];
    let ver = mapVer(g('ver'));
    if (!en && !ro) ver = false;
    if (/\?\s*$|todo|tbd/i.test(en)) ver = false;
    out.push({ th, ro, en, cats, src, freq: mapFreq(g('freq')), fam: mapFam(g('fam')) || (knownFile ? 'known' : 'new'), ver, lvl: mapLvl(g('lvl')), ex: g('ex'), exEn: g('exEn'), img: isEmoji(g('img')) ? g('img') : '', g: g('g') });
  }
  return out;
}
function parseCSV(text) {
  const first = text.split(/\r?\n/, 1)[0] || '';
  const d = [',', '\t', ';', '|'].map(c => [c, first.split(c).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += ch; }
    else if (ch === '"' && f === '') q = true;
    else if (ch === d) { row.push(f); f = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
    else f += ch;
  }
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  return rows;
}
function lineCells(l) {
  l = l.replace(/^([-*+•]|\d+[.)])\s+/, '').replace(/[*_`]/g, '');
  const cells = [];
  l = l.replace(/\(([^)]*)\)/g, (m, inner) => { if (!isThai(inner) && isLatin(inner)) { cells.push(inner.trim()); return ' — '; } return m; });
  const parts = l.split(/\s+[—–-]\s+|\t|\s+\|\s+|\s*[:=]\s+|\s{2,}/).map(s => s.replace(/^[—–-]+\s*|\s*[—–-]+$/g, '').trim()).filter(Boolean);
  const th = parts.filter(isThai), lat = parts.filter(p => !isThai(p));
  return th.slice(0, 1).concat(cells, lat);
}
function fromMarkdown(text, fname) {
  const out = []; let heading = '', tbl = null;
  const flush = () => { if (tbl && tbl.length) out.push(...mapTable(tbl, fname, heading)); tbl = null; };
  for (const raw of text.split(/\r?\n/)) {
    const l = raw.trim();
    const h = l.match(/^#{1,6}\s+(.*)/);
    if (h) { flush(); heading = h[1].replace(/[*_`#]/g, '').trim(); continue; }
    if (l.startsWith('|')) {
      const cells = l.replace(/^\||\|$/g, '').split('|').map(c => c.replace(/[*_`]/g, '').trim());
      if (cells.every(c => /^:?-{2,}:?$/.test(c))) continue;
      (tbl = tbl || []).push(cells); continue;
    }
    flush();
    if (isThai(l)) { const c = lineCells(l); if (c.length >= 2) out.push(...mapTable([c], fname, heading)); }
  }
  flush();
  return out;
}
function fromJson(d, fname) {
  if (d && d.app === 'thai-perception-arena') throw new Error('That is a progress backup. Use Import backup in Progress');
  const arr = Array.isArray(d) ? d : (d && (d.words || d.vocab || d.vocabulary || d.entries || d.rows)) || [];
  if (!arr.length) return [];
  if (Array.isArray(arr[0])) return mapTable(arr, fname, '');
  const keys = [...new Set(arr.flatMap(o => Object.keys(o || {})))];
  return mapTable([keys, ...arr.map(o => keys.map(k => (Array.isArray(o[k]) ? o[k].join('; ') : o[k] == null ? '' : o[k])))], fname, '');
}
async function readXlsx(buf) {
  const u8 = new Uint8Array(buf), dv = new DataView(buf), td = new TextDecoder();
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('Not a valid .xlsx file');
  const n = dv.getUint16(eocd + 10, true); let p = dv.getUint32(eocd + 16, true); const files = {};
  for (let k = 0; k < n; k++) {
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    files[td.decode(u8.subarray(p + 46, p + 46 + nl))] = { method, csize, off };
    p += 46 + nl + xl + cl;
  }
  const get = async name => {
    const f = files[name]; if (!f) return null;
    const start = f.off + 30 + dv.getUint16(f.off + 26, true) + dv.getUint16(f.off + 28, true);
    const data = u8.subarray(start, start + f.csize);
    if (f.method === 0) return td.decode(data);
    if (typeof DecompressionStream === 'undefined') throw new Error('This browser cannot open .xlsx. Save it as CSV instead');
    return td.decode(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
  };
  const xml = s => new DOMParser().parseFromString(s, 'application/xml');
  const strings = [];
  const ss = await get('xl/sharedStrings.xml');
  if (ss) for (const si of xml(ss).getElementsByTagName('si')) { let t = ''; for (const tn of si.getElementsByTagName('t')) if (tn.parentNode.nodeName !== 'rPh') t += tn.textContent; strings.push(t); }
  const names = {}; const wb = await get('xl/workbook.xml'), rels = await get('xl/_rels/workbook.xml.rels');
  if (wb && rels) {
    const rmap = {}; for (const r of xml(rels).getElementsByTagName('Relationship')) rmap[r.getAttribute('Id')] = 'xl/' + r.getAttribute('Target').replace(/^\/?xl\//, '');
    for (const s of xml(wb).getElementsByTagName('sheet')) { const id = s.getAttribute('r:id') || s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id'); if (rmap[id]) names[rmap[id]] = s.getAttribute('name'); }
  }
  const sheets = Object.keys(files).filter(f => /^xl\/worksheets\/sheet\d+\.xml$/.test(f)).sort((a, b) => parseInt(a.match(/\d+/)[0], 10) - parseInt(b.match(/\d+/)[0], 10));
  const colIdx = ref => { let c = 0; for (const ch of ref.replace(/\d+/g, '')) c = c * 26 + ch.charCodeAt(0) - 64; return c - 1; };
  const tables = [];
  for (const sh of sheets) {
    const doc = xml(await get(sh)), rows = [];
    for (const row of doc.getElementsByTagName('row')) {
      const r = [];
      for (const c of row.getElementsByTagName('c')) {
        const t = c.getAttribute('t'), v = c.getElementsByTagName('v')[0];
        let val = '';
        if (t === 's') val = strings[+(v && v.textContent)] || '';
        else if (t === 'inlineStr') { for (const tn of c.getElementsByTagName('t')) val += tn.textContent; }
        else val = v ? v.textContent : '';
        r[colIdx(c.getAttribute('r') || 'A')] = val;
      }
      rows.push(Array.from(r, x => x || ''));
    }
    tables.push({ rows, hint: /^sheet\d*$/i.test(names[sh] || '') ? '' : names[sh] || '' });
  }
  return tables;
}
function parseInterfaceCollection(data) {
  const images = new Map((data.screenshots || [])
    .filter(s => s.redacted === true && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(s.data || '') && s.data.length <= 1000000)
    .map(s => [s.id, s.data]));
  return (data.words || []).flatMap(word => {
    const { thai, romanization, english } = word;
    const locations = (word.locations || []).filter(loc =>
      loc.verification_status === 'observed on device' && loc.application && loc.screen);
    if (!isThai(thai || '') || !romanization || !english || !locations.length) return [];
    const questions = (data.questions || []).flatMap(q => {
      const image = images.get(q.screenshot_id);
      const options = [...new Set(q.options || [])];
      if (q.answer_thai !== thai || !image || !q.prompt ||
        options.length < 2 || options.length > 4 || !options.includes(thai) ||
        !options.every(x => typeof x === 'string' && isThai(x))) return [];
      return [{ prompt: String(q.prompt), options, image }];
    });
    return [{
      th: thai, ro: romanization, en: english, ver: true,
      src: [INTERFACE_COLLECTION], cats: word.kind === 'expression' ? ['expressions'] : ['everyday'],
      fam: word.familiarity === 'known' ? 'known' : 'new', freq: clamp(+word.observed_appearances || 1, 1, 5),
      digital: { locations, questions, appearances: +word.observed_appearances || 0 }
    }];
  });
}
async function parseVocabFile(file) {
  const name = file.name, ext = (name.split('.').pop() || '').toLowerCase();
  if (ext === 'xlsx') { const out = []; for (const t of await readXlsx(await file.arrayBuffer())) out.push(...mapTable(t.rows, name, t.hint)); return out; }
  const text = (await file.text()).replace(/^﻿/, '');
  if (ext === 'json') {
    const data = JSON.parse(text);
    if (data?.schema === 'hpos-personal-interface-v1' && data.collection === INTERFACE_COLLECTION) {
      return { collection: INTERFACE_COLLECTION, rows: parseInterfaceCollection(data) };
    }
    return fromJson(data, name);
  }
  if (ext === 'md' || ext === 'markdown') return fromMarkdown(text, name);
  return mapTable(parseCSV(text), name, '');
}
async function importVocab(files) {
  let total = 0, unv = 0; const msgs = [];
  for (const file of files) {
    try {
      const parsed = await parseVocabFile(file);
      const rows = Array.isArray(parsed) ? parsed : parsed.rows;
      if (!rows.length) {
        msgs.push(parsed.collection ? 'No observed vocabulary to import yet' : file.name + (ES ? ': no Spanish rows found' : ': no Thai rows found'));
        continue;
      }
      const name = parsed.collection || file.name;
      const set = { name, at: Date.now(), rows };
      const i = SETS.findIndex(s => s.name === name); if (i >= 0) SETS[i] = set; else SETS.push(set);
      total += rows.length; unv += rows.filter(r => r.ver === false).length;
    } catch (e) { msgs.push(file.name + ': ' + e.message); }
  }
  store.set('sets', SETS); rebuildVocab();
  toast((total ? `Imported ${total} words${unv ? ` (${unv} unverified, kept separate)` : ''}. ` : '') + msgs.join(' · '), 5000);
  if (CUR === 'settings') renderSettings();
}

/* ---------------- backup / export ---------------- */
async function saveFile(name, text, type) {
  const blob = new Blob([text], { type });
  try {
    const f = new File([blob], name, { type });
    if (navigator.canShare && navigator.canShare({ files: [f] }) && matchMedia('(pointer:coarse)').matches) { await navigator.share({ files: [f], title: name }); return; }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}
const csvCell = v => { const s = String(v == null ? '' : v); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
const toCSV = rows => '﻿' + rows.map(r => r.map(csvCell).join(',')).join('\r\n');
const iso = t => (t ? new Date(t).toISOString() : '');
function exportBackup() { saveStats(true); saveFile(`${ZH ? 'chinese' : ES ? 'spanish' : 'thai'}-arena-backup-${stamp()}.json`, JSON.stringify({ app: 'thai-perception-arena', lang: LANG, v: 2, at: Date.now(), settings: S, stats: ST, hist: HIST, sets: SETS, stars: [...STAR], sel: [...SEL] }), 'application/json'); }
function exportWordCSV() {
  const rows = [['thai', 'romanization', 'english', 'set', 'starred', 'status', 'attempts', 'correct', 'accuracy_pct', 'level', 'mastered', 'streak', 'typical_correct_ms', 'lapses', 'fast_guesses', 'assisted_attempts', 'assisted_correct', 'unassisted_attempts', 'unassisted_correct', 'delayed_attempts', 'delayed_correct', 'last_seen', 'next_due']];
  for (const e of V) { const s = ST[e.k]; if (!s || !s.n) continue; rows.push([e.th, e.ro, e.en, e.set, STAR.has(e.k) ? 1 : 0, status(e), s.n, s.c, pct(s.c, s.n), s.lv, s.lv >= MASTER_LV ? 1 : 0, s.s, s.rt, s.lp, s.g, s.an, s.ac, s.un, s.uc, s.dn, s.dc, iso(s.last), iso(s.due)]); }
  saveFile(`${ES ? 'spanish' : 'thai'}-arena-words-${stamp()}.csv`, toCSV(rows), 'text/csv');
}
function exportSessionCSV() {
  const rows = [['date', 'practice', 'format', 'difficulty', 'answered', 'correct', 'accuracy_pct', 'correct_per_min', 'median_correct_ms', 'best_streak', 'fast_misses', 'assisted_n', 'assisted_correct', 'unassisted_n', 'unassisted_correct', 'tap_to_feedback_median_ms', 'render_median_ms']];
  for (const h of HIST) rows.push([iso(h.at), h.mode, h.fmt || 'mc', h.diff, h.n, h.ok, h.acc, h.cpm, h.med, h.best, h.guess, h.asN, h.asC, h.unN, h.unC, h.inp, h.rnd]);
  saveFile(`${ES ? 'spanish' : 'thai'}-arena-sessions-${stamp()}.csv`, toCSV(rows), 'text/csv');
}
function csvTemplate() {
  if (ES) return saveFile('spanish-arena-vocab-template.csv', toCSV([['spanish', 'english', 'definition', 'category', 'example', 'example_english'], ['la bisagra', 'hinge', 'Pieza que permite girar una puerta.', 'nouns', 'La bisagra hace ruido al abrir.', 'The hinge squeaks when opening.']]), 'text/csv');
  saveFile('thai-arena-vocab-template.csv', toCSV([
    ['thai', 'romanization', 'english', 'category', 'source', 'frequency', 'familiarity', 'verified', 'emoji', 'example', 'example_english'],
    ['ข้าว', 'kâao', 'rice; meal', 'nouns; everyday', 'Everyday life', '5', 'known', 'yes', '🍚', 'กินข้าวหรือยัง', 'Have you eaten yet?']]), 'text/csv');
}
function mergeBackup(d) {
  if (!d || d.app !== 'thai-perception-arena') throw new Error('This is not a Language Arena backup file');
  if ((d.lang || 'th') !== LANG) throw new Error('That backup belongs to another language. Switch language to import it');
  let words = 0;
  for (const [k, s] of Object.entries(d.stats || {})) { const cur = ST[k]; if (!cur || (s.last || 0) > (cur.last || 0)) { ST[k] = s; words++; } }
  const seen = new Set(HIST.map(h => h.at)); for (const h of d.hist || []) if (!seen.has(h.at)) HIST.push(h);
  HIST.sort((a, b) => b.at - a.at); if (HIST.length > 300) HIST.length = 300;
  for (const s of d.sets || []) { const i = SETS.findIndex(x => x.name === s.name); if (i < 0) SETS.push(s); else if ((s.at || 0) > (SETS[i].at || 0)) SETS[i] = s; }
  for (const k of d.stars || []) STAR.add(k);
  if (d.settings && confirm('Also copy settings and saved quizzes from the backup?')) { S = loadSettings(d.settings); saveS(); applySkin(); }
  store.set('sets', SETS); saveStars(); saveStats(true); rebuildVocab();
  toast(`Backup merged: ${words} word records updated`, 4000);
}

/* ---------------- events ---------------- */
function bind() {
  el.word = $('#word'); el.mTag = $('#mTag'); el.aImg = $('#aImg'); el.hint = $('#hint'); el.reveal = $('#reveal'); el.stage = $('#stage'); el.cont = $('#cont'); el.listen = $('#listen'); el.tfill = $('#tfill');
  el.answers = $('#answers'); el.flash = $('#flash'); el.typer = $('#typer'); el.fShow = $('#fShow'); el.fGrade = $('#fGrade'); el.fAgain = $('#fAgain'); el.fGot = $('#fGot'); el.tIn = $('#tIn');
  el.btns = $$('#answers .ans'); el.a1 = el.btns.map(b => $('.a1', b)); el.a2 = el.btns.map(b => $('.a2', b));
  el.hProg = $('#hProg'); el.hScore = $('#hScore'); el.hAcc = $('#hAcc'); el.hStreak = $('#hStreak'); el.hPerf = $('#hPerf');

  document.addEventListener('click', ev => {
    const go = ev.target.closest('[data-go]'); if (go) { if (CUR === 'play') finish(); show(go.dataset.go); return; }
    const lg = ev.target.closest('[data-langsw] [data-v]'); if (lg) { if (lg.dataset.v !== LANG && (lg.dataset.v === 'es' || lg.dataset.v === 'zh')) setLang(lg.dataset.v); return; }
    const sg = ev.target.closest('[data-subjgo]');
    if (sg) { S.quiz.subj = [sg.dataset.subjgo]; S.quiz.subjAll = 0; S.quiz.types = []; S.quiz.set = 'all'; saveS(); show('quiz'); return; }
    const qs = ev.target.closest('[data-qsubj] [data-v]');
    if (qs) { const a = S.quiz.subj, v = qs.dataset.v, i = a.indexOf(v); if (i >= 0) a.splice(i, 1); else a.push(v); saveS(); renderQuiz(); return; }
    if (ev.target.closest('[data-qsall]')) { S.quiz.subjAll = S.quiz.subjAll ? 0 : 1; saveS(); renderQuiz(); return; }
    if (ev.target.closest('[data-qsclear]')) { S.quiz.subj = []; saveS(); renderQuiz(); return; }
    const zv = ev.target.closest('[data-zv]');
    if (zv && ZH) { const k = (SES && SES.cfg && SES.cfg.kind) || 'meaning', cur = zvis(); S.zv[k] = Object.assign({}, cur, { [zv.dataset.zv]: cur[zv.dataset.zv] ? 0 : 1 }); saveS(); if (CUR === 'play' && Q && state === 'q') refreshZH(); else $('#zVis').innerHTML = zvisBar(); return; }
    const zsc = ev.target.closest('[data-zsc]') || ev.target.closest('[data-zscript] [data-v]');
    if (zsc && ZH) { const nv = zsc.dataset.v || (S.script === 'trad' ? 'simp' : 'trad'); if (nv !== S.script) { S.script = nv; saveS(); for (const e of V) e.th = S.script === 'trad' ? e.tc : e.sc; if (CUR === 'play' && Q && state === 'q') refreshZH(); else if (CUR === 'play') $('#zVis').innerHTML = zvisBar(); else if (CUR === 'settings') renderSettings(); else if (CUR === 'words') renderWords(); } return; }
    const zw = ev.target.closest('[data-zw]');
    if (zw && ZH) { const k = zw.dataset.zw; S.zw[k] = S.zw[k] ? 0 : 1; saveS(); renderWords(); return; }
    const qkd = ev.target.closest('[data-qkind] [data-v]');
    if (qkd) { S.quiz.kind = qkd.dataset.v; saveS(); renderQuiz(); return; }
    const sk = ev.target.closest('.seg[data-k] button');
    if (sk) { const k = sk.parentNode.dataset.k; S[k] = sk.dataset.v; saveS(); if (k === 'skin') applySkin(); renderSettings(); return; }
    const sq = ev.target.closest('.seg[data-q] button');
    if (sq) { const k = sq.parentNode.dataset.q, v = sq.dataset.v; S.quiz[k] = k === 'len' || k === 'timeSec' ? +v : v; saveS(); renderQuiz(); return; }
    const qt = ev.target.closest('[data-qt]');
    if (qt) { const k = qt.dataset.qt; S.quiz[k] = S.quiz[k] ? 0 : 1; saveS(); renderQuiz(); return; }
    const ty = ev.target.closest('[data-qtypes] [data-v]');
    if (ty) { const v = ty.dataset.v, a = S.quiz.types, i = a.indexOf(v); if (i >= 0) a.splice(i, 1); else a.push(v); saveS(); renderQuiz(); return; }
    const pr = ev.target.closest('[data-preset]');
    if (pr) { const p = S.presets[+pr.dataset.preset]; if (p) { S.quiz = Object.assign({}, DEFQ, JSON.parse(JSON.stringify(p.q))); saveS(); startSession(); } return; }
    const pd = ev.target.closest('[data-pdel]');
    if (pd) { S.presets.splice(+pd.dataset.pdel, 1); saveS(); renderQuiz(); return; }
    if (ev.target.closest('#qSave')) {
      const name = prompt('Name this quiz', quizSummary(S.quiz).split(' · ').slice(0, 3).join(' · '));
      if (name) { S.presets.push({ name: name.slice(0, 60), q: JSON.parse(JSON.stringify(S.quiz)) }); saveS(); renderQuiz(); toast('Quiz saved'); }
      return;
    }
    const qk = ev.target.closest('[data-qk]');
    if (qk) { const o = counts(); const keys = qk.dataset.qk === 'due' ? o.due : qk.dataset.qk === 'diff' ? o.diff : [...STAR].filter(k => BYK.has(k)); if (keys.length) startSession({ keys, len: cap(keys, S.quiz.len) }); return; }
    const rv = ev.target.closest('[data-rv]');
    if (rv) { const keys = REV[rv.dataset.rv] || []; if (keys.length) startSession({ keys, len: cap(keys, S.quiz.len) }); return; }
    const id = ev.target.closest('button') && ev.target.closest('button').id;
    if (id === 'bBackup') exportBackup();
    else if (id === 'bRestore') $('#fileBackup').click();
    else if (id === 'bCsv') exportWordCSV();
    else if (id === 'bCsvS') exportSessionCSV();
  });

  // Answers fire on pointerdown: no click delay on touch screens.
  $('#play').addEventListener('pointerdown', ev => {
    if (ev.button > 0 || ev.target.closest('.hud')) return;
    if (ev.target.closest('#listen')) { if (Q) say(Q.e.th); return; }
    if (state === 'q') {
      if (SES.fmt === 'mc') { const b = ev.target.closest('#answers .ans'); if (b) { ev.preventDefault(); answer(+b.dataset.i, ev); } }
      else if (SES.fmt === 'flash' && !ev.target.closest('.fgrade')) { ev.preventDefault(); flip(ev); }
      return;
    }
    if (state === 'flip') { const g = ev.target.closest('#fAgain,#fGot'); if (g) { ev.preventDefault(); grade(g.id === 'fGot', ev); } return; }
    if (state === 'fb' && (!SES.auto || S.skip) && performance.now() - ansAt > 120 && !ev.target.closest('#typer input')) { ev.preventDefault(); advance(); }
  });
  $('#typer').addEventListener('submit', ev => { ev.preventDefault(); if (state === 'q') submitTyped(ev); else if (state === 'fb') advance(); });
  $('#btnQuit').addEventListener('click', () => finish());
  $('#btnStart').addEventListener('click', () => startSession());
  $('#btnAgain').addEventListener('click', () => startSession(LAST_START));

  document.addEventListener('keydown', ev => {
    const k = ev.key.toLowerCase();
    if (CUR === 'play') {
      if (SES && SES.fmt === 'type') { if (k === 'escape') finish(); return; } // form submit handles Enter
      if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
      if (k === 'escape') { finish(); return; }
      if (ev.repeat) { ev.preventDefault(); return; }
      if (state === 'fb') { if (['1', '2', '3', '4', 'a', 'b', 'c', 'd', ' ', 'enter', 'arrowright', 'arrowleft'].includes(k) && (!SES.auto || S.skip)) { ev.preventDefault(); advance(); } return; }
      if (SES.fmt === 'mc') { const map = { 1: 0, 2: 1, 3: 2, 4: 3, a: 0, b: 1, c: 2, d: 3 }; if (k in map) { ev.preventDefault(); answer(map[k], ev); } return; }
      if (SES.fmt === 'flash') {
        if (state === 'q' && (k === ' ' || k === 'enter')) { ev.preventDefault(); flip(ev); }
        else if (state === 'flip' && (k === '1' || k === 'arrowleft')) { ev.preventDefault(); grade(false, ev); }
        else if (state === 'flip' && (k === '2' || k === 'arrowright' || k === ' ' || k === 'enter')) { ev.preventDefault(); grade(true, ev); }
      }
      return;
    }
    if (ev.target.matches && ev.target.matches('input')) { if (k === 'escape') ev.target.blur(); return; }
    if (k === 'enter' && (CUR === 'home' || CUR === 'quiz')) { ev.preventDefault(); startSession(); }
    else if (k === 'enter' && CUR === 'done') { ev.preventDefault(); startSession(LAST_START); }
    else if (k === 'escape' && CUR !== 'home') show('home');
  });

  // words
  $('#wSearch').addEventListener('input', () => { clearTimeout(wT); wT = setTimeout(drawWords, 90); });
  $('#wCats').addEventListener('click', ev => { const b = ev.target.closest('[data-v]'); if (!b) return; S.wCat = b.dataset.v; saveS(); renderWords(); });
  $('#wFilt').addEventListener('click', ev => { const b = ev.target.closest('[data-v]'); if (!b) return; if (b.dataset.v === 'ro') S.showRo = S.showRo ? 0 : 1; else S.wFilt = b.dataset.v; saveS(); renderWords(); });
  $('#wSelect').addEventListener('click', () => { selMode = !selMode; drawWords(); });
  if (ZH) {
    $('#wReview').hidden = false;
    $('#wReview').addEventListener('click', () => { revMode = !revMode; ZXOPEN = ''; renderWords(); });
    $('#wRev').addEventListener('click', ev => {
      const R = S.zRev = Object.assign({ mem: 'all', ab: {} }, S.zRev); R.ab = Object.assign({}, R.ab);
      const m = ev.target.closest('[data-rm]'), a = ev.target.closest('[data-ra]');
      if (m) R.mem = m.dataset.rm; else if (a) { const f = a.dataset.ra, w = R.ab[f] || 0; R.ab[f] = w === 0 ? 1 : w === 1 ? -1 : 0; } else return;
      saveS(); renderWords();
    });
    $('#wMenuBtn').addEventListener('click', () => { renderWords(); $('#wMenu').hidden = false; });
    $('#wMenu').addEventListener('click', ev => { if (ev.target.closest('[data-menuclose]') || ev.target.id === 'wMenu') $('#wMenu').hidden = true; });
    $('#wReset').addEventListener('click', () => { resetWordFilters(); $('#wMenu').hidden = true; });
    document.addEventListener('click', ev => { if (ev.target.closest('[data-wreset]')) { if (revMode) { S.zRev = { mem: 'all', ab: {} }; saveS(); renderWords(); } else resetWordFilters(); } });
    $('#wList').addEventListener('scroll', () => { const wl = $('#wList'); if (wl.scrollTop + wl.clientHeight > wl.scrollHeight - 900) moreWords(); }, { passive: true });
    if (S.wLater) { S.wLater = ''; saveS(); }
    $('#wSearch').value = '';
  }
  $('#wSubj').addEventListener('click', ev => {
    if (ZH) { const b = ev.target.closest('[data-ws]'); if (!b) return; const v = b.dataset.ws; S.wSubj = !v || S.wSubj.length === 1 && S.wSubj[0] === v ? [] : [v]; S.wSubjAll = 0; saveS(); renderWords(); return; }
    if (ev.target.closest('[data-wsall]')) { S.wSubjAll = S.wSubjAll ? 0 : 1; saveS(); renderWords(); return; }
    const b = ev.target.closest('[data-ws]'); if (!b) return; const a = S.wSubj, v = b.dataset.ws, i = a.indexOf(v); if (i >= 0) a.splice(i, 1); else a.push(v); saveS(); renderWords();
  });
  $('#wVis').addEventListener('click', ev => { const b = ev.target.closest('[data-vis]'); if (!b) return; const k = b.dataset.vis; S.wShow[k] = S.wShow[k] ? 0 : 1; saveS(); renderWords(); });
  $('#wClear').addEventListener('click', () => { SEL.clear(); saveSel(); drawWords(); });
  $('#wList').addEventListener('click', ev => {
    const page = ev.target.closest('[data-wpage]');
    if (page) { wordPage += Number(page.dataset.wpage); drawWords(); return; }
    const zx = ZH && ev.target.closest('.wx');
    if (zx) {
      const k = zx.dataset.k, b = ev.target.closest('button'); if (!b) { if (ev.target.closest('summary')) setTimeout(() => { S.zxOpen = zx.querySelector('details').open ? 1 : 0; saveS(); }, 0); return; }
      if (b.dataset.ab) { const f = b.dataset.ab; zkSet(k, f, zkGet(k)[f] ? 0 : 1); }
      else if (b.dataset.mem) { zkSet(k, 'mem', zkGet(k).mem === b.dataset.mem ? 0 : b.dataset.mem); }
      else if (b.dataset.zx) { const f = b.dataset.zx === 'py' ? 'zxPy' : 'zxEn'; S[f] = S[f] === 0 ? 1 : 0; S.zxOpen = 1; saveS(); }
      const y = $('#wList').scrollTop; drawWords(); $('#wList').scrollTop = y; return;
    }
    const r = ev.target.closest('.wr'); if (!r) return;
    const k = r.dataset.k, e = BYK.get(k);
    if (ev.target.closest('.say')) { if (e) say(e.th); return; }
    if (ev.target.closest('.star')) { const b = ev.target.closest('.star'); if (STAR.has(k)) STAR.delete(k); else STAR.add(k); saveStars(); b.classList.toggle('on', STAR.has(k)); b.textContent = STAR.has(k) ? '★' : '☆'; return; }
    if (ES && ev.target.closest('[data-restore]')) { const w = ev.target.closest('[data-restore]').dataset.restore; if (!S.restored.includes(w)) S.restored.push(w); saveS(); rebuildVocab(); toast('Restored: ' + w); drawWords(); return; }
    if (selMode) { if (SEL.has(k)) SEL.delete(k); else SEL.add(k); saveSel(); r.classList.toggle('picked', SEL.has(k)); updateWordDock(); }
    else if (ZH) { ZXOPEN = ZXOPEN === k ? '' : k; const y = $('#wList').scrollTop; drawWords(); $('#wList').scrollTop = y; }
    else if (ES) r.classList.toggle('peek');
  });
  $('#wGo').addEventListener('click', () => {
    if (selMode) { const keys = [...SEL].filter(k => BYK.has(k)); if (keys.length) startSession({ keys, len: cap(keys, S.quiz.len) }); }
    else { const keys = WLIST.filter(e => (e.ver || S.unv) && (!ES || activeES(e))).map(e => e.k); if (keys.length) startSession({ keys, len: ES ? cap(keys, S.quiz.len) : undefined }); }
  });

  // settings
  const sb = $('#setBody');
  sb.addEventListener('click', ev => {
    const t = ev.target.closest('[data-tog]');
    if (t) { const k = t.dataset.tog; S[k] = S[k] ? 0 : 1; saveS(); if (k === 'starter') rebuildVocab(); if (k === 'loopless') applySkin(); renderSettings(); return; }
    const rs = ev.target.closest('[data-restore]');
    if (rs) { const w = rs.dataset.restore, i = S.restored.indexOf(w); if (i >= 0) S.restored.splice(i, 1); else S.restored.push(w); saveS(); rebuildVocab(); renderSettings(); return; }
    const st = ev.target.closest('[data-set]');
    if (st) { const s = SETS.find(x => x.name === st.dataset.set); if (s) { s.off = !s.off; store.set('sets', SETS); rebuildVocab(); renderSettings(); } return; }
    const del = ev.target.closest('[data-del]');
    if (del) { if (confirm(`Remove “${del.dataset.del}” from this device? Progress on its words is kept.`)) { SETS = SETS.filter(x => x.name !== del.dataset.del); store.set('sets', SETS); rebuildVocab(); renderSettings(); } return; }
    const id = ev.target.closest('button') && ev.target.closest('button').id;
    if (id === 'bImport') $('#fileVocab').click();
    else if (id === 'bTemplate') csvTemplate();
    else if (id === 'bSay') say(ZH ? '你好，我们开始练习吧。' : ES ? 'Buenas tardes, ¿cómo le va?' : 'สวัสดีครับ');
    else if (id === 'bReset') { if (confirm(ZH ? 'Erase all Chinese progress and session history on this device? Thai and Spanish are not affected.' : ES ? 'Erase all Spanish progress and session history on this device? Thai progress is not affected. Export a backup first if unsure.' : 'Erase all progress and session history on this device? Vocabulary, stars and settings stay. Export a backup first if unsure.')) { ST = {}; HIST = []; PERF = { inp: [], rnd: [], build: 0 }; saveStats(true); toast('Progress reset'); renderSettings(); } }
  });
  sb.addEventListener('input', ev => { const r = ev.target.closest('[data-rng]'); if (!r) return; S[r.dataset.rng] = +r.value; r.nextElementSibling.textContent = r.value + ' ms'; });
  sb.addEventListener('change', ev => { if (ev.target.closest('[data-rng]')) saveS(); });
  $('#fileVocab').addEventListener('change', ev => { const f = [...ev.target.files]; ev.target.value = ''; if (f.length) importVocab(f); });
  $('#fileBackup').addEventListener('change', async ev => {
    const f = ev.target.files[0]; ev.target.value = ''; if (!f) return;
    try { mergeBackup(JSON.parse(await f.text())); show(CUR); } catch (e) { toast(e.message, 4000); }
  });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveStats(true); });
  window.addEventListener('pagehide', () => saveStats(true));
}

function renderDone(sum, ses) {
  const missed = sum.missed.map(k => BYK.get(k)).filter(Boolean);
  const kp = (v, l) => `<div class="kpi"><b>${v}</b><span>${l}</span></div>`;
  $('#doneBody').innerHTML = `
  <div class="kpis">${kp(sum.acc + '%', 'accuracy')}${kp(sum.cpm, 'correct / min')}${kp(fmtS(sum.med), 'median correct')}</div>
  <div class="kpis">${kp(sum.ok + '/' + sum.n, 'correct')}${kp(sum.best, 'best streak')}${kp(sum.guess, 'too-fast misses')}</div>
  <div class="lbl">Missed · ${missed.length}</div><div class="list">${missed.map(e => `<div class="row"><span class="th">${esc(e.th)}</span><div class="grow">${esc(dispEn(e))}<div class="sub">${esc(e.ro)}</div></div><button class="star${STAR.has(e.k) ? ' on' : ''}" data-dstar="${esc(e.k)}" aria-label="Star">${STAR.has(e.k) ? '★' : '☆'}</button></div>`).join('') || '<div class="row"><div class="grow sub">None. Clean run.</div></div>'}</div>
  <div class="lbl">Measured speed</div><div class="list"><div class="row"><div class="grow">Tap → green/red</div><div class="num">${fmtMs(sum.inp)} (p95 ${fmtMs(sum.inp95)})</div></div><div class="row"><div class="grow">Next question drawn</div><div class="num">${fmtMs(sum.rnd)} (p95 ${fmtMs(sum.rnd95)})</div></div></div>`;
  $('#doneBody').onclick = ev => { const b = ev.target.closest('[data-dstar]'); if (!b) return; const k = b.dataset.dstar; if (STAR.has(k)) STAR.delete(k); else STAR.add(k); saveStars(); b.classList.toggle('on', STAR.has(k)); b.textContent = STAR.has(k) ? '★' : '☆'; };
  $('#btnMissed').disabled = !missed.length;
  $('#btnMissed').onclick = () => startSession({ keys: missed.map(e => e.k), len: Math.max(8, missed.length * 3) });
}

let updatePending = false, updateReloading = false;
function applyPendingUpdate() {
  if (!updatePending || updateReloading || CUR === 'play' || document.visibilityState === 'hidden') return false;
  updateReloading = true;
  saveStats(true);
  location.reload();
  return true;
}
function setupUpdates() {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  let hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController) {
      updatePending = true;
      if (!applyPendingUpdate()) toast('Update ready: it loads after this session.', 4000);
    }
    hadController = true;
  });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
    let checking = false;
    const check = async () => {
      if (applyPendingUpdate() || checking || document.visibilityState === 'hidden' || navigator.onLine === false) return;
      checking = true;
      try { await reg.update(); } catch (_) { /* Offline: keep the installed app and words. */ }
      finally { checking = false; }
    };
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    window.addEventListener('online', check);
    setInterval(check, 60000);
    check();
  }).catch(() => {});
}

/* ---------------- boot ---------------- */
function init() {
  applySkin();
  document.documentElement.dataset.app = 'zh';
  const bundled = ES ? null : window.HPOS_PERSONAL_INTERFACE;
  if (bundled && !SETS.some(set => set.name === INTERFACE_COLLECTION)) {
    const rows = parseInterfaceCollection(bundled);
    if (rows.length) SETS.push({ name: INTERFACE_COLLECTION, at: Date.now(), rows });
  }
  rebuildVocab();
  bind();
  const openLinkedScreen = () => {
    const screen = location.hash.slice(1);
    if (CUR !== 'play') show(['home', 'words', 'settings', 'quiz', 'progress'].includes(screen) ? screen : ZH ? 'words' : 'home');
  };
  openLinkedScreen();
  window.addEventListener('hashchange', openLinkedScreen);
  document.addEventListener('keydown', ev => {
    if (!ev.altKey || ev.ctrlKey || ev.metaKey || ev.repeat || /^(INPUT|TEXTAREA|SELECT)$/.test(ev.target.tagName) || ev.target.isContentEditable || CUR === 'play') return;
    const screen = { KeyH: 'home', KeyW: 'words', KeyS: 'settings' }[ev.code];
    if (screen) { ev.preventDefault(); show(screen); }
    else if (ev.code === 'KeyI') { ev.preventDefault(); show('settings'); $('#fileVocab').click(); }
  });
  loadVoice(); if ('speechSynthesis' in window) speechSynthesis.onvoiceschanged = () => { loadVoice(); if (CUR === 'settings') renderSettings(); };
  if (document.fonts && document.fonts.load) document.fonts.load('40px "Noto Sans Thai Looped"', 'ก').then(detectFonts, detectFonts); else detectFonts();
  setupUpdates();
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  window.TPA = { LANG, setLang, zvis, refreshZH, V: () => V, S: () => S, ST: () => ST, HIST: () => HIST, state: () => state, Q: () => Q, SES: () => SES, STAR: () => STAR, SEL: () => SEL, ZK: () => ZK, BYK: () => BYK, WLIST: () => WLIST, CUR: () => CUR, zkSet, drawWords, setZX: k => { ZXOPEN = k; drawWords(); }, startSession, answer, flip, grade, submitTyped, advance, finish, show, makeOptions, typedOk, quizPool, importVocab, mergeBackup };
}
init();
})();
