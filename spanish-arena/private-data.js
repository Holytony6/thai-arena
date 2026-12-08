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
  window.loadPrivateWords = () => {
    const input = document.createElement('input'); input.type = 'file'; input.accept = '.json,application/json'; input.hidden = true; document.body.appendChild(input);
    input.onchange = async () => {
      try {
        const f = input.files[0]; if (!f) return;
        const pack = JSON.parse(await f.text());
        if (pack.schema !== 'language-arena-private-v1' || !pack.data || !Array.isArray(pack.data.ES_VOCAB)) throw new Error('Choose Language-Arena-Private-Words.json.');
        await access(DB, 'readwrite', pick(pack.data)); location.reload();
      } catch (e) { alert('Word pack was not loaded: ' + e.message); }
    };
    input.oncancel = () => input.remove(); input.click();
  };
  try {
    let data = await access(DB, 'readonly');
    if (!data) {
      /* idempotent migration: copy this language's words from Language Arena, if that app was used on this device */
      const known = indexedDB.databases ? (await indexedDB.databases()).some(x => x.name === 'language-arena-private') : false;
      if (known) { const old = await access('language-arena-private', 'readonly'); if (old && Array.isArray(old.ES_VOCAB)) { data = pick(old); await access(DB, 'readwrite', data); } }
    }
    if (data && Array.isArray(data.ES_VOCAB)) { for (const k of KEYS) if (data[k] !== undefined) window[k] = data[k]; window.PRIVATE_WORDS_READY = true; }
  } catch (e) { /* the import button reports storage problems */ }
  const app = document.createElement('script'); app.src = 'app.js'; document.body.appendChild(app);
})();
