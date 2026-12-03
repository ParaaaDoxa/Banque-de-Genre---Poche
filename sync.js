/* Poche · synchro Google Drive (dossier caché appDataFolder, accès limité à Poche).
   Hors ligne d'abord : tout est écrit sur l'appareil, Drive est rattrapé dès que possible.
   Fusion : pour chaque idée ou défi, la version la plus récente (_u) gagne ; les suppressions (_del) aussi. */
(()=>{
const CLIENT_ID='1040691315040-q8a60k0fklu06t7sv3tnd8nrfv7gag3q.apps.googleusercontent.com';
const SCOPE='https://www.googleapis.com/auth/drive.appdata';
const FILE='poche-data.json',COLS=['ideas','defis'],TK='poche-drive-token',ON='poche-drive-on',LAST='poche-drive-last';
const API='https://www.googleapis.com/drive/v3/files',UP='https://www.googleapis.com/upload/drive/v3/files';
const ls={get:k=>{try{return localStorage.getItem(k)}catch(e){return null}},set:(k,v)=>{try{v==null?localStorage.removeItem(k):localStorage.setItem(k,v)}catch(e){}}};
let tokenClient=null,busy=false,again=false,timer=null,state='';

function token(){try{const t=JSON.parse(ls.get(TK)||'null');return t&&t.exp>Date.now()+60e3?t.t:null}catch(e){return null}}
function loadGis(){return new Promise((ok,ko)=>{if(window.google&&google.accounts&&google.accounts.oauth2)return ok();
  const s=document.createElement('script');s.src='https://accounts.google.com/gsi/client';s.async=true;s.onload=()=>ok();s.onerror=()=>ko(new Error('gis'));document.head.appendChild(s)})}
/* Le module Google est préparé à l'avance : au toucher, la fenêtre doit s'ouvrir tout de suite,
   sinon Chrome la bloque sans rien dire. */
let pending=null;
function prepare(){return loadGis().then(()=>{if(!tokenClient)tokenClient=google.accounts.oauth2.initTokenClient({client_id:CLIENT_ID,scope:SCOPE,
  callback:r=>{const p=pending;pending=null;if(r&&r.access_token){ls.set(TK,JSON.stringify({t:r.access_token,exp:Date.now()+(+r.expires_in||3600)*1000}));ls.set(ON,'1');p&&p.ok()}else p&&p.ko()},
  error_callback:()=>{const p=pending;pending=null;p&&p.ko()}})})}
function login(){ /* synchrone jusqu'à l'ouverture de la fenêtre */
  return new Promise((ok,ko)=>{pending={ok,ko};tokenClient.requestAccessToken({prompt:ls.get(ON)?'':'consent'})});
}
async function api(url,opt={}){
  const t=token();if(!t){const e=new Error('auth');e.auth=true;throw e}
  const r=await fetch(url,Object.assign({},opt,{headers:Object.assign({Authorization:'Bearer '+t},opt.headers||{})}));
  if(r.status===401){ls.set(TK,null);const e=new Error('auth');e.auth=true;throw e}
  if(!r.ok)throw new Error('http '+r.status);return r;
}
function merge(local,remote){
  let changed=false;const out=Object.assign({},local);
  for(const id in (remote||{})){const R=remote[id],L=out[id];if(!R||typeof R!=='object')continue;
    if(!L||(+R._u||0)>(+L._u||0)){out[id]=R;changed=true}}
  /* oublie les traces de suppression de plus de 120 jours */
  const old=Date.now()-120*864e5;for(const id in out)if(out[id]._del&&(+out[id]._u||0)<old)delete out[id];
  return {out,changed};
}
async function sync(){
  if(busy){again=true;return}
  if(!ls.get(ON))return show('off');
  if(!navigator.onLine)return show('offline');
  if(!token())return show('auth');
  busy=true;show('busy');
  try{
    const q=encodeURIComponent(`name='${FILE}'`);
    const list=await (await api(`${API}?spaces=appDataFolder&q=${q}&fields=files(id,modifiedTime)&orderBy=modifiedTime desc`)).json();
    const f=list.files&&list.files[0];let remote={};
    if(f)remote=await (await api(`${API}/${f.id}?alt=media`)).json().catch(()=>({}));
    const S=window.PocheStore,doc={format:'poche-drive',v:1,saved:Date.now()};
    for(const c of COLS){const loc=S.read(c),m=merge(loc,remote[c]);doc[c]=m.out;
      if(m.changed||Object.keys(m.out).length!==Object.keys(loc).length){S.write(c,m.out,true);S.emit(c)}}
    const body=JSON.stringify(doc);
    if(f)await api(`${UP}/${f.id}?uploadType=media`,{method:'PATCH',headers:{'Content-Type':'application/json'},body});
    else{const b='poche'+Date.now(),meta=JSON.stringify({name:FILE,parents:['appDataFolder'],mimeType:'application/json'});
      await api(`${UP}?uploadType=multipart`,{method:'POST',headers:{'Content-Type':'multipart/related; boundary='+b},
        body:`--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${b}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${b}--`})}
    ls.set(LAST,String(Date.now()));show('ok');
  }catch(e){show(e.auth?'auth':navigator.onLine?'err':'offline')}
  finally{busy=false;if(again){again=false;soon()}}
}
function soon(ms=2500){clearTimeout(timer);timer=setTimeout(sync,ms)}
function ago(){const l=+ls.get(LAST);if(!l)return '';const m=Math.round((Date.now()-l)/6e4);return m<1?'à l\'instant':m<60?'il y a '+m+' min':'il y a '+Math.round(m/60)+' h'}
const TXT={off:'☁ Synchro Drive : se connecter à Google',auth:'↻ Synchro en pause : toucher pour reconnecter',offline:'◌ Hors ligne : synchro au retour du réseau',
  busy:'↻ Synchro en cours…',wait:'◌ Préparation de Google…',ready:'☁ Prêt : touche encore pour te connecter',err:'✕ Synchro échouée : toucher pour réessayer'};
function show(s){state=s;const b=document.getElementById('bSync');if(!b)return;
  b.textContent=s==='ok'?'✓ Synchro Drive '+ago():TXT[s]||'';b.setAttribute('aria-busy',s==='busy'||s==='wait');b.classList.toggle('act',['off','auth','err','ready'].includes(s))}
function tap(){
  if(state==='busy'||state==='wait')return;
  if(token()&&state!=='off'){sync();return}
  if(!navigator.onLine){show('offline');return}
  if(!tokenClient){show('wait');prepare().then(()=>show('ready')).catch(()=>show('err'));return}
  login().then(sync,()=>show(ls.get(ON)?'auth':'off'));
}
function logout(){const t=token();ls.set(TK,null);ls.set(ON,null);ls.set(LAST,null);
  if(t&&window.google&&google.accounts)try{google.accounts.oauth2.revoke(t)}catch(e){}show('off')}

window.PocheSync={sync,tap,logout,changed:()=>{if(ls.get(ON))soon()}};
document.addEventListener('DOMContentLoaded',()=>{const b=document.getElementById('bSync');if(b)b.onclick=tap;show(ls.get(ON)?(token()?'ok':'auth'):'off');sync();if(navigator.onLine)prepare().catch(()=>{})});
window.addEventListener('online',()=>{soon(500);prepare().catch(()=>{})});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')soon(500)});
setInterval(()=>{if(state==='ok')show('ok')},60e3);
})();
