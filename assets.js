/* Poche · prises audio stockées sur l'appareil (IndexedDB). Remplace le stockage de fichiers claude.ai.
   Même interface : upload(blob) → {id}, delete(id), fetch(id) → Response. Copie sur Drive via sync.js. */
window.PocheAssets=(()=>{
  let dbp=null;
  const open=()=>dbp||(dbp=new Promise((ok,ko)=>{const r=indexedDB.open('poche-audio',1);
    r.onupgradeneeded=()=>r.result.createObjectStore('blobs');r.onsuccess=()=>ok(r.result);r.onerror=()=>ko(r.error)}));
  const tx=async(mode,fn)=>{const d=await open();return new Promise((ok,ko)=>{const t=d.transaction('blobs',mode),s=t.objectStore('blobs'),r=fn(s);
    t.oncomplete=()=>ok(r&&r.result);t.onerror=()=>ko(t.error);t.onabort=()=>{const e=new Error('quota');e.code='quota_or_state';ko(e)}})};
  const newId=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
  async function put(id,blob){await tx('readwrite',s=>s.put(blob,id))}
  async function get(id){return tx('readonly',s=>s.get(id))}
  async function upload(blob,opt={}){const id=newId(),b=opt.type&&blob.type!==opt.type?new Blob([blob],{type:opt.type}):blob;
    await put(id,b);window.PocheSync&&PocheSync.changed();return {id}}
  async function del(id){await tx('readwrite',s=>s.delete(id));window.PocheSync&&PocheSync.audioDeleted(id)}
  async function fetchBlob(id){let b=await get(id);
    if(!b&&window.PocheSync){b=await PocheSync.fetchAudio(id).catch(()=>null);if(b)await put(id,b)}
    return b?new Response(b,{headers:{'Content-Type':b.type||'application/octet-stream'}}):new Response('',{status:404})}
  async function ids(){return tx('readonly',s=>s.getAllKeys())}
  return {upload,delete:del,fetch:fetchBlob,get,put,ids};
})();
