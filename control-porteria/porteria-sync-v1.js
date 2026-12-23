/* Sincronización de lectura con la aplicación independiente Netlify.
   Se incorpora DESPUÉS de porteria.js. No cambia permisos ni la escritura. */
(()=>{
  'use strict';
  const nowCO=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Bogota',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  let last=0;
  function check(force=false){
    if(document.hidden||typeof refresh!=='function'||!window.ctNavigationSession&&typeof ctNavigationSession==='undefined')return;
    const main=document.getElementById('main'),from=document.getElementById('from');
    if(!main||main.hidden||!ctNavigationSession.get())return;
    const recent=!from?.value||from.value>=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Bogota',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(Date.now()-7*86400000));
    if(!force&&!recent)return; // conserva intervalo original de 15 s para histórico largo
    if(!force&&Date.now()-last<3500)return;
    last=Date.now();refresh();
  }
  setInterval(()=>check(false),4000);
  window.addEventListener('online',()=>check(true));
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)check(true)});
})();
