/* Portería: sesión persistente por navegador mediante token revocable.
   Cargar DESPUÉS de ../ct-session.js y ANTES de porteria.js.
   No modifica las sesiones de los demás módulos ni guarda el PIN en localStorage. */
(()=>{
'use strict';
if(!/^\/control-porteria\/(?:index\.html)?$/.test(location.pathname)||window.ctPorteriaSessionR1)return;
const base=window.ctNavigationSession;
if(!base)return;
const KEY='ct_porteria_session_token_r1',TAB=KEY+'_tab',CHANNEL='ct_navigation_logout_v3';
const NOTICE='ct_porteria_session_notice_r1',isToken=t=>/^ctp1_[0-9a-f]{64}$/.test(String(t||''));
const isPin=p=>/^\d{1,8}$/.test(String(p||''));
const read=(name,key)=>{try{return window[name].getItem(key)||''}catch(_){return ''}};
const put=(name,key,value)=>{try{window[name].setItem(key,value);return window[name].getItem(key)===value}catch(_){return false}};
const remove=(name,key,expected)=>{try{if(!expected||window[name].getItem(key)===expected)window[name].removeItem(key)}catch(_){}};
const stored=()=>{const persistent=read('localStorage',KEY),tab=read('sessionStorage',TAB);return isToken(persistent)?persistent:isToken(tab)?tab:''};
let credential=stored(),generation=0,issuing=false,checking=false,ending=false,lastAttempt=0;
let channel;try{channel=new BroadcastChannel(CHANNEL)}catch(_){}
function client(){try{if(typeof db!=='undefined'&&db?.rpc)return db}catch(_){}return null}
function get(){
 if(ending)return '';
 if(isToken(credential)||isPin(credential))return credential;
 return base.get()||'';
}
function saveToken(token){
 credential=token;
 const persisted=put('localStorage',KEY,token);
 if(persisted)remove('sessionStorage',TAB);else put('sessionStorage',TAB,token);
 const btn=document.getElementById('ctPorteriaLogoutR1');
 if(btn)btn.title=persisted?'Cierra esta sesión en el navegador':'El navegador bloquea el almacenamiento permanente; la sesión puede perderse al cerrarlo.';
}
async function revoke(token){
 const c=client();if(!c||!isToken(token))return !isToken(token);
 let timer;
 try{
  const timeout=new Promise(resolve=>{timer=setTimeout(()=>resolve(null),3000)});
  const r=await Promise.race([c.rpc('ct_porteria_session_close_r1',{p_token:token}),timeout]);
  return !!r&&!r.error&&r.data?.ok===true;
 }catch(_){return false}finally{clearTimeout(timer)}
}
async function issue(raw){
 if(ending||issuing||!isPin(raw)||credential!==raw)return;
 const c=client();if(!c)return;
 issuing=true;lastAttempt=Date.now();const g=generation;
 let newToken='';
 try{
  const r=await c.rpc('ct_porteria_session_open_r1',{p_pin:raw});
  if(r.error||!isToken(r.data?.token))throw Error('No se pudo crear la sesión persistente.');
  newToken=r.data.token;
  if(g!==generation||ending||credential!==raw){void revoke(newToken);return;}
  // Porteria.js conserva una variable de credencial para sus RPC.
  // Sustituirla únicamente cuando sigue siendo la del ingreso verificado.
  if(typeof pin==='undefined'||pin!==raw){void revoke(newToken);return;}
  pin=newToken;saveToken(newToken);
  const field=document.getElementById('pin');if(field)field.value='';
 }catch(e){
  // Una falla de red no cierra una sesión que ya fue validada.
  // El PIN queda únicamente en la memoria de tiempo de ejecución.
  if(g===generation&&!ending){
   const btn=document.getElementById('ctPorteriaLogoutR1');
   if(btn)btn.title='Sesión activa. Se reintentará guardar al recuperar la conexión.';
  }
 }finally{issuing=false}
}
function save(value){
 if(ending)return;
 if(isToken(value)){
  // La llamada ocurre después de que Porteria valida permisos en Supabase.
  if(value===credential||value===stored())saveToken(value);
  return;
 }
 if(!isPin(value))return;
 const old=credential;generation++;
 if(isToken(old)){
  remove('localStorage',KEY,old);remove('sessionStorage',TAB,old);
  void revoke(old);
 }
 credential=String(value);base.save(value);lastAttempt=0;
 void issue(credential);
}
async function end({notify=false,interactive=false,reason='',skipRevoke=false}={}){
 if(ending)return;
 ending=true;generation++;
 const old=isToken(credential)?credential:stored();
 credential='';
 if(isToken(old)){remove('localStorage',KEY,old);remove('sessionStorage',TAB,old);}
 // Bloquea la operación inmediatamente antes de la solicitud de revocación.
 const main=document.getElementById('main'),auth=document.getElementById('auth'),field=document.getElementById('pin');
 if(main)main.hidden=true;if(auth)auth.hidden=false;if(field)field.value='';
 try{if(typeof pin!=='undefined')pin=''}catch(_){}
 base.clear(notify);
 if(reason)put('sessionStorage',NOTICE,reason);
 const ok=skipRevoke?true:await revoke(old);
 if(interactive&&!ok)alert('La sesión se cerró en este dispositivo. No se pudo confirmar la revocación en el servidor; si era un equipo compartido, cambia el PIN.');
 location.reload();
}
window.ctNavigationSession={...base,get,save,clear:notify=>{void end({notify:!!notify});}};
window.ctPorteriaSessionR1={close:()=>end({notify:true,interactive:true})};
function setup(){
 const main=document.getElementById('main'),header=document.querySelector('header');
 if(!main||!header)return;
 const btn=document.createElement('button');btn.id='ctPorteriaLogoutR1';btn.type='button';btn.textContent='Cerrar sesión';
 btn.style.cssText='background:#9e2736;color:#fff;border:1px solid #dc6370;border-radius:8px;padding:8px 12px;white-space:nowrap';
 btn.hidden=main.hidden;btn.onclick=()=>{if(confirm('¿Cerrar sesión de Control Portería?'))void end({notify:true,interactive:true});};
 header.append(btn);
 if(typeof MutationObserver!=='undefined')new MutationObserver(()=>{btn.hidden=main.hidden}).observe(main,{attributes:true,attributeFilter:['hidden']});
 const notice=read('sessionStorage',NOTICE);if(notice){remove('sessionStorage',NOTICE);const status=document.getElementById('status');if(status)status.textContent=notice;}
}
async function check(){
 if(ending||checking)return;
 const current=credential;
 if(isPin(current)){if(!issuing&&Date.now()-lastAttempt>=20000)void issue(current);return;}
 if(!isToken(current))return;
 const c=client();if(!c)return;
 checking=true;const g=generation;
 try{
  const r=await c.rpc('ct_porteria_rights',{p_pin:current});
  if(ending||g!==generation||credential!==current)return;
  if(r.error)return; // red o servidor temporalmente indisponible = no cerrar.
  if(r.data?.can_view!==true){
   void end({reason:'Sesión finalizada: el PIN o el permiso de acceso cambió.'});
   return;
  }
  // En móvil, el sistema puede suspender o descargar la pestaña.
  // Si el inicio automático falló por estar sin red, recuperarlo al volver.
  if(document.getElementById('main')?.hidden&&!document.getElementById('pin')?.value&&typeof login==='function')await login();
 }catch(_){}finally{checking=false}
}
if(channel)channel.onmessage=e=>{if(e.data==='logout')void end({skipRevoke:false})};
window.addEventListener('message',e=>{if(e.origin===location.origin&&e.data?.type==='CT_SSO_LOGOUT_V1')void end({skipRevoke:false})});
window.addEventListener('storage',e=>{
 if(e.key===KEY&&isToken(credential)&&e.oldValue===credential&&e.newValue!==credential)void end({skipRevoke:false});
 if(e.key===null&&isToken(credential))void end({skipRevoke:false});
});
window.addEventListener('online',()=>void check());
window.addEventListener('pageshow',e=>{if(e.persisted)void check()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)void check()});
setup();
setTimeout(()=>void check(),3000);
setInterval(()=>{const main=document.getElementById('main'),btn=document.getElementById('ctPorteriaLogoutR1');if(btn&&main)btn.hidden=main.hidden;void check()},30000);
})();
