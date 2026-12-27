/* Inventario sin conexión R1: catálogo mínimo cifrado y cola durable por usuario.
 * No almacena PIN, tokens ni saldos; la autorización definitiva es de Supabase. */
(()=>{'use strict';
const DB='ct-inventory-offline-r1',ENC=new TextEncoder(),DEC=new TextDecoder(),MAX_AGE=72*3600*1000;
let dbPromise;const drains=new Map();
const uid=()=>crypto.randomUUID?crypto.randomUUID():Array.from(crypto.getRandomValues(new Uint8Array(16)),(v,i)=>((i===6?(v&15)|64:i===8?(v&63)|128:v).toString(16).padStart(2,'0'))).join('').replace(/^(........)(....)(....)(....)(............)$/,'$1-$2-$3-$4-$5');
function error(message,network=false,code=''){const e=Error(message);e.network=network;e.code=code;return e}
function rpcClient(cfg){
 return {rpc:async(name,args)=>{
  if(!/^[a-zA-Z0-9_]+$/.test(name))return {data:null,error:error('RPC inválida')};
  if(!navigator.onLine)return {data:null,error:error('Sin conexión',true)};
  const ac=new AbortController(),timer=setTimeout(()=>ac.abort(),20000);
  try{
   const headers={'Content-Type':'application/json',apikey:cfg.SUPABASE_ANON_KEY};
   if(String(cfg.SUPABASE_ANON_KEY).split('.').length===3)headers.Authorization='Bearer '+cfg.SUPABASE_ANON_KEY;
   const res=await fetch(cfg.SUPABASE_URL.replace(/\/$/,'')+'/rest/v1/rpc/'+name,{method:'POST',headers,body:JSON.stringify(args),signal:ac.signal,cache:'no-store'});
   let data=null;const raw=await res.text();if(raw){try{data=JSON.parse(raw)}catch(_){if(!res.ok)return {data:null,error:error('Servidor no disponible ('+res.status+')',res.status>=500)};return {data:null,error:error('Respuesta inválida de Supabase')}}}
   if(!res.ok)return {data:null,error:error(data?.message||'Error HTTP '+res.status,res.status>=500||res.status===429,data?.code||'')};
   return {data,error:null};
  }catch(e){return {data:null,error:error(e?.name==='AbortError'?'Sin confirmación del servidor; reintentando':'No se pudo conectar a Supabase',true)}}finally{clearTimeout(timer)}
 }};
}
async function rpc(cfg,pin,name,args){const {data,error:e}=await rpcClient(cfg).rpc(name,{p_pin:pin,...args});if(e)throw e;return data}
function db(){
 if(!self.indexedDB||!self.crypto?.subtle)throw error('Este navegador no dispone de almacenamiento seguro sin conexión.');
 if(!dbPromise)dbPromise=new Promise((resolve,reject)=>{const req=indexedDB.open(DB,1);req.onupgradeneeded=()=>{const d=req.result;if(!d.objectStoreNames.contains('profiles'))d.createObjectStore('profiles',{keyPath:'key'});if(!d.objectStoreNames.contains('queue'))d.createObjectStore('queue',{keyPath:'id'});};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(error('No se pudo abrir el almacenamiento local.'));});
 return dbPromise;
}
async function all(store){const d=await db();return new Promise((ok,bad)=>{const t=d.transaction(store,'readonly'),r=t.objectStore(store).getAll();r.onsuccess=()=>ok(r.result);r.onerror=()=>bad(error('No se pudo leer el almacenamiento local'));});}
async function put(store,row){const d=await db();return new Promise((ok,bad)=>{const t=d.transaction(store,'readwrite');t.objectStore(store).put(row);t.oncomplete=()=>ok();t.onerror=t.onabort=()=>bad(error('No se pudo guardar localmente. Revisa el espacio del dispositivo.'));});}
async function remove(id,profile,onlyUnattempted=false){
 const d=await db();return new Promise((ok,bad)=>{const t=d.transaction('queue','readwrite'),s=t.objectStore('queue'),r=s.get(id);let done=false;
 r.onsuccess=()=>{const x=r.result;if(x&&x.profile===profile&&(!onlyUnattempted||!x.attempted)){s.delete(id);done=true}};
 t.oncomplete=()=>ok(done);t.onerror=t.onabort=()=>bad(error('No se pudo actualizar la cola local.'));
 });
}
async function mark(id,profile){
 const d=await db();return new Promise((ok,bad)=>{const t=d.transaction('queue','readwrite'),s=t.objectStore('queue'),r=s.get(id);let row;
 r.onsuccess=()=>{if(r.result?.profile===profile){row={...r.result,attempted:true,lastAttempt:Date.now()};s.put(row)}};
 t.oncomplete=()=>ok(row);t.onerror=t.onabort=()=>bad(error('No se pudo actualizar la cola local.'));
 });
}
async function derive(pin,salt){const root=await crypto.subtle.importKey('raw',ENC.encode(pin),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:180000},root,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);}
async function seal(key,obj,aad){const iv=crypto.getRandomValues(new Uint8Array(12)),cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:ENC.encode(aad)},key,ENC.encode(JSON.stringify(obj)));return {iv,cipher};}
async function open(key,enc,aad){const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:enc.iv,additionalData:ENC.encode(aad)},key,enc.cipher);return JSON.parse(DEC.decode(plain));}
async function prepare(cfg,pin,scope){
 const data=await rpc(cfg,pin,'ct_inv_offline_catalog_r1',{p_scope:scope});
 if(!data?.user_id||!Array.isArray(data.catalog)||data.scope!==scope||!Number.isFinite(Date.parse(data.issued_at)))throw error('Catálogo sin conexión no disponible.');
 const profile=scope+':'+data.user_id,prev=(await all('profiles')).find(x=>x.key===profile);
 let salt=prev?.salt||crypto.getRandomValues(new Uint8Array(16)),key=await derive(pin,salt);
 if(prev){try{await open(key,prev.enc,profile)}catch(_){if((await all('queue')).some(x=>x.profile===profile))throw error('Hay conteos pendientes vinculados al PIN anterior. No se sobrescribieron.');salt=crypto.getRandomValues(new Uint8Array(16));key=await derive(pin,salt)}}
 const enc=await seal(key,data,profile);await put('profiles',{key:profile,scope,salt,enc});
 try{await navigator.storage?.persist?.()}catch(_){}
 return {profile,key,scope,catalog:data.catalog,issuedAt:data.issued_at};
}
async function unlock(pin,scope){
 for(const entry of (await all('profiles')).filter(x=>x.scope===scope)){
  try{
   const key=await derive(pin,entry.salt),data=await open(key,entry.enc,entry.key);
   if(data.scope!==scope||!Array.isArray(data.catalog))continue;
   const age=Date.now()-Date.parse(data.issued_at);
   if(!Number.isFinite(age)||age< -86400000||age>MAX_AGE)throw error('Autorización local vencida (72 horas). Conecta el dispositivo para revalidar.');
   return {profile:entry.key,key,scope,catalog:data.catalog,issuedAt:data.issued_at};
  }catch(e){if(e.message?.includes('Autorización local vencida'))throw e;}
 }
 throw error('No hay acceso local para este PIN. Ingresa una vez con internet y prepara el catálogo.');
}
async function enqueue(session,kind,value){
 if(!session||!['count','recount'].includes(kind)||kind==='recount'&&session.scope!=='full')throw error('Acceso sin conexión no preparado.');
 if(Date.now()-Date.parse(session.issuedAt)>MAX_AGE)throw error('Autorización local vencida. Conecta y revalida tu acceso antes de seguir contando.');
 const id=uid(),captured_at=new Date().toISOString(),data={...value,id,captured_at};
 const enc=await seal(session.key,data,session.profile+':'+id);
 await put('queue',{id,profile:session.profile,kind,queuedAt:Date.now(),attempted:false,lastAttempt:0,enc});
 return id;
}
async function list(session){
 if(!session)return [];
 const rows=(await all('queue')).filter(x=>x.profile===session.profile).sort((a,b)=>a.queuedAt-b.queuedAt||a.id.localeCompare(b.id));
 const result=[];for(const r of rows){try{result.push({...r,data:await open(session.key,r.enc,session.profile+':'+r.id),error:r.err?await open(session.key,r.err,session.profile+':error:'+r.id):''})}catch(_){result.push({...r,data:null,error:'Registro local cifrado no legible. No se eliminó.'})}}
 return result;
}
async function undoLocal(session,kind,type){
 const rows=(await list(session)).filter(x=>x.kind===kind&&x.data&&(x.data.tipo||x.data.subseccion)===type);
 const r=rows.at(-1);if(!r)return null;if(r.attempted)throw error('El último conteo tiene envío pendiente o sin confirmación. Sincroniza antes de deshacerlo.');
 if(!await remove(r.id,session.profile,true))throw error('El conteo se está sincronizando.');return r.data;
}
async function pendingDevice(kind){return (await all('queue')).filter(x=>!kind||x.kind===kind).length;}
async function drain(session,cfg,pin,onProgress=()=>{},force=false){
 if(!session||!navigator.onLine)return;const active=drains.get(session.profile);if(active)return active;
 async function run(){
  const entries=await list(session);
  for(const r of entries){
   if(!navigator.onLine)break;
   if(!r.data||!force&&r.lastAttempt&&Date.now()-r.lastAttempt<30000)continue;
   const marked=await mark(r.id,session.profile);if(!marked)continue;
   try{
    const out=r.kind==='recount'?await rpc(cfg,pin,'ct_inv_recuento_r1',{p_action:'add',p_data:r.data}):
     await rpc(cfg,pin,'ct_inv_offline_count_add_r1',{p_scope:session.scope,p_data:r.data});
    if(out?.ok!==true)throw error('El servidor no confirmó el registro',true);
    await remove(r.id,session.profile);
   }catch(e){
    const err=await seal(session.key,String(e.message||e),session.profile+':error:'+r.id);
    // No recrear una solicitud ya confirmada por otra pestaña.
    const d=await db();await new Promise((ok,bad)=>{const t=d.transaction('queue','readwrite'),s=t.objectStore('queue'),q=s.get(r.id);
     q.onsuccess=()=>{if(q.result?.profile===session.profile)s.put({...q.result,err})};t.oncomplete=ok;t.onerror=t.onabort=bad});
    onProgress();if(e.network||/sin permiso|pin inválido/i.test(e.message))break;continue;
   }
   onProgress();
  }
 }
 const job=(navigator.locks?.request?navigator.locks.request('ct-inventory-queue:'+session.profile,run):run()).finally(()=>drains.delete(session.profile));
 drains.set(session.profile,job);return job;
}
async function shell(){
 if(!navigator.serviceWorker)return false;
 try{const reg=await navigator.serviceWorker.register('sw-inventario-r1.js',{scope:'./'});if(reg.active?.state==='activated')return true;
 const worker=reg.installing||reg.waiting||reg.active;if(!worker)return false;
 return await new Promise(resolve=>{const timer=setTimeout(()=>resolve(false),30000);function check(){if(worker.state==='activated'||worker.state==='redundant'){clearTimeout(timer);worker.removeEventListener('statechange',check);resolve(worker.state==='activated');}}worker.addEventListener('statechange',check);check();});
 }catch(_){return false;}
}
window.InventoryOffline={rpcClient,prepare,unlock,enqueue,list,undoLocal,drain,pendingDevice,shell,uid,isNetwork:e=>!!e?.network||!navigator.onLine};
})();
