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
  window.loadPrivateWords = () => document.getElementById("privateRecoveryFile").click();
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
  const publicDeck = window.ARENA_PUBLIC_WORDS;
  let loaded = publicDeck;
  status('');
  try {
    // Private storage is optional. A blocked database must not stall the public app.
    async function readPrivate() {
      let data = await access(DB, 'readonly');
      if (!data && indexedDB.databases) {
        const known = (await indexedDB.databases()).some(db => db.name === 'language-arena-private');
        if (known) {
          const old = await access('language-arena-private', 'readonly');
          if (valid(old)) {
            data = pick(old);
            await access(DB, 'readwrite', data);
          }
        }
      }
      return data;
    }
    let timer;
    let data;
    try {
      data = await Promise.race([readPrivate(), new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('Private storage did not respond')), 1200);
      })]);
    } finally {
      clearTimeout(timer);
    }
    if (valid(data)) {
      loaded = data;
      window.PRIVATE_WORDS_READY = true;
    } else if (data) {
      status('The saved private file could not be read. The public deck is available.');
    }
  } catch (_) {
    status('Private storage is unavailable. The public deck is available.');
  }
  if (loaded) Object.assign(window, pick(loaded));
  window.ARENA_WORDS_READY = valid(loaded);
  const app = document.createElement('script'); app.src = 'app.js'; document.body.appendChild(app);
})();
