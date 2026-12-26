/* Dashboard de Control Portería - adaptación de la aplicación propia de Netlify.
 * Cargar DESPUÉS de porteria.js y sus complementos. Sin cambios de base de datos. */
(()=>{
'use strict';
const panel=document.querySelector('[data-panel="dashboard"]');
if(!panel||document.getElementById('ctDashR1')||typeof renderHistory!=='function'||typeof refresh!=='function'||typeof archive==='undefined'||typeof data==='undefined'||typeof hist==='undefined'||typeof rpc!=='function')return;
const required=['from','to','type','shift','condition','search','kpis','averages','history','chart','excel'];
if(required.some(id=>!document.getElementById(id)))return;
const $=id=>document.getElementById(id),q=(s,r=panel)=>r.querySelector(s),qa=(s,r=panel)=>Array.from(r.querySelectorAll(s));
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text??'');if(cls)n.className=cls;return n};
const btn=(text,fn,cls='ctd-btn')=>{const b=el('button',text,cls);b.type='button';b.onclick=fn;return b;};
const legacy=el('div');legacy.id='ctDashLegacy';legacy.hidden=true;legacy.append(...Array.from(panel.childNodes));panel.append(legacy);
const root=el('div',undefined,'ctd-root');root.id='ctDashR1';
const kinds=['T1','T2','Socio','Otro'],cards=kinds.map(k=>'<div><div class="ctd-label">'+k+'</div><strong id="ctdAct'+k+'">0</strong></div>').join('');
const metric=k=>'<div class="ctd-card ctd-metric"><div class="ctd-label">'+k+' · Tiempo de atención</div><strong id="ctdAvg'+k+'">00:00:00</strong><small id="ctdCount'+k+'">Atendidos: 0</small></div>';
const tableHTML=(id,headers)=>'<div class="ctd-tablewrap"><table class="ctd-table"><thead><tr>'+headers.map(t=>'<th>'+t+'</th>').join('')+'</tr></thead><tbody id="'+id+'"></tbody></table></div>';
const historyHeaders=['Tipo','DT','Placa','Fecha','Hora ingreso','Hora salida','Tiempo de atención','Cambio de placa','Placa en documento','Condición','Canal','Turno'];
root.innerHTML=`
<div class="ctd-bar"><div><small>CONTROL PORTERÍA</small><b>Control y sincronización</b></div><div class="ctd-actions"><button id="ctdAdmin" type="button" class="ctd-btn" hidden>⚙ Administración / Placas</button><button id="ctdSync" type="button" class="ctd-btn">↻ Sincronizar ahora</button></div></div>
<section class="ctd-zone ctd-bay" id="ctdBay"><h2>Vehículos en bahía</h2>
<div class="ctd-grid ctd-baygrid"><div class="ctd-card ctd-maincard"><span class="ctd-icon" aria-hidden="true">🚚</span><div><div class="ctd-label">Vehículos en bahía</div><strong id="ctdActTotal">0</strong><small id="ctdActBreak"></small></div></div><div class="ctd-card ctd-split ctd-four">${cards}</div></div>
${tableHTML('ctdActRows',['Tipo','Placa','Canal','Hora ingreso','Tiempo en bahía'])}</section>
<section class="ctd-zone ctd-pending" id="ctdPending"><h2>Pendientes por cargar · T2</h2>
<div class="ctd-grid ctd-pendinggrid"><div class="ctd-card ctd-maincard ctd-gold"><span class="ctd-icon" aria-hidden="true">🚛</span><div><div class="ctd-label">Vehículos pendientes por cargar</div><strong id="ctdPendTotal">0</strong></div></div>
<div class="ctd-card ctd-split ctd-three"><div><div class="ctd-label">Estacas</div><strong id="ctdEstacas">0</strong></div><div><div class="ctd-label">Retorno</div><strong id="ctdRetorno">0</strong></div><div><div class="ctd-label">Novedad</div><strong id="ctdNovedad">0</strong></div></div><div class="ctd-card ctd-mini"><div class="ctd-label">En bahía</div><strong id="ctdInBay">0</strong></div></div>
<div class="ctd-toolbar"><label class="ctd-search"><span aria-hidden="true">⌕</span><input id="ctdPendingSearch" type="search" placeholder="Buscar por placa o DT..." aria-label="Buscar pendientes por placa o DT"><button type="button" class="ctd-clear" id="ctdClearPending" aria-label="Limpiar búsqueda" hidden>×</button></label><small id="ctdPendingCount">0 pendientes</small></div>
${tableHTML('ctdPendRows',['Orden','DT','Canal','Placa','Fecha','Observación','Estado','Hora ingreso','Tiempo en bahía','Acción'])}</section>
<section class="ctd-zone ctd-loaded" id="ctdLoaded"><div class="ctd-titlebar"><h2>Vehículos cargados</h2><details class="ctd-export"><summary>Descargar Excel ▾</summary><div class="ctd-exportmenu" id="ctdExportMenu"><button type="button" data-ctd-export="xlsx-filtered">Excel · filtros actuales</button><button type="button" data-ctd-export="xlsx-all">Excel · todo el historial</button><button type="button" data-ctd-export="csv-filtered">CSV · filtros actuales</button><button type="button" data-ctd-export="csv-all">CSV · todo el historial</button></div></details></div>
<div class="ctd-filters">
<div class="ctd-filter"><div class="ctd-label">Rango de fechas</div><div class="ctd-date"><label>Desde<span id="ctdFromSlot"></span></label><label>Hasta<span id="ctdToSlot"></span></label><button id="ctdToday" class="ctd-today" type="button">Hoy</button></div></div>
<div class="ctd-filter"><div class="ctd-label">Tipo</div><div class="ctd-chips" id="ctdType"></div></div>
<div class="ctd-filter"><div class="ctd-label">Turno</div><div class="ctd-chips" id="ctdShift"></div></div>
<div class="ctd-filter"><div class="ctd-label">Condición de salida</div><div class="ctd-chips" id="ctdCondition"></div></div>
<div class="ctd-filter"><div class="ctd-label">Canal</div><div class="ctd-chips" id="ctdChannel"></div></div>
</div><p class="ctd-note" id="ctdRange" role="status"></p>
<div class="ctd-grid ctd-metrics">${kinds.map(metric).join('')}</div>
<div class="ctd-toolbar"><label class="ctd-search"><span aria-hidden="true">⌕</span><input id="ctdLoadedSearch" type="search" placeholder="Buscar placa o DT" aria-label="Buscar historial por placa o DT"><button id="ctdClearLoaded" type="button" class="ctd-clear" aria-label="Limpiar búsqueda" hidden>×</button></label><small id="ctdLoadedCount"></small></div>
${tableHTML('ctdLoadedRows',[...historyHeaders,'Acción'])}
<div class="ctd-page"><small id="ctdPageInfo"></small><button id="ctdPrev" type="button" class="ctd-btn">Anterior</button><button id="ctdNext" type="button" class="ctd-btn">Siguiente</button></div>
<h3>Cargues por hora</h3><p class="ctd-note">Distribución de salidas cargadas · Hora Colombia</p>
<div class="ctd-throughput"><span class="ctd-icon" aria-hidden="true">⚡</span><div><div class="ctd-label">Promedio de vehículos cargados por hora</div><strong id="ctdAvgHour">0,0</strong><small id="ctdHours"></small></div></div>
<div class="ctd-chartwrap"><div class="ctd-chart" id="ctdChart"></div></div>
<p id="ctdExportStatus" class="ctd-note" role="status"></p></section>`;
panel.append(root);
$('ctdFromSlot').append($('from'));$('ctdToSlot').append($('to'));
const tz='America/Bogota',fmtDay=new Intl.DateTimeFormat('en-CA',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit'}),fmtTime=new Intl.DateTimeFormat('es-CO',{timeZone:tz,hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}),fmtHour=new Intl.DateTimeFormat('en-GB',{timeZone:tz,hour:'2-digit',hourCycle:'h23'});
const day=v=>{if(v==null||v==='')return '';if(typeof v==='string'&&/^\d{4}-\d\d-\d\d$/.test(v))return v;const d=new Date(v);if(!Number.isFinite(+d))return '';const p=Object.fromEntries(fmtDay.formatToParts(d).map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day};
const today=()=>day(Date.now()),displayDay=v=>{const s=day(v);return s?s.split('-').reverse().join('/'):'—'};
const clock=v=>{const d=new Date(v);return v&&Number.isFinite(+d)?fmtTime.format(d):'—'},hour=v=>Number(fmtHour.format(new Date(v)));
const seconds=m=>{const a=Date.parse(m.ingreso),b=m.salida?Date.parse(m.salida):Date.now();return Number.isFinite(a)&&Number.isFinite(b)?Math.max(0,Math.floor((b-a)/1000)):0};
const dur=n=>{n=Math.max(0,Math.floor(n||0));return [Math.floor(n/3600),Math.floor(n/60)%60,n%60].map(x=>String(x).padStart(2,'0')).join(':')};
const shift=m=>{const h=hour(m.salida);return h<6||h>=22?'22 - 6':h<14?'6 - 14':'14 - 22'};
const norm=v=>String(v??'').trim().toUpperCase().replace(/[^A-Z0-9]/g,'').replace(/^CO(?=[A-Z]{3}[0-9]{3}$)/,'');
const physical=v=>norm(String(v??'').split('-')[0]);
const cond=m=>{let c=String(m.condicion??'').trim();return /^vaci[oó]$/i.test(c)?'Vacío':/^cargado$/i.test(c)?'Cargado':/^directa$/i.test(c)?'Directa':c||(m.tipo==='T1'?'Directa':'')};
const canal=m=>String(m.canal??'').trim()||'Sin canal';
const match=(m,s)=>[m.placa,m.dt,m.placa_documento].some(v=>String(v??'').toUpperCase().includes(s));
const set=(id,v)=>{$(id).textContent=String(v??'')};
const visible=(scope,key)=>archive.visible(scope,key);
const f={type:'',shift:'',condition:'',channel:''};const PAGE=100;
let page=0,filtered=[],exporting=false,loadedFrom=null,loadedData=null,requesting=false,queued=false,rangeError='',retryTimer=null;
const safeHistory=m=>!!m.salida&&!!day(m.salida)&&visible('dashboard',m.id);
function selectedHistory(rows,all=false){
 const from=$('from').value,to=$('to').value,s=$('ctdLoadedSearch').value.trim().toUpperCase();
 return window.ctPorteriaHymR1.group(rows.filter(safeHistory),'dt').filter(m=>(all||(day(m.salida)>=from&&day(m.salida)<=to&&(!f.type||m.tipo===f.type)&&(!f.shift||shift(m)===f.shift)&&(!f.condition||cond(m)===f.condition)&&(!f.channel||canal(m)===f.channel)&&match(m,s)))).sort((a,b)=>Date.parse(b.salida)-Date.parse(a.salida)||String(b.id).localeCompare(String(a.id),undefined,{numeric:true}));
}
const hrow=m=>[m.tipo,m.dt||'',m.placa,displayDay(m.salida),clock(m.ingreso),clock(m.salida),dur(seconds(m)),m.placa_documento?(physical(m.placa_documento)!==physical(m.placa)?'Sí':'No'):(m.tipo==='T1'?'—':'No'),m.placa_documento||'',cond(m),m.canal||'',shift(m)];
function table(id,rows,num){
 const body=$(id),frag=document.createDocumentFragment();
 if(!rows.length){const tr=el('tr'),td=el('td','No hay coincidencias para la búsqueda.','ctd-empty');td.colSpan=num;tr.append(td);frag.append(tr);}
 for(const row of rows){const tr=el('tr');for(const value of row){const td=el('td');if(value instanceof Node)td.append(value);else td.textContent=String(value??'—');tr.append(td)}frag.append(tr)}
 body.replaceChildren(frag);
}
function liveClock(m){const s=el('span',dur(seconds(m)),'ctd-clock');s.dataset.ctdIngreso=m.ingreso;s.classList.toggle('ctd-late',seconds(m)>=1800);return s}
function editObservation(m){
 if(!rights.can_edit)return;
 const dialog=el('dialog',undefined,'ctd-obsdialog');dialog.setAttribute('aria-label','Editar observación');
 const title=el('h3','Editar observación'),info=el('p',m.dt+' · '+m.placa),input=el('textarea');input.maxLength=200;input.value=m.observacion||'';input.setAttribute('aria-label','Observación');
 const quick=el('div',undefined,'ctd-quick');for(const v of ['','Estaca','Retorno','HYM','Urban','Tenerife','Varado','Sin llaves'])quick.append(btn(v||'Sin observación',()=>{input.value=v},'ctd-chip'));
 const actions=el('div',undefined,'ctd-obsactions'),cancel=btn('Cancelar',()=>dialog.close()),save=btn('Guardar observación',async()=>{
  if(!rights.can_edit||save.disabled)return;save.disabled=cancel.disabled=true;
  try{if(await mutate('observation',{dt:m.dt,observacion:input.value.slice(0,200)}))dialog.close();}
  finally{save.disabled=cancel.disabled=false;}
 },'ctd-save');
 actions.append(cancel,save);dialog.append(title,info,input,quick,actions);root.append(dialog);
 dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.addEventListener('cancel',e=>{if(save.disabled)e.preventDefault()});
 if(typeof dialog.showModal==='function')dialog.showModal();else{dialog.remove();const reason=prompt('Observación · '+m.dt+' · '+m.placa,m.observacion||'');if(reason!==null)void mutate('observation',{dt:m.dt,observacion:reason.slice(0,200)})}
}
function chipGroup(id,key,values){
 const host=$(id),selected=f[key];const stamp=JSON.stringify([values,selected]);if(host.dataset.stamp===stamp)return;host.dataset.stamp=stamp;
 host.replaceChildren(...values.map(value=>{const b=btn(value||'Todos',()=>{f[key]=value;page=0;paint()},'ctd-chip'+(selected===value?' is-active':''));b.setAttribute('aria-pressed',String(selected===value));return b}));
}
function rangeValid(){return !!$('from').value&&!!$('to').value&&$('from').value<=$('to').value}
function rangeReady(){return rangeValid()&&!!loadedFrom&&loadedFrom<=$('from').value&&loadedData===data&&!rangeError}
function refreshControls(){
 const ready=rangeReady()&&!exporting;
 for(const b of qa('[data-ctd-export]'))b.disabled=exporting||(!b.dataset.ctdExport.endsWith('-all')&&!ready);
 $('ctdSync').disabled=requesting||exporting;
}
function paint(){
 if(!data||!Array.isArray(data.mov)||!Array.isArray(data.pending))return;
 const active=data.mov.filter(m=>!m.salida&&visible('operation',m.id)),pend=data.pending.filter(m=>!m.completado&&visible('pending',m.dt));
 const byPlate=new Map();for(const m of active)if(!byPlate.has(norm(m.placa)))byPlate.set(norm(m.placa),m);
 set('ctdActTotal',active.length);for(const k of kinds)set('ctdAct'+k,active.filter(m=>m.tipo===k).length);
 set('ctdActBreak',kinds.map(k=>k+': '+active.filter(m=>m.tipo===k).length).join(' · '));
 table('ctdActRows',active.map(m=>[m.tipo,m.placa,m.canal||'—',clock(m.ingreso),liveClock(m)]),5);
 set('ctdPendTotal',pend.length);set('ctdEstacas',pend.filter(m=>/estaca/i.test((m.observacion||'')+' '+(m.canal||''))).length);set('ctdRetorno',pend.filter(m=>/retorno/i.test(m.observacion||'')).length);set('ctdNovedad',pend.filter(m=>String(m.observacion||'').trim()&&!/estaca|retorno/i.test(m.observacion||'')).length);set('ctdInBay',pend.filter(m=>byPlate.has(norm(m.placa))).length);
 const qv=$('ctdPendingSearch').value.trim().toUpperCase(), pp=pend.map((m,i)=>({m,i})).filter(o=>match(o.m,qv));
 set('ctdPendingCount',pp.length+' de '+pend.length+' pendientes');$('ctdClearPending').hidden=!qv;
 table('ctdPendRows',pp.map(({m,i})=>{const a=byPlate.get(norm(m.placa));const b=btn(m.observacion||'Editar',()=>editObservation(m),'ctd-observation');b.disabled=!rights.can_edit;return [i+1,m.dt,m.canal||'—',m.placa,displayDay(m.fecha),b,a?el('span','En bahía','ctd-state in-bay'):el('span','Pendiente','ctd-state'),a?clock(a.ingreso):'—',a?liveClock(a):'—',archive.rowDelete('pending',m.dt)]}),10);
 archive.controls($('ctdPending'),'pending',pend.map(m=>m.dt),true);
 chipGroup('ctdType','type',['',...kinds]);chipGroup('ctdShift','shift',['','22 - 6','6 - 14','14 - 22']);chipGroup('ctdCondition','condition',['','Cargado','Vacío','Directa']);
 const channels=[...new Set(data.mov.filter(safeHistory).map(canal))].sort((a,b)=>a.localeCompare(b,'es',{numeric:true}));if(f.channel&&!channels.includes(f.channel))channels.push(f.channel);chipGroup('ctdChannel','channel',['',...channels]);
 const available=rangeReady(), validRange=rangeValid();
 filtered=available?selectedHistory(data.mov):[];hist=filtered;
 const note=!validRange?'Selecciona un rango de fechas válido.':rangeError?'No se pudo confirmar el rango. '+rangeError:!available?'Consultando el rango seleccionado…':'Salidas registradas desde '+displayDay($('from').value)+' hasta '+displayDay($('to').value)+' · Hora Colombia';
 set('ctdRange',note);$('ctdRange').classList.toggle('ctd-error',!validRange||!!rangeError);
 const pages=Math.max(1,Math.ceil(filtered.length/PAGE));page=Math.max(0,Math.min(page,pages-1));
 set('ctdLoadedCount',filtered.length+' vehículos');$('ctdClearLoaded').hidden=!$('ctdLoadedSearch').value;
 const rows=filtered.slice(page*PAGE,(page+1)*PAGE);
 table('ctdLoadedRows',rows.map(m=>[...hrow(m),archive.rowDelete('dashboard',m.hym_member_ids||m.id)]),13);
 set('ctdPageInfo','Página '+(page+1)+' de '+pages+' · '+filtered.length+' registros');$('ctdPrev').disabled=page===0;$('ctdNext').disabled=page+1>=pages;
 archive.controls($('ctdLoaded'),'dashboard',filtered.flatMap(m=>m.hym_member_ids||[String(m.id)]),true);
 for(const k of kinds){const rr=filtered.filter(m=>m.tipo===k);set('ctdAvg'+k,dur(rr.length?rr.reduce((s,m)=>s+seconds(m),0)/rr.length:0));set('ctdCount'+k,'Atendidos: '+rr.length)}
 const bars=Array(24).fill(0),loaded=filtered.filter(m=>cond(m)==='Cargado');for(const m of loaded)bars[hour(m.salida)]++;const activeHours=new Set(loaded.map(m=>day(m.salida)+' '+hour(m.salida))).size;
 set('ctdAvgHour',(activeHours?loaded.length/activeHours:0).toLocaleString('es-CO',{minimumFractionDigits:1,maximumFractionDigits:1}));set('ctdHours','Cargados: '+loaded.length+' · Horas activas: '+activeHours);
 const max=Math.max(1,...bars);$('ctdChart').replaceChildren(...bars.map((v,i)=>{const b=el('div',undefined,'ctd-barcol'),bfill=el('i');bfill.style.height=(v/max*120)+'px';b.append(el('strong',v),bfill,el('small',String(i).padStart(2,'0')));b.title=String(i).padStart(2,'0')+':00 · '+v+' cargados';return b}));
 $('ctdAdmin').hidden=!rights.is_admin;refreshControls();
}
const nativeRefresh=refresh;
function retryRange(){clearTimeout(retryTimer);retryTimer=setTimeout(()=>{if(!$('main').hidden&&rangeValid()&&(queued||(!rangeReady()&&!rangeError)))void refresh()},400)}
refresh=async function(...args){
 if(typeof busy!=='undefined'&&busy){queued=true;retryRange();return;}
 const from=$('from').value||today(),oldData=data;requesting=true;queued=false;refreshControls();
 try{await nativeRefresh.apply(this,args);if(data!==oldData){loadedFrom=from;loadedData=data;rangeError='';}else if(!loadedFrom||loadedFrom>$('from').value){rangeError='Revisa la conexión y pulsa Sincronizar ahora.'}}
 finally{requesting=false;paint();if(queued)retryRange();}
};
// Original rendering continues for Operación y Pendientes; its last step now paints this dashboard.
renderHistory=()=>{if(data!==loadedData&&loadedFrom&&$('from').value>=loadedFrom&&!requesting)loadedData=data;paint()};
function rangeChange(){page=0;rangeError='';if(rangeValid()){if(!loadedFrom||loadedFrom>$('from').value){queued=true;void refresh()}else paint()}else paint()}
$('from').onchange=rangeChange;$('to').onchange=rangeChange;
$('ctdToday').onclick=()=>{$('from').value=$('to').value=today();rangeChange()};
$('ctdPendingSearch').oninput=()=>paint();$('ctdLoadedSearch').oninput=()=>{page=0;paint()};
$('ctdClearPending').onclick=()=>{$('ctdPendingSearch').value='';paint()};$('ctdClearLoaded').onclick=()=>{$('ctdLoadedSearch').value='';page=0;paint()};
$('ctdPrev').onclick=()=>{page--;paint()};$('ctdNext').onclick=()=>{page++;paint()};
$('ctdSync').onclick=()=>{rangeError='';void refresh()};$('ctdAdmin').onclick=()=>{if(rights.is_admin)showTab('admin')};
const dlName=mode=>'Control_Porteria_'+(mode.endsWith('-all')?'Historial_completo':$('from').value+'_al_'+$('to').value);
async function exportHistory(mode){
 if(exporting)return;if(!mode.endsWith('-all')&&!rangeReady())return;
 exporting=true;refreshControls();q('.ctd-export').open=false;set('ctdExportStatus','Preparando descarga…');const session=ctNavigationSession.get();
 try{
  if(!session)throw Error('Inicia sesión.');
  let rows=filtered.slice();
  if(mode.endsWith('-all')){const r=await rpc('list',{desde:'1900-01-01'});if(!Array.isArray(r?.mov))throw Error('No se pudo consultar el historial completo.');rows=selectedHistory(r.mov,true);}
  if(!ctNavigationSession.get()||ctNavigationSession.get()!==session)throw Error('La sesión cambió. Vuelve a intentar.');
  const matrix=[historyHeaders,...rows.map(hrow)],name=dlName(mode);
  if(mode.startsWith('xlsx')){if(typeof XLSX==='undefined')throw Error('Excel no está disponible. Usa CSV.');const wb=XLSX.utils.book_new(),ws=XLSX.utils.aoa_to_sheet(matrix);ws['!cols']=historyHeaders.map((h,i)=>({wch:i===1?Math.min(72,rows.reduce((max,m)=>Math.max(max,String(m.dt||'').length),17)):[12,17,15,14,15,15,21,17,22,13,12,13][i]}));XLSX.utils.book_append_sheet(wb,ws,'Portería');XLSX.writeFile(wb,name+'.xlsx')}
  else{const csv=matrix.map(r=>r.map(x=>{let s=String(x??'');if(/^[=+@-]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'}).join(';')).join('\r\n');const url=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'}));const a=el('a');a.href=url;a.download=name+'.csv';a.hidden=true;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)}
  set('ctdExportStatus','Descarga generada: '+rows.length+' movimientos.');
 }catch(e){set('ctdExportStatus','No se pudo exportar: '+e.message)}
 finally{exporting=false;refreshControls()}
}
qa('[data-ctd-export]').forEach(b=>b.onclick=()=>void exportHistory(b.dataset.ctdExport));
document.querySelector('[data-tab="dashboard"]')?.addEventListener('click',()=>{paint();if(!rangeReady()&&rangeValid()){rangeError='';void refresh()}});
setInterval(()=>{if(panel.hidden||$('main').hidden)return;for(const e of qa('[data-ctd-ingreso]')){const t=seconds({ingreso:e.dataset.ctdIngreso});e.textContent=dur(t);e.classList.toggle('ctd-late',t>=1800)}},1000);
if(data.mov.length||data.pending.length){loadedFrom=$('from').value||today();loadedData=data}
paint();
})();
