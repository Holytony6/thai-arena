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
  let activating = false;
  window.activatePrivateWords = form => {
    const field = form.elements.activationCode;
    const code = field.value.trim();
    field.value = '';
    return activate(code);
  };
  window.activateFromFile = async input => {
    const file = input.files?.[0];
    if (!file || activating || window.PRIVATE_WORDS_READY) return;
    input.value = '';
    if (file.size > 1024) {
      status('Choose Arena Activation.json. For a full vocabulary file, use Recovery below.');
      return;
    }
    let ticket;
    try { ticket = JSON.parse(await file.text()); }
    catch (_) { status('Could not read the activation file. Choose Arena Activation.json again.'); return; }
    if (ticket?.schema !== 'arena-activation-v1' || typeof ticket.code !== 'string') {
      status('This is not an Arena activation file.');
      return;
    }
    await activate(ticket.code);
  };
  async function activate(code) {
    if (activating || window.PRIVATE_WORDS_READY) return;
    if (!/^[A-Za-z0-9_-]{43}$/.test(code)) {
      status('Enter the complete 43-character activation code and try again.');
      return;
    }
    activating = true;
    const controls = [...document.querySelectorAll('[data-activation-control]')];
    controls.forEach(control => { control.disabled = true; });
    try {
      if (!crypto.subtle) throw new Error('Secure activation is unavailable in this browser.');
      status('Retrieving vocabulary…');
      let encrypted;
      try {
        const response = await fetch('./vocabulary-v1.bin', {
          cache: 'no-store', signal: AbortSignal.timeout(30000)
        });
        if (!response.ok) throw new Error('HTTP ' + response.status);
        encrypted = new Uint8Array(await response.arrayBuffer());
      } catch (_) {
        throw new Error('Vocabulary download failed. Connect to the internet and retry.');
      }
      status('Verifying vocabulary…');
      if (encrypted.length < 29) throw new Error('The downloaded pack is incomplete. Retry activation.');
      const rawKey = Uint8Array.from(atob(code.replaceAll('-', '+').replaceAll('_', '/') + '='), c => c.charCodeAt(0));
      const key = await crypto.subtle.importKey('raw', rawKey, 'AES-GCM', false, ['decrypt']);
      let clear;
      try {
        clear = await crypto.subtle.decrypt({
          name: 'AES-GCM', iv: encrypted.slice(0, 12),
          additionalData: new TextEncoder().encode('arena-vocab-v1:spanish')
        }, key, encrypted.slice(12));
      } catch (_) {
        throw new Error('The activation code is incorrect or the downloaded pack is damaged. Check the code and retry.');
      }
      let data;
      try { data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(clear)); }
      catch (_) { throw new Error('The decrypted pack is unreadable.'); }
      if (!valid(data) || data.ES_VOCAB.length !== 882) {
        throw new Error('The decrypted pack is incomplete or belongs to another Arena.');
      }
      status('Saving vocabulary…');
      try { await access(DB, 'readwrite', pick(data)); }
      catch (_) { throw new Error('This device could not save the vocabulary. Retry activation.'); }
      location.hash = 'home';
      location.reload();
    } catch (error) {
      status(error.message);
      activating = false;
      controls.forEach(control => { control.disabled = false; });
    }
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
