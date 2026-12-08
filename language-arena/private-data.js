/* Personal word packs are read locally and never uploaded. */
(async () => {
  const keys = ['ES_SUBJECTS','ES_VOCAB','ES_EXCLUDED','ZH_VOCAB','HPOS_PERSONAL_INTERFACE'];
  const openDB = () => new Promise((resolve,reject) => {
    const r = indexedDB.open('language-arena-private',1);
    r.onupgradeneeded = () => r.result.createObjectStore('packs');
    r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error);
  });
  async function access(mode, value) {
    const db = await openDB();
    return new Promise((resolve,reject) => {
      const t=db.transaction('packs',mode), s=t.objectStore('packs');
      const r=mode==='readonly'?s.get('words'):s.put(value,'words');
      t.oncomplete=()=>{db.close();resolve(r.result)};
      t.onerror=t.onabort=()=>{db.close();reject(t.error || new Error('Storage unavailable'))};
    });
  }
  window.loadPrivateWords = () => {
    const input=document.createElement('input');input.type='file';input.accept='.json';input.hidden=true;document.body.appendChild(input);
    input.onchange=async()=>{
      try {
        const f=input.files[0];if(!f)return;
        const pack=JSON.parse(await f.text());
        if(pack.schema!=='language-arena-private-v1'||!pack.data||!Array.isArray(pack.data.ES_VOCAB)||!Array.isArray(pack.data.ZH_VOCAB))throw new Error('Choose the Language Arena private word pack.');
        const data={};for(const k of keys)if(pack.data[k]!==undefined)data[k]=pack.data[k];
        await access('readwrite',data);location.reload();
      } catch(e){alert('Word pack was not loaded: '+e.message)}
    };input.oncancel=()=>input.remove();input.click();
  };
  try { const data=await access('readonly');if(data){for(const k of keys)if(data[k]!==undefined)window[k]=data[k];window.PRIVATE_WORDS_READY=true;} } catch(e){ /* Import will report storage errors without stopping the app. */ }
  const app=document.createElement('script');app.src='app.js';document.body.appendChild(app);
})();
