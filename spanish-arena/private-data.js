/* Spanish Arena: the personal word pack is read locally into this app's own database and never uploaded. */
(async () => {
  const KEYS = ["ES_SUBJECTS", "ES_VOCAB", "ES_EXCLUDED"];
  const DB = 'spanish-arena-private';
  const openDB = name => new Promise((resolve, reject) => {
    const r = indexedDB.open(name, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('packs');
    r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error);
  });
  async function access(name, mode, value) {
    const db = await openDB(name);
    return new Promise((resolve, reject) => {
      const t = db.transaction('packs', mode), s = t.objectStore('packs');
      const r = mode === 'readonly' ? s.get('words') : s.put(value, 'words');
      t.oncomplete = () => { db.close(); resolve(r.result); };
      t.onerror = t.onabort = () => { db.close(); reject(t.error || new Error('Storage unavailable')); };
    });
  }
  const pick = src => { const out = {}; for (const k of KEYS) if (src && src[k] !== undefined) out[k] = src[k]; return out; };
  const valid = src => {
    const rows = src?.ES_VOCAB;
    return Array.isArray(rows) && rows.length > 0 && rows.every(row => row && typeof row.id === 'string' && typeof row.es === 'string' && typeof row.en === 'string')
      && Array.isArray(src.ES_SUBJECTS) && Array.isArray(src.ES_EXCLUDED)
      && new Set(rows.map(row => row.id)).size === rows.length;
  };
  function status(message) {
    window.PRIVATE_WORDS_STATUS = message;
    const out = document.getElementById('packStatus');
    if (out) out.textContent = message;
  }
  window.importPrivateWords = async input => {
    const file = input.files?.[0];
    if (!file) return;
    input.disabled = true;
    status('Reading your word pack…');
    try {
      let pack;
      try { pack = JSON.parse(await file.text()); }
      catch (error) {
        if (error instanceof SyntaxError) throw new Error('This file is not valid JSON.');
        throw new Error('The file could not be read. Download it in Files, then choose it again.');
      }
      if (pack?.schema !== 'language-arena-private-v1') throw new Error('Unsupported word pack format. Choose Language-Arena-Private-Words.json.');
      if (!valid(pack.data)) throw new Error('The spanish section is missing, empty, malformed, or has duplicate IDs.');
      try { await access(DB, 'readwrite', pick(pack.data)); }
      catch (error) { throw new Error('Could not save to this device: ' + error.message); }
      location.hash = 'home';
      location.reload();
    } catch (error) {
      status(error.message);
      input.value = '';
      input.disabled = false;
    }
  };
  try {
    let data = await access(DB, 'readonly');
    if (!data) {
      /* idempotent migration: copy this language's words from Language Arena, if that app was used on this device */
      const known = indexedDB.databases ? (await indexedDB.databases()).some(x => x.name === 'language-arena-private') : false;
      if (known) { const old = await access('language-arena-private', 'readonly'); if (valid(old)) { data = pick(old); await access(DB, 'readwrite', data); } }
    }
    if (valid(data)) { for (const k of KEYS) if (data[k] !== undefined) window[k] = data[k]; window.PRIVATE_WORDS_READY = true; }
    else if (data) status('The saved pack is invalid. Choose the original word pack again.');
  } catch (e) { status('Could not read saved words: ' + e.message); }
  const app = document.createElement('script'); app.src = 'app.js'; document.body.appendChild(app);
})();
