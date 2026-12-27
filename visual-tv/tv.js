'use strict';(()=>{const $=id=>document.getElementById(id), cfg=window.APP_CONFIG||{}, client=window.supabase?.createClient(cfg.SUPABASE_URL,cfg.SUPABASE_ANON_KEY,{auth:{persistSession:false}});let pin='',timer,epoch=0,busy=false,cache={},page=0;const fmt=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Bogota',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});const now=()=>fmt.format(new Date()), today=()=>now().split(' ')[0];const e=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;if(cls)n.className=cls;return n};const rpc=async(name,args={},p=pin)=>{const c=new AbortController(),t=setTimeout(()=>c.abort(),20000);try{const {data,error}=await client.rpc(name,{p_pin:p,...args}).abortSignal(c.signal);if(error)throw Error(error.message);return data}finally{clearTimeout(t)}};const sApi=(action,data={})=>rpc('ct_salidas_api',{p_action:action,p_data:data});const arr=x=>{if(!Array.isArray(x))throw Error('Respuesta inesperada');return x};const norm=x=>String(x??'').trim().toUpperCase();const plate=x=>norm(x).replace(/[^A-Z0-9]/g,'').replace(/^CO(?=[A-Z]{3}\d{3}$)/,'');const carrier=x=>{const n=norm(x);return ['LIS','LOGISTICA INTELIGENTE SOLUTION','LOGISTICA INTELIGENTE SOLUTIONS','LOGISTICA INTELIGENTE'].includes(n)?'LIS':['SC','SURTICERVEZA','SURTICERVEZAS'].includes(n)?'SURTICERVEZAS':n||'SIN ASIGNAR'};const distinct=(rows,key)=>[...new Map(rows.map(r=>[key(r),r])).values()];const crossKey=r=>JSON.stringify([String(r.transporte),r.hora_salidas?new Date(r.hora_salidas).toISOString():null]);const defs=[['restricted','TRANSPORTES RESTRINGIDOS','Restringidos','#ff7777','finance'],['critical','PLACAS CRÍTICAS','Placas críticas','#fcd039','finance'],['zcp4','RESTRICCIONES ZCP4','ZCP4','#c7a3ff','finance'],['delay','RETRASO EN SALIDAS A RUTA','Retrasos','#f29b38','salidas'],['returns','RETORNO PARA CHECKIN','Retornos pendientes','#4cc4b0','salidas'],['chart','COMPORTAMIENTO DE SALIDAS A RUTA','Salidas del día','#fcd039','salidas']];const group=(rows,k)=>{const m=new Map();for(const r of rows){const n=k(r);if(!m.has(n))m.set(n,[]);m.get(n).push(r)}return [...m.entries()].sort((a,b)=>b[1].length-a[1].length||a[0].localeCompare(b[0]))};function wipe(){epoch++;pin='';cache={};resetTv();$('tvListsControls').hidden=true;clearInterval(timer);$('dashboard').hidden=true;$('auth').hidden=false;$('exit').hidden=true;$('connection').textContent='Sin sesión';$('panels').replaceChildren();$('kpis').replaceChildren();$('pin').value='';$('authMsg').textContent='';$('updated').textContent='';}const safe=async fn=>{try{return {ok:true,...await fn()}}catch(err){return {ok:false,error:err.message||'Consulta no disponible'}}};const denied=()=>({ok:false,error:'Sin permiso de consulta'});const dateText=x=>x?fmt.format(new Date(x)):'—';const duration=sec=>{const n=Math.max(0,Math.floor(sec));return `${Math.floor(n/86400)?Math.floor(n/86400)+'d ':''}${String(Math.floor(n/3600)%24).padStart(2,'0')}:${String(Math.floor(n/60)%60).padStart(2,'0')}:${String(n%60).padStart(2,'0')}`};
async function finance(){let rights;try{rights=await rpc('ct_finance_my_rights')}catch(e){return {restricted:denied(),critical:denied(),zcp4:denied()}}const [restricted,critical,zcp4]=await Promise.all([rights?.restricciones_view?safe(async()=>{const [general,hym]=await Promise.all([rpc('ct_finance_restrictions_list'),rpc('ct_finance_hym_list')]);const all=[...arr(general),...arr(hym)];const active=all.filter(r=>norm(r.estado_liberacion||'ACTIVA')==='ACTIVA'&&String(r.transporte??'').trim());const rows=distinct(active,r=>carrier(r.transportista)+'|'+String(r.transporte).trim());return {n:new Set(rows.map(r=>String(r.transporte).trim())).size,groups:group(rows,r=>carrier(r.transportista)),note:'Restricciones generales + HYM activas · DT únicos por transportista (total global sin duplicados)'}}):denied(),(rights?.base_view||rights?.novedades_view)?safe(async()=>{const result=await rpc('ct_finance_critical_plates_r1268');const rows=arr(result?.rows);let bd=[],note='SAP G = 5 · BD placa / UC';try{bd=arr(await rpc('ct_r125_api',{p_action:'bd',p_data:{}}))}catch(_){note+=' · BD no disponible o sin permiso'}const map=new Map();for(const r of bd){const p=plate(r.placa),c=carrier(r.uc);if(!p)continue;map.set(p,map.has(p)&&map.get(p)!==c?'SIN ASIGNAR':c)}const plates=group(distinct(rows,r=>plate(r.placa)+'|'+r.transporte),r=>plate(r.placa)).map(([p,dt])=>({p:dt[0].placa,dt,c:map.get(p)||'SIN ASIGNAR'}));if(result.sap_con_g===0)note+=' · Falta cargar SALIDAS SAP';if(result.sin_g)note+=` · ${result.sin_g} DT sin G`;return {n:plates.length,groups:group(plates,r=>r.c),note}}):denied(),rights?.restricciones_view?safe(async()=>{const rows=arr(await rpc('ct_finance_zcp4_api',{p_action:'list',p_data:{}}));let bd=[],note='Restricciones ZCP4 activas · COP';try{bd=arr(await rpc('ct_r125_api',{p_action:'bd',p_data:{}}))}catch(_){note+=' · BD no disponible o sin permiso'}const map=new Map();for(const r of bd){const p=plate(r.placa),c=carrier(r.uc);if(p)map.set(p,map.has(p)&&map.get(p)!==c?'SIN ASIGNAR':c)}return {n:rows.length,groups:group(rows,r=>map.get(plate(r.placa))||'SIN ASIGNAR'),total:rows.reduce((a,r)=>a+Number(r.monto),0),note}}):denied()]);return {restricted,critical,zcp4}}
async function salidas(){let rights;try{rights=await sApi('rights')}catch(_){return {delay:denied(),returns:denied(),chart:denied()}}const can=t=>rights?.can_view&&(rights.is_admin||rights.tabs?.[t]?.view===true);let hidden;try{hidden=(await rpc('ct_r126_archive',{p_module:'salidas',p_action:'state',p_data:{}})).hidden;if(!hidden||typeof hidden!=='object')throw Error('Auditoría no disponible')}catch(e){return Object.fromEntries(['delay','returns','chart'].map(k=>[k,{ok:false,error:'No se pudo comprobar registros retirados de vista: '+e.message}]))}const visible=(scope,key)=>!(hidden[scope]||[]).includes(String(key));const [delay,returns,chart]=await Promise.all([can('retraso-ruta')?safe(async()=>{const rows=arr(await rpc('ct_salidas_cruce_r116',{p_tab:'retraso-ruta'})).filter(r=>visible('retraso-ruta',crossKey(r))&&r.hora_porteria&&r.hora_salidas).map(r=>({...r,sec:(new Date(r.hora_salidas)-new Date(r.hora_porteria))/1000})).filter(r=>Number.isFinite(r.sec)&&r.sec>0).sort((a,b)=>b.sec-a.sec);return {n:rows.length,rows,note:'Diferencia positiva Portería → registro de salida · sin umbral adicional'}}):denied(),can('retorno')?safe(async()=>{const rows=arr(await rpc('ct_r125_api',{p_action:'returns'})).filter(r=>r.estado_retorno==='PENDIENTE'&&visible('retorno_pendiente',crossKey(r)));return {n:rows.length,rows,note:'Solo retornos pendientes · placa física cuando disponible'}}):denied(),can('chart')?safe(async()=>{const rows=[];for(let offset=0;;offset+=500){const p=arr(await sApi('list',{offset}));rows.push(...p);if(p.length<500)break}const counts=[0,0,0],date=$('date').value||today();for(const r of distinct(rows,r=>r.id)){if(r.estado!=='ruta'||!visible('chart',r.id))continue;const d=new Date(r.creado);if(!Number.isFinite(+d))continue;const [day,time]=fmt.format(d).split(' ');if(day!==date)continue;const h=+time.slice(0,2);counts[h<6?0:h<8?1:2]++}return {n:counts.reduce((a,b)=>a+b,0),counts,note:'Fecha Colombia: '+date}}):denied()]);return {delay,returns,chart}}
/* Control Salidas TV R1 — rotación 60 s, listas según permisos de Control Salidas. */
const tvListDefs=[
 ['ruta','VIAJES EN RUTA','#4cc4b0'],
 ['asignar','VIAJES POR ASIGNAR','#59b9f4'],
 ['retorno','RETORNO PARA CHECKIN','#ff7777'],
 ['custodias','POSIBLES CUSTODIAS','#fcd039']
];
const tvKeys=tvListDefs.map(d=>d[0]),TV_SWITCH_MS=60000,TV_PAGE_MS=12000;
const tvDenied=()=>Object.fromEntries(tvKeys.map(k=>[k,denied()]));
async function salidasTv(credential){
 const call=(name,args={})=>rpc(name,args,credential);
 const api=(action,data={})=>call('ct_salidas_api',{p_action:action,p_data:data});
 let rights;
 try{rights=await api('rights')}catch(err){return Object.fromEntries(tvKeys.map(k=>[k,{ok:false,error:'No se pudieron validar los permisos: '+err.message}]))}
 const can=t=>rights?.can_view===true&&(rights.is_admin===true||rights.tabs?.[t]?.view===true);
 if(!tvKeys.some(can))return tvDenied();
 let hidden;
 try{
  hidden=(await call('ct_r126_archive',{p_module:'salidas',p_action:'state',p_data:{}}))?.hidden;
  if(!hidden||typeof hidden!=='object'||Array.isArray(hidden))throw Error('Respuesta de auditoría no válida');
  for(const scope of ['ruta','asignar','retorno_pendiente','custodias'])if(hidden[scope]!==undefined&&!Array.isArray(hidden[scope]))throw Error('Respuesta de auditoría no válida');
 }catch(err){return Object.fromEntries(tvKeys.map(k=>[k,can(k)?{ok:false,error:'No se pudo comprobar los retiros de vista: '+err.message}:denied()]))}
 const hiddenSets=new Map(['ruta','asignar','retorno_pendiente','custodias'].map(k=>[k,new Set((hidden[k]||[]).map(String))]));
 const visible=(scope,key)=>!hiddenSets.get(scope).has(String(key));
 const result=rows=>({n:rows.length,rows});
 const tasks=[
  can('ruta')?safe(async()=>{
   const records=[],seen=new Set();
   for(let offset=0;;offset+=500){
    const p=arr(await api('list',{offset}));
    let added=0;
    for(const r of p){const id=String(r.id);if(!seen.has(id)){seen.add(id);records.push(r);added++}}
    if(p.length<500)break;
    if(!added)throw Error('La consulta de rutas no avanzó en la paginación');
   }
   return result(records.filter(r=>r.estado==='ruta'&&visible('ruta',r.id)));
  }):denied(),
  can('asignar')?safe(async()=>result(arr(await call('ct_salidas_cruce_r116',{p_tab:'asignar'})).filter(r=>!r.hora_salidas&&visible('asignar',crossKey(r))))):denied(),
  can('retorno')?safe(async()=>result(arr(await call('ct_r125_api',{p_action:'returns'})).filter(r=>r.estado_retorno==='PENDIENTE'&&visible('retorno_pendiente',crossKey(r))))):denied(),
  can('custodias')?safe(async()=>result(arr(await call('ct_salidas_cruce_r116',{p_tab:'custodias'})).filter(r=>!r.hora_salidas&&visible('custodias',crossKey(r))))):denied()
 ];
 const data=await Promise.all(tasks);
 return Object.fromEntries(tvKeys.map((k,i)=>[k,data[i]]));
}
function newTvState(){return {phase:0,single:null,auto:true,ready:false,deadline:0,remaining:TV_SWITCH_MS,pageAt:0,pages:Object.fromEntries(tvKeys.map(k=>[k,0])),pageCounts:{}}}
let tvState=newTvState();
const currentTvKeys=()=>tvState.single?[tvState.single]:tvKeys.slice(tvState.phase*2,tvState.phase*2+2);
function resetTv(){tvState=newTvState()}
function beginTv(t=Date.now()){
 if(tvState.ready)return;
 tvState.ready=true;tvState.deadline=t+TV_SWITCH_MS;tvState.pageAt=t+TV_PAGE_MS;
}
function advanceTvPages(keys=currentTvKeys()){
 for(const k of keys){const count=tvState.pageCounts[k]||1;tvState.pages[k]=(tvState.pages[k]+1)%count}
}
function nextTvPageTime(t=Date.now()){tvState.pageAt=t+TV_PAGE_MS}
function tvNavigate(dir){
 if(!pin||$('mode').value!=='salidas')return;
 if(tvState.single){
  const i=tvKeys.indexOf(tvState.single);
  tvState.single=tvKeys[(i+dir+tvKeys.length)%tvKeys.length];
  tvState.phase=Math.floor(tvKeys.indexOf(tvState.single)/2);
 }else{
  advanceTvPages();
  tvState.phase=(tvState.phase+1)%2;
 }
 tvState.remaining=TV_SWITCH_MS;
 tvState.deadline=tvState.auto?Date.now()+TV_SWITCH_MS:0;
 nextTvPageTime();render();
}
function tvSelect(key){
 if(!pin||$('mode').value!=='salidas'||!tvKeys.includes(key))return;
 tvState.single=key;tvState.phase=Math.floor(tvKeys.indexOf(key)/2);tvState.auto=false;
 tvState.deadline=0;tvState.remaining=TV_SWITCH_MS;nextTvPageTime();render();
}
function tvAuto(){
 if(!pin||$('mode').value!=='salidas')return;
 const wasSingle=!!tvState.single;
 tvState.single=null;tvState.auto=true;tvState.remaining=wasSingle?TV_SWITCH_MS:Math.max(1000,tvState.remaining);
 tvState.deadline=tvState.ready?Date.now()+tvState.remaining:0;nextTvPageTime();render();
}
function tvPause(){
 if(!pin||$('mode').value!=='salidas')return;
 if(!tvState.auto){tvAuto();return}
 tvState.remaining=tvState.ready?Math.max(0,tvState.deadline-Date.now()):TV_SWITCH_MS;
 tvState.auto=false;tvState.deadline=0;renderTvControls();
}
function tvClock(t=Date.now()){
 if(!pin||$('mode').value!=='salidas'||!tvState.ready)return;
 let changed=false;
 // Cambia las dos vistas cada minuto, independientemente de la consulta de datos.
 if(tvState.auto&&t>=tvState.deadline){
  advanceTvPages();tvState.phase=1-tvState.phase;tvState.deadline=t+TV_SWITCH_MS;tvState.remaining=TV_SWITCH_MS;
  tvState.pageAt=t+TV_PAGE_MS;changed=true;
 }else if(t>=tvState.pageAt){
  advanceTvPages();tvState.pageAt=t+TV_PAGE_MS;changed=true;
 }
 if(changed)render();else renderTvControls(t);
}
function renderTvControls(t=Date.now()){
 const keys=currentTvKeys(),single=tvState.single,auto=tvState.auto;
 for(const k of tvKeys){
  const b=$('tvSelect-'+k);b.setAttribute('aria-pressed',String(single===k));b.classList.toggle('tv-active',keys.includes(k));
  $('tvNavCount-'+k).textContent=cache[k]?.ok?String(cache[k].n):'—';
 }
 $('tvAuto').setAttribute('aria-pressed',String(auto));
 $('tvPause').textContent=auto?'Ⅱ Pausar':'▶ Reanudar';
 const ms=!tvState.ready?TV_SWITCH_MS:auto?Math.max(0,tvState.deadline-t):tvState.remaining;
 const left=Math.ceil(ms/1000);
 $('tvCycle').textContent=single?'Vista individual · rotación pausada':auto?(tvState.ready?'Pantalla '+(tvState.phase+1)+' de 2 · próxima en '+left+' s':'Consultando listas…'):'Pantalla '+(tvState.phase+1)+' de 2 · rotación pausada';
 $('tvProgress').style.width=(100*Math.min(TV_SWITCH_MS,ms)/TV_SWITCH_MS)+'%';
}
function tvValue(v){return String(v??'').trim()||'—'}
function tvCells(r){return [tvValue(r.transporte),tvValue(r.viaje),tvValue(r.placa||r.placa_fisica)]}
function tvRow(values){
 const tr=e('tr');
 for(const v of values){const td=e('td',v);td.title=v;tr.append(td)}
 return tr;
}
function tvTablePanel(k,title,color,d){
 const p=e('article',undefined,'panel tv-route-panel');p.dataset.kind=k;p.style.setProperty('--accent',color);
 const heading=e('div',undefined,'tv-route-head');heading.append(e('h2',title),e('strong',d?.ok?String(d.n):'—','tv-route-total'));p.append(heading);
 $('panels').append(p);
 if(!d?.ok){p.append(e('p',d?.error||'Consultando…','error'));tvState.pageCounts[k]=1;return}
 const host=e('div',undefined,'tv-route-body'),table=e('table',undefined,'tv-route-table'),thead=e('thead'),tr=e('tr');
 for(const h of ['TRANSPORTE','VIAJE','PLACA']){const th=e('th',h);th.scope='col';tr.append(th)}thead.append(tr);
 const tbody=e('tbody');table.append(thead,tbody);host.append(table);p.append(host);
 const footer=e('div',undefined,'tv-route-page');p.append(footer);
 if(!d.rows.length){const empty=e('tr'),td=e('td','Sin registros para esta consulta','muted');td.colSpan=3;empty.append(td);tbody.append(empty);footer.textContent='0 registros';tvState.pages[k]=0;tvState.pageCounts[k]=1;return}
 const values=d.rows.map(tvCells);
 // Calcula las filas que caben usando la altura disponible y una fila de máxima longitud.
 let slots=12;
 if(matchMedia('(min-width: 900px) and (min-height: 500px)').matches){
  const sample=values.reduce((max,row)=>row.map((v,i)=>v.length>max[i].length?v:max[i]),['','','']);
  const probe=tvRow(sample);tbody.append(probe);
  const rh=probe.getBoundingClientRect().height,hh=thead.getBoundingClientRect().height,available=host.clientHeight;
  if(rh>0&&available>hh)slots=Math.max(1,Math.floor((available-hh-3)/rh));
  tbody.replaceChildren();
 }
 const count=Math.max(1,Math.ceil(values.length/slots));
 // Mantener la página al refrescar, y recalcular si se reduce la lista o cambia el espacio.
 tvState.pages[k]=Math.min(tvState.pages[k]||0,count-1);
 tvState.pageCounts[k]=count;
 const idx=tvState.pages[k],first=idx*slots;
 const fragment=document.createDocumentFragment();for(const v of values.slice(first,first+slots))fragment.append(tvRow(v));tbody.append(fragment);
 footer.textContent=values.length>slots?('Página '+(idx+1)+' de '+count+' · '+(first+1)+'–'+Math.min(first+slots,values.length)+' de '+values.length+' · avance cada 12 s'):(values.length+' registros');
}
function renderSalidasTv(){
 if(!tvState.ready&&tvKeys.every(k=>Object.prototype.hasOwnProperty.call(cache,k)))beginTv();
 const host=$('panels');host.dataset.mode='salidas';host.dataset.layout=tvState.single?'single':'pair';
 const keys=currentTvKeys();
 for(const [k,title,color] of tvListDefs)if(keys.includes(k))tvTablePanel(k,title,color,cache[k]);
 renderTvControls();
}

function line(host,label,val,detail){const r=e('div',undefined,'entry'),l=e('span',label);if(detail)l.append(e('small',detail));r.append(l,e('b',val));host.append(r)}function bar(host,n,max){const b=e('div',undefined,'bar'),i=e('i');i.style.width=(max?100*n/max:0)+'%';b.append(i);host.append(b)}function pages(host,rows,render,size=4){const total=Math.max(1,Math.ceil(rows.length/size)),i=page%total;rows.slice(i*size,(i+1)*size).forEach(render);if(total>1)host.append(e('div',`Página ${i+1} / ${total}`,'page'))}const cop=n=>new Intl.NumberFormat('es-CO',{style:'currency',currency:'COP',maximumFractionDigits:0}).format(Number(n));function carrierColumns(host,d,k,mode){
 const colors=['#65bdf2','#fcd039','#4cc4b0','#f29b38'];
 const fullPlate=v=>{const p=norm(v);return /^[A-Z]{3}\d{3}$/.test(p)?'CO'+p:p||'SIN PLACA'};
 const entries=d.groups.map(([name,rows],idx)=>({name,idx,count:rows.length,items:(k!=='critical'?rows.map(r=>({dt:String(r.transporte??'—'),p:fullPlate(r.placa),monto:r.monto})):rows.flatMap(r=>r.dt.map(t=>({dt:String(t.transporte??'—'),p:fullPlate(r.p),count:r.dt.length})))).sort((a,b)=>a.p.localeCompare(b.p)||a.dt.localeCompare(b.dt))})).sort((a,b)=>a.name.localeCompare(b.name));
 const perGroup=Math.max(1,Math.min(3,Math.floor((host.clientWidth-20)/275)));
 const body=e('div',undefined,'tv-list');host.append(body);
 const makeRow=r=>{const row=e('div',undefined,'tv-record');row.append(e('strong',r.dt),e('span',r.p));if(k==='zcp4')row.append(e('b',cop(r.monto),'zcp-money'));if(k==='critical')row.append(e('b',`${r.count} DT · G = 5`,'tv-meta'));return row};
 const makeCol=(c,items,from)=>{const col=e('section',undefined,'carrier-col');col.style.setProperty('--carrier',colors[c.idx%colors.length]);const head=e('div',undefined,'carrier-head');head.append(e('strong',c.name),e('b',`${c.count} ${k==='critical'?'placas':'DT'}`));col.append(head);for(const r of items)col.append(makeRow(r));if(!items.length)col.append(e('div','Sin más registros','muted'));col.append(e('div',items.length?`${from+1}–${from+items.length} de ${c.items.length} DT`:`${c.items.length} DT en total`,'page'));return col};
 // Measure actual row heights in the available viewport, not a fixed row count.
 const footer=e('div','Página 1 / 1','page tv-page');host.append(footer);
 let slots=8;const bounded=matchMedia('(min-width: 900px) and (min-height: 500px)').matches;
 if(bounded&&entries.length){const probe=e('div',undefined,'carrier-grid');probe.style.setProperty('--cols',Math.min(perGroup,entries.length));body.append(probe);const samples=entries.flatMap(c=>c.items);const sample=samples.reduce((a,r)=>String(r.dt).length+String(r.p).length+String(r.monto??'').length>String(a.dt).length+String(a.p).length+String(a.monto??'').length?r:a,samples[0]);const longest=entries.reduce((a,c)=>c.name.length>a.name.length?c:a,entries[0]);const col=makeCol(longest,[sample],0);probe.append(col);const one=col.getBoundingClientRect().height;const row=col.querySelector('.tv-record');const rh=row.getBoundingClientRect().height;const height=body.clientHeight-4;slots=Math.max(1,Math.floor((height-(one-rh))/Math.max(1,rh)));body.replaceChildren();}
 const batches=[];for(let i=0;i<entries.length;i+=perGroup){const cols=entries.slice(i,i+perGroup),n=Math.max(1,...cols.map(c=>Math.ceil(c.items.length/slots)));for(let j=0;j<n;j++)batches.push({cols,j});}
 const idx=page%Math.max(1,batches.length),batch=batches[idx];if(!batch){footer.textContent='Sin registros';return;}
 const grid=e('div',undefined,'carrier-grid');grid.style.setProperty('--cols',batch.cols.length);for(const c of batch.cols){const from=batch.j*slots;grid.append(makeCol(c,c.items.slice(from,from+slots),from));}body.append(grid);footer.textContent=`Página ${idx+1} / ${batches.length} · cambio automático cada 12 s`;
}
function render(){const pending=[];const mode=$('mode').value;const isTv=mode==='salidas';$('tvListsControls').hidden=!isTv;$('kpis').hidden=isTv;$('dateWrap').hidden=isTv;$('tvTitle').textContent=isTv?'CONTROL SALIDAS · MODO TV':'CENTRO DE CONTROL EJECUTIVO';$('foot').textContent=isTv?'Información de consulta · Hora Colombia · Listas paginadas cada 12 s cuando superan el espacio.':'Información de consulta · Hora Colombia · Las listas extensas se paginan automáticamente.';$('kpis').replaceChildren();$('panels').replaceChildren();$('panels').dataset.mode=mode;if(isTv){renderSalidasTv();return}delete $('panels').dataset.layout;const defs2=defs.filter(d=>mode==='all'||d[4]===mode);for(const [k,title,short,color] of defs2){const d=cache[k];const kp=e('div',undefined,'kpi');kp.style.setProperty('--accent',color);kp.append(e('span',short),e('strong',d?.ok?d.n:'—'));$('kpis').append(kp);const p=e('article',undefined,'panel'+(k==='chart'?' chart':''));p.dataset.kind=k;p.style.setProperty('--accent',color);p.append(e('h2',title));$('panels').append(p);if(!d?.ok){p.append(e('p',d?.error||'Consultando…','error'));continue}p.append(e('div',d.note,'sub'));if(!d.n){p.append(e('p','Sin registros para esta consulta','muted'));continue}if(k==='restricted'||k==='critical'||k==='zcp4'){if(k==='zcp4')p.append(e('strong',cop(d.total),'zcp-total'));pending.push(()=>carrierColumns(p,d,k,mode))}else if(k==='delay'){pages(p,d.rows,r=>line(p,r.placa||'SIN PLACA',duration(r.sec),`${r.transporte} · ${r.viaje||'—'}`))}else if(k==='returns'){pages(p,d.rows,r=>line(p,r.placa_fisica||r.placa||'SIN PLACA',r.viaje||'—',`${r.transporte} · ${dateText(r.hora_salidas)}`))}else{const g=e('div',undefined,'chartgrid');['Antes de 06:00','06:00 a 07:59','Desde 08:00'].forEach((t,i)=>{const n=e('div',undefined,'chartitem');n.style.setProperty('--accent',['#4cc4b0','#fcd039','#ff7777'][i]);n.append(e('div',t),e('strong',`${d.counts[i]} · ${(100*d.counts[i]/d.n).toFixed(1)}%`));bar(n,d.counts[i],Math.max(...d.counts));g.append(n)});p.append(g)}}pending.forEach(fn=>fn());}
async function update(){if(!pin||busy)return;busy=true;const token=epoch;const mode=$('mode').value,credential=pin;try{const results=await Promise.all([mode!=='salidas'?finance():{},mode==='salidas'?salidasTv(credential):mode==='all'?salidas():{}]);if(token!==epoch)return;cache={...results[0],...results[1]};render();const good=Object.values(cache).filter(d=>d.ok).length;$('connection').textContent=good===Object.keys(cache).length?'● EN VIVO':good?'● CONSULTA PARCIAL':'● SIN DATOS AUTORIZADOS';$('connection').className=good?'good':'error';$('updated').textContent='Última consulta: '+now()}finally{busy=false;if(token!==epoch&&pin)update()}}
function schedule(){clearInterval(timer);timer=setInterval(update,+$('interval').value*1000)}$('auth').onsubmit=async ev=>{ev.preventDefault();if(!client){$('authMsg').textContent='No se pudo cargar la conexión.';return}const candidate=$('pin').value.trim();if(!candidate)return;const b=$('auth').querySelector('button');b.disabled=true;$('authMsg').textContent='Validando permisos…';try{const [f,s]=await Promise.allSettled([rpc('ct_finance_my_rights',{},candidate),rpc('ct_salidas_api',{p_action:'rights',p_data:{}},candidate)]);const fr=f.value||{},sr=s.value||{};if(!(fr.restricciones_view||fr.base_view||fr.novedades_view||sr.can_view&&(sr.is_admin||['ruta','asignar','retorno','custodias','chart','retraso-ruta'].some(t=>sr.tabs?.[t]?.view))))throw Error('PIN inválido o sin permiso de consulta TV');pin=candidate;resetTv();$('pin').value='';$('auth').hidden=true;$('dashboard').hidden=false;$('exit').hidden=false;await update();schedule()}catch(e){$('authMsg').textContent=e.message}finally{b.disabled=false}};$('exit').onclick=wipe;$('mode').onchange=()=>{epoch++;cache={};page=0;resetTv();render();update()};$('date').onchange=()=>{epoch++;delete cache.chart;render();update()};$('interval').onchange=schedule;$('refresh').onclick=update;$('details').onclick=()=>{$('dashboard').classList.toggle('compact');$('details').textContent=$('dashboard').classList.contains('compact')?'Mostrar controles':'Ocultar controles';render()};$('full').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch(_){$('connection').textContent='Usa pantalla completa del navegador (F11)'}};const requested=new URLSearchParams(location.search).get('mode');$('mode').value=['finance','salidas'].includes(requested)?requested:'all';$('date').value=today();for(const k of tvKeys)$('tvSelect-'+k).onclick=()=>tvSelect(k);$('tvPrev').onclick=()=>tvNavigate(-1);$('tvNext').onclick=()=>tvNavigate(1);$('tvAuto').onclick=tvAuto;$('tvPause').onclick=tvPause;setInterval(()=>{$('clock').textContent=now();tvClock()},1000);setInterval(()=>{if(pin&&$('mode').value!=='salidas'){page++;render()}},12000);$('clock').textContent=now();let resizeTimer;window.addEventListener('resize',()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>{if(pin)render()},150)});document.addEventListener('fullscreenchange',()=>{if(pin)render()});})();
