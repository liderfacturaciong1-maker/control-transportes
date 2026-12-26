/* Sesión de navegación entre módulos (misma pestaña / ventanas abiertas desde la app).
   PIN solo en sessionStorage, NUNCA en localStorage; vence a las 8 horas.
   Cada módulo comprueba su autorización con Supabase antes de mostrar datos. */
(()=>{'use strict';
 const KEY='ct_navigation_session_v3', CHANNEL='ct_navigation_logout_v3', RETURN_KEY='ct_navigation_return_once_v1';
 const TTL=8*60*60*1000;
 const valid=p=>/^\d{1,8}$/.test(String(p||''));
 const storage=()=>{try{return window.sessionStorage}catch(_){return null}};
 // Al cerrar sesion voluntariamente, tambien retirar el token exclusivo de Porteria.
 // No cambia la caducidad de 8 horas ni el funcionamiento de los otros modulos.
 function clearPorteriaOnLogout(){
   const k='ct_porteria_session_token_r1',tokens=new Set();
   // Señal explícita para que una recuperación de respaldo no restaure una sesión cerrada.
   try{window.localStorage.setItem('ct_porteria_logout_at_r2',String(Date.now()))}catch(_){}
   try{window.sessionStorage.setItem('ct_porteria_logout_at_r2',String(Date.now()))}catch(_){}
   for(const [kind,key] of [['localStorage',k],['sessionStorage',k+'_tab']]){
     try{const t=window[kind].getItem(key);if(/^ctp1_[0-9a-f]{64}$/.test(t||''))tokens.add(t);window[kind].removeItem(key)}catch(_){}
   }
   const config=window.APP_CONFIG;
   if(!config?.SUPABASE_URL||!config?.SUPABASE_ANON_KEY)return;
   for(const t of tokens)try{
     void fetch(config.SUPABASE_URL.replace(/\/$/,'')+'/rest/v1/rpc/ct_porteria_session_close_r1',{
       method:'POST',headers:{apikey:config.SUPABASE_ANON_KEY,Authorization:'Bearer '+config.SUPABASE_ANON_KEY,'Content-Type':'application/json'},
       body:JSON.stringify({p_token:t}),keepalive:true
     }).catch(()=>{});
   }catch(_){}
 }
 function clear(notify=false){if(notify)clearPorteriaOnLogout();try{storage()?.removeItem(KEY);storage()?.removeItem(RETURN_KEY)}catch(_){}if(notify){try{new BroadcastChannel(CHANNEL).postMessage('logout')}catch(_){}}}
 function get(){try{const raw=storage()?.getItem(KEY);if(!raw)return '';const s=JSON.parse(raw);if(!valid(s.pin)||!Number.isFinite(s.until)||Date.now()>s.until){clear();return ''}return s.pin}catch(_){clear();return ''}}
 function save(pin){if(!valid(pin))return;try{storage()?.setItem(KEY,JSON.stringify({pin:String(pin),until:Date.now()+TTL}))}catch(_){}}
 try{const bc=new BroadcastChannel(CHANNEL);bc.onmessage=e=>{if(e.data==='logout'){clear();if(get()=== '' && document.getElementById('logout') && !document.getElementById('logout').classList.contains('hidden'))location.reload()}}}catch(_){}
 function markReturn(){try{storage()?.setItem(RETURN_KEY,'1')}catch(_){}}
 function consumeReturn(){try{const v=storage()?.getItem(RETURN_KEY)==='1';storage()?.removeItem(RETURN_KEY);return v}catch(_){return false}}
 // A return from a module to the root may restore a validated navigation session.
 document.addEventListener('click',event=>{
   const a=event.target.closest?.('a[href]');if(!a)return;
   try{const u=new URL(a.href,location.href);
     if(u.origin===location.origin&&u.pathname.replace(/\/index\.html$/,'/')==='/'&&location.pathname!=='/'&&location.pathname!=='/index.html') markReturn();
   }catch(_){}
 },true);
 window.ctNavigationSession={get,save,clear,markReturn,consumeReturn};
})();
