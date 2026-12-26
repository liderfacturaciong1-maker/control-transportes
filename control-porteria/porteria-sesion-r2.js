/* Control Portería: sesión sin vencimiento por inactividad, R2.
   Requiere las RPC de sesión R1 instaladas. No guarda el PIN en almacenamiento permanente.
   Carga después de ct-session.js y antes de porteria.js. */
(()=>{
'use strict';
if(!/^\/control-porteria\/(?:index\.html)?$/.test(location.pathname)||window.ctPorteriaSessionR2)return;
const base=window.ctNavigationSession;if(!base)return;
const KEY='ct_porteria_session_token_r1',TAB=KEY+'_tab',CHANNEL='ct_navigation_logout_v3';
const OUT='ct_porteria_logout_at_r2',NOTICE='ct_porteria_session_notice_r2',DB='ct_porteria_session_backup_r2';
const isToken=t=>/^ctp1_[0-9a-f]{64}$/.test(String(t||''));
const isPin=p=>/^\d{1,8}$/.test(String(p||''));
const read=(name,key)=>{try{return window[name].getItem(key)||''}catch(_){return ''}};
const put=(name,key,value)=>{try{window[name].setItem(key,value);return window[name].getItem(key)===value}catch(_){return false}};
const remove=(name,key,expected)=>{try{if(!expected||window[name].getItem(key)===expected)window[name].removeItem(key)}catch(_){}};
const logoutAt=()=>Math.max(Number(read('localStorage',OUT))||0,Number(read('sessionStorage',OUT))||0);
const stored=()=>{const p=read('localStorage',KEY),t=read('sessionStorage',TAB);return isToken(t)?t:isToken(p)?p:''};
let credential=stored()||base.get()||'',generation=0,issuing=false,checking=false,ending=false,lastAttempt=0,backupOK=false;
let channel;try{channel=new BroadcastChannel(CHANNEL)}catch(_){}
function client(){try{if(typeof db!=='undefined'&&db?.rpc)return db}catch(_){}return null}
function stamp(){
 const time=Date.now();put('localStorage',OUT,String(time));put('sessionStorage',OUT,String(time));return time;
}
function badge(message,help='',ok=false){
 const e=document.getElementById('ctPorteriaSessionBadgeR2');
 if(e){e.textContent=message;e.title=help;e.style.color=ok?'#88e5be':'#ffd486'}
}
function get(){return ending?'':isToken(credential)||isPin(credential)?credential:base.get()||''}

// Copia auxiliar: IndexedDB puede sobrevivir a una descarga de pestaña.
// Solo contiene un token revocable; jamás el PIN. Las marcas de cierre impiden
// restaurar un respaldo anterior a un cierre explícito.
function canRecordLogout(){const key='ct_porteria_storage_probe_r2';const ok=put('localStorage',key,'1');remove('localStorage',key);return ok}
function backup(action,record){
 return new Promise(resolve=>{
  let timer=setTimeout(()=>resolve(null),1800),request;
  const done=v=>{clearTimeout(timer);resolve(v)};
  try{
   if(!window.indexedDB)return done(null);
   request=window.indexedDB.open(DB,1);
   request.onupgradeneeded=()=>{const d=request.result;if(!d.objectStoreNames.contains('sessions'))d.createObjectStore('sessions')};
   request.onerror=request.onblocked=()=>done(null);
   request.onsuccess=()=>{
    const d=request.result;
    try{
     const tx=d.transaction('sessions',action==='get'?'readonly':'readwrite'),s=tx.objectStore('sessions');
     let result=null;
     const q=s.get('current');
     q.onsuccess=()=>{
      const old=q.result;
      if(action==='get')result=old||null;
      else if(action==='put'){
       if(record.at>logoutAt()&&(!old||old.at<=record.at)){s.put(record,'current');result=true;}
      }else if(action==='delete'&&(!record||old?.token===record.token||old?.at<=record.at)){
       s.delete('current');result=true;
      }
     };
     tx.oncomplete=()=>{d.close();done(result)};
     tx.onerror=tx.onabort=()=>{d.close();done(null)};
    }catch(_){d.close();done(null)}
   };
  }catch(_){done(null)}
 });
}
function persist(token,{fresh=false}={}){
 credential=token;
 const existing=read('localStorage',KEY);
 // No expulsar una pestaña activa cuando otro usuario o pestaña inicia sesión.
 let local=existing===token;
 if(fresh||!isToken(existing))local=put('localStorage',KEY,token);
 put('sessionStorage',TAB,token);
 if(local)badge('Sesión guardada','No se solicitará el PIN por inactividad. El acceso sigue sujeto a los permisos.',true);
 else badge('Sesión activa','Intentando guardar una copia persistente para recuperar la pestaña.');
 const g=generation,at=Date.now();
 if((fresh||!isToken(existing)||existing===token)&&canRecordLogout()){
  void backup('put',{token,at}).then(ok=>{
   if(ending||generation!==g||credential!==token)return;
   backupOK=!!ok;
   if(local||backupOK)badge('Sesión guardada','Token revocable guardado en este navegador.',true);
   else badge('Sesión activa · almacenamiento limitado','La sesión sigue activa; al cerrar o descargar la pestaña el navegador puede pedir el PIN.');
  });
 }
}
async function revoke(token){
 const c=client();if(!c||!isToken(token))return !isToken(token);
 let timer;
 try{const r=await Promise.race([c.rpc('ct_porteria_session_close_r1',{p_token:token}),new Promise(resolve=>{timer=setTimeout(()=>resolve(null),3000)})]);return !!r&&!r.error&&r.data?.ok===true}
 catch(_){return false}finally{clearTimeout(timer)}
}
async function issue(raw){
 if(ending||issuing||!isPin(raw)||credential!==raw)return;
 const c=client();if(!c)return;
 issuing=true;lastAttempt=Date.now();const g=generation;let token='';
 try{
  const r=await c.rpc('ct_porteria_session_open_r1',{p_pin:raw});
  if(r.error||!isToken(r.data?.token))throw Error('No se pudo crear el token de sesión.');
  token=r.data.token;
  if(ending||g!==generation||credential!==raw){void revoke(token);return}
  // Comprobar que el servidor acepta el token ANTES de sustituir la credencial válida.
  const v=await c.rpc('ct_porteria_rights',{p_pin:token});
  if(ending||g!==generation||credential!==raw){void revoke(token);return}
  if(v.error||v.data?.can_view!==true)throw Error('El servidor no ha validado el token.');
  if(typeof pin==='undefined'||pin!==raw){void revoke(token);return}
  pin=token;persist(token,{fresh:true});const f=document.getElementById('pin');if(f)f.value='';
 }catch(_){
  if(token)void revoke(token);
  if(!ending&&g===generation)badge('Sesión activa · guardado pendiente','Conservamos la sesión actual y reintentamos. Si persiste, comparte una captura de este indicador.');
 }finally{issuing=false}
}
function save(value){
 if(ending)return;
 if(isToken(value)){
  if(value===credential||value===stored())persist(value);
  return;
 }
 if(!isPin(value))return;
 const old=credential;generation++;
 if(isToken(old)){remove('localStorage',KEY,old);remove('sessionStorage',TAB,old);void backup('delete',{token:old,at:0});void revoke(old)}
 credential=String(value);base.save(value);lastAttempt=0;
 badge('Guardando sesión…','Validando un token permanente en Supabase.');
 void issue(credential);
}
async function end({notify=false,interactive=false,reason='',remote=false}={}){
 if(ending)return;ending=true;generation++;
 const old=isToken(credential)?credential:stored();credential='';
 if(notify)stamp();
 if(isToken(old)){remove('localStorage',KEY,old);remove('sessionStorage',TAB,old)}
 const main=document.getElementById('main'),auth=document.getElementById('auth'),field=document.getElementById('pin');
 if(main)main.hidden=true;if(auth)auth.hidden=false;if(field)field.value='';
 try{if(typeof pin!=='undefined')pin=''}catch(_){}
 base.clear(notify);
 if(reason)put('sessionStorage',NOTICE,reason);
 const outcomes=await Promise.all([backup('delete',notify||remote?{at:logoutAt(),token:old}:{at:0,token:old}),revoke(old)]);
 if(interactive&&!outcomes[1])alert('La sesión se cerró aquí. No fue posible confirmar la revocación en el servidor.');
 location.reload();
}
window.ctNavigationSession={...base,get,save,clear:notify=>{void end({notify:!!notify})}};
window.ctPorteriaSessionR2={close:()=>end({notify:true,interactive:true})};
function setup(){
 const main=document.getElementById('main'),header=document.querySelector('header');if(!main||!header)return;
 const b=document.createElement('span');b.id='ctPorteriaSessionBadgeR2';b.style.cssText='font-size:12px;font-weight:700;color:#ffd486;white-space:normal';b.hidden=main.hidden;
 header.append(b);
 const btn=document.createElement('button');btn.id='ctPorteriaLogoutR1';btn.textContent='Cerrar sesión';btn.type='button';btn.style.cssText='background:#9e2736;color:#fff;border:1px solid #dc6370;border-radius:8px;padding:8px 12px;white-space:nowrap';btn.hidden=main.hidden;
 btn.onclick=()=>{if(confirm('¿Cerrar sesión de Control Portería?'))void end({notify:true,interactive:true})};
 header.append(btn);
 if(typeof MutationObserver!=='undefined')new MutationObserver(()=>{btn.hidden=b.hidden=main.hidden}).observe(main,{attributes:true,attributeFilter:['hidden']});
 const note=read('sessionStorage',NOTICE);if(note){remove('sessionStorage',NOTICE);const e=document.getElementById('status');if(e)e.textContent=note}
 if(isToken(credential))badge('Recuperando sesión…','Validando derechos con Supabase.');
}
async function check(){
 if(ending||checking)return;
 const c=client();if(!c)return;
 const current=credential;
 if(!isToken(current)&&!isPin(current))return;
 checking=true;const g=generation;
 try{
  const r=await c.rpc('ct_porteria_rights',{p_pin:current});
  if(ending||g!==generation||credential!==current)return;
  if(r.error||typeof r.data?.can_view!=='boolean')return; // red / respuesta no válida: conservar sesión
  if(r.data.can_view===false){void end({reason:'Sesión finalizada: el usuario, PIN o permiso de acceso cambió.'});return}
  if(typeof rights!=='undefined'&&typeof applyPorteriaRights==='function'&&!document.getElementById('main')?.hidden&&
     (rights.can_edit!==r.data.can_edit||rights.is_admin!==r.data.is_admin)){
    applyPorteriaRights(r.data);
    if(typeof refresh==='function')void refresh();
  }
  if(isPin(current)){
   if(document.getElementById('main')?.hidden&&!document.getElementById('pin')?.value&&typeof login==='function')await login();
   else if(!issuing&&Date.now()-lastAttempt>=12000)void issue(current);
   return;
  }
  const main=document.getElementById('main');
  if(main?.hidden&&!document.getElementById('pin')?.value&&typeof login==='function')await login();
 }catch(_){}finally{checking=false}
}
// Si el navegador descartó/recargó la pestaña, recuperar la copia persistente
// antes de pedir un PIN. Se verifica con Supabase antes de mostrar datos.
async function recover(){
 if(ending||credential||base.get()||!canRecordLogout())return;
 const g=generation,l=logoutAt(),record=await backup('get');
 if(ending||credential||base.get()||generation!==g||!isToken(record?.token)||!Number.isFinite(record.at)||record.at<=Math.max(l,logoutAt()))return;
 credential=record.token;
 const status=document.getElementById('status');if(status)status.textContent='Recuperando sesión guardada…';
 void check();
}
if(channel)channel.onmessage=e=>{if(e.data==='logout')void end({remote:true})};
window.addEventListener('message',e=>{if(e.origin===location.origin&&e.data?.type==='CT_SSO_LOGOUT_V1')void end({remote:true})});
window.addEventListener('storage',e=>{
 if(e.key===OUT&&Number(e.newValue)>Number(e.oldValue||0)){void end({remote:true});return}
 // Un cambio de clave de almacenamiento (otra pestaña, limpieza, etc.) no prueba
 // que la sesión en memoria haya sido revocada. Solo el servidor lo confirma.
 if(e.key===KEY||e.key===null)void check();
});
const resume=()=>{if(!credential)void recover();else void check()};
window.addEventListener('online',resume);
window.addEventListener('pageshow',resume);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)resume()});
setup();
setTimeout(resume,500);
setTimeout(resume,3000);
setInterval(()=>{const m=document.getElementById('main'),b=document.getElementById('ctPorteriaSessionBadgeR2'),x=document.getElementById('ctPorteriaLogoutR1');if(m&&b&&x)b.hidden=x.hidden=m.hidden;resume()},15000);
})();
