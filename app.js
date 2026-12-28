(()=>{'use strict';
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm=s=>String(s??'').trim().replace(/\.0$/,'').toUpperCase();
// El prefijo S es solo de presentación; no cambia la clave de cruce.
const transportKey=s=>norm(s).replace(/^S(?=\d)/,'');
const displayedTransport=s=>{const key=transportKey(s);return key?`S${key}`:'';};
const heading=s=>norm(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^A-Z0-9]/g,'');
const ix=(cols,variants)=>cols.findIndex(x=>variants.includes(heading(x)));
let statRows=new Map(),statLoaded=false,statFile='',loading=false;
const SYNC_VERSION='v5.23 indice status diario'; // Motor de sincronización v5.21
let cargoFallback=[],cargoFetching=false,cargoLastAttempt=0,cargoError='';
let statusIndex=new Map(),statusIndexReady=false,statusIndexError='',statusIndexBatch='';
let statusIndexFetching=false;
async function loadStatusIndex(force=false){
 if(statusIndexFetching||typeof sb==='undefined'||!sb||!loginPin)return;
 if(statusIndexReady&&!force)return;
 statusIndexFetching=true;statusIndexError='';
 try{
  const {data,error}=await sb.rpc('ct_report_info',{p_pin:loginPin,p_kind:'rutero'});
  if(error)throw error;
  const meta=data?.[0];
  if(!meta){statusIndex=new Map();statusIndexReady=false;statusIndexError='No hay un Rutero guardado.';return;}
  const index=meta.metadata?.statusIndex;
  if(!Array.isArray(index)){statusIndex=new Map();statusIndexReady=false;statusIndexError='El Rutero vigente todavía no tiene índice de Status; vuelve a cargarlo desde Vista rápida con la versión 5.23.';return;}
  statusIndex=new Map(index.map(x=>[transportKey(x[0]),String(x[1]??'')]).filter(x=>x[0]));
  statusIndexReady=true;statusIndexBatch=String(meta.batch_id||'');window.refreshSmartSearch?.();
 }catch(e){statusIndexError=e?.message||String(e);}
 finally{statusIndexFetching=false;render();}
}

function cargoSource(){
 // Fuente preferente: los mismos registros usados para construir Cargue y Despacho.
 let direct;try{direct=window.getCargoSyncRecords?.();}catch(e){direct=null;}
 if(Array.isArray(direct)&&direct.length)return direct;
 if(Array.isArray(window.syncCargoRecords)&&window.syncCargoRecords.length)return window.syncCargoRecords;
 if(Array.isArray(direct))return direct.length?direct:cargoFallback;
 return cargoFallback;
}

async function loadCargoSource(force=false){
 if(cargoFetching)return;
 if(!force && cargoSource().length){render();return;}
 if(!force && Date.now()-cargoLastAttempt<8000)return;
 if(typeof sb==='undefined'||!sb)return;
 cargoFetching=true;cargoLastAttempt=Date.now();cargoError='';
 try{
   const {data,error}=await sb.rpc('list_transports_with_category');
   if(error)throw error;
   cargoFallback=Array.isArray(data)?data:[];
 }catch(err){cargoError=err?.message||String(err);}
 finally{cargoFetching=false;render();}
}

function canEdit(){return typeof canModule==='function'&&canModule('cargo','edit');}
function alertStatus(t){$('syncStatMessage').textContent=t;}
async function parseFile(file){
 const buf=await file.arrayBuffer();
 const book=XLSX.read(buf,{type:'array',cellDates:false});
 for(const name of book.SheetNames){
  const sh=book.Sheets[name];if(!sh||!sh['!ref'])continue;
  const grid=XLSX.utils.sheet_to_json(sh,{header:1,defval:'',raw:false,blankrows:false});
  // Estructura real del archivo STAT: B = ID de ruta; D, E, F = códigos de estado.
  const headerIndex=grid.findIndex(r=>Array.isArray(r)&&heading(r[1])==='IDDERUTA');
  if(headerIndex<0)continue;
  const map=new Map();let count=0;
  for(const row of grid.slice(headerIndex+1)){
   const key=transportKey(row[1]);if(!/^\d+$/.test(key))continue;
   count++;
   const codes=[3,4,5].map(i=>String(row[i]??'').trim().toUpperCase());
   const state=codes.some(Boolean)?codes.map(v=>v||'—').join('-'):'';
   if(!map.has(key))map.set(key,new Set());
   if(state)map.get(key).add(state);
  }
  if(!count)continue;
  return {map,items:[...map.entries()].map(([k,v])=>({transporte:k,estados:[...v]})),count,hasStatus:true};
 }
 throw Error('No se encontró la columna B «ID de ruta» con transportes válidos. Verifica el formato de Sincronización STAT.');
}
async function upload(){const file=$('syncStatFile')?.files?.[0];if(!file)return alertStatus('Selecciona Sincronización STAT con la columna B «ID de ruta».');if(!canEdit())return alertStatus('No tienes permiso para cargar STAT.');
 const btn=$('syncStatUpload');btn.disabled=true;alertStatus('Procesando archivo STAT…');
 try{const parsed=await parseFile(file);if(!window.CTShared)throw Error('No está disponible el almacenamiento de Supabase');
  alertStatus('Guardando archivo compartido…');await window.CTShared.save('sync_stat',file.name,parsed.items,{rows:parsed.count,hasStatus:parsed.hasStatus});
  statRows=parsed.map;statLoaded=true;statFile=file.name;
  alertStatus(`${file.name}: ${parsed.count.toLocaleString('es-CO')} filas leídas; ${parsed.items.length.toLocaleString('es-CO')} transportes. Guardado en Supabase.`);render();
 }catch(err){alertStatus('No se pudo cargar STAT: '+err.message);}finally{btn.disabled=false;}
}
async function clearDailyStat(){
 if(!canEdit()){alertStatus('No tienes permiso para eliminar el archivo STAT.');return;}
 if(!window.CTShared){alertStatus('No está disponible la conexión con Supabase.');return;}
 if(!window.confirm('¿Eliminar el archivo Sincronización STAT guardado para TODOS los usuarios? No se borrarán los viajes de Cargue y Despacho ni el Rutero de Vista rápida.'))return;
 const button=$('syncStatClearBtn');button.disabled=true;
 try{
  alertStatus('Eliminando STAT anterior de Supabase…');
  await CTShared.clear('sync_stat');
  statRows=new Map();statLoaded=false;statFile='';$('syncStatFile').value='';
  alertStatus('STAT anterior eliminado de Supabase. Selecciona el archivo actualizado y pulsa Cargar STAT.');
  render();
 }catch(err){alertStatus('No se pudo eliminar el STAT: '+(err?.message||err));}
 finally{button.disabled=false;}
}
async function restore(){if(loading||statLoaded||!window.CTShared)return;loading=true;
 try{const data=await window.CTShared.load('sync_stat');if(!data){alertStatus('Sin archivo STAT cargado.');return;}
 const map=new Map();for(const r of data.items||[])if(transportKey(r.transporte))map.set(transportKey(r.transporte),new Set((r.estados||[]).map(String)));
 statRows=map;statLoaded=true;statFile=data.filename||'STAT';alertStatus('STAT compartido: '+statFile+' · '+map.size.toLocaleString('es-CO')+' transportes.');render();
 }catch(err){alertStatus('No se pudo recuperar STAT: '+err.message);}finally{loading=false;}}
let currentSyncRows=[];
function render(){if(!$('syncRows'))return;try{
 // SOURCE OF TRUTH: Cargue y Despacho, not Rutero / STAT.
 const cargo=cargoSource();
 let report={headers:[],rows:[],loaded:false};try{report=window.getRuteroSyncData?.()||report;}catch(err){console.warn('Vista rápida no disponible',err);}
 const ti=ix(report.headers||[],['TRANSPORTE','TRANSPORT','NUMERODETRANSPORTE','NROTRANSPORTE']);
 // Vista rápida de despacho: Transporte por encabezado; Status = columna I del Excel (índice 8).
 // Si los encabezados cambian de posición, el cruce sigue identificando Transporte por nombre.
 const statusHeaderIndex=ix(report.headers||[],['STATUS']);
 // El archivo nuevo ubica Status en I; algunos Ruteros anteriores tienen Cant en I.
 // Verificar el encabezado antes de interpretar una cantidad como estado.
 const si=heading(report.headers?.[8])==='STATUS' ? 8 : statusHeaderIndex;
 const quick=new Map();
 if(report.loaded&&ti>=0&&si>=0){
   for(const r of (Array.isArray(report.rows)?report.rows:[])){
     if(!Array.isArray(r))continue;
     const k=transportKey(r[ti]); // S8009001225 y 8009001225 son equivalentes.
     if(!k)continue;
     if(!quick.has(k))quick.set(k,new Set());
     const status=String(r[si]??'').trim();
     if(status)quick.get(k).add(status);
   }
 }
 const q=norm($('syncSearch')?.value),f=$('syncFilter')?.value||'';
 const rows=cargo.filter(r=>r&&typeof r==='object').map(r=>{const key=transportKey(r.transporte);const statuses=quick.get(key);const status=statusIndex.get(key)|| (statuses?.size?[...statuses].join(' · '):'—');
  let result;if(statLoaded){const vals=statRows.get(key);result=vals?([...(vals||[])].filter(Boolean).join(' · ')||'En STAT'):'No está en STAT';}
  else result=!report.loaded?'Sin archivo':statuses?.size?'Sincronizado':'No encontrado';
  return {transporte:displayedTransport(r.transporte),viaje:r.viaje??'',placa:r.placa??'',status,result};});
 currentSyncRows=rows;
 const filtered=rows.filter(r=>(!f||r.result===f)&&(!q||[r.transporte,r.viaje,r.placa,r.status,r.result].some(v=>norm(v).includes(q))));
 $('syncTotal').textContent=filtered.length.toLocaleString('es-CO');
 $('syncOk').textContent=filtered.filter(r=>statLoaded?(statRows.has(transportKey(r.transporte))):r.result==='Sincronizado').length.toLocaleString('es-CO');
 $('syncMissing').textContent=filtered.filter(r=>statLoaded?!statRows.has(transportKey(r.transporte)):r.result==='No encontrado').length.toLocaleString('es-CO');
 let syncInfo='';
 if(cargoError&&!cargo.length)syncInfo='No se pudo consultar Cargue y Despacho: '+cargoError;
 else if(!cargo.length)syncInfo=cargoFetching?'Consultando transportes de Cargue y Despacho…':'No hay transportes disponibles. Pulsa Actualizar cruce.';
 else syncInfo=`${filtered.length.toLocaleString('es-CO')} registros de Cargue y Despacho visibles. ${statusIndexReady?'Status consultado desde índice de Rutero guardado ('+statusIndex.size+' transportes).':report.loaded&&si>=0?'Status consultado en Vista rápida.':(statusIndexError||'Recuperando índice Status de Rutero…')} ${statLoaded?'Cruce STAT: '+statFile+'.':''}`;
 $('syncMessage').textContent='Motor de sincronización v5.23 · '+syncInfo;
 updateUnsyncedCount();
 $('syncRows').innerHTML=filtered.slice(0,1000).map(r=>`<tr><td>${esc(r.transporte)}</td><td>${esc(r.viaje)}</td><td>${esc(r.placa)}</td><td>${esc(r.status)}</td><td><span class="syncBadge ${/^(Sincronizado|En STAT)$/i.test(r.result)?'syncGood':/^(No encontrado|No está en STAT)$/i.test(r.result)?'syncBad':'syncUnknown'}">${esc(r.result)}</span></td></tr>`).join('') || `<tr><td colspan="5" style="text-align:center;padding:20px">${esc(cargoError ? 'Error al consultar transportes: '+cargoError : cargoFetching ? 'Cargando transportes...' : 'No hay transportes disponibles. Pulsa Actualizar cruce.')}</td></tr>`;
 }catch(err){const msg='Error al presentar Sincronización: '+(err?.message||String(err));const m=$('syncMessage');if(m)m.textContent=msg;const body=$('syncRows');if(body)body.innerHTML='<tr><td colspan="5">'+esc(msg)+'</td></tr>';console.error('[Sincronización]',err);}
}

// Solo alertar estados STAT incompletos de transportes con Status 5 en Rutero.
function hasStatusFive(status){return String(status??'').split(/[·,;|\/\s]+/).some(v=>v.trim()==='5');}
function isSyncAlert(r){return hasStatusFive(r.status)&&String(r.result||'').trim().toUpperCase()!=='S-S-U';}
function openUnsynced(){
 const modal=$('syncAlertModal');const holder=$('syncAlertItems');if(!modal||!holder)return;
 const invalid=currentSyncRows.filter(isSyncAlert);
 $('syncAlertTotal').textContent=invalid.length.toLocaleString('es-CO');
 holder.innerHTML=invalid.length?invalid.map((r,i)=>`<details class="syncAlertItem"><summary><strong>${esc(r.transporte)}</strong><span>${esc(r.result)}</span></summary><dl><div><dt>Transporte</dt><dd>${esc(r.transporte)}</dd></div><div><dt>Placa</dt><dd>${esc(r.placa)}</dd></div><div><dt>Viaje</dt><dd>${esc(r.viaje)}</dd></div><div><dt>Estado sincronización</dt><dd>${esc(r.result)}</dd></div></dl></details>`).join(''):'<p>No hay transportes con Status 5 y sincronización diferente de S-S-U.</p>';
 modal.classList.remove('hidden');document.body.classList.add('syncAlertOpen');$('syncAlertClose')?.focus();
}
function closeUnsynced(){ $('syncAlertModal')?.classList.add('hidden');document.body.classList.remove('syncAlertOpen');$('syncAlertBtn')?.focus(); }
function updateUnsyncedCount(){const n=currentSyncRows.filter(isSyncAlert).length;const el=$('syncAlertCount');if(el)el.textContent=n.toLocaleString('es-CO');}

window.getTransportRuteroStatus=(transporte)=>statusIndex.get(transportKey(transporte))||'';window.renderSyncReport=()=>{render();if(!cargoSource().length)void loadCargoSource();void loadStatusIndex();};window.loadSyncStatReport=()=>{render();void loadCargoSource(!cargoSource().length);void restore();void loadStatusIndex();};
window.addEventListener('rutero-updated',()=>{statusIndexReady=false;void loadStatusIndex(true);render();});
window.addEventListener('cargo-records-updated',render);
window.addEventListener('cargo-records-updated',()=>{cargoFallback=[];render();});
window.addEventListener('focus',()=>{if(!$('syncModuleView')?.classList.contains('hidden')){render();void loadCargoSource();}});
function initializeSync514(){for(const id of ['syncSearch','syncFilter'])$(id)?.addEventListener('input',render);$('syncStatUpload')?.addEventListener('click',upload);$('syncStatClearBtn')?.addEventListener('click',clearDailyStat);$('syncRefresh')?.addEventListener('click',()=>{void loadCargoSource(true);void restore();void loadStatusIndex(true);render();});$('syncAlertBtn')?.addEventListener('click',openUnsynced);$('syncAlertClose')?.addEventListener('click',closeUnsynced);$('syncAlertModal')?.addEventListener('click',e=>{if(e.target===$('syncAlertModal'))closeUnsynced();});document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('syncAlertModal')?.classList.contains('hidden'))closeUnsynced();});render();}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',initializeSync514,{once:true});else initializeSync514();
})();

const cfg=window.APP_CONFIG||{};let sb=null,user=null,onlineTrips=[],records=[],pendingImportRows=null,pendingTapaRows=null,tapaRecords=[],loginPin="",selectedTransportId=null,selectedCheckinId=null,activeModule="main",activeTopModule="cargo",activeCategory="Viajes HYM y URBAN",selectedCategories=[],categoryMultiMode=false,permissions={is_admin:false,can_upload:false,can_create_users:false,can_delete_all_transports:false,can_arm:false,can_count:false,can_load:false,can_edit_availability:false,can_edit_physical_plate:false,can_manage_checkin:false};window.getCargoSyncRecords = () => records;
const $=id=>document.getElementById(id);
function toast(m){$("toast").textContent=m;$("toast").classList.add("show");setTimeout(()=>$("toast").classList.remove("show"),3000)}
function configured(){return cfg.SUPABASE_URL&&!cfg.SUPABASE_URL.includes("TU-PROYECTO")&&cfg.SUPABASE_ANON_KEY&&!cfg.SUPABASE_ANON_KEY.includes("TU_ANON")}

// Seguimiento T1 v5.71: carga independiente y persistente de Despachos y Tránsitos.
const t1Settings={despachos:{file:'t1DespachosFile',button:'t1DespachosUpload',remove:'t1DespachosDelete',info:'t1DespachosInfo',preview:'t1DespachosPreview',sheet:'Despachos'},transitos:{file:'t1TransitosFile',button:'t1TransitosUpload',remove:'t1TransitosDelete',info:'t1TransitosInfo',preview:'t1TransitosPreview',sheet:'Transitos'}};
const t1Cached={};
const t1FileState={despachos:'idle',transitos:'idle'};let t1FileLoadVersion=0;
function t1Message(s,err=false){const e=$('t1FileStatus');if(e){e.textContent=s;e.style.color=err?'#ac2a2a':'#23516f';}}
function t1Escape(v){return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function t1Quantity(value){
 // SAP: 900000 => 900; 1,260.000 => 1260; 6,912.000 => 6912.
 const t=String(value??'').trim().replace(/\s/g,'');if(!t)return 0;
 if(/^-?\d{1,3}(?:,\d{3})+\.\d{3}$/.test(t))return Number(t.replace(/,/g,'').replace(/\.\d{3}$/,''));
 if(/^-?\d+\.\d{3}$/.test(t))return Number(t.slice(0,-4));
 if(/^-?\d{1,3}(?:,\d{3})+$/.test(t))return Number(t.replace(/,/g,''))/1000;
 if(/^-?\d+$/.test(t))return Number(t)/1000;
 if(/^-?\d+\.\d+$/.test(t))return Number(t)/1000;
 return 0;
}

function t1Recount(kind,data){
 const c=t1Settings[kind],preview=$(c.preview);if(!preview)return;
 if(!data?.rows?.length){preview.innerHTML='<p style="padding:14px;color:#607f95">'+t1Escape(t1FileState[kind]==='loading'?'Consultando materiales…':t1FileState[kind]==='error'?'No fue posible consultar los materiales.':'Sin materiales cargados.')+'</p>';return;}
 const headers=(data.headers||[]).map(x=>String(x??'').trim().toUpperCase());
 const mi=headers.indexOf('MATERIAL'),di=headers.indexOf('DESCRIPCION'),qi=headers.indexOf('CANTIDAD');
 if([mi,di,qi].some(i=>i<0)){preview.textContent='No se encontraron las columnas MATERIAL, DESCRIPCION y Cantidad.';return;}
 const sum=new Map();
 for(const row of data.rows){const material=String(row[mi]??'').trim();if(!material)continue;
 const desc=String(row[di]??'').trim(), q=t1Quantity(row[qi]);
 let current=sum.get(material);if(!current){current={material,desc,qty:0};sum.set(material,current);}
 if(!current.desc&&desc)current.desc=desc;current.qty+=q;
 }
 const list=[...sum.values()].sort((a,b)=>a.material.localeCompare(b.material,'es',{numeric:true}));
 const fmt=new Intl.NumberFormat('es-CO',{maximumFractionDigits:3});
 preview.innerHTML='<div class="t1RecountTotal">'+list.length+' materiales distintos</div><table><thead><tr><th>MATERIAL</th><th>DESCRIPCIÓN</th><th>CANTIDAD</th></tr></thead><tbody>'+list.map(r=>'<tr><td>'+t1Escape(r.material)+'</td><td>'+t1Escape(r.desc)+'</td><td>'+fmt.format(r.qty)+'</td></tr>').join('')+'</tbody></table>';
}
// Seguimiento de fecha S.M. por registros; no hay confirmacion de entrega en los Excel.
function t1ArrivalDate(value){
 if(value instanceof Date&&!isNaN(value))return new Date(Date.UTC(value.getFullYear(),value.getMonth(),value.getDate()));
 const v=String(value??'').trim();if(!v)return null;
 let y,m,d,match;
 if((match=v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s]|$)/))){y=+match[1];m=+match[2];d=+match[3];}
 else if((match=v.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})(?:\s|$)/))){
  const first=+match[1],second=+match[2];y=+match[3];if(y<100)y+=y>=70?1900:2000;
  // El formato de Excel en estos archivos suele mostrar 10/19/26 (MM/DD/YY).
  if(first>12){d=first;m=second;}else if(second>12){m=first;d=second;}
  else {d=first;m=second;}
 }
 else if(/^\d{5}(?:\.\d+)?$/.test(v)){const n=Number(v);const dt=new Date(Date.UTC(1899,11,30)+Math.floor(n)*86400000);y=dt.getUTCFullYear();m=dt.getUTCMonth()+1;d=dt.getUTCDate();}
 else return null;
 const date=new Date(Date.UTC(y,m-1,d));return date.getUTCFullYear()===y&&date.getUTCMonth()+1===m&&date.getUTCDate()===d?date:null;
}
function t1BogotaToday(){const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Bogota',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());const value=Object.fromEntries(parts.map(x=>[x.type,x.value]));return Date.UTC(+value.year,+value.month-1,+value.day);}


const t1DestinationLimits={'IBA04':3,'IBA26':3,'ICEV1':3,'IUN01':1,'IBA02':3};

function t1SummaryData(kind){
 const file=t1Cached[kind];
 if(!file?.rows?.length)return {loaded:false,rows:[]};
 const headers=(file.headers||[]).map(x=>String(x??'').trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g,''));
 const column=(...names)=>names.map(n=>headers.indexOf(n)).find(i=>i>=0)??-1;
 const indices={
  destino:column('DESTINO'),fecha:column('FECHA S.M.','FECHA SM'),
  placa:column('PLACA'),entrega:column('NO ENTREGA','N° ENTREGA','N ENTREGA'),
  factura:column('FACTURA')
 };
 if(Object.values(indices).some(i=>i<0))return {loaded:true,error:'Faltan columnas necesarias: DESTINO, FECHA S.M., PLACA, No ENTREGA o FACTURA.',rows:[]};
 const today=t1BogotaToday(), seen=new Set(), rows=[];
 for(const row of file.rows){
  const destino=String(row[indices.destino]??'').trim().toUpperCase();
  if(!Object.hasOwn(t1DestinationLimits,destino))continue;
  const date=t1ArrivalDate(row[indices.fecha]);if(!date)continue;
  const delay=Math.max(0,Math.floor((today-date.getTime())/86400000));
  if(delay<t1DestinationLimits[destino])continue;
  const placa=String(row[indices.placa]??'').trim(),entrega=String(row[indices.entrega]??'').trim(),factura=String(row[indices.factura]??'').trim();
  const key=JSON.stringify([destino,date.getTime(),placa,entrega,factura]);
  if(seen.has(key))continue;
  seen.add(key);
  rows.push({fecha:new Intl.DateTimeFormat('es-CO',{timeZone:'UTC',day:'2-digit',month:'2-digit',year:'numeric'}).format(date),placa,entrega,factura,retraso:delay,destino});
 }
 rows.sort((a,b)=>b.retraso-a.retraso||a.destino.localeCompare(b.destino)||a.entrega.localeCompare(b.entrega));
 return {loaded:true,rows};
}
function t1ShowSummary(){
 let dialog=document.getElementById('t1SummaryOverlay');
 if(!dialog){
  dialog=document.createElement('div');dialog.id='t1SummaryOverlay';dialog.className='t1SummaryOverlay';document.body.appendChild(dialog);
  dialog.addEventListener('click',event=>{if(event.target===dialog||event.target.closest('[data-close-t1summary]'))dialog.remove();});
 }
 const sections=['despachos','transitos'].map(kind=>{
  const data=t1SummaryData(kind),label=kind==='despachos'?'Despachos':'Tránsitos';
  if(!data.loaded)return '<section class="t1SummarySection"><h3>🚛 '+label+'</h3><p>Sin archivo cargado.</p></section>';
  if(data.error)return '<section class="t1SummarySection"><h3>🚛 '+label+'</h3><p>'+t1Escape(data.error)+'</p></section>';
  const rows=data.rows.map(r=>'<tr><td>'+t1Escape(r.fecha)+'</td><td>'+t1Escape(r.placa)+'</td><td>'+t1Escape(r.entrega)+'</td><td>'+t1Escape(r.factura)+'</td><td class="bad">'+r.retraso+' días</td></tr>').join('');
  return '<section class="t1SummarySection"><h3>🚛 '+label+'</h3><p><strong>'+data.rows.length+' registros con retraso igual o superior al límite</strong> · Desliza para consultar todos los registros</p><div class="t1SummaryScroll"><table><thead><tr><th>FECHA S.M.</th><th>PLACA</th><th>ENTREGA</th><th>FACTURA</th><th>RETRASO</th></tr></thead><tbody>'+ (rows||'<tr><td colspan="5">Sin registros que cumplan los límites.</td></tr>')+'</tbody></table></div></section>';
 }).join('');
 dialog.innerHTML='<div class="t1SummaryDialog" role="dialog" aria-modal="true" aria-label="Resumen de retrasos"><div class="t1SummaryTop"><div><h2>📊 Resumen de retrasos · Seguimiento T1 <small style="font-size:12px;color:#547891">v5.80</small></h2><p>Fecha de Colombia: '+new Intl.DateTimeFormat('es-CO',{dateStyle:'long',timeZone:'America/Bogota'}).format(new Date())+'</p></div><button class="t1SummaryClose" data-close-t1summary type="button">Cerrar ✕</button></div><div class="t1SummaryGrid">'+sections+'</div><p class="t1SummaryFoot">Se incluyen registros cuyo retraso es igual o superior al límite de su destino: IBA04 (3 días), IBA26 (3), ICEV1 (3), IUN01 (1) e IBA02 (3). Se muestra una fila por combinación de destino, fecha, placa, entrega y factura, sin repetir materiales. Los días transcurridos no confirman por sí solos que un vehículo siga en tránsito.</p></div>';
 dialog.querySelector('[data-close-t1summary]')?.focus();
}

function t1ArrivalHeaders(data){return (data?.headers||[]).map(x=>String(x??'').trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g,''));}
function t1ArrivalColumn(headers,...names){return names.map(n=>headers.indexOf(n)).find(i=>i>=0)??-1;}
function t1ArrivalDetails(kind,by,value){
 const data=t1Cached[kind];if(!data?.rows)return;
 const h=t1ArrivalHeaders(data);
 const col=n=>h.indexOf(n);const groupCol=by==='entrega'?t1ArrivalColumn(h,'NO ENTREGA','N° ENTREGA','Nº ENTREGA','N ENTREGA','ENTREGA'):col('FACTURA');
 if(groupCol<0)return;
 const matches=data.rows.filter(r=>String(r[groupCol]??'').trim()===value);
 const format=new Intl.NumberFormat('es-CO',{maximumFractionDigits:3});
 let modal=document.getElementById('t1DetailsOverlay');
 if(!modal){modal=document.createElement('div');modal.id='t1DetailsOverlay';modal.className='t1DetailsOverlay';document.body.appendChild(modal);modal.addEventListener('click',e=>{if(e.target===modal||e.target.closest('[data-close-t1]'))modal.remove();});}
 modal.innerHTML='<section class="t1DetailsCard" role="dialog" aria-modal="true" aria-label="Detalle de '+(by==='entrega'?'entrega':'factura')+'"><div class="t1DetailsHead"><div><small>SEGUIMIENTO T1 · '+t1Escape(kind.toUpperCase())+'</small><h2>Detalle de '+(by==='entrega'?'entrega':'factura')+': '+t1Escape(value)+'</h2><p>'+matches.length+' registros asociados</p></div><button type="button" data-close-t1 aria-label="Cerrar detalle">✕</button></div><div class="t1DetailsScroll"><table><thead><tr><th>MATERIAL</th><th>DESCRIPCIÓN</th><th>LOTE</th><th>CANTIDAD</th></tr></thead><tbody>'+matches.map(r=>'<tr><td>'+t1Escape(r[col('MATERIAL')])+'</td><td>'+t1Escape(r[col('DESCRIPCION')])+'</td><td>'+t1Escape(r[col('LOTE')])+'</td><td>'+format.format(t1Quantity(r[col('CANTIDAD')]))+'</td></tr>').join('')+'</tbody></table></div></section>';
 modal.querySelector('[data-close-t1]').focus();
}
function t1ArrivalRender(kind,data){
 const panel=$(kind==='despachos'?'t1DespachosPending':'t1TransitosPending');if(!panel)return;
 if(!data?.rows?.length){
  const text=t1FileState[kind]==='loading'?'Consultando vehículos pendientes de llegada…':t1FileState[kind]==='error'?'No fue posible consultar este archivo.':'Sin archivo cargado.';
  panel.innerHTML='<p class="t1ArrivalHelp">'+t1Escape(text)+'</p>';return;
 }
 const headers=t1ArrivalHeaders(data), col=(...names)=>t1ArrivalColumn(headers,...names);
 // DESTINO es la primera columna con ese encabezado (posición 11 en SAP/TT04).
 // ALM y DESTINO ALM son campos distintos; ni sustituir ni renombrar ALM.
 const fields=[['PLACA',col('PLACA')],['ENTREGA',col('NO ENTREGA','N° ENTREGA','Nº ENTREGA','N ENTREGA','ENTREGA')],['FACTURA',col('FACTURA')],['ORIGEN',col('ORIGEN')],['DESTINO',col('DESTINO')],['FECHA S.M.',col('FECHA S.M.','FECHA SM')]];
 const ids=fields.map(([,i])=>i),required=[0,1,2,5],absent=required.filter(i=>ids[i]<0).map(i=>fields[i][0]);
 if(absent.length){panel.innerHTML='<p class="t1ArrivalHelp">Faltan columnas requeridas: '+t1Escape(absent.join(', '))+'</p>';return;}
 const missingRouteFields=[3,4].filter(i=>ids[i]<0).map(i=>fields[i][0]);
 const utcToday=t1BogotaToday();let missing=0;
 const rows=data.rows.map(row=>{const dt=t1ArrivalDate(row[ids[5]]);if(!dt)missing++;return {vals:ids.slice(0,5).map(i=>i<0?'':String(row[i]??'').trim()),delay:dt?Math.max(0,Math.floor((utcToday-dt.getTime())/86400000)):null};});
 // Una fila por combinación de placa / entrega / factura / origen / destino.
 const seen=new Set();const distinct=rows.filter(r=>{const k=JSON.stringify(r.vals);if(seen.has(k))return false;seen.add(k);return true;});
 distinct.sort((a,b)=>(b.delay??-1)-(a.delay??-1));
 const destWarning=missingRouteFields.length?' · El archivo no incluye '+missingRouteFields.join(' ni ')+'. Los valores faltantes se muestran como —.':'';
 panel.innerHTML='<p class="t1ArrivalHelp">Antigüedad calculada desde FECHA S.M. hasta hoy (Colombia). La llegada real requiere validación.'+t1Escape(destWarning)+'</p><div class="t1ArrivalCount">'+distinct.length+' registros únicos para seguimiento'+(missing?' · '+missing+' filas sin fecha válida':'')+'</div><table><thead><tr>'+['PLACA','ENTREGA','FACTURA','ORIGEN','DESTINO','RETRASO'].map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+distinct.map(r=>'<tr><td>'+t1Escape(r.vals[0])+'</td><td><button class="t1DetailLink" data-group="entrega" data-value="'+t1Escape(r.vals[1])+'" type="button">'+t1Escape(r.vals[1]||'—')+'</button></td><td><button class="t1DetailLink" data-group="factura" data-value="'+t1Escape(r.vals[2])+'" type="button">'+t1Escape(r.vals[2]||'—')+'</button></td><td>'+t1Escape(r.vals[3]||'—')+'</td><td>'+t1Escape(r.vals[4]||'—')+'</td><td>'+(r.delay===null?'Sin fecha':'<span class="t1DelayPill '+(r.delay===0?'t1DelayZero':'')+'">'+r.delay+' días</span>')+'</td></tr>').join('')+'</tbody></table>';
 if(!panel.dataset.t1DetailBound){panel.dataset.t1DetailBound='1';panel.addEventListener('click',e=>{const button=e.target.closest('.t1DetailLink');if(button)t1ArrivalDetails(kind,button.dataset.group,button.dataset.value);});}
}
function t1Display(kind,data){const c=t1Settings[kind],e=$(c.info);if(!e)return;
 if(!data?.rows){e.textContent='Sin archivo cargado.';t1Recount(kind,null);t1ArrivalRender(kind,null);return;}
 e.textContent=`${data.filename||'Archivo'} · ${data.rows.length} filas cargadas · ${data.updated_at?new Date(data.updated_at).toLocaleString('es-CO'):''}`;
 t1Recount(kind,data);t1ArrivalRender(kind,data);
}
let t1LastDay=t1BogotaToday();
window.addEventListener('focus',()=>{const today=t1BogotaToday();if(today!==t1LastDay){t1LastDay=today;for(const kind of Object.keys(t1Settings))if(t1Cached[kind])t1ArrivalRender(kind,t1Cached[kind]);}});
async function t1LoadFiles(){
 if(!loginPin||!ctReturnsOpen)return;
 const pin=loginPin,version=++t1FileLoadVersion;
 const active=()=>version===t1FileLoadVersion&&loginPin===pin&&ctReturnsOpen;
 // Despachos y Tránsitos se consultan en paralelo; nunca se carga antes el
 // tablero Cargue y Despacho, ni se interpreta una consulta pendiente como vacía.
 await Promise.all(Object.keys(t1Settings).map(async kind=>{
  const cfg=t1Settings[kind];t1FileState[kind]='loading';$(cfg.info).textContent='Consultando archivo guardado…';
  if(!t1Cached[kind]){t1ArrivalRender(kind,null);t1Recount(kind,null);}
  try{
   const {data,error}=await sb.rpc('ct_t1_file_get',{p_pin:pin,p_kind:kind});
   if(!active())return;
   if(error)throw error;
   t1FileState[kind]='ready';t1Cached[kind]=data||null;t1Display(kind,data);
  }catch(e){
   if(!active())return;
   t1FileState[kind]='error';$(cfg.info).textContent='Error de consulta: '+(e.message||e);
   if(!t1Cached[kind]){t1ArrivalRender(kind,null);t1Recount(kind,null);}
   t1Message('No se pudieron consultar los archivos T1. Verifica la conexión y el acceso a Seguimiento T1.',true);
  }
 }));
}
// SAP exporta algunos .XLS como texto Unicode tabulado (no como libro BIFF).
// Las posiciones se interpretan ANTES de quitar columnas vacías: la cantidad está en Q.
function t1ParseSapDispatchText(buffer){
 const bytes=new Uint8Array(buffer);
 const isUTF16LE=bytes.length>1&&bytes[0]===0xff&&bytes[1]===0xfe;
 const isUTF16BE=bytes.length>1&&bytes[0]===0xfe&&bytes[1]===0xff;
 if(!isUTF16LE&&!isUTF16BE)return null;
 const content=new TextDecoder(isUTF16BE?'utf-16be':'utf-16le').decode(bytes).replace(/^\uFEFF/,'');
 if(!content.includes('\t')||!content.toUpperCase().includes('MATERIAL'))return null;
 return content.split(/\r\n|\n|\r/).map(line=>line.split('\t'));
}
function t1NormalizeDispatchReport(matrix){
 const text=v=>String(v??'').trim();
 const headIndex=matrix.findIndex(row=>text(row[0]).toUpperCase()==='MATERIAL'&&row.some(cell=>text(cell).toUpperCase().includes('ENTREGA')));
 if(headIndex<0)return null;
 const header=matrix[headIndex]||[];
 // Este diseño SAP sitúa Q=índice 16, aunque «CANTIDAD» figura en R=índice 17.
 const isSapLayout=text(header[17]).toUpperCase()==='CANTIDAD'&&text(header[6]).toUpperCase().includes('ENTREGA');
 if(!isSapLayout)return null;
 const columns=[
 ['MATERIAL',0],['DESCRIPCION',2],['NO ENTREGA',6],['POS',7],
 ['FECHA S.M.',8],['FACTURA',9],['DESTINO',11],['ALM',12],
 ['ORIGEN',14],['LOTE',15],['CANTIDAD',16],['UMB',18],
 ['NO PEDIDO',19],['ALM DESTINO',20],['DESTINO ALM',21],['PLACA',22]
 ];
 const rows=matrix.slice(headIndex+1).filter(row=>/^\d+$/.test(text(row[0]))&&text(row[6])).map(row=>columns.map(([,i])=>text(row[i])));
 if(!rows.length)throw Error('El reporte SAP no contiene líneas de despacho válidas.');
 // Las columnas íntegramente vacías se omiten sin alterar la posición de Q original.
 const keep=columns.map((_,i)=>i).filter(i=>columns[i][0]==='CANTIDAD'||rows.some(row=>row[i]!==''));
 return {headers:keep.map(i=>columns[i][0]),rows:rows.map(row=>keep.map(i=>row[i]))};
}
// TT04 SAP (Tránsitos): el .xls puede contener texto UTF-16 tabulado.
// Se conservan las posiciones originales antes de quitar columnas espaciadoras.
// El encabezado CANTIDAD aparece en la posición 17, pero los valores están en 16.
function t1NormalizeTransitTT04(matrix){
 const text=v=>String(v??'').trim();
 const columns=[
  ['MATERIAL',0],['DESCRIPCION',2],['No ENTREGA',6],['POS',7],
  ['FECHA S.M.',8],['FACTURA',9],['DESTINO',11],['ALM',12],
  ['Origen',14],['LOTE',15],['Cantidad',16],['UMB',18],
  ['No PEDIDO',19],['ALM',20],['Destino',21],['Placa',22]
 ];
 const headIndex=matrix.findIndex(row=>
  text(row[0]).toUpperCase()==='MATERIAL'&&
  text(row[2]).toUpperCase()==='DESCRIPCION'&&
  text(row[6]).toUpperCase()==='NO ENTREGA'&&
  text(row[17]).toUpperCase()==='CANTIDAD'&&
  text(row[22]).toUpperCase()==='PLACA'
 );
 if(headIndex<0)return null;
 const rows=[];
 for(const row of matrix.slice(headIndex+1)){
  // Descarta rótulos SAP, encabezados repetidos y filas enteramente vacías.
  if(!/^\d{3,15}$/.test(text(row[0]))||!text(row[2])||!text(row[6]))continue;
  rows.push(columns.map(([,index])=>{
   const value=row[index];
   if(value instanceof Date&&!isNaN(value))return [value.getFullYear(),String(value.getMonth()+1).padStart(2,'0'),String(value.getDate()).padStart(2,'0')].join('-');
   return text(value);
  }));
 }
 if(!rows.length)throw Error('TT04 no contiene registros de Tránsitos válidos.');
 return {headers:columns.map(([name])=>name),rows};
}
async function t1Upload(kind){const cfg=t1Settings[kind],input=$(cfg.file),file=input.files?.[0];if(!file){t1Message('Selecciona primero el archivo Excel de '+kind+'.',true);return;}
 if(!/\.xlsx?$/i.test(file.name)){t1Message('Solo se permiten archivos .xlsx o .xls.',true);return;}
 if(file.size>8*1024*1024){t1Message('El archivo supera 8 MB.',true);return;}
 const btn=$(cfg.button);btn.disabled=true;
 try{
 const buffer=await file.arrayBuffer();
 let matrix=t1ParseSapDispatchText(buffer),normalized=null;
 // El texto SAP se permite también en Tránsitos cuando corresponde al TT04.
 if(!matrix){
  const excel=window.XLSX;
  if(typeof excel?.read!=='function'||typeof excel?.utils?.sheet_to_json!=='function')throw Error('No se pudo cargar el lector Excel. Actualiza la página con Ctrl+Shift+R.');
  const wb=excel.read(buffer,{type:'array',cellDates:true});
  const sheetName=wb.SheetNames.find(n=>n.toLocaleLowerCase('es')===cfg.sheet.toLocaleLowerCase('es'));
  if(!sheetName&&kind!=='despachos'&&!t1NormalizeTransitTT04(excel.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{header:1,defval:'',raw:false,blankrows:false})))throw Error(`El Excel debe incluir la hoja «${cfg.sheet}» o ser un reporte TT04 válido.`);
  const selected=sheetName||wb.SheetNames[0];
  matrix=excel.utils.sheet_to_json(wb.Sheets[selected],{header:1,defval:'',raw:false,blankrows:false});
  if(kind==='despachos'&&!sheetName&&!t1NormalizeDispatchReport(matrix))throw Error('No se encontró la hoja «Despachos» ni un reporte SAP de despachos válido.');
 }
 if(kind==='despachos')normalized=t1NormalizeDispatchReport(matrix);
 if(kind==='transitos')normalized=t1NormalizeTransitTT04(matrix);
 let headers,rows;
 if(normalized){headers=normalized.headers;rows=normalized.rows;}
 else{
  // Para el formato habitual se eliminan filas y columnas enteramente vacías.
  matrix=matrix.filter(row=>row.some(cell=>String(cell??'').trim()!==''));
  if(matrix.length<2)throw Error('El Excel debe incluir encabezados y al menos una fila de datos.');
  const width=Math.max(...matrix.map(row=>row.length));
  const used=Array.from({length:width},(_,i)=>i).filter(i=>matrix.some(row=>String(row[i]??'').trim()!==''));
  headers=used.map(i=>String(matrix[0][i]??'').trim());
  const dateIndex=headers.findIndex(h=>h.toUpperCase()==='FECHA S.M.');
  rows=matrix.slice(1).map(row=>used.map((original,i)=>{
   const v=row[original];if(i===dateIndex&&v instanceof Date&&!isNaN(v))return [v.getFullYear(),String(v.getMonth()+1).padStart(2,'0'),String(v.getDate()).padStart(2,'0')].join('-');
   return String(v??'').trim();
  })).filter(row=>row.some(v=>v!==''));
 }
 if(!rows.length)throw Error('El archivo no contiene filas válidas.');
 if(headers[0]?.trim().toUpperCase()!=='MATERIAL'||!['DESCRIPCION','CANTIDAD'].every(n=>headers.some(h=>h.trim().toUpperCase()===n)))throw Error('Se requieren MATERIAL, DESCRIPCION y Cantidad.');
 if(!confirm(`¿Guardar «${file.name}» (${rows.length} filas)? Reemplazará solamente el archivo de ${kind}.`))return;
 const {error}=await sb.rpc('ct_t1_file_save',{p_pin:loginPin,p_kind:kind,p_filename:file.name,p_headers:headers,p_rows:rows});if(error)throw error;
 t1Message('Archivo '+file.name+' guardado correctamente ('+rows.length+' filas). Recuento Material y Vehículos pendientes de llegada actualizados.');input.value='';await t1LoadFiles();
 }catch(e){t1Message('No se pudo guardar: '+e.message,true);}finally{btn.disabled=false;}}
async function t1Delete(kind){const cfg=t1Settings[kind],cur=t1Cached[kind];if(!cur){t1Message('No hay archivo de '+kind+' para borrar.',true);return;}
 if(!confirm(`¿BORRAR el archivo ${cur.filename||kind} de Supabase? Este proceso no se puede deshacer.`))return;
 const btn=$(cfg.remove);btn.disabled=true;try{const {error}=await sb.rpc('ct_t1_file_delete',{p_pin:loginPin,p_kind:kind});if(error)throw error;await t1LoadFiles();t1Message('Archivo '+kind+' eliminado correctamente.');}catch(e){t1Message('No se pudo borrar: '+e.message,true);}finally{btn.disabled=false;}}

document.addEventListener('click',e=>{if(e.target.closest('#t1SummaryOpen'))t1ShowSummary();});
async function init(){for(const [kind,c] of Object.entries(t1Settings)){$(c.button).addEventListener("click",()=>void t1Upload(kind));$(c.remove).addEventListener("click",()=>void t1Delete(kind));const toggle=$(kind==="despachos"?"t1DespachosRecountToggle":"t1TransitosRecountToggle");toggle.addEventListener("click",()=>{const panel=$(c.preview);panel.hidden=!panel.hidden;toggle.classList.toggle("active",!panel.hidden);});const pt=$(kind==="despachos"?"t1DespachosPendingToggle":"t1TransitosPendingToggle");pt.addEventListener("click",()=>{const panel=$(kind==="despachos"?"t1DespachosPending":"t1TransitosPending");panel.hidden=!panel.hidden;pt.classList.toggle("active",!panel.hidden);if(!panel.hidden)t1ArrivalRender(kind,t1Cached[kind]);});}if(!configured()){$("loginMsg").innerHTML="Falta configurar <b>config.js</b>. Revisa README.";return}if(!window.supabase?.createClient){$("loginMsg").textContent="No cargó el servicio de inicio de sesión. Verifica internet y recarga la página.";return;}sb=supabase.createClient(cfg.SUPABASE_URL,cfg.SUPABASE_ANON_KEY);$("mainModuleBtn").onclick=()=>switchModule("main");$("tapaModuleBtn").onclick=()=>switchModule("tapa");$("cargoPrimaryBtn").onclick=()=>switchModule(activeTopModule==="cargo"?(activeModule==="tapa"?"tapa":"main"):"main");$("checkinPrimaryBtn").onclick=()=>switchModule("checkin");$("brujulaPrimaryBtn").onclick=()=>switchModule("brujula");$("syncPrimaryBtn").onclick=()=>switchModule("sync");$("tapaFamilyFilter").onchange=renderTapa;$("tapaClientFilter").onchange=renderTapa;$("tapaSearch").oninput=renderTapa;$("loginBtn").onclick=login;$("pin").onkeydown=e=>e.key==="Enter"&&login();$("logout").onclick=logout;$("ctFinanceEntry").onclick=ctOpenFinance;$("ctValidacionesEntry").onclick=ctOpenValidaciones;
  // Unificar navegación: los manejadores se registran en el mismo ámbito de app.js.
  // No recargar al abrir módulos embebidos: sesión y permisos se conservan.
  for(const [id,open] of [['ctReturnsEntry',ctOpenReturns],['ctPorteriaBillingEntry',ctBillingOpenModule]]){
    const entry=$(id);
    if(entry) entry.addEventListener('click',event=>{
      event.preventDefault();
      if(!loginPin){toast('Ingresa tu PIN para acceder.');return;}
      void open();
    });
  }
$("ctReturnsBack").onclick=()=>ctBillingOpen?ctBillingCloseModule():ctCloseReturns();$("users").addEventListener("click",e=>{const finance=e.target.closest('.ctFinanceUserToggle');if(finance){void ctChangeFinancePermission(finance.dataset.user,finance.dataset.enabled!=='true');return;}const b=e.target.closest('.ctReturnsUserToggle');if(!b)return;void ctChangeReturnsPermission(b.dataset.user,b.dataset.enabled!=='true');});$("ctManualRefresh")?.addEventListener("click",()=>{void ctManualRefreshAll()});for(const id of ["smartPlate","smartTransport","smartStatus"])$(id).addEventListener(id==="smartStatus"?"change":"input",renderSmartSearch);$("smartClear").onclick=()=>{for(const id of ["smartPlate","smartTransport","smartStatus"])$(id).value="";renderSmartSearch()};$("smartResults").addEventListener("click",e=>{const b=e.target.closest(".smartGoTo");if(b)openSmartResult(b.dataset.category,b.dataset.transporte)});$("openPorteriaPending").onclick=openPorteriaPending;$("closePorteriaPending").onclick=closePorteriaPending;$("porteriaPendingModal").addEventListener("click",e=>{if(e.target.id==="porteriaPendingModal")closePorteriaPending()});document.addEventListener("keydown",e=>{if(e.key==="Escape")closePorteriaPending()});function updateCategoryTabs(){document.querySelectorAll(".categoryTab[data-category]").forEach(btn=>{const on=categoryMultiMode?selectedCategories.includes(btn.dataset.category):btn.dataset.category===activeCategory;btn.classList.toggle("active",on);btn.setAttribute("aria-selected",String(on))});$("clearCategorySelection").style.display=categoryMultiMode?"inline-block":"none";$("categorySelectionHint").textContent=categoryMultiMode?"Selección múltiple activa: haz clic en las demás pestañas para agregarlas o quitarlas.":"Para combinar pestañas, haz doble clic en la primera pestaña y luego haz clic en las demás."}document.querySelectorAll(".categoryTab[data-category]").forEach(btn=>{btn.addEventListener("dblclick",e=>{e.preventDefault();const cat=btn.dataset.category;if(cat==="Todos"){categoryMultiMode=false;selectedCategories=[];activeCategory="Todos";toast("La pestaña Todos ya reúne todas las categorías.");}else{categoryMultiMode=true;selectedCategories=[cat];activeCategory="__MULTI__";toast("Selección múltiple activada. Ahora elige las demás pestañas.");}updateCategoryTabs();ctUpdateOnlineClearButton();render()});btn.addEventListener("click",()=>{const cat=btn.dataset.category;if(categoryMultiMode){if(cat==="Todos"){categoryMultiMode=false;selectedCategories=[];activeCategory="Todos"}else{selectedCategories=selectedCategories.includes(cat)?selectedCategories.filter(x=>x!==cat):[...selectedCategories,cat];if(!selectedCategories.length){categoryMultiMode=false;activeCategory="Viajes HYM y URBAN"}}}else{activeCategory=cat;selectedCategories=[]}updateCategoryTabs();ctUpdateOnlineClearButton();render()})});$("clearCategorySelection").addEventListener("click",()=>{categoryMultiMode=false;selectedCategories=[];activeCategory="Viajes HYM y URBAN";updateCategoryTabs();ctUpdateOnlineClearButton();render()});updateCategoryTabs();setupCategoryHoverPreview();$("ctClearOnlineTrips").onclick=ctClearOnlineTrips;$("importBtn").onclick=prepareImport;$("confirmImportBtn").onclick=confirmImport;$("cancelImportBtn").onclick=cancelImport;$("previewClose").onclick=cancelImport;$("downloadBtn").onclick=downloadExcel;$("beesCompareBtn").onclick=compareBeesCsv;$("beesClearBtn").onclick=clearBeesReport;$("porteriaUploadBtn").onclick=loadPorteriaExcel;$("porteriaClearBtn").onclick=clearPorteria;$("addUser").onclick=addUser;$("saveModulePermissions").onclick=saveModulePermissionEdits;$("cancelModulePermissions").onclick=()=>$("modulePermissionEditor").classList.add("hidden");$("newRole").onchange=updateRoleOptions;$("deleteAllBtn").onclick=deleteAllTransports;$("cancelDeleteBtn").onclick=closeDeleteModal;$("confirmDeleteBtn").onclick=confirmDeleteAll;$("deleteConfirmModal").addEventListener("click",e=>{if(e.target.id==="deleteConfirmModal")closeDeleteModal()});document.querySelectorAll(".statCard").forEach(card=>{card.addEventListener("click",()=>openStatChart(card.dataset.stat));card.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();openStatChart(card.dataset.stat)}})});$("statChartClose").onclick=closeStatChart;$("statChartModal").addEventListener("click",e=>{if(e.target.id==="statChartModal")closeStatChart()});document.addEventListener("keydown",e=>{if(e.key==="Escape")closeStatChart()})}
// Sesión compartida exclusivamente con módulos del mismo origen, abierta desde la portada.
// El PIN se conserva solo en memoria y cada módulo valida sus permisos en Supabase.
const ctSsoWindows=new Set();
const ctSsoAllowedPaths=new Set(['/atenciones-t4/index.html','/liquidacion-financiera/index.html','/validaciones-operacion/index.html','/sox-girardota/index.html']);
function ctOpenAuthorizedModule(path){
 const url=new URL(path,location.href);
 if(url.origin!==location.origin || !ctSsoAllowedPaths.has(url.pathname))return;
 window.location.assign(url.href);
}
window.addEventListener('message',event=>{
 if(event.origin!==location.origin || !event.source || !event.data || event.data.type!=='CT_SSO_REQUEST_V1')return;
 if(!loginPin || !user || !/^[-a-f0-9]{36}$/i.test(String(event.data.nonce||'')))return;
 // Solo responder a una ventana previamente abierta por esta sesión.
 if(!ctSsoWindows.has(event.source))return;
 try{
  const childUrl=new URL(event.source.location.href);
  if(childUrl.origin!==location.origin || !ctSsoAllowedPaths.has(childUrl.pathname))return;
  event.source.postMessage({type:'CT_SSO_REPLY_V1',nonce:event.data.nonce,pin:loginPin},location.origin);
 }catch(e){console.warn('No se validó la ventana del módulo:',e);}
});
async function login(){
 const msg=$("loginMsg"),button=$("loginBtn"),pin=$("pin").value.trim();
 if(!/^\d{1,8}$/.test(pin)){msg.textContent="Ingresa tu PIN numérico de 1 a 8 dígitos.";return;}
 if(!sb){msg.textContent="No se pudo conectar con la base de datos. Recarga la página.";return;}
 button.disabled=true;msg.textContent="Verificando acceso…";
 const limited=async (name,args)=>{
  let timeoutId;
  try{return await Promise.race([sb.rpc(name,args),new Promise((_,reject)=>{timeoutId=setTimeout(()=>reject(new Error("Tiempo de espera agotado. Verifica la conexión e intenta de nuevo.")),18000);})]);}
  finally{clearTimeout(timeoutId);}
 };
 try{
  const {data,error}=await limited("login_by_pin",{p_pin:pin});
  if(error){console.error("Error autenticación:",error);msg.textContent="No se pudo verificar el PIN por un error del servidor. Intenta de nuevo o contacta al administrador.";return;}
  if(!Array.isArray(data)||!data.length){msg.textContent="PIN incorrecto o usuario desactivado.";return;}
  const [pr,dp]=await Promise.all([limited("get_user_permissions_by_pin",{p_pin:pin}),limited("get_user_all_permissions_by_pin",{p_pin:pin})]);
  if(pr.error||!pr.data?.length){console.error("Error permisos base:",pr.error);msg.textContent="Tu PIN fue aceptado, pero no fue posible consultar los permisos principales. Contacta al administrador.";return;}
  if(dp.error||!dp.data?.length){console.error("Error permisos adicionales:",dp.error);msg.textContent="Tu PIN fue aceptado, pero no fue posible consultar los permisos adicionales. Contacta al administrador.";return;}
  const directT1=ctT1RouteRequested();
  if(directT1){
   msg.textContent="Verificando permiso de Seguimiento T1…";
   const t1=await limited("ct_devoluciones_can_access",{p_pin:pin});
   if(t1.error){console.warn("Permiso Seguimiento T1:",t1.error.message);msg.textContent="No se pudo verificar tu permiso de Seguimiento T1. Intenta nuevamente.";return;}
   if(t1.data!==true){msg.textContent="No tienes permiso para Seguimiento T1. Solicita acceso al administrador.";return;}
  }
  user=data[0];loginPin=pin;permissions={...pr.data[0],...dp.data[0]};window.ctNavigationSession?.save(pin);const ctPermShortcut=document.getElementById("ctMainPermissionShortcuts");if(ctPermShortcut){ctPermShortcut.dataset.admin=permissions.is_admin?"yes":"no";ctPermShortcut.classList.toggle("hidden",!permissions.is_admin);}
  try{sessionStorage.setItem("transport_user",JSON.stringify(user));}catch(e){console.warn("SessionStorage:",e);}
  if(directT1){
   ctReturnsAllowed=true;ctRequestedModuleOpened=true;ctShowT1Direct();msg.textContent="";return;
  }
  await Promise.all([loadModuleRights(),ctLoadReturnsPermission(),ctFetchActions()]);await showApp();window.ctNavigationSession?.save(pin);msg.textContent="";
 }catch(e){console.error("No se completó el inicio de sesión:",e);msg.textContent=e.message?.includes("Tiempo de espera")?e.message:"No se pudo completar el ingreso. Verifica tu conexión y vuelve a intentarlo.";}
 finally{button.disabled=false;}
}
const DEFAULT_MODULE_RIGHTS={cargo_view:true,cargo_edit:true,checkin_view:true,checkin_edit:true,rutero_view:true,rutero_edit:true};
let moduleRights={...DEFAULT_MODULE_RIGHTS},selectedPermissionUser=null;
function canModule(module,level){return permissions.is_admin||!!moduleRights[module+"_"+level]}
async function loadModuleRights(){if(permissions.is_admin){moduleRights={cargo_view:true,cargo_edit:true,checkin_view:true,checkin_edit:true,rutero_view:true,rutero_edit:true};return}const{data,error}=await sb.rpc("module_permissions_for_pin",{p_pin:loginPin});if(error){moduleRights={cargo_view:false,cargo_edit:false,checkin_view:false,checkin_edit:false,rutero_view:false,rutero_edit:false};toast("Falta ejecutar SQL de permisos v5.0: "+error.message);return}moduleRights={...DEFAULT_MODULE_RIGHTS,...(data?.[0]||{})};}
function applyModuleRights(){for(const [key,id] of [["cargo","cargoPrimaryBtn"],["checkin","checkinPrimaryBtn"],["rutero","brujulaPrimaryBtn"]])$(id).classList.toggle("hidden",!canModule(key,"view"));$("syncPrimaryBtn").classList.toggle("hidden",!canModule("cargo","view"));$("ctPlateChangesTab").classList.toggle("hidden",!canModule("cargo","view"));$("noModuleAccess").classList.toggle("hidden",["cargo","checkin","rutero"].some(x=>canModule(x,"view")));$("uploadPanel").classList.toggle("hidden",!(canModule("cargo","edit")&&(permissions.can_upload||permissions.is_admin)));$("importBtn").disabled=!canModule("cargo","edit");$("beesCompareBtn").disabled=!canModule("checkin","edit");$("porteriaUploadBtn").disabled=!canModule("checkin","edit");$("brujulaUploadBtn").disabled=!canModule("rutero","edit");if($("brujulaClearBtn"))$("brujulaClearBtn").disabled=!canModule("rutero","edit");if($("syncStatClearBtn"))$("syncStatClearBtn").disabled=!canModule("cargo","edit");if(!canModule("checkin","edit")){ $("beesClearBtn").disabled=true;$("porteriaClearBtn").disabled=true;}}
function setupCheckinCollapses(){document.querySelectorAll(".checkinCollapse").forEach(btn=>{const el=$(btn.dataset.collapse),key="ct_checkin_collapsed_"+btn.dataset.collapse;let hidden=false;try{hidden=localStorage.getItem(key)==="1"}catch(e){}el.classList.toggle("hidden",hidden);btn.textContent=hidden?"Mostrar":"Ocultar";btn.onclick=()=>{const hide=!el.classList.contains("hidden");el.classList.toggle("hidden",hide);btn.textContent=hide?"Mostrar":"Ocultar";try{localStorage.setItem(key,hide?"1":"0")}catch(e){}}})}
// Presentaciones breves: 500 ms totales, solo al ingresar al módulo principal.
let splashTimer=0, splashExitTimer=0;
function playModuleSplash(module){
 if(document.documentElement.classList.contains("ctm-transition-enabled")&&!document.body.classList.contains("ctm-classic"))return;
 const ids={cargo:"cargoSplash",checkin:"checkinSplash",rutero:"ruteroSplash"};
 const id=ids[module];if(!id||!canModule(module,"view"))return;
 clearTimeout(splashTimer);clearTimeout(splashExitTimer);
 for(const splashId of Object.values(ids)){
  const previous=$(splashId);if(previous){previous.classList.add("hidden");previous.classList.remove("depart")}
 }
 const el=$(id);if(!el)return;
 el.classList.remove("hidden","depart");void el.offsetWidth;
 splashTimer=setTimeout(()=>{
  el.classList.add("depart");
  splashExitTimer=setTimeout(()=>el.classList.add("hidden"),200);
 },300);
}
function playCargoSplash(){playModuleSplash("cargo")}
async function editModulePermissions(id,name){if(!permissions.is_admin)return;selectedPermissionUser=id;$("modulePermissionWho").textContent=name;const{data,error}=await sb.rpc("admin_get_module_permissions",{p_admin_pin:loginPin,p_user_id:id});if(error){toast(error.message);return}const rights=data?.[0]||DEFAULT_MODULE_RIGHTS;for(const mod of ["Cargo","Checkin","Rutero"])for(const mode of ["View","Edit"])$("edit"+mod+mode).checked=!!rights[mod.toLowerCase()+"_"+mode.toLowerCase()];$("modulePermissionEditor").classList.remove("hidden");$("modulePermissionEditor").scrollIntoView({behavior:"smooth",block:"center"})}
async function saveModulePermissionEdits(){if(!selectedPermissionUser||!permissions.is_admin)return;const rights={};for(const mod of ["Cargo","Checkin","Rutero"])for(const mode of ["View","Edit"])rights[mod.toLowerCase()+"_"+mode.toLowerCase()]=$("edit"+mod+mode).checked;const{error}=await sb.rpc("admin_set_module_permissions",{p_admin_pin:loginPin,p_user_id:selectedPermissionUser,p_rights:rights});if(error){toast(error.message);return}$("modulePermissionEditor").classList.add("hidden");selectedPermissionUser=null;toast("Permisos de módulos guardados");await loadUsers()}
function setupAdminModuleToggles(){document.querySelectorAll(".moduleToggle").forEach(btn=>{btn.classList.toggle("hidden",!permissions.is_admin);const panel=document.querySelector(`[data-module-panel="${btn.dataset.target}"]`);if(!panel)return;let collapsed=false;try{collapsed=localStorage.getItem(`transport_module_${btn.dataset.target}_collapsed`)==="1"}catch(e){}panel.classList.toggle("collapsed",collapsed);btn.textContent=collapsed?"Desplegar":"Ocultar";btn.onclick=()=>{if(!permissions.is_admin)return;const next=!panel.classList.contains("collapsed");panel.classList.toggle("collapsed",next);btn.textContent=next?"Desplegar":"Ocultar";try{localStorage.setItem(`transport_module_${btn.dataset.target}_collapsed`,next?"1":"0")}catch(e){}}})}
// v5.57: módulo independiente; los permisos se consultan en Supabase, no se confía solo en ocultar botones.
let ctFinanceAllowed=false;
async function ctLoadFinancePermission(){ctFinanceAllowed=false;try{if(loginPin){const {data,error}=await sb.rpc('ct_finance_can_access',{p_pin:loginPin});if(error)throw error;ctFinanceAllowed=data===true;}}catch(e){console.warn('Permiso de Liquidación Financiera:',e.message);} $('ctFinanceEntry')?.classList.toggle('hidden',!ctFinanceAllowed);}
function ctOpenFinance(){if(!ctFinanceAllowed){toast('Sin permiso para Liquidación Financiera');return;}ctOpenAuthorizedModule('liquidacion-financiera/index.html');}
// Validaciones Operación: acceso predeterminado denegado; Supabase determina la visibilidad.
let ctValidacionesAllowed=false;
async function ctLoadValidacionesPermission(){
 ctValidacionesAllowed=false;
 try{if(loginPin){const {data,error}=await sb.rpc('ct_validaciones_can_access',{p_pin:loginPin});if(error)throw error;ctValidacionesAllowed=data===true;}}
 catch(e){console.warn('Permiso de Validaciones Operación:',e.message);}
 $('ctValidacionesEntry')?.classList.toggle('hidden',!ctValidacionesAllowed);
}
function ctOpenValidaciones(){
 // La autorización ya se consultó al ingresar. Evitar una segunda RPC al hacer clic:
 // si la consulta se bloqueaba, el botón parecía no hacer nada.
 if(!loginPin){toast('Ingresa tu PIN para acceder a Validaciones Operación');return;}
 if(!ctValidacionesAllowed){toast('Sin permiso para Validaciones Operación');return;}
 window.ctNavigationSession?.save(loginPin);
 const entry=$('ctValidacionesEntry');
 if(entry){entry.disabled=true;entry.title='Abriendo Validaciones Operación…';}
 ctOpenAuthorizedModule('/validaciones-operacion/index.html');
 // El módulo destino vuelve a comprobar el permiso en Supabase antes de mostrar información.
}
let ctBillingAllowed=false,ctBillingOpen=false,ctBillingTabs={rotation:false,handover:false,rotation_edit:false,handover_edit:false};
async function ctBillingLoadTabs(){
 ctBillingTabs={rotation:false,handover:false,rotation_edit:false,handover_edit:false};
 if(!loginPin||!sb)return ctBillingTabs;
 const {data,error}=await sb.rpc('ct_billing_porteria_tabs_get',{p_pin:loginPin});
 if(error){console.warn('Permisos por pestaña:',error.message);return ctBillingTabs;}
 ctBillingTabs={rotation:data?.rotation===true,handover:data?.handover===true,rotation_edit:data?.rotation_edit===true,handover_edit:data?.handover_edit===true};
 return ctBillingTabs;
}
function ctBillingApplyTabs(){
 const enabled=ctBillingTabs;
 const tabs=[['rotation','portRotationTab','portRotationPanel'],['handover','portHandoverTab','portHandoverPanel']];
 for(const [key,id] of tabs){const btn=$(id);if(btn)btn.hidden=!enabled[key];}
 const first=enabled.rotation?'rotation':enabled.handover?'handover':null;
 if(!first)return;
 const firstButton=$(first==='rotation'?'portRotationTab':'portHandoverTab');
 const other=$(first==='rotation'?'portHandoverTab':'portRotationTab');
 if(firstButton&&!firstButton.classList.contains('selected')&&(!other||other.hidden))firstButton.click();
 if(!enabled.rotation){$('portRotationPanel').hidden=true;$('portHandoverPanel').hidden=false;}
 if(!enabled.handover){$('portHandoverPanel').hidden=true;$('portRotationPanel').hidden=false;}
}
window.ctBillingTabGranted=key=>!!ctBillingTabs[key]||!!permissions?.is_admin;
window.ctBillingTabCanEdit=key=>!!ctBillingTabs[key+'_edit']||!!permissions?.is_admin;

async function ctBillingCheckAccess(){
 ctBillingAllowed=false;
 if(loginPin&&sb){await ctBillingLoadTabs();const {data,error}=await sb.rpc('ct_billing_porteria_can_access',{p_pin:loginPin});if(error){console.warn('Permiso Facturación - Portería:',error.message);}else ctBillingAllowed=data===true;}
 $('ctPorteriaBillingEntry')?.classList.toggle('hidden',!ctBillingAllowed || ctBillingOpen);
 return ctBillingAllowed;
}
window.ctRotationApi=async(name,args={})=>{if(!sb||!loginPin||!ctBillingAllowed)throw Error('Acceso no autorizado');const {data,error}=await sb.rpc(name,{p_pin:loginPin,...args});if(error)throw Error(error.message);return data;};
window.ctRotationIsAdmin=()=>window.ctBillingTabCanEdit('rotation');
window.addEventListener('message',e=>{if(e.origin!==location.origin||e.data?.type!=='CT_T2_PIN_REQUEST'||!loginPin||!window.ctBillingTabGranted('handover'))return;const frame=document.getElementById('ctT2ValidationFrame');if(frame&&frame.contentWindow===e.source)e.source.postMessage({type:'CT_T2_PIN_REPLY',pin:loginPin},location.origin);});
async function ctBillingOpenModule(){
 if(!await ctBillingCheckAccess()){toast('No tienes permiso para Facturación - Portería');return;}
 ctBillingOpen=true;ctBillingApplyTabs();window.dispatchEvent(new Event('ct-billing-opened'));$('app').classList.add('hidden');$('ctReturnsModule').classList.add('hidden');$('ctPorteriaBillingModule').classList.remove('hidden');$('ctReturnsBack').classList.remove('hidden');$('ctPorteriaBillingEntry').classList.add('hidden');$('ctReturnsEntry').classList.add('hidden');$('ctManualRefresh')?.classList.add('hidden');window.scrollTo({top:0,behavior:'smooth'});
}
function ctBillingCloseModule(){
 ctBillingOpen=false;$('ctPorteriaBillingModule').classList.add('hidden');$('app').classList.remove('hidden');$('ctReturnsBack').classList.add('hidden');$('ctPorteriaBillingEntry').classList.toggle('hidden',!ctBillingAllowed);$('ctReturnsEntry').classList.toggle('hidden',!ctReturnsAllowed);$('ctManualRefresh')?.classList.remove('hidden');window.scrollTo({top:0,behavior:'smooth'});
}
let ctReturnsAllowed=false,ctReturnsOpen=false;
async function ctLoadReturnsPermission(){ctReturnsAllowed=false;try{const {data,error}=await sb.rpc('ct_devoluciones_can_access',{p_pin:loginPin});if(error)throw error;ctReturnsAllowed=data===true;}catch(e){console.warn('No se pudo verificar acceso a Devoluciones:',e.message);ctReturnsAllowed=false;}$('ctReturnsEntry')?.classList.toggle('hidden',!ctReturnsAllowed);await Promise.all([ctLoadFinancePermission(),ctLoadValidacionesPermission(),ctBillingCheckAccess()]);}
// v6.30: módulos independientes en otra pestaña. No se comparte el PIN.
function ctOpenModuleNewTab(module){
 const allowed=module==='returns'?ctReturnsAllowed:module==='billing'?ctBillingAllowed:false;
 if(!allowed){toast('No tienes permiso para abrir este módulo');return;}
 const url=new URL(location.pathname,location.href);
 url.searchParams.set('ct_modulo',module);
 window.location.assign(url.href);
}
let ctRequestedModuleOpened=false;
// Una ruta T1 directa se mantiene aislada del tablero operativo desde el login.
function ctT1RouteRequested(){
 const p=new URLSearchParams(location.search),panel=p.get('ct_panel');
 return !['main','platechanges','sync','checkin','brujula'].includes(panel)&&(p.get('ct_modulo')||panel)==='returns';
}
function ctOpenRequestedModule(){
 if(ctRequestedModuleOpened)return;
 const params=new URLSearchParams(location.search);const panel=params.get('ct_panel');if(['main','platechanges','sync','checkin','brujula'].includes(panel)){ctRequestedModuleOpened=true;switchModule(panel);return;}const target=params.get('ct_modulo')||panel;
 if(target!=='returns'&&target!=='billing')return;
 ctRequestedModuleOpened=true;
 // El módulo vuelve a verificar sus permisos antes de abrirse.
 if(target==='returns')void ctOpenReturns();
 else void ctBillingOpenModule();
}
let ctReturnsOpening=false;
function ctStopUnrelatedSplash(){
 clearTimeout(splashTimer);clearTimeout(splashExitTimer);
 for(const id of ['cargoSplash','checkinSplash','ruteroSplash'])$(id)?.classList.add('hidden');
}
function ctShowReturns(){
 ctStopUnrelatedSplash();ctReturnsOpen=true;ctBillingOpen=false;
 $('app').classList.add('hidden');$('ctPorteriaBillingModule').classList.add('hidden');
 $('ctT1Loading')?.classList.add('hidden');$('ctReturnsModule').classList.remove('hidden');
 $('ctReturnsBack').classList.toggle('hidden',ctT1RouteRequested()&&window.parent!==window);
 $('ctReturnsEntry').classList.add('hidden');$('ctManualRefresh')?.classList.add('hidden');
 window.scrollTo({top:0,behavior:'auto'});void t1LoadFiles();
}
function ctShowT1Direct(){
 document.documentElement.classList.add('ct-t1-route');
 $('app').classList.add('hidden');$('login').classList.add('hidden');
 $('logout').classList.remove('hidden');$('userName').textContent=user.name;$('connection').textContent='● Conectado';
 // No se ejecuta showApp(): evita cargar Cargue, Check-in u otros módulos.
 ctShowReturns();
}
async function ctOpenReturns(){
 if(!loginPin||ctReturnsOpening||ctReturnsOpen)return;
 const pin=loginPin,previouslyHidden=$('app').classList.contains('hidden');
 ctReturnsOpening=true;document.documentElement.classList.add('ct-t1-opening');ctStopUnrelatedSplash();
 $('app').classList.add('hidden');$('ctT1Loading')?.classList.remove('hidden');
 let timer;
 try{
  // Revalidar únicamente Seguimiento T1; no esperar permisos de otros módulos.
  const {data,error}=await Promise.race([sb.rpc('ct_devoluciones_can_access',{p_pin:pin}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Tiempo de espera agotado al verificar Seguimiento T1.')),18000)})]);
  if(pin!==loginPin)return;
  if(error)throw error;
  ctReturnsAllowed=data===true;
  if(!ctReturnsAllowed){$('ctReturnsEntry').classList.add('hidden');toast('Sin permiso para Seguimiento T1');return;}
  ctShowReturns();
 }catch(e){if(pin===loginPin)toast('No se pudo abrir Seguimiento T1: '+(e.message||e));}
 finally{
  clearTimeout(timer);ctReturnsOpening=false;document.documentElement.classList.remove('ct-t1-opening');$('ctT1Loading')?.classList.add('hidden');
  if(!ctReturnsOpen&&pin===loginPin&&!ctT1RouteRequested())$('app').classList.toggle('hidden',previouslyHidden);
 }
}
function ctCloseReturns(){
 ctReturnsOpen=false;t1FileLoadVersion++;$('ctReturnsModule').classList.add('hidden');
 // En una ventana independiente, Volver navega de manera explícita al centro
 // y conserva su autenticación; no se muestra el tablero dentro del panel T1.
 if(ctT1RouteRequested()){
  if(window.parent!==window){$('ctReturnsModule').classList.remove('hidden');ctReturnsOpen=true;return;}
  window.ctNavigationSession?.markReturn?.();const url=new URL(location.href);url.searchParams.delete('ct_panel');url.searchParams.delete('ct_modulo');location.assign(url.href);return;
 }
 $('app').classList.remove('hidden');$('ctReturnsBack').classList.add('hidden');$('ctReturnsEntry').classList.toggle('hidden',!ctReturnsAllowed);$('ctManualRefresh')?.classList.remove('hidden');window.scrollTo({top:0,behavior:'smooth'});
}
async function ctPaintReturnsAdminPermissions(){if(!permissions.is_admin)return;const {data,error}=await sb.rpc('ct_devoluciones_admin_list',{p_admin_pin:loginPin});if(error){console.warn('Permisos Seguimiento T1:',error.message);toast('No se pudieron consultar los permisos de Seguimiento T1: '+error.message);return;}const rights=new Map((data||[]).map(r=>[String(r.user_id),!!r.can_view]));document.querySelectorAll('.ctReturnsUserToggle').forEach(b=>{const on=rights.get(b.dataset.user)===true;b.dataset.enabled=String(on);b.textContent=on?'📦 Seguimiento T1: Permitido':'📦 Seguimiento T1: Sin acceso';b.classList.toggle('ctReturnsGranted',on);});}
async function ctPaintFinanceAdminPermissions(){
 if(!permissions.is_admin)return;
 const {data,error}=await sb.rpc('ct_finance_admin_list',{p_admin_pin:loginPin});
 if(error){toast('Permisos de Liquidación: '+error.message);return;}
 const rights=new Map((data||[]).map(r=>[String(r.user_id),!!r.can_view]));
 document.querySelectorAll('.ctFinanceUserToggle').forEach(b=>{
  const on=rights.get(b.dataset.user)===true;
  b.dataset.enabled=String(on);
  b.textContent=on?'💵 Financiera: Permitido':'💵 Financiera: Sin acceso';
  b.classList.toggle('ctReturnsGranted',on);
 });
}
async function ctChangeFinancePermission(id,enabled){
 if(!permissions.is_admin)return;
 const {error}=await sb.rpc('ct_finance_admin_set_access',{p_admin_pin:loginPin,p_user_id:id,p_can_view:enabled});
 if(error){toast('No se pudo guardar el permiso financiero: '+error.message);return;}
 toast(enabled?'Acceso a Liquidación Financiera autorizado':'Acceso a Liquidación Financiera revocado');
 await ctPaintFinanceAdminPermissions();
}
async function ctChangeReturnsPermission(id,enabled){if(!permissions.is_admin)return;const {error}=await sb.rpc('ct_devoluciones_admin_set_access',{p_admin_pin:loginPin,p_user_id:id,p_can_view:enabled});if(error){toast('No se pudo guardar permiso: '+error.message);return;}toast(enabled?'Acceso a Seguimiento T1 autorizado':'Acceso a Seguimiento T1 revocado');await ctPaintReturnsAdminPermissions();}

// Brújula y Rutero diario: autorización independiente en Supabase.
async function ctBrujulaDailyCheck(){
 const btn=document.getElementById('ctBrujulaDailyEntry');if(!btn)return;
 btn.classList.add('hidden');
 if(!loginPin||!sb)return;
 try{const {data,error}=await sb.rpc('ct_brujula_access_get',{p_pin:loginPin});
  if(!error&&data?.can_view===true)btn.classList.remove('hidden');
 }catch(err){console.warn('Brújula y Rutero pendiente de configuración:',err);}
}

// SOX Girardota - acceso consultado en Supabase en cada inicio de sesión.
async function ctSoxCheck(){
 const btn=document.getElementById('ctSoxEntry'); if(!btn)return;
 btn.classList.add('hidden');
 if(!loginPin||!sb)return;
 try{const {data,error}=await sb.rpc('ct_sox_rights',{p_pin:loginPin});
   if(!error&&data?.can_access===true)btn.classList.remove('hidden');
 }catch(e){console.warn('SOX Girardota pendiente de migración:',e.message);}
}
async function ctUrbanCheck(){
 const btn=document.getElementById('ctUrbanEntry');if(!btn)return;
 btn.classList.add('hidden');if(!loginPin||!sb)return;
 try{const {data,error}=await sb.rpc('ct_urban_rights',{p_pin:loginPin});
  if(!error&&data?.can_view===true)btn.classList.remove('hidden');
 }catch(e){console.warn('Despachos Urban requiere configurar su SQL:',e.message)}
}
async function ctT4Check(){
 const btn=document.getElementById('ctT4Entry');if(!btn)return;
 btn.classList.add('hidden');
 if(!loginPin||!sb)return;
 try{const {data,error}=await sb.rpc('ct_t4_rights',{p_pin:loginPin});
  if(!error&&data?.can_view===true)btn.classList.remove('hidden');
 }catch(err){console.warn('Atenciones T4 aún no configurado:',err)}
}
async function showApp(){void ctUrbanCheck();void ctT4Check();void ctSoxCheck();$("ctReturnsEntry")?.classList.toggle("hidden",!ctReturnsAllowed);$("ctPorteriaBillingEntry")?.classList.toggle("hidden",!ctBillingAllowed);$("ctFinanceEntry")?.classList.toggle("hidden",!ctFinanceAllowed);$("ctValidacionesEntry")?.classList.toggle("hidden",!ctValidacionesAllowed);$("ctPrecintosEntry")?.classList.remove("hidden");$("ctInventarioEntry")?.classList.remove("hidden");$("ctManualRefresh")?.classList.remove("hidden");$("login").classList.add("hidden");$("app").classList.remove("hidden");$("logout").classList.remove("hidden");$("userName").textContent=user.name;$("connection").textContent="● Conectado";if(permissions.can_upload||permissions.is_admin)$("uploadPanel").classList.remove("hidden");if(permissions.can_create_users||permissions.is_admin)$("usersPanel").classList.remove("hidden");if(permissions.can_delete_all_transports||permissions.is_admin)$("deletePanel").classList.remove("hidden");if(permissions.is_admin||permissions.can_create_users){$("checkinPermissionLabel").classList.remove("hidden")}$("historyPanel").classList.toggle("hidden",!permissions.is_admin);setupAdminModuleToggles();setupCheckinCollapses();ctSetupCheckinFilters();ctSetupActionSettings();applyModuleRights();if(permissions.is_admin){$("permissionLabel").classList.remove("hidden");$("createPermissionLabel").classList.remove("hidden");$("deletePermissionLabel").classList.remove("hidden");$("statusPermissionLabels").classList.remove("hidden")}updateRoleOptions();window.dispatchEvent(new Event("ct-workspace-ready"));await refresh();await refreshCheckin();await loadSharedCheckin();subscribe();if(permissions.is_admin)loadUsers();if(!canModule("cargo","view"))switchModule(canModule("checkin","view")?"checkin":"brujula");else playCargoSplash();ctOpenRequestedModule();window.dispatchEvent(new Event("ct-workspace-ready"))}
// v5.63: borrar solo Viajes en Línea y verificar en el servidor ANTES y DESPUÉS.
let ctOnlineClearBusy=false;
function ctUpdateOnlineClearButton(){
 const btn=$('ctClearOnlineTrips');if(!btn)return;
 const inOnline=activeCategory==='Viajes en línea'||(categoryMultiMode&&selectedCategories.includes('Viajes en línea'));
 btn.classList.toggle('hidden',!(permissions.is_admin&&inOnline));
 btn.disabled=ctOnlineClearBusy||!onlineTrips.length;
 btn.title=onlineTrips.length?`Eliminar ${onlineTrips.length} viajes de la categoría Viajes en línea`:'No hay viajes en línea cargados';
}
async function ctReadOnlineTripCount(){
 const {data,error}=await sb.rpc('ct_online_trip_count_secure',{p_pin:loginPin});
 if(error)throw new Error('No se pudo comprobar Supabase: '+error.message+'. Instala INSTALAR_LIMPIEZA_VIAJES_EN_LINEA_v563.sql.');
 const value=Number(data);
 if(!Number.isInteger(value)||value<0)throw new Error('Supabase devolvió un conteo de viajes inválido.');
 return value;
}
async function ctClearOnlineTrips(){
 if(ctOnlineClearBusy)return;
 if(!permissions.is_admin){alert('Solo el administrador puede eliminar viajes en línea.');return;}
 const btn=$('ctClearOnlineTrips');
 ctOnlineClearBusy=true;
 if(btn){btn.disabled=true;btn.textContent='Verificando Supabase…';}
 try{
  const count=await ctReadOnlineTripCount();
  if(!count){await refresh();alert('La tabla Viajes en Línea ya está vacía en Supabase.');return;}
  const confirmation=prompt(`Se eliminarán DEFINITIVAMENTE ${count} viajes de la tabla ct_viajes_en_linea.\nLos viajes cargados mediante Excel no se eliminarán.\n\nEscribe ELIMINAR para confirmar:`);
  if(confirmation===null)return;
  if(confirmation!=='ELIMINAR'){alert('Operación cancelada: debes escribir ELIMINAR exactamente.');return;}
  if(btn)btn.textContent='Eliminando…';
  const {data,error}=await sb.rpc('ct_online_trip_clear_secure',{p_pin:loginPin,p_confirmation:confirmation});
  if(error)throw new Error('Supabase rechazó la eliminación: '+error.message+'. Verifica el SQL v5.63 y tu permiso de administrador.');
  const remaining=await ctReadOnlineTripCount();
  if(remaining!==0)throw new Error(`La eliminación no se completó. Supabase todavía contiene ${remaining} viajes de Viajes en Línea; la operación informó ${Number(data)||0} eliminados.`);
  selectedTransportId=null;selectedCheckinId=null;
  await refresh();await refreshCheckin();
  alert(`Eliminación verificada: ${count} viajes retirados de Supabase. Quedan 0 viajes en línea.`);
 }catch(e){console.error('[Borrado Viajes en Línea]',e);alert('No fue posible completar el borrado.\n'+(e?.message||String(e)));}
 finally{ctOnlineClearBusy=false;if(btn)btn.textContent='🗑 Eliminar viajes cargados';ctUpdateOnlineClearButton();}
}
function logout(){
 for(const child of ctSsoWindows){try{if(!child.closed)child.postMessage({type:'CT_SSO_LOGOUT_V1'},location.origin)}catch(e){}}
 ctSsoWindows.clear();window.ctNavigationSession?.clear(true);loginPin="";sessionStorage.clear();location.reload()
}
function updateRoleOptions(){const admin=permissions.is_admin;const opt=$("newRole").querySelector('option[value="Administrador"]');if(opt)opt.disabled=!admin;if(!admin&&$("newRole").value==="Administrador")$("newRole").value="Operativo";if(!admin){$("newCanUpload").checked=false;$("newCanCreateUsers").checked=false;$("newCanDeleteAll").checked=false;["newCanArm","newCanCount","newCanLoad","newCanAvailability","newCanPhysicalPlate"].forEach(id=>$(id).checked=false)}}

// v5.46: vista flotante al hacer clic en una categoría, conservando su filtro normal.
function setupCategoryHoverPreview(){
 const tabs=[...document.querySelectorAll('.categoryTab[data-category]')];
 if(!tabs.length||document.getElementById('ctCategoryHover'))return;
 const panel=document.createElement('section');
 panel.id='ctCategoryHover';panel.className='ctCategoryHover';
 panel.setAttribute('role','region');panel.setAttribute('aria-label','Vista previa de transportes por categoría');
 panel.innerHTML=`<div class="ctCategoryHoverTop"><div><div class="ctCategoryHoverEyebrow">VISTA RÁPIDA POR CATEGORÍA</div><h3 id="ctCategoryHoverTitle">Transportes</h3><p id="ctCategoryHoverCount">0 transportes</p></div><button type="button" class="ctCategoryHoverClose" aria-label="Cerrar vista previa">✕</button></div><div class="ctCategoryHoverScroll"><table><thead><tr><th>Transporte</th><th>Viaje</th><th>Placa</th><th>Estado</th></tr></thead><tbody id="ctCategoryHoverRows"></tbody></table></div><p class="ctCategoryHoverFoot">La pestaña filtra la tabla principal. Desplázate aquí para revisar todos los transportes.</p>`;
 document.body.appendChild(panel);
 let opened=null,hideTimer=0;
 const esc=(value)=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 function rowsFor(category){
   const excel=records.filter(r=>r.estado!=='Cargado');
   const online=onlineTrips.filter(r=>r.estado!=='Cargado').map(r=>({...r,categoria:'Viajes en línea'}));
   const combined=[...excel,...online];
   return category==='Todos'?combined:combined.filter(r=>(r.categoria||'Sin categoría')===category);
 }
 function show(category){
   clearTimeout(hideTimer);opened=category;
   const list=rowsFor(category);
   panel.querySelector('#ctCategoryHoverTitle').textContent=category;
   panel.querySelector('#ctCategoryHoverCount').textContent=`${list.length.toLocaleString('es-CO')} transportes`;
   const body=panel.querySelector('#ctCategoryHoverRows');
   body.innerHTML=list.length?list.map(r=>`<tr><td>${esc(r.transporte)}</td><td>${esc(r.viaje)}</td><td>${esc(r.placa)}</td><td>${esc(r.estado||'Pendiente')}</td></tr>`).join(''):'<tr><td colspan="4" class="ctCategoryEmpty">No hay transportes pendientes en esta categoría.</td></tr>';
   panel.querySelector('.ctCategoryHoverScroll').scrollTop=0;
   panel.classList.add('ctCategoryHoverVisible');
 }
 function hide(){clearTimeout(hideTimer);opened=null;panel.classList.remove('ctCategoryHoverVisible')}
 function delayHide(){clearTimeout(hideTimer);hideTimer=setTimeout(hide,280)}
 tabs.forEach(tab=>{
  tab.addEventListener('click',()=>{
    const category=tab.dataset.category;
    if(opened===category)hide(); else show(category);
  });
 });
 // El recuadro permanece abierto hasta cerrar, cambiar de pestaña o hacer clic fuera.
 panel.querySelector('.ctCategoryHoverClose').addEventListener('click',hide);
 document.addEventListener('keydown',e=>{if(e.key==='Escape')hide()});
 document.addEventListener('click',e=>{if(opened&&!e.target.closest('.ctCategoryHover')&&!e.target.closest('.categoryTab[data-category]'))hide()});
}

async function loadOnlineTrips(){
 if(!sb||!loginPin)return;
 const result=await sb.rpc('ct_online_trip_list_secure',{p_pin:loginPin});
 if(result.error){console.warn('[Viajes en línea]',result.error.message);onlineTrips=[];return;}
 onlineTrips=Array.isArray(result.data)?result.data:[];ctUpdateOnlineClearButton();
}

async function refresh(){const{data,error}=await sb.rpc("list_transports_with_category");if(error){toast(error.message);return}records=data||[];
// La fuente de la categoria es el Excel de Cargue y Despacho, no el texto del viaje.
const categoryResult=await sb.rpc('ct_transport_category_rows_secure',{p_pin:loginPin});
if(categoryResult.error){
  toast('Categorías no disponibles: ejecuta ACTUALIZACION_SUPABASE_v5_29.sql. '+categoryResult.error.message);
  console.error('[Categorías]',categoryResult.error);
  records=records.map(r=>({...r,categoria:r.categoria||'Sin categoría'}));
}else{
  const ck=(t,v,pl)=>[t,v,pl].map(x=>String(x??'').trim().toUpperCase()).join('|');
  const byKey=new Map((categoryResult.data||[]).map(x=>[ck(x.transporte,x.viaje,x.placa),x.categoria]));
  records=records.map(r=>({...r,categoria:byKey.get(ck(r.transporte,r.viaje,r.placa))||r.categoria||'Sin categoría'}));
  const noCat=records.filter(r=>r.categoria==='Sin categoría').length;
  if(noCat){toast(`${noCat} viajes sin categoría. Reimporta PRB07.xlsx después de instalar SQL v5.29.`);}
}
await loadOnlineTrips();
const extra=await sb.rpc("list_transport_vehicle_fields");if(!extra.error){const fields=new Map((extra.data||[]).map(x=>[String(x.id),x]));records=records.map(r=>({...r,...(fields.get(String(r.id))||{})}))}window.syncCargoRecords = records;
(window.ctSmartStamps ||= {}).cargo=Date.now();
window.dispatchEvent(new CustomEvent('cargo-records-updated',{detail:{count:records.length}}));
render();renderSmartSearch();if(permissions.is_admin)loadHistory()}
window.refreshSmartSearch=()=>renderSmartSearch();function renderSmartSearch(){
 const panel=$("smartSearchPanel");if(!panel)return;
 const plate=$("smartPlate").value.trim().toUpperCase().replace(/\s+/g,"");
 const transport=$("smartTransport").value.trim().toUpperCase().replace(/^S(?=\d)/,"");
 const option=$("smartStatus").value;
 const summary=$("smartSummary"),wrap=$("smartResultsWrap"),tbody=$("smartResults");
 if(!plate&&!transport&&!option){summary.textContent="Escribe una placa, un número de transporte o selecciona un Status para consultar todas las categorías.";wrap.classList.add("hidden");tbody.innerHTML="";return}
 const all=[...records,...onlineTrips.map((r,i)=>({...r,id:-1000000-Number(r.id),categoria:"Viajes en línea",estado:r.estado||"Pendiente",is_online:true}))];
 const getStatus=window.getTransportRuteroStatus||(()=>"");
 const matching=all.filter(r=>{
  const key=String(r.transporte||"").toUpperCase().replace(/^S(?=\d)/,"");
  const actualPlate=String(r.placa||"").toUpperCase().replace(/\s+/g,"");
  const actualPhysical=String(r.cambio_placa||"").toUpperCase().replace(/\s+/g,"");
  if(plate&&!actualPlate.includes(plate)&&!actualPhysical.includes(plate))return false;
  if(transport&&!key.includes(transport))return false;
  if(option){const [kind,val]=option.split(":");if(kind==="estado"&&String(r.estado||"").toUpperCase()!==val.toUpperCase())return false;
  if(kind==="status"){const status=String(getStatus(r.transporte)||"");if(!status.split(/[·,;|\/\s]+/).includes(val))return false;}}
  return true;
 });
 summary.textContent=`${matching.length.toLocaleString("es-CO")} transporte(s) encontrados en ${new Set(matching.map(r=>r.categoria||"Sin categoría")).size} pestaña(s).`+(option.startsWith("status:")&&!matching.length?" Si acabas de cargar el Rutero, actualiza el reporte para recuperar su índice de Status.":"");
 wrap.classList.remove("hidden");
 tbody.innerHTML=matching.slice(0,400).map(r=>`<tr><td><b>${esc(r.transporte)}</b></td><td>${esc(r.viaje)}</td><td>${esc(r.placa)}</td><td><span class="smartCategory">${esc(r.categoria||"Sin categoría")}</span></td><td>${esc(r.estado||"—")}</td><td>${esc(getStatus(r.transporte)||"—")}</td><td><button type="button" class="secondary smartGoTo" data-category="${esc(r.categoria||"Sin categoría")}" data-transporte="${esc(r.transporte)}">Ver pestaña</button></td></tr>`).join("")||'<tr><td colspan="7">No hay coincidencias en las categorías cargadas.</td></tr>';
 if(matching.length>400)summary.textContent+=" Se muestran los primeros 400 resultados; escribe más caracteres para precisar.";
}
function openSmartResult(category,transporte){
 const tabs=[...document.querySelectorAll(".categoryTab[data-category]")];
 const dest=tabs.find(el=>el.dataset.category===category);
 categoryMultiMode=false;selectedCategories=[];activeCategory=dest?category:"Todos";
 document.querySelectorAll(".categoryTab[data-category]").forEach(btn=>{const on=btn.dataset.category===activeCategory;btn.classList.toggle("active",on);btn.setAttribute("aria-selected",String(on))});
 $("clearCategorySelection").style.display="none";
 $("categorySelectionHint").textContent=`Categoría localizada: ${category}. Transporte: ${transporte}.`;
 render();
 const row=[...$("rows").querySelectorAll("tr")].find(tr=>tr.cells?.[1]?.textContent.trim().toUpperCase()===String(transporte).toUpperCase());
 if(row){row.classList.add("smartFoundRow");row.scrollIntoView({behavior:"smooth",block:"center"});}else{$("mainModuleView").scrollIntoView({behavior:"smooth",block:"start"})}
}
function render(){
ctUpdateOnlineClearButton();
const allRecords=[...records,...onlineTrips.map(r=>({id:-1000000-Number(r.id),transporte:r.transporte,viaje:r.viaje,placa:r.placa,categoria:"Viajes en línea",estado:r.estado||"Pendiente",novedad:"",is_online:true,created_at:r.created_at}))];
const filterCategory=arr=>activeCategory==="Todos"?arr:(categoryMultiMode&&selectedCategories.length?arr.filter(r=>selectedCategories.includes(r.categoria||"Sin categoría")):arr.filter(r=>(r.categoria||"Sin categoría")===activeCategory));
// Las tarjetas y las barras utilizan el universo completo, incluso los Cargados que ya están en CHECKIN.
const reportList=filterCategory(allRecords);
// La tabla de trabajo conserva únicamente los viajes aún pendientes de CHECKIN.
const list=reportList.filter(r=>r.estado!=="Cargado");
window.currentCargoFilteredRecords=list;
window.currentCargoAllStatusRecords=reportList;
window.syncCargoRecords=records;
window.renderSyncReport?.();updatePorteriaPendingCount();
const total=reportList.length;
const armadoCount=reportList.filter(r=>r.estado==="Armado").length;
const contadoCount=reportList.filter(r=>r.estado==="Contado").length;
const cargadoCount=reportList.filter(r=>r.estado==="Cargado").length;
const pendienteCount=total-cargadoCount;
$("total").textContent=total;
$("pendientes").textContent=pendienteCount;
$("armados").textContent=armadoCount;
$("contados").textContent=contadoCount;
$("cargados").textContent=cargadoCount;
const pct=n=>total?Math.round(n*100/total):0;
for(const [name,count] of [["Pendiente",pendienteCount],["Armado",armadoCount],["Contado",contadoCount],["Cargado",cargadoCount]]){
$("progress"+name+"Count").textContent=count;
$("progress"+name+"Pct").textContent=pct(count)+"%";
$("progress"+name+"Bar").style.width=pct(count)+"%";
}
$("rows").innerHTML=list.map(r=>{const has=String(r.novedad||"").trim()!=="";const ev=r.estado_vehiculo||"";const selected=String(selectedTransportId)===String(r.id);const canAvailability=canModule("cargo","edit")&&(permissions.is_admin||permissions.can_edit_availability);const canPlate=canModule("cargo","edit")&&(permissions.is_admin||permissions.can_edit_physical_plate);const nextAction=ctNextAction(r.estado);const canAction=canModule("cargo","edit")&&!!nextAction&&ctActionAllowed(nextAction);return `<tr class="${has?"hasNovelty ":""}${selected?"transportSelected":""}"><td>${`<button type="button" class="${selected?"selectedTransportBtn":"secondary selectTransportBtn"}" onclick="selectTransport(${r.id})">${selected?"✓ Seleccionado":"Seleccionar"}</button>`}</td><td>${esc(r.transporte)}</td><td>${esc(r.viaje)}</td><td><b>${esc(r.placa)}</b></td><td>${has?`<span class="novelty">${esc(r.novedad)}</span>`:"—"}</td><td><select class="vehicleState ${vehicleClass(ev)}" aria-label="Disponibilidad De Vehiculos para ${esc(r.placa)}" ${(r.is_online||!selected||!canAvailability)?"disabled":""} onchange="saveVehicleField(${r.id},'estado_vehiculo',this.value)"><option value="">Seleccionar...</option><option ${ev==="Bodega"?"selected":""}>Bodega</option><option ${ev==="Sobredimensionado"?"selected":""}>Sobredimensionado</option><option ${ev==="OK para utilizar"?"selected":""}>OK para utilizar</option></select></td><td><input class="plateChange" aria-label="Placa Fisica para ${esc(r.placa)}" ${(r.is_online||!selected||!canPlate)?"disabled":""} maxlength="8" value="${esc(r.cambio_placa||"")}" placeholder="Máx. 8 caracteres" onchange="this.value=normalizePhysicalPlate(this.value);saveVehicleField(${r.id},'cambio_placa',this.value)" oninput="this.value=normalizePhysicalPlate(this.value)"></td><td><span class="badge ${r.estado}">${esc(r.estado)}</span></td><td><button onclick="advance(${r.id})" ${(!selected||!canAction||r.estado==="Cargado")?"disabled":""}>${nextAction?ctActionLabel(nextAction):"—"}</button></td><td>${r.is_online?"<b style=\"color:#047857\">En línea</b>":"—"}</td><td><span class="porteriaBadge ${getPorteriaStatus(r.transporte)==="Con salida"?"porteriaYes":getPorteriaStatus(r.transporte)==="Sin salida"?"porteriaNo":"porteriaUnknown"}">${getPorteriaStatus(r.transporte)}</span></td></tr>`}).join("")||'<tr><td colspan="11">No hay registros con estos filtros.</td></tr>';const selectedRecord=allRecords.find(r=>String(r.id)===String(selectedTransportId));if(selectedTransportId&&!selectedRecord)selectedTransportId=null}
function selectTransport(id){selectedTransportId=String(selectedTransportId)===String(id)?null:String(id);const r=Number(id)<0?onlineTrips.find(x=>String(-1000000-x.id)===String(id)):records.find(x=>String(x.id)===String(id));toast(selectedTransportId?`Transporte seleccionado: ${r?.transporte||""} · Viaje ${r?.viaje||""}. Ya puedes modificar los campos permitidos.`:"Selección cancelada.");render()}
function openStatChart(key){const visible=window.currentCargoAllStatusRecords||[];const total=visible.length;const config={total:{label:"Total",rows:visible,color:"#1769aa"},pendientes:{label:"Pendientes por cargar",rows:visible.filter(r=>r.estado!=="Cargado"),color:"#dc2626"},armados:{label:"Armados",rows:visible.filter(r=>r.estado==="Armado"),color:"#f97316"},contados:{label:"Contados",rows:visible.filter(r=>r.estado==="Contado"),color:"#2563eb"},cargados:{label:"Cargados",rows:visible.filter(r=>r.estado==="Cargado"),color:"#22c55e"},novedades:{label:"Con novedad",rows:visible.filter(r=>String(r.novedad||"").trim()!==""),color:"#ef4444"}};const item=config[key];if(!item)return;const count=item.rows.length,percent=total?Math.round(count*100/total):0;$("statChartTitle").textContent="Avance: "+item.label;$("statChartCount").textContent=count.toLocaleString("es-CO");$("statChartPercent").textContent=percent+"% de los registros filtrados";$("statChartFill").style.width=percent+"%";$("statChartFill").style.background=item.color;$("statChartTruck").style.left=`calc(${Math.min(percent,96)}% - 4px)`;$("statChartTruck").setAttribute("aria-label",`Camión en ${percent} por ciento`);$("statChartTotal").textContent=`Total filtrado: ${total.toLocaleString("es-CO")} transportes`;$("statChartVehicleHeading").textContent=`Transportes en categoría: ${count}`;$("statChartVehicles").innerHTML=count?item.rows.map(r=>`<div class="statVehicleRow"><span class="statVehicleName">${esc(String(r.transporte??"Sin nombre").trim())} - ${esc(String(r.placa??"Sin placa").trim())}</span></div>`).join(""):'<p class="statVehicleEmpty">No hay transportes en esta categoría.</p>';$("statChartModal").classList.remove("hidden");$("statChartClose").focus()}function closeStatChart(){$("statChartModal")?.classList.add("hidden")}
let ctPlatePending=[],ctPlatePreparedIds=[],ctPlateSent=[];
function ctPlateKey(value){return String(value||"").toUpperCase().replace(/^S(?=\d)/,"").replace(/\s+/g,"").trim()}
function ctPlateUnique(rows){const unique=new Map();for(const row of rows){const key=ctPlateKey(row.transporte);if(!key)continue;if(!unique.has(key))unique.set(key,row);else{const previous=unique.get(key);if(!previous.placa_fisica&&row.placa_fisica)unique.set(key,row)}}return [...unique.values()]}
async function ctPlateLoad(){
 if(!sb||!loginPin)return;
 const status=$("ctPlateStatus");if(!status)return;
 status.textContent="Consultando Cargue y Despacho y Pendientes por CHECKIN…";
 // Consultar ambas fuentes en tiempo real. Sin modificar estados ni placas originales.
 const [cargoResponse,checkinResponse]=await Promise.all([
   sb.rpc("list_transports_with_category"),
   sb.rpc("list_checkin_transports_secure",{p_pin:loginPin})
 ]);
 if(cargoResponse.error||checkinResponse.error){status.textContent="No fue posible consultar ambas fuentes: "+(cargoResponse.error?.message||checkinResponse.error?.message);return;}
 const cargo=(cargoResponse.data||[]).map(r=>({transport_id:r.id,transporte:r.transporte,placa:r.placa,placa_fisica:r.cambio_placa}));
 const checkin=(checkinResponse.data||[]).map(r=>({transport_id:r.transport_id,transporte:r.transporte,placa:r.placa,placa_fisica:r.placa_fisica}));
 const candidates=ctPlateUnique([...cargo,...checkin].filter(r=>r.transporte&&r.placa_fisica&&ctPlateKey(r.placa)!==ctPlateKey(r.placa_fisica)));
 // Registra solo nuevos transportes. Un cambio ya reportado no se reinserta al refrescar.
 const synced=await sb.rpc("ct_plate_changes_sync_sources_secure",{p_pin:loginPin,p_rows:candidates});
 if(synced.error){status.textContent="No fue posible sincronizar los cambios. Ejecuta el SQL v5.65: "+synced.error.message;return;}
 const {data,error}=await sb.rpc("ct_plate_changes_list_secure",{p_pin:loginPin});
 if(error){status.textContent="No fue posible consultar Cambios de placa: "+error.message;return;}
 const sentResult=await sb.rpc("ct_plate_changes_sent_list_secure",{p_pin:loginPin});
 if(sentResult.error){status.textContent="No fue posible consultar el historial de enviados. Ejecuta SQL v5.66: "+sentResult.error.message;return;}
 ctPlateSent=ctPlateUnique(Array.isArray(sentResult.data)?sentResult.data:[]);
 ctPlateRenderSent();
 ctPlateAllPending=Array.isArray(data)?data:[];ctPlatePending=ctPlateUnique(ctPlateAllPending);ctPlatePreparedIds=[];

 $("ctPlateRows").innerHTML=ctPlatePending.map(r=>`<tr><td>${esc(r.transporte)}</td><td>${esc(r.placa)}</td><td><b>${esc(r.placa_fisica)}</b></td></tr>`).join("")||'<tr><td colspan="3">Sin cambios de placa pendientes de envío.</td></tr>';
 $("ctPlatePendingCount").textContent=String(ctPlatePending.length);
 status.textContent=`${ctPlatePending.length} pendientes · ${ctPlateSent.length} enviados. Sin duplicados por transporte.`;
}
function ctPlateRenderSent(){
 const term=ctPlateKey($("ctPlateSentSearch")?.value||"");
 const visible=ctPlateSent.filter(r=>!term||[r.transporte,r.placa,r.placa_fisica].some(v=>ctPlateKey(v).includes(term)));
 $("ctPlateSentRows").innerHTML=visible.map(r=>`<tr><td>${esc(r.transporte)}</td><td>${esc(r.placa)}</td><td><b>${esc(r.placa_fisica)}</b></td></tr>`).join("")||'<tr><td colspan="3">Sin registros para la búsqueda.</td></tr>';
 $("ctPlateSentCount").textContent=String(ctPlateSent.length);
}
function ctPlateTableHtml(rows){
 const cells=rows.map(r=>`<tr><td style="border:1px solid #cbd5e1;padding:7px">${esc(r.transporte)}</td><td style="border:1px solid #cbd5e1;padding:7px">${esc(r.placa)}</td><td style="border:1px solid #cbd5e1;padding:7px">${esc(r.placa_fisica)}</td></tr>`).join("");
 return `<table style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:13px"><thead><tr style="background:#17496d;color:#fff"><th style="padding:9px;border:1px solid #cbd5e1">Transporte</th><th style="padding:9px;border:1px solid #cbd5e1">Placa</th><th style="padding:9px;border:1px solid #cbd5e1">Placa física</th></tr></thead><tbody>${cells}</tbody></table>`;
}
async function ctPlateCopy(){
 const button=$("ctPlateCopy"),status=$("ctPlateCopyStatus");button.disabled=true;
 try{
  if(!ctPlatePending.length){toast("No hay cambios pendientes para copiar.");return;}
  const textData=["Transporte\tPlaca\tPlaca física",...ctPlatePending.map(r=>[r.transporte,r.placa,r.placa_fisica].join("\t"))].join("\n");
  const htmlData=ctPlateTableHtml(ctPlatePending);
  if(navigator.clipboard?.write && window.ClipboardItem){
   const item=new ClipboardItem({"text/html":new Blob([htmlData],{type:"text/html"}),"text/plain":new Blob([textData],{type:"text/plain"})});
   await navigator.clipboard.write([item]);
   status.textContent=`Se copiaron ${ctPlatePending.length} cambios con formato de tabla. Pégalos en el correo.`;
  }else if(navigator.clipboard?.writeText){
   await navigator.clipboard.writeText(textData);
   status.textContent=`Se copiaron ${ctPlatePending.length} cambios en columnas de texto.`;
  }else{
   const ta=document.createElement("textarea");ta.value=textData;ta.style.position="fixed";ta.style.opacity="0";document.body.appendChild(ta);ta.select();const ok=document.execCommand("copy");ta.remove();if(!ok)throw Error("El navegador bloqueó el portapapeles");
   status.textContent=`Se copiaron ${ctPlatePending.length} cambios en texto.`;
  }
  toast("Tabla copiada. Pégala en tu correo y envíala antes de marcarla como enviada.");
 }catch(err){status.textContent="No se pudo copiar: "+(err?.message||err)+". Revisa el permiso del portapapeles.";toast(status.textContent);}
 finally{button.disabled=false;}
}
async function ctPlateMarkSent(){
 if(!canModule("cargo","view")||!sb||!loginPin)return;
 const button=$("ctPlateMarkSent");button.disabled=true;
 try{
  // Volver a consultar para incluir solo pendientes vigentes y evitar reenvíos duplicados.
  await ctPlateLoad();
  const ids=[...new Set(ctPlatePending.map(r=>Number(r.id)).filter(Number.isSafeInteger))];
  if(!ids.length){toast("No hay cambios pendientes para marcar.");return;}
  if(!confirm(`¿Confirmas que YA ENVIASTE MANUALMENTE el correo con ${ids.length} cambio(s) de placa?\n\nSe moverán al historial y desaparecerán de Pendientes de enviar. Esta operación no envía ningún correo.`))return;
  const {data,error}=await sb.rpc("ct_plate_changes_mark_sent_secure",{p_pin:loginPin,p_ids:ids});
  if(error)throw error;
  await ctPlateLoad();
  $("ctPlateCopyStatus").textContent=`Se confirmó el envío manual. ${ids.length} cambio(s) procesados; revisa el historial.`;
  toast("Cambios trasladados al historial de enviados.");
 }catch(err){toast("No se pudieron marcar como enviados: "+(err?.message||err));}
 finally{button.disabled=false;}
}
function ctPlateSetup(){const b=$("ctPlateChangesTab");if(!b)return;b.addEventListener("click",()=>switchModule("platechanges"));$("ctPlateReload")?.addEventListener("click",ctPlateLoad);$("ctPlateCopy")?.addEventListener("click",ctPlateCopy);$("ctPlateMarkSent")?.addEventListener("click",ctPlateMarkSent);$("ctPlateSentSearch")?.addEventListener("input",ctPlateRenderSent);}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",ctPlateSetup);else ctPlateSetup();
function normalizePhysicalPlate(value){let v=String(value||"").toLocaleUpperCase("es").replace(/\s+/g,"");if(v&&!v.startsWith("CO"))v="CO"+v;return v.slice(0,8)}
function vehicleClass(v){return v==="Bodega"?"vehicle-bodega":v==="Sobredimensionado"?"vehicle-sobredimensionado":v==="OK para utilizar"?"vehicle-ok":""}
async function saveVehicleField(id,field,value){if(!canModule("cargo","edit")){toast("Sin permiso de modificación en el módulo.");return}if(field==="cambio_placa")value=normalizePhysicalPlate(value);if(field==="cambio_placa"&&String(value).length>8){toast("Placa Fisica: máximo 8 caracteres.");await refresh();return}const{error}=await sb.rpc("update_transport_vehicle_field_secure",{p_transport_id:id,p_field:field,p_value:value,p_pin:loginPin});if(error){toast("No se pudo guardar: "+error.message);await refresh();return}const r=records.find(x=>Number(x.id)===Number(id));if(r)r[field]=value;if(field==="cambio_placa"){try{const old=records.find(x=>Number(x.id)===Number(id));if(value && norm(value)!==norm(old?.placa)){const {error:qerr}=await sb.rpc("ct_plate_change_register_secure",{p_pin:loginPin,p_transport_id:id,p_transporte:String(r?.transporte||""),p_placa:String(r?.placa||""),p_placa_fisica:value});if(qerr)throw qerr;}else{const {error:qerr}=await sb.rpc("ct_plate_change_cancel_secure",{p_pin:loginPin,p_transport_id:id});if(qerr)throw qerr;}if(activeModule==="platechanges")await ctPlateLoad();}catch(e){toast("Placa guardada, pero no pudo registrarse en Cambios de placa: "+(e?.message||e));return;}}toast(field==="estado_vehiculo"?"Disponibilidad De Vehiculos guardada.":"Placa Fisica guardada.")}
setInterval(()=>{if(loginPin&&sb&&!document.hidden)ctFetchActions()},15000);document.addEventListener("visibilitychange",()=>{if(!document.hidden&&loginPin&&sb)void ctFetchActions()});
const CT_ACTION_BUILD='5.50-20261022';
const ctActionDefaults={armado:false,contado:false,cargado:false};let ctActionFlags={...ctActionDefaults},ctActionCanManage=false,ctActionsLoaded=false;
function ctNextAction(estado){const order=['Armado','Contado','Cargado'];const index=estado==='Pendiente'?-1:order.indexOf(estado);if(index===-1&&estado!=='Pendiente')return null;return order.slice(index+1).find(x=>ctActionFlags[x.toLowerCase()])||null}
function ctActionAllowed(next){return permissions.is_admin||(next==='Armado'?permissions.can_arm:next==='Contado'?permissions.can_count:permissions.can_load)}
function ctActionLabel(next){return next==='Armado'?'Armar':next==='Contado'?'Contar':next==='Cargado'?'Cargar':'Sin acción'}
function ctUpdateActionUI(){const marker=$('ctActionBuildMarker');if(marker)marker.textContent='DIAGNÓSTICO '+CT_ACTION_BUILD+' · Supabase: '+(ctActionsLoaded?('Armado '+ctActionFlags.armado+' / Contado '+ctActionFlags.contado+' / Cargado '+ctActionFlags.cargado):'Sin conexión de configuración');const b=$('ctActionConfigure');if(b)b.classList.toggle('hidden',!ctActionCanManage);const summary=$('ctActionSummary');if(summary)summary.textContent='Acciones habilitadas: '+Object.entries(ctActionFlags).filter(([,v])=>v).map(([k])=>k[0].toUpperCase()+k.slice(1)).join(' · ')||'Sin acciones habilitadas';render()}
function ctBoolean(value){return value===true||value===1||String(value).trim().toLowerCase()==='true'||String(value).trim()==='1'}
async function ctFetchActions(){
 if(!sb||!loginPin)return false;
 try{
  const {data,error}=await sb.rpc('ct_cargo_action_config_get',{p_pin:loginPin});
  if(error)throw error;
  // PostgREST puede devolver una fila como objeto o un conjunto de filas como arreglo.
  const row=Array.isArray(data)?data[0]:data;
  if(!row||typeof row!=='object'||!['armado','contado','cargado'].every(key=>Object.prototype.hasOwnProperty.call(row,key))){throw new Error('La consulta de configuración no devolvió armado, contado y cargado.');}
  ctActionFlags={armado:ctBoolean(row.armado),contado:ctBoolean(row.contado),cargado:ctBoolean(row.cargado)};
  ctActionCanManage=ctBoolean(row.can_manage);
  ctActionsLoaded=true;
  ctUpdateActionUI();
  return true;
 }catch(e){
  console.warn('Acciones de Cargue:',e.message);const marker=$('ctActionBuildMarker');if(marker)marker.textContent='DIAGNÓSTICO '+CT_ACTION_BUILD+' · ERROR SUPABASE: '+String(e.message||e);
  ctActionFlags={...ctActionDefaults};ctActionCanManage=false;ctActionsLoaded=false;
  ctUpdateActionUI();const markerError=$('ctActionBuildMarker');if(markerError)markerError.textContent='DIAGNÓSTICO '+CT_ACTION_BUILD+' · ERROR SUPABASE: '+String(e.message||e);
  const summary=$('ctActionSummary');if(summary)summary.textContent='No se pudo leer la configuración de Supabase. Acciones temporalmente deshabilitadas.';
  return false;
 }
}
async function ctSaveActions(){if(!ctActionCanManage)return;const btn=$('ctActionSave');btn.disabled=true;try{const args={p_pin:loginPin,p_armado:$('ctActionArmado').checked,p_contado:$('ctActionContado').checked,p_cargado:$('ctActionCargado').checked};const {error}=await sb.rpc('ct_cargo_action_config_save',args);if(error)throw error;await ctFetchActions();$('ctActionSettings').classList.add('hidden');toast('Acciones actualizadas para todos los usuarios')}catch(e){$('ctActionSettingsStatus').textContent=e.message}finally{btn.disabled=false}}
function ctSetupActionSettings(){const b=$('ctActionConfigure');if(!b)return;b.onclick=()=>{if(!ctActionCanManage)return;for(const key of ['Armado','Contado','Cargado'])$('ctAction'+key).checked=ctActionFlags[key.toLowerCase()];$('ctActionSettings').classList.toggle('hidden')};$('ctActionSave').onclick=ctSaveActions}
async function advance(id){if(!canModule("cargo","edit")){toast("Sin permiso de modificación en el módulo.");return}const isOnline=Number(id)<0;
const r=isOnline?onlineTrips.find(x=>Number(-1000000-x.id)===Number(id)):records.find(x=>Number(x.id)===Number(id));if(!r)return;
if(String(selectedTransportId)!==String(id)){toast("Primero selecciona el transporte.");return}
// Volver a consultar antes de cada cambio: nunca usar una configuración obsoleta.
if(!await ctFetchActions()){toast('No fue posible verificar las acciones habilitadas.');return}
const next=ctNextAction(r.estado);
if(!next)return;
const allowed=ctActionAllowed(next);
if(!allowed){toast("No tienes permiso para avanzar este estado.");return}
if(!confirm(`¿Confirmas el cambio de estado?\n\nPlaca: ${r.placa}\nEstado: ${r.estado} → ${next}`))return;
const rpc="ct_cargo_action_advance";
const args={p_id:isOnline?r.id:id,p_pin:loginPin,p_online:isOnline,p_target:next};
const{error}=await sb.rpc(rpc,args);if(error){toast("No se pudo actualizar: "+error.message);return}
selectedTransportId=null;toast(`Estado actualizado: ${r.estado} → ${next}`);await refresh();if(next==="Cargado")await refreshCheckin()}
async function loadHistory(){const{data,error}=await sb.rpc("recent_history",{p_limit:30});if(error)return;$("history").innerHTML=(data||[]).map(h=>`<div class="historyItem"><b>${esc(h.usuario)}</b> · ${esc(h.placa)} · Viaje ${esc(h.viaje)}<br>${h.estado_anterior} → <b>${h.estado_nuevo}</b> · ${new Date(h.created_at).toLocaleString("es-CO")}</div>`).join("")||"Sin movimientos."}
let ctAdminUsers=[];
const ctGeneralFlags=[['can_upload','Cargar y descargar archivos'],['can_create_users','Crear usuarios'],['can_manage_checkin','Modificar pendientes de Checkin'],['can_delete_all_transports','Eliminar todos los transportes'],['can_arm','Cambiar a Armado'],['can_count','Cambiar a Contado'],['can_load','Cambiar a Cargado'],['can_edit_availability','Editar disponibilidad'],['can_edit_physical_plate','Editar placa física']];
const ctFinanceTabs={base:'Pendientes por Liquidar',novedades:'Novedades',restricciones:'Restricciones',documentos:'Documentos Extraviados',reporte:'Reporte Restricciones'};
const ctModuleLabels={cargo:'Cargue y Despacho',checkin:'CHECKIN',rutero:'Brújula y Rutero'};
let ctEditorUser=null;
function ctRenderAdminUsers(){
 const term=($('ctUsersSearch')?.value||'').trim().toLowerCase(),filter=$('ctUsersFilter')?.value||'all';
 const result=ctAdminUsers.filter(u=>(filter==='all'||!!u.active===(filter==='active'))&&[u.name,u.cedula,u.role].some(v=>String(v||'').toLowerCase().includes(term)));
 $('ctUsersTotal').textContent=result.length+' de '+ctAdminUsers.length+' usuarios';
 const root=$('users');root.classList.add('ctUserList');root.replaceChildren();
 result.forEach(u=>{
  const card=document.createElement('div');card.className='ctUserCard'+(u.active?'':' inactive');
  const info=document.createElement('div');info.className='ctUserIdentity';
  const name=document.createElement('strong');name.textContent=u.name;
  const description=document.createElement('small');description.textContent='C.C. '+(u.cedula||'Sin cédula')+' · '+(u.role||'Operativo')+' · '+(u.active?'Activo':'Sin acceso');info.append(name,description);
  const actions=document.createElement('div');actions.className='ctUserCardActions';
  const edit=document.createElement('button');edit.type='button';edit.textContent='⚙️ Administrar permisos';edit.disabled=!permissions.is_admin;edit.onclick=()=>ctOpenPermissionEditor(u.id);actions.append(edit);
  if(permissions.is_admin&&!u.is_admin){
   const toggle=document.createElement('button');toggle.type='button';toggle.className=u.active?'danger':'secondary';toggle.textContent=u.active?'Quitar acceso':'Restaurar acceso';toggle.onclick=()=>ctToggleUserAccess(u);actions.append(toggle);
   const returns=document.createElement('button');returns.type='button';returns.className='secondary ctReturnsUserToggle';returns.dataset.user=u.id;returns.dataset.name=u.name;returns.textContent='📦 Seguimiento T1: consultar';actions.append(returns);
   const finance=document.createElement('button');finance.type='button';finance.className='secondary ctFinanceUserToggle';finance.dataset.user=u.id;finance.dataset.enabled='false';finance.textContent='💵 Financiera: Cargando…';actions.append(finance);
  }
  card.append(info,actions);root.append(card);
 });
 if(permissions.is_admin){void ctPaintReturnsAdminPermissions();void ctPaintFinanceAdminPermissions();}
}
async function loadUsers(){const{data,error}=await sb.rpc('admin_users_with_all_permissions',{p_admin_pin:loginPin});if(error){toast(error.message);return}ctAdminUsers=Array.isArray(data)?data:[];ctRenderAdminUsers();}
async function ctOpenPermissionEditor(id){
 if(!permissions.is_admin)return;const u=ctAdminUsers.find(v=>v.id===id);if(!u)return;
 ctEditorUser=id;$('ctEditorTitle').textContent='Permisos de '+u.name;$('ctEditorSummary').textContent='Cédula: '+(u.cedula||'—')+' · '+(u.active?'Cuenta activa':'Cuenta sin acceso');$('ctEditorRole').value=u.role||'Operativo';
 const gen=$('ctEditorGeneral');gen.replaceChildren();ctGeneralFlags.forEach(([key,label])=>{const l=document.createElement('label'),ch=document.createElement('input');ch.type='checkbox';ch.dataset.flag=key;ch.checked=!!u[key];l.append(ch,document.createTextNode(label));gen.append(l)});
 const {data,error}=await sb.rpc('admin_get_module_permissions',{p_admin_pin:loginPin,p_user_id:id});if(error){toast('No se pudieron consultar módulos: '+error.message);return}
 const rights=data?.[0]||DEFAULT_MODULE_RIGHTS,modules=$('ctEditorModules');modules.replaceChildren();
 Object.entries(ctModuleLabels).forEach(([key,label])=>{
  const div=document.createElement('div');div.className='ctEditorModule';const title=document.createElement('strong');title.textContent=label;div.append(title);
  for(const mode of ['view','edit']){const l=document.createElement('label'),ch=document.createElement('input');ch.type='checkbox';ch.dataset.module=key;ch.dataset.mode=mode;ch.checked=!!rights[key+'_'+mode];l.append(ch,document.createTextNode(mode==='view'?'Ver pestaña':'Modificar'));div.append(l)}modules.append(div)
 });
 modules.querySelectorAll('input[data-mode="edit"]').forEach(ch=>ch.addEventListener('change',()=>{if(ch.checked)modules.querySelector('input[data-module="'+ch.dataset.module+'"][data-mode="view"]').checked=true}));
 modules.querySelectorAll('input[data-mode="view"]').forEach(ch=>ch.addEventListener('change',()=>{if(!ch.checked)modules.querySelector('input[data-module="'+ch.dataset.module+'"][data-mode="edit"]').checked=false}));
 const vr=$('ctEditorValidaciones');vr.replaceChildren();
 const gate=document.createElement('div');gate.className='ctEditorModule ctMainSubmoduleGate';
 const gateTitle=document.createElement('strong');gateTitle.textContent='🔐 Visibilidad de submódulos en pantalla principal';
 const gateHelp=document.createElement('small');gateHelp.textContent='Sin autorización, el botón no aparecerá al ingresar. Cada permiso es independiente.';
 gate.append(gateTitle,gateHelp);
 const gateOptions=[['finance','💵 Liquidación Financiera'],['validaciones','✅ Validaciones Operación'],['returns','📦 Seguimiento T1'],['billing','👕 Facturación - Portería']];
 for(const [key,title] of gateOptions){const lab=document.createElement('label'),ck=document.createElement('input');ck.type='checkbox';ck.id='ctSubGate_'+key;lab.append(ck,document.createTextNode(' '+title));gate.append(lab);}
 vr.append(gate);

  const actionResult=await sb.rpc('ct_cargo_action_admin_user_rights',{p_admin_pin:loginPin,p_user_id:id});
 if(actionResult.error){toast('Permiso configuración de acciones: '+actionResult.error.message);return;}
 const actionLabel=document.createElement('label'),actionCheck=document.createElement('input');actionCheck.type='checkbox';actionCheck.id='ctManageCargoActions';actionCheck.checked=actionResult.data===true;actionLabel.append(actionCheck,document.createTextNode(' Puede configurar acciones globales de Cargue y Despacho'));$('ctEditorGeneral').append(actionLabel);
 const vresult=await sb.rpc('ct_validaciones_admin_user_rights',{p_admin_pin:loginPin,p_user_id:id});
 if(vresult.error){toast('No se pudo consultar Validaciones Operación: '+vresult.error.message);return;}
 const vwrap=document.createElement('div');vwrap.className='ctEditorModule';
 const vtitle=document.createElement('strong');vtitle.textContent='Validaciones Operación';
 const vlabel=document.createElement('label'),vcheck=document.createElement('input');vcheck.type='checkbox';vcheck.id='ctValidacionesView';vcheck.checked=vresult.data===true;
 vlabel.append(vcheck,document.createTextNode(' Permitir ingresar'));vwrap.append(vtitle,vlabel);vr.append(vwrap);$('ctSubGate_validaciones').checked=vcheck.checked;vcheck.addEventListener('change',()=>{$('ctSubGate_validaciones').checked=vcheck.checked});$('ctSubGate_validaciones').addEventListener('change',()=>{vcheck.checked=$('ctSubGate_validaciones').checked});
 const viRights=await sb.rpc('ct_validation_invoice_admin_rights_get',{p_admin_pin:loginPin,p_user_id:id});
 if(viRights.error){toast('Permisos de facturas: '+viRights.error.message);return;}
 for(const [key,label] of [['upload','📂 Cargar archivos de Validaciones'],['delete','🗑 Eliminar archivo activo'],['purge','⚠️ Eliminar todos los registros de facturas']]){
 const lab=document.createElement('label'),ck=document.createElement('input');ck.type='checkbox';ck.id='ctValidaciones_'+key;ck.checked=viRights.data?.[key]===true;lab.append(ck,document.createTextNode(' '+label));vwrap.append(lab);
 }
 const editResult=await sb.rpc('ct_validation_module_admin_edit_get',{p_admin_pin:loginPin,p_user_id:id});
 if(editResult.error){toast('Permiso de edición de Validaciones: '+editResult.error.message);return;}
 const editLabel=document.createElement('label'),editCheck=document.createElement('input');editCheck.type='checkbox';editCheck.id='ctValidacionesEdit';editCheck.checked=editResult.data===true;
 editLabel.append(editCheck,document.createTextNode(' ✏️ Puede modificar facturas y registrar movimientos de llaves'));vwrap.append(editLabel);
 vcheck.addEventListener('change',()=>{if(!vcheck.checked)editCheck.checked=false});editCheck.addEventListener('change',()=>{if(editCheck.checked){vcheck.checked=true;$('ctSubGate_validaciones').checked=true}});
 const billResult=await sb.rpc('ct_billing_porteria_admin_user_rights',{p_admin_pin:loginPin,p_user_id:id});
 if(billResult.error){toast('No se pudo consultar Facturación - Portería: '+billResult.error.message);return;}
 const billWrap=document.createElement('div');billWrap.className='ctEditorModule';
 const billTitle=document.createElement('strong');billTitle.textContent='Facturación - Portería';
 const billLabel=document.createElement('label'),billCheck=document.createElement('input');billCheck.type='checkbox';billCheck.id='ctBillingPorteriaView';billCheck.checked=billResult.data===true;
 billLabel.append(billCheck,document.createTextNode(' Acceso general (compatibilidad)'));billWrap.append(billTitle,billLabel);
 const tabRes=await sb.rpc('ct_billing_porteria_admin_tabs_get',{p_admin_pin:loginPin,p_user_id:id});
 if(tabRes.error){toast('Permisos de pestañas: '+tabRes.error.message);return;}
 for(const [key,label] of [['rotation','📅 Rotación de turnos'],['handover','📋 Entrega de turno']]){
 const group=document.createElement('div');group.className='ctBillingRightsGroup';
 const heading=document.createElement('strong');heading.textContent=label;group.append(heading);
 for(const [suffix,title] of [['','👁 Solo visualizar'],['_edit','✏️ Modificar']]){
  const lab=document.createElement('label'),ch=document.createElement('input');ch.type='checkbox';ch.id='ctBillTab_'+key+suffix;ch.checked=tabRes.data?.[key+suffix]===true;
  lab.append(ch,document.createTextNode(' '+title));group.append(lab);
  ch.addEventListener('change',()=>{if(suffix==='_edit'&&ch.checked)$('ctBillTab_'+key).checked=true;if(suffix===''&&!ch.checked)$('ctBillTab_'+key+'_edit').checked=false});
 }
 billWrap.append(group);
 }
 vr.append(billWrap);$('ctSubGate_billing').checked=!!(tabRes.data?.rotation||tabRes.data?.handover);$('ctSubGate_billing').addEventListener('change',()=>{const on=$('ctSubGate_billing').checked;$('ctBillingPorteriaView').checked=on;if(!on){for(const k of ['rotation','handover']){$('ctBillTab_'+k).checked=false;$('ctBillTab_'+k+'_edit').checked=false}}else if(!$('ctBillTab_rotation').checked&&!$('ctBillTab_handover').checked){$('ctBillTab_rotation').checked=true}});
 const retGateResult=await sb.rpc('ct_devoluciones_admin_list',{p_admin_pin:loginPin});
 if(retGateResult.error){toast('No se pudo consultar Seguimiento T1: '+retGateResult.error.message);return;}
 $('ctSubGate_returns').checked=!!retGateResult.data?.some(r=>String(r.user_id)===String(id)&&r.can_view===true);
 const finGateResult=await sb.rpc('ct_finance_admin_list',{p_admin_pin:loginPin});
 if(finGateResult.error){toast('No se pudo consultar Liquidación Financiera: '+finGateResult.error.message);return;}
 $('ctSubGate_finance').checked=!!finGateResult.data?.some(r=>String(r.user_id)===String(id)&&r.can_view===true);
 const financeRoot=$('ctEditorFinance');financeRoot.replaceChildren();
 const fresult=await sb.rpc('ct_finance_admin_user_rights',{p_admin_pin:loginPin,p_user_id:id});
 if(fresult.error){toast('No se pudieron consultar permisos financieros: '+fresult.error.message);return;}
 const fdata=fresult.data||{};
 Object.entries(ctFinanceTabs).forEach(([tab,label])=>{
  const div=document.createElement('div');div.className='ctEditorModule';const title=document.createElement('strong');title.textContent=label;div.append(title);
  for(const mode of ['view','edit']){const l=document.createElement('label'),ch=document.createElement('input');ch.type='checkbox';ch.dataset.financeTab=tab;ch.dataset.financeMode=mode;ch.checked=!!fdata[tab+'_'+mode];l.append(ch,document.createTextNode(mode==='view'?' Ver':' Modificar'));div.append(l)}financeRoot.append(div);
 });
 financeRoot.querySelectorAll('[data-finance-mode="edit"]').forEach(ch=>ch.addEventListener('change',()=>{if(ch.checked)financeRoot.querySelector('[data-finance-tab="'+ch.dataset.financeTab+'"][data-finance-mode="view"]').checked=true}));
 financeRoot.querySelectorAll('[data-finance-mode="view"]').forEach(ch=>ch.addEventListener('change',()=>{if(!ch.checked)financeRoot.querySelector('[data-finance-tab="'+ch.dataset.financeTab+'"][data-finance-mode="edit"]').checked=false}));
 $('ctEditorDeactivate').textContent=u.active?'Quitar acceso al usuario':'Restaurar acceso';$('ctEditorDeactivate').className=u.active?'danger':'secondary';$('ctEditorStatus').textContent='';$('ctUserPermissionDrawer').classList.remove('hidden');$('ctUserPermissionDrawer').scrollIntoView({behavior:'smooth',block:'nearest'});
}
async function ctSaveUserRights(){
 if(!permissions.is_admin||!ctEditorUser)return;
 const u=ctAdminUsers.find(x=>x.id===ctEditorUser);if(!u)return;
 const flag=k=>!!$('ctEditorGeneral').querySelector('[data-flag="'+k+'"]').checked;
 const role=$('ctEditorRole').value;
 if(role==='Administrador'&&!confirm('Convertir a este usuario en administrador le concederá permisos elevados. ¿Continuar?'))return;
 const args={p_admin_pin:loginPin,p_user_id:u.id,p_role:role,p_can_upload:flag('can_upload'),p_can_create_users:flag('can_create_users'),p_can_delete_all_transports:flag('can_delete_all_transports'),p_can_arm:flag('can_arm'),p_can_count:flag('can_count'),p_can_load:flag('can_load'),p_can_edit_availability:flag('can_edit_availability'),p_can_edit_physical_plate:flag('can_edit_physical_plate'),p_can_manage_checkin:flag('can_manage_checkin')};
 const rights={};for(const mod of Object.keys(ctModuleLabels))for(const mode of ['view','edit'])rights[mod+'_'+mode]=$('ctEditorModules').querySelector('[data-module="'+mod+'"][data-mode="'+mode+'"]').checked;
 // Mantener sincronizados permisos existentes con la visibilidad del menú principal.
 $('ctValidacionesView').checked=$('ctSubGate_validaciones').checked;
 const isBillingVisible=$('ctSubGate_billing').checked;
 $('ctBillingPorteriaView').checked=isBillingVisible;
 if(!isBillingVisible)for(const k of ['rotation','handover']){$('ctBillTab_'+k).checked=false;$('ctBillTab_'+k+'_edit').checked=false;}
 const btn=$('ctEditorSave');btn.disabled=true;$('ctEditorStatus').textContent='Guardando permisos…';
 try{
  const general=await sb.rpc('admin_set_user_all_permissions_secure',args);if(general.error)throw general.error;
  const modules=await sb.rpc('admin_set_module_permissions',{p_admin_pin:loginPin,p_user_id:u.id,p_rights:rights});if(modules.error)throw Error('Permisos generales guardados, pero falló el acceso a módulos: '+modules.error.message);
  const financeRights={};for(const tab of Object.keys(ctFinanceTabs))for(const mode of ['view','edit'])financeRights[tab+'_'+mode]=$('ctEditorFinance').querySelector('[data-finance-tab="'+tab+'"][data-finance-mode="'+mode+'"]').checked;
  if(!$('ctSubGate_finance').checked){for(const key of Object.keys(financeRights))financeRights[key]=false;}
  const fresult=await sb.rpc('ct_finance_admin_set_user_rights',{p_admin_pin:loginPin,p_user_id:u.id,p_rights:financeRights});if(fresult.error)throw Error('Permisos generales guardados, pero falló Liquidación Financiera: '+fresult.error.message);
  const aresult=await sb.rpc('ct_cargo_action_admin_set_user_rights',{p_admin_pin:loginPin,p_user_id:u.id,p_enabled:$('ctManageCargoActions').checked});if(aresult.error)throw Error('No se pudo guardar permiso para configurar acciones: '+aresult.error.message);
    const retGate=await sb.rpc('ct_devoluciones_admin_set_access',{p_admin_pin:loginPin,p_user_id:u.id,p_can_view:$('ctSubGate_returns').checked});
  if(retGate.error)throw Error('No se pudo guardar visibilidad de Seguimiento T1: '+retGate.error.message);
  const finGate=await sb.rpc('ct_finance_admin_set_access',{p_admin_pin:loginPin,p_user_id:u.id,p_can_view:$('ctSubGate_finance').checked});
  if(finGate.error)throw Error('No se pudo guardar visibilidad de Liquidación Financiera: '+finGate.error.message);
const vresult=await sb.rpc('ct_validaciones_admin_set_access',{p_admin_pin:loginPin,p_user_id:u.id,p_can_view:$('ctValidacionesView').checked});if(vresult.error)throw Error('No se pudo guardar Validaciones Operación: '+vresult.error.message);
  const editSave=await sb.rpc('ct_validation_module_admin_edit_set',{p_admin_pin:loginPin,p_user_id:u.id,p_can_edit:$('ctValidacionesView').checked&&$('ctValidacionesEdit').checked});
  if(editSave.error)throw Error('No se pudo guardar permiso de modificación de Validaciones: '+editSave.error.message);
  const viSave=await sb.rpc('ct_validation_invoice_admin_rights_set',{p_admin_pin:loginPin,p_user_id:u.id,p_upload:$('ctValidaciones_upload').checked,p_delete:$('ctValidaciones_delete').checked,p_purge:$('ctValidaciones_purge').checked});
 if(viSave.error)throw Error('No se pudieron guardar permisos de Facturas: '+viSave.error.message);
 const bresult=await sb.rpc('ct_billing_porteria_admin_set_access',{p_admin_pin:loginPin,p_user_id:u.id,p_can_view:$('ctBillingPorteriaView').checked});if(bresult.error)throw Error('No se pudo guardar Facturación - Portería: '+bresult.error.message);
  const tabResult=await sb.rpc('ct_billing_porteria_admin_tabs_set',{p_admin_pin:loginPin,p_user_id:u.id,p_rotation:$('ctBillTab_rotation').checked,p_handover:$('ctBillTab_handover').checked,p_rotation_edit:$('ctBillTab_rotation_edit').checked,p_handover_edit:$('ctBillTab_handover_edit').checked});
  if(tabResult.error)throw Error('No se pudieron guardar permisos de pestañas: '+tabResult.error.message);
  $('ctEditorStatus').textContent='Permisos guardados correctamente';toast('Permisos actualizados');await loadUsers();
 }catch(e){$('ctEditorStatus').textContent='No se pudo completar: '+e.message;toast(e.message)}finally{btn.disabled=false}
}
async function ctToggleUserAccess(u){if(!permissions.is_admin||u.is_admin)return;
 if(!confirm(u.active?'¿Quitar el acceso a '+u.name+'? Su historial se conservará y podrás restaurar la cuenta.':'¿Restaurar el acceso de '+u.name+'?'))return;
 const {error}=await sb.rpc('admin_set_user_active_secure',{p_admin_pin:loginPin,p_user_id:u.id,p_active:!u.active});if(error){toast(error.message);return}await loadUsers();if(ctEditorUser===u.id)$('ctUserPermissionDrawer').classList.add('hidden');toast(u.active?'Acceso retirado':'Acceso restaurado');
}
async function ctDeleteUserForever(){
 if(!permissions.is_admin||!ctEditorUser)return;
 const u=ctAdminUsers.find(x=>x.id===ctEditorUser);if(!u||u.is_admin){toast('No es posible eliminar administradores desde este control.');return;}
 if(!confirm('¿Eliminar DEFINITIVAMENTE la cuenta de '+u.name+'? No podrás restaurarla. Esta operación no elimina transportes ni registros históricos.'))return;
 const answer=prompt('Para confirmar, escribe exactamente la cédula del usuario: '+u.cedula);
 if(answer===null||answer.trim()!==String(u.cedula||'').trim()){toast('Cédula incorrecta. No se eliminó la cuenta.');return;}
 const b=$('ctEditorDeleteForever');b.disabled=true;
 try{const {error}=await sb.rpc('ct_admin_delete_user_permanent',{p_admin_pin:loginPin,p_user_id:u.id,p_confirm_cedula:answer.trim()});if(error)throw error;
 $('ctUserPermissionDrawer').classList.add('hidden');ctEditorUser=null;await loadUsers();toast('Usuario eliminado permanentemente');
 }catch(e){toast('No se pudo eliminar: '+e.message)}finally{b.disabled=false}
}
const ctSetupUserPanel=()=>{const create=$('ctToggleCreateUser');if(create)create.onclick=()=>{const pane=$('ctCreateUserForm');pane.classList.toggle('ctCreateUserCollapsed');create.textContent=pane.classList.contains('ctCreateUserCollapsed')?'＋ Nuevo usuario':'− Ocultar creación'};
 $('ctUsersSearch')?.addEventListener('input',ctRenderAdminUsers);$('ctUsersFilter')?.addEventListener('change',ctRenderAdminUsers);
 $('ctEditorClose')?.addEventListener('click',()=>$('ctUserPermissionDrawer').classList.add('hidden'));
 $('ctEditorSave')?.addEventListener('click',ctSaveUserRights);
 $('ctEditorDeactivate')?.addEventListener('click',()=>{const u=ctAdminUsers.find(x=>x.id===ctEditorUser);if(u)ctToggleUserAccess(u)});
 $('ctEditorDeleteForever')?.addEventListener('click',ctDeleteUserForever);
};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',ctSetupUserPanel);else ctSetupUserPanel();
async function addUser(){if(!permissions.can_create_users&&!permissions.is_admin){toast("No tienes permiso para crear usuarios.");return}const name=$("newName").value.trim(),cedula=$("newCedula").value.trim(),pin=$("newPin").value.trim(),role=$("newRole").value;if(!name||!cedula||!pin){toast("Nombre, cédula y PIN son obligatorios");return}if(role==="Administrador"&&!permissions.is_admin){toast("Solo un administrador puede crear administradores.");return}const{data:newUserId,error}=await sb.rpc("admin_create_user_full_secure",{p_name:name,p_cedula:cedula,p_pin:pin,p_creator_pin:loginPin,p_role:role,p_can_upload:permissions.is_admin&&$("newCanUpload").checked,p_can_create_users:permissions.is_admin&&$("newCanCreateUsers").checked,p_can_delete_all_transports:permissions.is_admin&&$("newCanDeleteAll").checked,p_can_arm:permissions.is_admin&&$("newCanArm").checked,p_can_count:permissions.is_admin&&$("newCanCount").checked,p_can_load:permissions.is_admin&&$("newCanLoad").checked,p_can_edit_availability:permissions.is_admin&&$("newCanAvailability").checked,p_can_edit_physical_plate:permissions.is_admin&&$("newCanPhysicalPlate").checked,p_can_manage_checkin:(permissions.is_admin||permissions.can_create_users)&&$("newCanManageCheckin").checked});if(error){toast(error.message);return}$("newName").value="";$("newCedula").value="";$("newPin").value="";$("newRole").value="Operativo";["newCanUpload","newCanCreateUsers","newCanDeleteAll","newCanArm","newCanCount","newCanLoad","newCanAvailability","newCanPhysicalPlate","newCanManageCheckin"].forEach(id=>$(id).checked=false);if(permissions.is_admin&&newUserId){const rights={};for(const mod of ["Cargo","Checkin","Rutero"])for(const mode of ["View","Edit"])rights[mod.toLowerCase()+"_"+mode.toLowerCase()]=$("new"+mod+mode).checked;const res=await sb.rpc("admin_set_module_permissions",{p_admin_pin:loginPin,p_user_id:newUserId,p_rights:rights});if(res.error){toast("Usuario creado, pero faltan permisos de módulos: "+res.error.message);return}}if(permissions.is_admin)await loadUsers();toast("Usuario creado correctamente")}
async function setUserPermissions(id){const{data,error}=await sb.rpc("admin_users_with_all_permissions",{p_admin_pin:loginPin});if(error){toast(error.message);return}const u=(data||[]).find(x=>x.id===id);if(!u)return;const role=prompt("Rol: Administrador, Operativo o Supervisor",u.role||"Operativo");if(role===null)return;if(!["Administrador","Operativo","Supervisor"].includes(role.trim())){toast("Rol no válido");return}const ask=(label,value)=>confirm(label+"\nAceptar = Sí / Cancelar = No");const canUpload=ask("¿Puede cargar/descargar archivos?",u.can_upload),canCreate=ask("¿Puede crear usuarios?",u.can_create_users),canDelete=ask("¿Puede eliminar todos los transportes?",u.can_delete_all_transports),canArm=ask("¿Puede cambiar a estado Armado?",u.can_arm),canCount=ask("¿Puede cambiar a estado Contado?",u.can_count),canLoad=ask("¿Puede cambiar a estado Cargado?",u.can_load),canAvail=ask("¿Puede editar Disponibilidad de Vehículos?",u.can_edit_availability),canPlate=ask("¿Puede editar Placa Física?",u.can_edit_physical_plate);const{error:saveError}=await sb.rpc("admin_set_user_all_permissions_secure",{p_admin_pin:loginPin,p_user_id:id,p_role:role.trim(),p_can_upload:canUpload,p_can_create_users:canCreate,p_can_delete_all_transports:canDelete,p_can_arm:canArm,p_can_count:canCount,p_can_load:canLoad,p_can_edit_availability:canAvail,p_can_edit_physical_plate:canPlate,p_can_manage_checkin:ask("¿Puede modificar datos en Pendientes Por Checkin?",u.can_manage_checkin)});if(saveError){toast(saveError.message);return}await loadUsers();toast("Permisos actualizados")}
async function toggleUser(id,active){const{error}=await sb.rpc("admin_set_user_active_secure",{p_admin_pin:loginPin,p_user_id:id,p_active:!active});if(error){toast(error.message);return}loadUsers()}
function norm(s){return String(s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/\s/g,"")}
async function prepareImport(){if(!canModule("cargo","edit")){toast("Sin permiso de modificación en el módulo.");return}if(!permissions.can_upload&&!permissions.is_admin){toast("No tienes permiso para cargar archivos.");return}const f=$("excelFile").files[0];if(!f){toast("Selecciona un archivo");return}const buf=await f.arrayBuffer(),wb=XLSX.read(buf,{type:"array"});const required=["Viajes HYM y URBAN","Viajes KA","Viajes Tradicional"];const optional=["Viajes 2KA","Viajes 2","Custodias"];const expected=[...required];const sheetFor=label=>wb.SheetNames.find(n=>norm(n)===norm(label));const missing=required.filter(n=>!sheetFor(n));if(missing.length){toast("Faltan pestañas en el Excel: "+missing.join(", "));return}for(const category of optional){if(sheetFor(category))expected.push(category)}const tapaSheet=sheetFor("Tapa Códigos");if(!tapaSheet){toast("Falta la pestaña Tapa Códigos en el Excel.");return}const tapaData=XLSX.utils.sheet_to_json(wb.Sheets[tapaSheet],{defval:""});if(tapaData.length){const tk=Object.keys(tapaData[0]),findT=n=>tk.find(k=>norm(k)===norm(n));const tTrans=findT("transporte"),tVeh=findT("vehiculo"),tViaje=findT("viaje"),tMat=findT("material"),tDen=findT("denominacion"),tCant=findT("cantidad"),tFam=findT("familia"),tDesc=findT("descripcion");if(!tTrans||!tVeh||!tViaje||!tMat||!tDen||!tCant||!tFam||!tDesc){toast("Tapa Códigos debe tener FAMILIA, TRANSPORTE, VEHICULO, VIAJE, MATERIAL, DENOMINACION, CANTIDAD y DESCRIPCION.");return}pendingTapaRows=tapaData.map(x=>({familia:String(x[tFam]??"").trim(),descripcion:String(x[tDesc]??"").trim(),transporte:String(x[tTrans]??"").trim(),vehiculo:String(x[tVeh]??"").trim(),viaje:String(x[tViaje]??"").trim(),material:String(x[tMat]??"").trim(),denominacion:String(x[tDen]??"").trim(),cantidad:Number(String(x[tCant]??"0").replace(/,/g,""))||0})).filter(x=>x.familia||x.descripcion||x.transporte||x.vehiculo||x.viaje||x.material||x.denominacion)}else{pendingTapaRows=[]}let rows=[];for(const category of expected){const data=XLSX.utils.sheet_to_json(wb.Sheets[sheetFor(category)],{defval:""});if(!data.length)continue;const keys=Object.keys(data[0]),find=n=>keys.find(k=>norm(k)===n),kt=find("transporte"),kv=find("viaje"),kp=find("placa"),kn=find("novedad");if(!kt||!kv||!kp||!kn){toast("La pestaña "+category+" debe contener Transporte, Viaje, Placa y Novedad");return}rows.push(...data.map(x=>({transporte:String(x[kt]??"").trim(),viaje:String(x[kv]??"").trim(),placa:String(x[kp]??"").trim(),novedad:String(x[kn]??"").trim(),categoria:category})).filter(x=>x.transporte||x.viaje||x.placa))}if(!rows.length){toast("Las pestañas de viajes están vacías");return}const seen=new Set();let duplicates=0;const unique=rows.filter(x=>{const k=[x.categoria,x.transporte,x.viaje,x.placa].join("|").toLowerCase();if(seen.has(k)){duplicates++;return false}seen.add(k);return true});const existingKeys=new Set(records.map(r=>[r.categoria||"Sin categoría",r.transporte,r.viaje,r.placa].map(v=>String(v??"").trim()).join("|").toLowerCase()));const existing=unique.filter(x=>existingKeys.has([x.categoria,x.transporte,x.viaje,x.placa].map(v=>String(v??"").trim()).join("|").toLowerCase())).length;pendingImportRows=unique;const importMsg=$("importResultMessage");if(importMsg){importMsg.textContent="";importMsg.classList.add("hidden");}$("previewText").innerHTML=`<b>${rows.length}</b> filas leídas entre las pestañas de viajes y <b>${pendingTapaRows.length}</b> filas de Tapa Códigos.<br>✅ <b>${unique.length-existing}</b> nuevas para agregar.<br>🔄 <b>${existing}</b> ya existen: se actualizará su Novedad y se conservarán estado, placa física y disponibilidad.<br>♻️ <b>${duplicates}</b> duplicadas dentro del Excel no se agregarán.`;$("previewModal").classList.remove("hidden")}
async function confirmImport(){
  const btn=$('confirmImportBtn');
  const msg=$('importResultMessage');
  const display=(message,isError=false)=>{
    if(msg){msg.textContent=message;msg.style.color=isError?'#9f2733':'#124c74';msg.classList.remove('hidden');}
    if(isError){console.error('[Importación de viajes]',message);toast(message);}
  };
  if(!btn){console.error('[Importación] Falta confirmImportBtn');return;}
  if(!canModule('cargo','edit')||(!permissions.can_upload&&!permissions.is_admin)){display('Sin permisos para importar. Revisa con el administrador.',true);return;}
  if(!Array.isArray(pendingImportRows)||!pendingImportRows.length){display('No hay viajes pendientes por importar. Selecciona de nuevo el Excel.',true);return;}
  if(btn.dataset.saving==='1')return;
  btn.dataset.saving='1';btn.disabled=true;
  const previous=btn.textContent;
  let timer;
  let phase='Enviando viajes a Supabase';
  const started=Date.now();
  let saved=false;
  try{
    if(!sb||typeof sb.rpc!=='function')throw Error('La conexión Supabase no está inicializada. Vuelve a iniciar sesión.');
    const rows=pendingImportRows.map(x=>({...x}));
    btn.textContent='Guardando viajes…';
    display(`Paso 1/3: ${phase} (${rows.length} registros). No cierres esta ventana ni repitas la carga.`);
    timer=setInterval(()=>{const sec=Math.floor((Date.now()-started)/1000);display(`Paso ${saved?'3/3':'1/3'}: ${phase}. Transcurridos ${sec} s.${sec>=15&&!saved?' La respuesta tarda más de lo esperado; no confirmes nuevamente hasta comprobar la base.':''}`);},2000);
    console.info('[Importación] Enviando',rows.length,'registros al procedimiento replace_transports_secure');
    const {data:result,error}=await sb.rpc('replace_transports_secure',{p_rows:rows,p_pin:loginPin});
    if(error){display('Supabase rechazó la carga: '+error.message,true);return;}
    saved=true;
    console.info('[Importación] Confirmación Supabase',result);if(result?.categories_updated)console.info("Categorias corregidas:",result.categories_updated);
    const added=Number(result?.added??0),existing=Number(result?.existing??0);
    phase='Viajes confirmados por Supabase';
    display(`Paso 2/3: Supabase confirmó la carga (${added} nuevos; ${existing} ya existentes).`);
    if(Array.isArray(pendingTapaRows)&&pendingTapaRows.length){
      phase='Guardando Tapa Códigos';btn.textContent='Guardando Tapa Códigos…';
      const tapa=await sb.rpc('replace_tapa_codigos_ka_secure',{p_rows:pendingTapaRows,p_pin:loginPin});
      if(tapa.error){display(`Viajes confirmados (${added} nuevos), pero Tapa Códigos falló: ${tapa.error.message}. No repitas la carga completa.`,true);return;}
      await refreshTapa();
    }
    phase='Actualizando tabla de Cargue y Despacho';
    display(`Paso 3/3: ${phase}.`);
    try{await refresh();if(records.some(r=>r.categoria==='Sin categoría')){display('Viajes guardados, pero hay categorías sin asignar. Verifica el SQL v5.29 y vuelve a importar el Excel.',true);return;}}catch(refreshError){display(`Supabase confirmó la carga (${added} nuevos), pero falló la actualización de pantalla: ${refreshError.message}. Vuelve a abrir Cargue y Despacho; NO repitas el Excel.`,true);return;}
    display(`Carga confirmada: ${added} nuevos, ${existing} existentes.`);
    pendingImportRows=null;pendingTapaRows=null;
    $('previewModal').classList.add('hidden');$('excelFile').value='';
    toast(`Carga confirmada: ${added} nuevos, ${existing} existentes.`);
  }catch(e){
    display(`${saved?'Los viajes se guardaron, pero hubo un error posterior':'No se pudo confirmar la importación'}: ${e?.message||String(e)}. ${saved?'No repitas la carga.':'Consulta primero si los transportes ya aparecen en Cargue y Despacho.'}`,true);
  }finally{
    clearInterval(timer);btn.disabled=false;btn.dataset.saving='0';btn.textContent=previous;
  }
}
function cancelImport(){pendingImportRows=null;$("previewModal").classList.add("hidden")}
async function downloadExcel(){
if(!permissions.can_upload&&!permissions.is_admin){toast("No tienes permiso para descargar archivos.");return}
const btn=$("downloadBtn"),oldText=btn.textContent;btn.disabled=true;btn.textContent="Preparando consolidado…";
try{
 const {data,error}=await sb.rpc("list_transports_with_category");if(error)throw Error(error.message);
 const fields=await sb.rpc("list_transport_vehicle_fields");if(fields.error)throw Error(fields.error.message);
 const vehicleMap=new Map((fields.data||[]).map(x=>[String(x.id),x]));
 const normTransport=x=>String(x??'').trim().replace(/^S(?=\d)/i,'').replace(/\.0$/,'').replace(/^0+(?=\d)/,'');
 const normHeader=x=>String(x??'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]/g,'');
 // Cliente = Solic. (identificador único), NO el número de filas del Rutero.
 const customerCounts=new Map();let ruteroAvailable=false;
 const ingestRutero=(headers,rows)=>{
  const cols=headers.map(normHeader),ti=cols.indexOf('transporte');
  const ci=cols.findIndex(x=>['solic','solicitante','destinatario','destinat','idcliente','codigocliente'].includes(x));
  if(ti<0||ci<0)return false;
  const sets=new Map();
  for(const row of rows){const t=normTransport(row[ti]),id=String(row[ci]??'').trim();if(!t||!id)continue;
   if(!sets.has(t))sets.set(t,new Set());sets.get(t).add(id);
  }
  sets.forEach((clients,t)=>customerCounts.set(t,clients.size));return true;
 };
 const current=window.getRuteroSyncData?.();
 if(current?.loaded&&current.rows?.length)ruteroAvailable=ingestRutero(current.headers||[],current.rows);
 if(!ruteroAvailable&&window.CTShared){
  btn.textContent='Consultando clientes del Rutero…';
  try{
   const saved=await window.CTShared.load('rutero',(n,total)=>{btn.textContent=`Leyendo Rutero ${n}/${total}…`;});
   if(saved?.items?.length)ruteroAvailable=ingestRutero(saved.metadata?.headers||[],saved.items);
  }catch(err){console.warn('[Exportar clientes]',err);throw Error('No se pudo consultar el Rutero para contar clientes: '+err.message);}
 }
 if(!ruteroAvailable)toast('No hay Rutero con columna Solic. disponible. Los clientes saldrán como Sin dato.');
 const categories=['Viajes HYM y URBAN','Viajes KA','Viajes Tradicional','Viajes 2KA','Viajes 2','Custodias'];
 const base=(data||[]).map(r=>{const v=vehicleMap.get(String(r.id))||{};return {
  Categoría:r.categoria||'Sin categoría',Transporte:r.transporte||'',Viaje:r.viaje||'',Placa:r.placa||'',
  'Placa física':v.cambio_placa||'',Estado:r.estado||'Pendiente',
  Clientes:ruteroAvailable?(customerCounts.get(normTransport(r.transporte))??0):'Sin dato'
 };});
 const wb=XLSX.utils.book_new();
 const dateText=new Date().toLocaleDateString('es-CO',{year:'numeric',month:'long',day:'numeric'});
 const navy='123047',blue='1769AA',pale='EAF1F7',white='FFFFFF',gray='536477';
 const headers=['Categoría','Transporte','Viaje','Placa','Placa física','Estado','Clientes'];
 function createSheet(title,rows,label){
  const values=[['OPERACIÓN CD GIRARDOTA'],[title],['Fecha',dateText],['Categorías',label],['Total transportes',rows.length],[],headers,...rows.map(r=>headers.map(h=>r[h]))];
  const ws=XLSX.utils.aoa_to_sheet(values);ws['!merges']=[{s:{r:0,c:0},e:{r:0,c:6}},{s:{r:1,c:0},e:{r:1,c:6}}];
  ws['!cols']=[{wch:25},{wch:19},{wch:22},{wch:18},{wch:20},{wch:16},{wch:13}];
  ws['!freeze']={xSplit:0,ySplit:7};
  ws['!autofilter']={ref:XLSX.utils.encode_range({s:{r:6,c:0},e:{r:Math.max(6,values.length-1),c:6}})};
  ws['!rows']=[{hpt:32},{hpt:24},{hpt:21},{hpt:21},{hpt:21},{hpt:10},{hpt:30}];
  ws['!pageSetup']={orientation:'landscape',paperSize:9,fitToWidth:1,fitToHeight:0,fitToPage:true};
  ws['!printOptions']={horizontalCentered:true};
  ws['!margins']={left:.25,right:.25,top:.5,bottom:.5,header:.2,footer:.2};
  for(let c=0;c<7;c++){
   const addr=XLSX.utils.encode_cell({r:6,c});if(ws[addr])ws[addr].s={fill:{fgColor:{rgb:blue}},font:{bold:true,color:{rgb:white},name:'Aptos',sz:11},alignment:{horizontal:'center',vertical:'center'},border:{bottom:{style:'medium',color:{rgb:navy}}}};
  }
  for(let r=7;r<values.length;r++){ws['!rows'][r]={hpt:22};for(let c=0;c<7;c++){
   const cell=ws[XLSX.utils.encode_cell({r,c})];if(cell)cell.s={font:{name:'Aptos',sz:10,color:{rgb:'243447'}},fill:{fgColor:{rgb:r%2?pale:white}},alignment:{horizontal:c===6?'center':'left',vertical:'center'},border:{bottom:{style:'thin',color:{rgb:'D8E1EA'}}}};
  }}
  for(const addr of ['A1','A2'])if(ws[addr])ws[addr].s={fill:{fgColor:{rgb:navy}},font:{name:'Aptos Display',bold:true,color:{rgb:white},sz:addr==='A1'?18:12},alignment:{vertical:'center'}};
  for(const addr of ['A3','A4','A5'])if(ws[addr])ws[addr].s={font:{name:'Aptos',sz:10,italic:true,color:{rgb:gray}}};
  return ws;
 }
 // El reporte imprimible siempre incluye TODAS las categorías, aunque la interfaz filtre HYM.
 XLSX.utils.book_append_sheet(wb,createSheet('REPORTE CONSOLIDADO PARA IMPRESIÓN',base,'Todas las categorías'),'Reporte imprimible');
 const summary=[['OPERACIÓN CD GIRARDOTA'],['RESUMEN GENERAL DE CARGUE Y DESPACHO'],['Fecha',dateText],['Categorías','Todas las categorías'],[],['Categoría','Transportes'],...categories.map(c=>[c,base.filter(r=>r.Categoría===c).length])];
 const missing=base.filter(r=>!categories.includes(r.Categoría));if(missing.length)summary.push(['Sin categoría',missing.length]);
 summary.push(['TOTAL GENERAL',base.length]);
 const sws=XLSX.utils.aoa_to_sheet(summary);sws['!merges']=[{s:{r:0,c:0},e:{r:0,c:1}},{s:{r:1,c:0},e:{r:1,c:1}}];sws['!cols']=[{wch:36},{wch:25}];
 for(const addr of ['A1','A2'])if(sws[addr])sws[addr].s={fill:{fgColor:{rgb:navy}},font:{name:'Aptos Display',bold:true,color:{rgb:white},sz:addr==='A1'?17:12}};
 for(const addr of ['A6','B6'])if(sws[addr])sws[addr].s={fill:{fgColor:{rgb:blue}},font:{bold:true,color:{rgb:white}}};
 XLSX.utils.book_append_sheet(wb,sws,'Resumen');
 for(const c of categories){const cr=base.filter(r=>r.Categoría===c);if(cr.length)XLSX.utils.book_append_sheet(wb,createSheet(c.toUpperCase(),cr,c),c.slice(0,31));}
 XLSX.writeFile(wb,'Operacion_CD_Girardota_Consolidado_'+new Date().toISOString().slice(0,10)+'.xlsx',{cellStyles:true});
} catch(err){console.error('[Exportación consolidada]',err);toast('No se pudo generar el reporte: '+err.message)}
finally{btn.disabled=false;btn.textContent=oldText;}
}
// v5.53: actualizacion colaborativa. Notificaciones Realtime + reconciliacion periodica.
let ctLiveChannel=null,ctLivePoll=null,ctLiveQueued=false,ctLiveBusy=false,ctLiveLast=0,ctLiveLastTapa=0;
function ctLiveEditing(){
 const e=document.activeElement;
 if(!e)return false;
 if(e.closest('#welcomeScreen,#login'))return true;
 return e.matches('input,textarea,select,[contenteditable="true"]')&&!e.matches('[readonly],[disabled]');
}
function ctLiveStatus(label,ok=true){const el=$('connection');if(el)el.textContent=(ok?'● ':'◌ ')+label;}
async function ctLiveUpdate(force=false){
 if(!sb||!loginPin||document.hidden||ctLiveBusy)return;
 // El centro multiventana no necesita repintar las tablas antiguas ocultas.
 if(window.parent===window&&document.body.classList.contains("ctm-active")&&!document.body.classList.contains("ctm-classic"))return;
 if(!force&&ctLiveEditing()){ctLiveQueued=true;return;}
 ctLiveBusy=true;ctLiveQueued=false;
 try{
  await refresh();
  await refreshCheckin();
  if(activeModule==='tapa'&&Date.now()-ctLiveLastTapa>30000){await refreshTapa();ctLiveLastTapa=Date.now();}
  if(activeModule==='sync'&&typeof window.renderSyncReport==='function')window.renderSyncReport();
  ctLiveLast=Date.now();ctLiveStatus('Sincronizado · '+new Intl.DateTimeFormat('es-CO',{hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false,timeZone:'America/Bogota'}).format(new Date()));
 }catch(e){console.warn('[Sincronizacion]',e);ctLiveStatus('Reconectando datos…',false)}
 finally{ctLiveBusy=false;}
}
let ctLiveTimer=null;
function ctLiveSchedule(){
 clearTimeout(ctLiveTimer);
 ctLiveTimer=setTimeout(()=>void ctLiveUpdate(),450);
}
// v5.56: Sincronización manual global. No recarga la página ni modifica la pestaña activa.
let ctManualRefreshBusy=false;
async function ctManualRefreshAll(){
 const button=$('ctManualRefresh');
 if(ctManualRefreshBusy||!sb||!loginPin||!button)return;
 if(ctLiveEditing()&&!window.confirm('Hay un campo en edición. ¿Deseas refrescar los datos? Los cambios sin guardar podrían perderse.'))return;
 ctManualRefreshBusy=true;
 button.disabled=true;button.classList.add('is-refreshing');
 button.setAttribute('aria-busy','true');
 const label=button.querySelector('.ctRefreshLabel');if(label)label.textContent='Actualizando';
 const errors=[];
 async function attempt(name,fn){try{await fn()}catch(err){errors.push(name);console.warn('[Refrescar]',name,err)}}
 try{
  // Esperar una actualización automática en curso para evitar superposiciones.
  if(ctLiveBusy){for(let k=0;k<25&&ctLiveBusy;k++)await new Promise(resolve=>setTimeout(resolve,100))}
  await attempt('Cargue y Despacho',refresh);
  await attempt('CHECKIN',refreshCheckin);
  await attempt('Reportes CHECKIN',loadSharedCheckin);
  await attempt('Tapa Códigos KA',refreshTapa);
  await attempt('Sincronización',async()=>{window.loadSyncStatReport?.();window.renderSyncReport?.();});
  await attempt('Vista rápida de despacho',async()=>{window.loadBrujulaReport?.();});
  if(permissions.is_admin)await attempt('Historial',loadHistory);
  window.dispatchEvent(new CustomEvent('ct-refresh-all',{detail:{source:'manual'}}));
  window.ctSyncNotify?.('all');
  ctLiveLast=Date.now();
  if(errors.length)toast('Actualización parcial. No se pudo consultar: '+errors.join(', '));
  else {toast('Datos refrescados en todas las pestañas.');ctLiveStatus('Sincronizado manualmente');}
 }finally{
  ctManualRefreshBusy=false;button.disabled=false;button.classList.remove('is-refreshing');
  button.removeAttribute('aria-busy');if(label)label.textContent='Refrescar';
 }
}
function subscribe(){
 if(ctLiveChannel)return;
 ctLiveChannel=sb.channel('transportes-live-v553')
  .on('postgres_changes',{event:'*',schema:'public',table:'transportes'},ctLiveSchedule)
  .on('postgres_changes',{event:'*',schema:'public',table:'ct_viajes_en_linea'},ctLiveSchedule)
  .on('postgres_changes',{event:'*',schema:'public',table:'ct_checkin_archived'},ctLiveSchedule)
  .on('postgres_changes',{event:'*',schema:'public',table:'ct_validation_invoices'},ctLiveSchedule)
  .on('postgres_changes',{event:'*',schema:'public',table:'ct_keys_t2'},ctLiveSchedule)
  .subscribe(status=>{if(status==='CHANNEL_ERROR'||status==='TIMED_OUT')ctLiveStatus('Verificando cambios automáticamente…',false)});
 // Fallback para bases sin publicaciones Realtime y cambios hechos por RPC.
 ctLivePoll=setInterval(()=>{if(document.hidden||!loginPin)return;void ctLiveUpdate()},8000);
 window.addEventListener('ct-external-change',()=>{if(loginPin)ctLiveSchedule()});
 window.addEventListener('focus',()=>{if(loginPin)ctLiveSchedule()});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&loginPin)ctLiveSchedule()});
 document.addEventListener('focusout',()=>{if(ctLiveQueued&&loginPin)setTimeout(()=>{if(!ctLiveEditing())void ctLiveUpdate(true)},500)},true);
}

function esc(s){return String(s??"").replace(/[&<>"']/g,m=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[m]))}
function switchModule(module){const target=(module==="main"||module==="tapa")?"cargo":module==="brujula"?"rutero":module==="sync"||module==="platechanges"?"cargo":"checkin";if(!canModule(target,"view")){toast("Sin permiso para acceder a esta pestaña.");return}const previousTop=(activeModule==="main"||activeModule==="tapa")?"cargo":activeModule==="brujula"?"rutero":activeModule==="sync"?"cargo":"checkin";
if(previousTop!==target && module!=="tapa")playModuleSplash(target);
activeModule=module;const platechanges=module==="platechanges";const cargo=module==="main"||module==="tapa",main=module==="main",checkin=module==="checkin",tapa=module==="tapa",brujula=module==="brujula",sync=module==="sync";if(cargo)activeTopModule="cargo";else activeTopModule=module;$("ctPlateChangesView").classList.toggle("hidden",!platechanges);$("ctPlateChangesTab").classList.toggle("active",platechanges);$("ctPlateChangesTab").setAttribute("aria-selected",String(platechanges));$("mainModuleView").classList.toggle("hidden",!main);$("checkinModuleView").classList.toggle("hidden",!checkin);$("tapaModuleView").classList.toggle("hidden",!tapa);$("brujulaModuleView").classList.toggle("hidden",!brujula);$("syncModuleView").classList.toggle("hidden",!sync);$("cargoSubnav").classList.toggle("hidden",!cargo);$("cargoPrimaryBtn").classList.toggle("active",cargo);$("checkinPrimaryBtn").classList.toggle("active",checkin);$("brujulaPrimaryBtn").classList.toggle("active",brujula);$("syncPrimaryBtn").classList.toggle("active",sync);$("cargoPrimaryBtn").setAttribute("aria-selected",String(cargo));$("checkinPrimaryBtn").setAttribute("aria-selected",String(checkin));$("brujulaPrimaryBtn").setAttribute("aria-selected",String(brujula));$("syncPrimaryBtn").setAttribute("aria-selected",String(sync));$("mainModuleBtn").classList.toggle("active",main);$("tapaModuleBtn").classList.toggle("active",tapa);$("mainModuleBtn").setAttribute("aria-selected",String(main));$("tapaModuleBtn").setAttribute("aria-selected",String(tapa));if(platechanges)void ctPlateLoad();if(checkin)refreshCheckin();if(checkin)refreshCheckin();if(tapa)refreshTapa();if(brujula)loadBrujulaReport();if(sync){window.renderSyncReport?.();window.loadSyncStatReport?.();if(!records.length&&sb&&loginPin)void refresh()}}
let checkinRecords=[];
let checkinClosedArchive=new Set();
let checkinView='pending';
let ctUnloadedMap=new Map();
let ctUnloadedReady=false;

let checkinHasExported=false;
function checkinKey(row){return (row.is_online||Number(row.transport_id)<0?'online:':'normal:')+String(row.is_online ? -1000000-Number(row.transport_id) : row.transport_id);}
// CHECKIN v5.60: Acción define Cierre; Descargado define Vehículos descargados independientemente.
const CT_CHECKIN_BUILD='5.61-20261022';
function ctHasUnloadYes(r){
 const key=checkinKey(r);
 const saved=ctUnloadedMap.get(key);
 // La tabla almacena solo los registros marcados como SI.
 return !!saved;
}
function ctCheckinCompleted(r){return String(r.checkin_estado||'').trim().toLocaleLowerCase('es')==='realizado';}
function ctCheckinAvailableRows(){return checkinRecords.filter(r=>!checkinClosedArchive.has(checkinKey(r)));}
function ctCheckinPartitions(){
 const all=ctCheckinAvailableRows(),pending=[],done=[];
 for(const r of all)(ctCheckinCompleted(r)?done:pending).push(r);
 return {all,pending,done};
}
function checkinClosedRows(){return ctCheckinPartitions().done;}
function showCheckinView(view){checkinView=['closed','unloaded'].includes(view)?view:'pending';renderCheckin();}
function dateStamp(){const fmt=new Intl.DateTimeFormat('es-CO',{timeZone:'America/Bogota',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',hour12:false});return fmt.format(new Date());}
function downloadCheckinClosure(){
 const data=checkinClosedRows();
 if(!data.length){toast('No hay transportes realizados para descargar.');return;}
 if(typeof XLSX==='undefined'){toast('No se encuentra la biblioteca Excel.');return;}
 const now=new Date();
 const datePart=new Intl.DateTimeFormat('es-CO',{timeZone:'America/Bogota',day:'2-digit',month:'2-digit',year:'numeric'}).format(now);
 const timePart=new Intl.DateTimeFormat('es-CO',{timeZone:'America/Bogota',hour:'2-digit',minute:'2-digit',hour12:false}).format(now);
 // Encabezado y tabla con la misma estructura del formato impreso de referencia.
 const values=[
  ['CIERRE DE CHECKIN','','','','','',''],
  ['Fecha y hora:',`${datePart}    -    ${timePart}`,'','','','',''],
  ['Total realizados:',data.length,'','','','',''],
  ['','','','','','',''],
  ['TRANSPORTE','VIAJE','PLACA','PLACA FÍSICA','CLASE CARGUE','ACCIÓN','NOVEDAD']
 ];
 for(const r of data){values.push([
  String(r.transporte||''),String(r.viaje||''),String(r.placa||''),String(r.placa_fisica||''),
  r.is_online||Number(r.transport_id)<0?'En línea':'Preventa',
  'Realizado',String(r.checkin_novedad||'')
 ]);}
 const ws=XLSX.utils.aoa_to_sheet(values);
 const orange='F79646',dark='000000',light='FBD4B4',pale='FCE8D6',white='FFFFFF';
 const fineBorder={top:{style:'thin',color:{rgb:'D7D7D7'}},bottom:{style:'thin',color:{rgb:'D7D7D7'}},left:{style:'thin',color:{rgb:'D7D7D7'}},right:{style:'thin',color:{rgb:'D7D7D7'}}};
 const mainBorder={top:{style:'medium',color:{rgb:dark}},bottom:{style:'medium',color:{rgb:dark}},left:{style:'medium',color:{rgb:dark}},right:{style:'medium',color:{rgb:dark}}};
 const cellStyle=(r,c,style)=>{const addr=XLSX.utils.encode_cell({r,c});if(!ws[addr])ws[addr]={t:'s',v:''};ws[addr].s=style;};
 for(let c=0;c<7;c++)cellStyle(0,c,{font:{name:'Aptos',bold:true,sz:14,color:{rgb:white}},fill:{patternType:'solid',fgColor:{rgb:orange}},alignment:{horizontal:'center',vertical:'center'},border:mainBorder});
 for(let r=1;r<=2;r++)for(let c=0;c<2;c++)cellStyle(r,c,{font:{name:'Aptos',bold:c===0,sz:11,color:{rgb:c===0?white:dark}},fill:{patternType:'solid',fgColor:{rgb:c===0?orange:white}},alignment:{horizontal:c===0?'center':'left',vertical:'center',indent:c===1?1:0},border:mainBorder});
 for(let c=0;c<7;c++)cellStyle(4,c,{font:{name:'Aptos',bold:true,sz:11,color:{rgb:white}},fill:{patternType:'solid',fgColor:{rgb:orange}},alignment:{horizontal:'center',vertical:'center',wrapText:true},border:mainBorder});
 for(let r=5;r<values.length;r++)for(let c=0;c<7;c++){
  const fill=r%2===1?light:pale;
  cellStyle(r,c,{font:{name:'Aptos',sz:10,color:{rgb:dark}},fill:{patternType:'solid',fgColor:{rgb:fill}},alignment:{horizontal:'center',vertical:'center',wrapText:c===6},border:fineBorder});
 }
 ws['!merges']=[{s:{r:0,c:0},e:{r:0,c:6}}];
 ws['!cols']=[{wch:20},{wch:24},{wch:17},{wch:20},{wch:22},{wch:17},{wch:38}];
 ws['!rows']=[{hpt:26},{hpt:22},{hpt:22},{hpt:13},{hpt:31},...data.map(()=>({hpt:24}))];
 ws['!autofilter']={ref:`A5:G${values.length}`};
 ws['!pageSetup']={orientation:'landscape',paperSize:9,fitToWidth:1,fitToHeight:0};
 ws['!margins']={left:0.25,right:0.25,top:0.35,bottom:0.35,header:0.15,footer:0.15};
 ws['!print_area']=`A1:G${values.length}`;
 const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,'Cierre CHECKIN');
 const fileDate=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Bogota',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
 XLSX.writeFile(wb,`Cierre_Checkin_${fileDate}.xlsx`,{cellStyles:true});
 checkinHasExported=true;
 toast('Excel de cierre generado con formato de impresión. Conserva el archivo antes de limpiar.');
}

async function clearCheckinClosure(){const rows=checkinClosedRows();if(!rows.length){toast('No hay datos de cierre para limpiar.');return;}
 if(!canModule('checkin','edit')||!(permissions.is_admin||permissions.can_manage_checkin)){toast('Sin permiso para limpiar cierres.');return;}
 if(!checkinHasExported){toast('Primero descarga el Excel de Cierre CHECKIN.');return;}
 if(!confirm('¿Confirmas que guardaste el Excel? Se archivarán '+rows.length+' transportes realizados y desaparecerán del Cierre CHECKIN para todos los usuarios. Esta acción no se puede deshacer desde la aplicación.'))return;
 const keys=rows.map(checkinKey);
 const {error}=await sb.rpc('ct_checkin_close_archive_secure',{p_pin:loginPin,p_keys:keys});
 if(error){toast('Error al limpiar cierre: '+error.message);return;}
 keys.forEach(x=>checkinClosedArchive.add(x));checkinHasExported=false;renderCheckin();toast('Cierre limpiado correctamente. Los transportes originales se conservaron.');
}

// API de integración del informe Tapa Códigos, con permisos existentes.
window.ctTapaKaReadRows=()=>tapaRecords;
window.ctTapaKaCanUpload=()=>Boolean(sb&&loginPin&&canModule('cargo','edit')&&(permissions.can_upload||permissions.is_admin));
window.ctTapaKaSaveRows=async rows=>{
 if(!window.ctTapaKaCanUpload())throw Error('No tienes permisos para cargar archivos Tapa Códigos.');
 const {error}=await sb.rpc('replace_tapa_codigos_ka_secure',{p_rows:rows,p_pin:loginPin});
 if(error)throw Error(error.message);
 await refreshTapa();
};
async function refreshTapa(){if(!sb||!loginPin)return;const{data,error}=await sb.rpc("list_tapa_codigos_ka_secure",{p_pin:loginPin});if(error){toast("No se pudo cargar Tapa Códigos KA. Ejecuta el SQL incluido: "+error.message);return}tapaRecords=data||[];await fetchTapaStates();const select=$("tapaFamilyFilter"),current=select.value,clientSelect=$("tapaClientFilter"),currentClient=clientSelect.value;const clients=[...new Set(tapaRecords.map(r=>String(r.descripcion||"").trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"es"));clientSelect.innerHTML='<option value="">Todos los clientes</option>'+clients.map(c=>`<option value="${esc(c)}">${esc(c)}</option>`).join("");if(clients.includes(currentClient))clientSelect.value=currentClient;const families=[...new Set(tapaRecords.map(r=>String(r.familia||"").trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"es"));select.innerHTML='<option value="">Todas las familias</option>'+families.map(f=>`<option value="${esc(f)}">${esc(f)}</option>`).join("");if(families.includes(current))select.value=current;renderTapa();window.ctTapaKaRenderSummary?.()}
let tapaStatusMap=new Map();
async function fetchTapaStates(){if(!canModule("cargo","view"))return;const{data,error}=await sb.rpc("list_tapa_status_secure",{p_pin:loginPin});if(error){toast("No fue posible consultar estados de tapa códigos: "+error.message);return}tapaStatusMap=new Map((data||[]).map(x=>[x.group_key,x.status]));syncTapaStates()}
function paintTapaState(el){el.classList.remove("tapaComplete","tapaPartial","tapaMissing");if(el.value==="Completo")el.classList.add("tapaComplete");else if(el.value==="Parcial")el.classList.add("tapaPartial");else if(el.value==="Sin tapa códigos")el.classList.add("tapaMissing");}
function syncTapaStates(){document.querySelectorAll(".tapaState").forEach(el=>{const key=decodeURIComponent(el.dataset.tapaKey);el.value=tapaStatusMap.get(key)||"";paintTapaState(el);el.onchange=async()=>{if(!canModule("cargo","edit")){toast("No tienes permiso de edición");el.value=tapaStatusMap.get(key)||"";paintTapaState(el);return}const previous=tapaStatusMap.get(key)||"";paintTapaState(el);const{error}=await sb.rpc("set_tapa_status_secure",{p_pin:loginPin,p_group_key:key,p_status:el.value||null});if(error){el.value=previous;paintTapaState(el);toast(error.message);return}tapaStatusMap.set(key,el.value);toast("Estado de Tapa Códigos guardado")}})}
// Los únicos SKU visibles en Control de estados son los 36 materiales solicitados.
// Este filtro afecta solo a la visualización, nunca a los registros guardados.
const CT_TAPA_ALLOWED_SKUS = new Set('1428 2174 2641 2976 3228 5150 5252 5255 5630 5632 5902 7993 8532 9672 9909 12283 13631 14703 14709 16210 16466 17155 20469 21146 21159 21189 21730 22102 22242 22256 22265 22270 22271 23013 23047 23121'.split(' '));
const ctTapaSku = value => String(value ?? '').trim().replace(/\.0+$/, '').replace(/\s+/g, '');
function renderTapa(){const family=$("tapaFamilyFilter")?.value||"",client=$("tapaClientFilter")?.value||"",q=($("tapaSearch")?.value||"").trim().toLocaleLowerCase("es");const filtered=tapaRecords.filter(r=>CT_TAPA_ALLOWED_SKUS.has(ctTapaSku(r.material))&&(!family||String(r.familia||"")===family)&&(!client||String(r.descripcion||"")===client)&&(!q||[r.transporte,r.vehiculo,r.viaje,r.material,r.denominacion,r.descripcion].some(v=>String(v||"").toLocaleLowerCase("es").includes(q))));const groups=new Map();for(const r of filtered){const key=[r.transporte,r.vehiculo,r.viaje,r.material,r.denominacion].map(v=>String(v||"").trim()).join("\u001f");const item=groups.get(key)||{transporte:r.transporte||"",vehiculo:r.vehiculo||"",viaje:r.viaje||"",material:r.material||"",denominacion:r.denominacion||"",cantidad:0};item.cantidad+=Number(r.cantidad)||0;groups.set(key,item)}const rows=[...groups.values()].sort((a,b)=>[a.transporte,a.vehiculo,a.viaje,a.material,a.denominacion].join("|").localeCompare([b.transporte,b.vehiculo,b.viaje,b.material,b.denominacion].join("|"),"es"));$("tapaRows").innerHTML=rows.map(r=>`<tr><td>${esc(r.transporte)}</td><td>${esc(r.vehiculo)}</td><td>${esc(r.viaje)}</td><td>${esc(r.material)}</td><td>${esc(r.denominacion)}</td><td>${(r.cantidad||0).toLocaleString("es-CO",{maximumFractionDigits:3})}</td><td><select class="tapaState" data-tapa-key="${encodeURIComponent([r.transporte,r.vehiculo,r.viaje,r.material,r.denominacion].map(v=>String(v||"").trim()).join("\u001f"))}" ${!canModule("cargo","edit")?"disabled":""}><option value="">Seleccionar</option><option value="Completo">Completo</option><option value="Parcial">Parcial</option><option value="Sin tapa códigos">Sin tapa códigos</option></select></td></tr>`).join("")||'<tr><td colspan="7">No hay registros de los 36 SKU seleccionados con los filtros actuales. Verifica el Excel cargado.</td></tr>';$("tapaTotal").textContent=rows.reduce((s,r)=>s+r.cantidad,0).toLocaleString("es-CO",{maximumFractionDigits:3});$("tapaSummary").textContent=`${rows.length} combinaciones · ${filtered.length} registros de origen · solo los 36 SKU seleccionados`;syncTapaStates();}

async function refreshCheckin(){if(!sb||!loginPin)return;await loadOnlineTrips();const{data,error}=await sb.rpc("list_checkin_transports_secure",{p_pin:loginPin});if(error){toast("No se pudo cargar Checkin. Ejecuta el SQL de Checkin: "+error.message);return}const onlineLoaded=onlineTrips.filter(r=>r.estado==="Cargado").map(r=>({transport_id:-1000000-Number(r.id),transporte:r.transporte,viaje:r.viaje,placa:r.placa,placa_fisica:"",checkin_estado:r.checkin_estado||"Pendiente",checkin_novedad:r.checkin_novedad||"",is_online:true}));
checkinRecords=[...(data||[]),...onlineLoaded];
const archived=await sb.rpc('ct_checkin_closed_list_secure',{p_pin:loginPin});
if(!archived.error)checkinClosedArchive=new Set((archived.data||[]).map(x=>String(x.trip_key)));
try{const unloaded=await sb.rpc('ct_checkin_unloaded_list_secure',{p_pin:loginPin});if(unloaded.error){ctUnloadedReady=false;console.warn('[Descargados] Instala el archivo SQL:',unloaded.error.message);}else{ctUnloadedMap=new Map((unloaded.data||[]).map(r=>[r.trip_key,r]));ctUnloadedReady=true;}}catch(e){ctUnloadedReady=false;console.warn('[Descargados]',e);}
(window.ctSmartStamps ||= {}).checkin=Date.now();renderCheckin();window.dispatchEvent(new Event('ct-smart-checkin'))}
function ctPendingUnloadRows(){return ctCheckinPartitions().pending;}
function ctRenderUnloadedPanel(allRows){
 // El mismo filtro aplicado en Pendientes se utiliza para los tres indicadores.
 const visible=ctFilteredCheckinRows(allRows);
 const unloaded=visible.filter(ctHasUnloadYes);
 const setText=(id,n)=>{const el=$(id);if(el)el.textContent=String(n)};
 setText('ctTotalToUnload',visible.length);
 setText('ctTotalUnloaded',unloaded.length);
 setText('ctTotalAwaiting',visible.length-unloaded.length);
 const body=$('ctCheckinUnloadedRows');if(body)body.innerHTML=unloaded.map(r=>`<tr><td>${esc(r.transporte)}</td><td>${esc(r.viaje)}</td><td><b>${esc(r.placa)}</b></td><td>${esc(r.placa_fisica||'—')}</td></tr>`).join('')||'<tr><td colspan="4">Sin vehículos descargados (Descargado = Sí).</td></tr>';
}
async function saveCheckinUnloaded(id,value){
 const allowed=canModule('checkin','edit')&&(permissions.is_admin||permissions.can_manage_checkin);
 if(!allowed){toast('No tienes permiso para modificar CHECKIN.');await refreshCheckin();return;}
 if(String(selectedCheckinId)!==String(id)){toast('Primero selecciona el transporte.');await refreshCheckin();return;}
 if(!ctUnloadedReady){toast('Primero instala el SQL de Vehículos descargados en Supabase.');await refreshCheckin();return;}
 const r=checkinRecords.find(x=>String(x.transport_id)===String(id));if(!r)return;
 const {error}=await sb.rpc('ct_checkin_unloaded_set_secure',{p_pin:loginPin,p_trip_key:checkinKey(r),p_descargado:value==='si',p_transporte:String(r.transporte||''),p_viaje:String(r.viaje||''),p_placa:String(r.placa||''),p_placa_fisica:String(r.placa_fisica||'')});
 if(error)toast('No se pudo guardar Descargado: '+error.message);else toast(value==='si'?'Descargado = Sí guardado. Aparece en Vehículos descargados.':'Descargado = No guardado.');
 await refreshCheckin();
}
const ctCheckinFilterIds=['ctFTransporte','ctFViaje','ctFPlaca','ctFPlacaFisica','ctFClase','ctFEstado','ctFNovedad','ctFDescargado','ctFPorteria'];
const ctMultiSelections=Object.fromEntries(ctCheckinFilterIds.map(id=>[id,new Set()]));
const ctMultiOptionsCache=new Map();
function ctNormalizedFilter(value){return String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().trim();}
function ctCheckinFieldValue(r,id){
 switch(id){
  case 'ctFTransporte':return String(r.transporte??'');
  case 'ctFViaje':return String(r.viaje??'');
  case 'ctFPlaca':return String(r.placa??'');
  case 'ctFPlacaFisica':return String(r.placa_fisica??'');
  case 'ctFClase':return r.is_online||Number(r.transport_id)<0?'En línea':'Preventa';
  case 'ctFEstado':return String(r.checkin_estado??'');
  case 'ctFNovedad':return String(r.checkin_novedad??'');
  case 'ctFDescargado':return ctUnloadedMap.has(checkinKey(r))?'Sí':'No';
  case 'ctFPorteria':return String(getPorteriaStatus(r.transporte)||'Sin datos');
 }
 return '';
}
function ctFilteredCheckinRows(open){return open.filter(r=>ctCheckinFilterIds.every(id=>{
 const selected=ctMultiSelections[id];return !selected.size||selected.has(ctNormalizedFilter(ctCheckinFieldValue(r,id)));
}));}
function ctMultiCaption(id){
 const box=$(id);if(!box)return;const count=ctMultiSelections[id].size;
 const cap=box.querySelector('.ctMultiCaption');if(cap)cap.textContent=count===0?'Todos':count===1?[...ctMultiSelections[id]][0]:`${count} seleccionados`;
}
function ctUpdateMultiOptions(rows){
 for(const id of ctCheckinFilterIds){
  const box=$(id);if(!box)continue;
  const values=[...new Map(rows.map(r=>{const raw=ctCheckinFieldValue(r,id).trim()||'(Vacío)';return [ctNormalizedFilter(raw),raw]})).entries()].sort((a,b)=>a[1].localeCompare(b[1],'es',{numeric:true}));
  const signature=JSON.stringify(values);if(ctMultiOptionsCache.get(id)===signature){ctMultiCaption(id);continue;}
  ctMultiOptionsCache.set(id,signature);
  const options=box.querySelector('.ctMultiOptions');
  options.innerHTML=values.map(([normalized,label])=>`<label class="ctMultiOption"><input type="checkbox" value="${esc(normalized)}" ${ctMultiSelections[id].has(normalized)?'checked':''}><span>${esc(label)}</span></label>`).join('')||'<span class="ctMultiEmpty">Sin opciones</span>';
  const search=box.querySelector('.ctMultiSearch');if(search?.value){const needle=ctNormalizedFilter(search.value);options.querySelectorAll('.ctMultiOption').forEach(option=>{option.hidden=!ctNormalizedFilter(option.textContent).includes(needle)});}
  ctMultiCaption(id);
 }
}
function ctRenderActiveChips(){
 const target=$('ctActiveFilterChips');if(!target)return;
 const labels={ctFTransporte:'Transporte',ctFViaje:'Viaje',ctFPlaca:'Placa',ctFPlacaFisica:'Placa física',ctFClase:'Clase',ctFEstado:'Estado',ctFNovedad:'Novedad',ctFDescargado:'Descargado',ctFPorteria:'Salida'};
 const chips=ctCheckinFilterIds.flatMap(id=>[...ctMultiSelections[id]].map(v=>`<button type="button" class="ctFilterChip" data-filter="${id}" data-value="${esc(v)}" title="Quitar filtro">${esc(labels[id])}: ${esc(v)} <span aria-hidden="true">×</span></button>`));
 target.innerHTML=chips.length?'<span class="ctChipsLabel">Filtros activos:</span>'+chips.join(''):'';
 $('ctCheckinFilterActive').textContent=String(ctCheckinFilterIds.filter(id=>ctMultiSelections[id].size).length);
}
function ctSetupCheckinFilters(){
 let current=null;
 const dismiss=(box,restore)=>{
  if(!box)return;const id=box.id;
  if(restore&&box._beforeSelection){ctMultiSelections[id]=new Set(box._beforeSelection)}
  box.open=false;box._beforeSelection=null;ctMultiCaption(id);
  if(restore)renderCheckin();
 };
 for(const id of ctCheckinFilterIds){
  const box=$(id);if(!box)continue;
  box.addEventListener('toggle',()=>{
   if(box.open){
    document.querySelectorAll('.ctMultiSelect[open]').forEach(other=>{if(other!==box)dismiss(other,true)});
    box._beforeSelection=new Set(ctMultiSelections[id]);current=box;
    box.querySelectorAll('.ctMultiOption input').forEach(input=>input.checked=ctMultiSelections[id].has(input.value));
    const search=box.querySelector('.ctMultiSearch');if(search){search.value='';box.querySelectorAll('.ctMultiOption').forEach(option=>option.hidden=false)}
   }else if(current===box)current=null;
  });
  box.querySelector('.ctMultiSearch')?.addEventListener('input',e=>{const needle=ctNormalizedFilter(e.target.value);box.querySelectorAll('.ctMultiOption').forEach(option=>option.hidden=!ctNormalizedFilter(option.textContent).includes(needle));});
  box.querySelector('.ctMultiOptions')?.addEventListener('change',e=>{if(!e.target.matches('input[type="checkbox"]'))return;const value=e.target.value;if(e.target.checked)ctMultiSelections[id].add(value);else ctMultiSelections[id].delete(value);ctMultiCaption(id);});
  box.querySelector('.ctMultiAll')?.addEventListener('click',()=>{box.querySelectorAll('.ctMultiOption:not([hidden]) input').forEach(input=>{input.checked=true;ctMultiSelections[id].add(input.value)});ctMultiCaption(id);});
  box.querySelector('.ctMultiNone')?.addEventListener('click',()=>{ctMultiSelections[id].clear();box.querySelectorAll('.ctMultiOption input').forEach(input=>input.checked=false);ctMultiCaption(id);});
  box.querySelector('.ctMultiCancel')?.addEventListener('click',()=>dismiss(box,true));
  box.querySelector('.ctMultiApply')?.addEventListener('click',()=>{dismiss(box,false);renderCheckin();});
 }
 document.addEventListener('click',e=>{if(!e.target.closest('.ctMultiSelect'))document.querySelectorAll('.ctMultiSelect[open]').forEach(box=>dismiss(box,true));});
 $('ctActiveFilterChips')?.addEventListener('click',e=>{const chip=e.target.closest('.ctFilterChip');if(!chip)return;ctMultiSelections[chip.dataset.filter]?.delete(chip.dataset.value);ctMultiOptionsCache.delete(chip.dataset.filter);renderCheckin()});
 $('ctCheckinFiltersClear')?.addEventListener('click',()=>{for(const id of ctCheckinFilterIds){ctMultiSelections[id].clear();const box=$(id);if(box){box.open=false;box._beforeSelection=null;const search=box.querySelector('.ctMultiSearch');if(search)search.value='';box.querySelectorAll('.ctMultiOption').forEach(option=>option.hidden=false)}ctMultiOptionsCache.delete(id);ctMultiCaption(id);}renderCheckin();});
}
function renderCheckin(){
 const rows=$('checkinRows');if(!rows)return;
 const {all:allRows,pending:open,done:closed}=ctCheckinPartitions();const total=allRows.length;
 const stats=$('ctCheckinStats');if(stats)stats.innerHTML=`<div class="ctCheckinNotebook"><span>📘</span><b>${total}</b><small>Total para CHECKIN</small></div><div class="ctCheckinNotebook"><span>📘</span><b>${closed.length}</b><small>Realizados</small></div><div class="ctCheckinNotebook red"><span>📕</span><b>${open.length}</b><small>Pendientes</small></div>`;
 const pendingBtn=$('ctCheckinPendingTab'),closedBtn=$('ctCheckinClosedTab');
 pendingBtn?.classList.toggle('active',checkinView==='pending');closedBtn?.classList.toggle('active',checkinView==='closed');$('ctCheckinUnloadedTab')?.classList.toggle('active',checkinView==='unloaded');
 if($('ctCheckinSeparationStatus'))$('ctCheckinSeparationStatus').textContent=`CHECKIN v${CT_CHECKIN_BUILD} · Pendientes ${open.length} · Finalizados ${closed.length} · Total ${total}`;
 ctRenderUnloadedPanel(allRows);
 const unloadedPanel=$('ctCheckinUnloadedPanel');if(unloadedPanel)unloadedPanel.classList.toggle('hidden',checkinView!=='unloaded');
 const standardPanel=$('ctCheckinStandardPanel'),closurePanel=$('ctCheckinClosurePanel');
 // La tabla de pendientes pertenecía al contenedor padre de las tres pestañas.
 // Ubicarla dentro de Pendientes impide que se repita en Cierre y Descargados.
 const pendingTable=rows.closest('.tableWrap');
 if(standardPanel && pendingTable && !standardPanel.contains(pendingTable)) standardPanel.appendChild(pendingTable);
 if(standardPanel)standardPanel.classList.toggle('hidden',checkinView!=='pending');
 if(closurePanel)closurePanel.classList.toggle('hidden',checkinView!=='closed');
 if(checkinView==='unloaded')return;
 if(checkinView==='closed'){
  const body=$('ctCheckinClosureRows');if(body)body.innerHTML=closed.map(r=>`<tr><td>${esc(r.transporte)}</td><td>${esc(r.viaje)}</td><td>${esc(r.placa)}</td><td>${esc(r.placa_fisica||'—')}</td></tr>`).join('')||'<tr><td colspan="4">Sin vehículos con Acción = Realizado.</td></tr>';
  $('ctCheckinClosureCount').textContent=closed.length+' transportes para cierre';return;
 }
 ctUpdateMultiOptions(allRows);
 const filteredOpen=ctFilteredCheckinRows(open);if($('ctCheckinFilterCount'))$('ctCheckinFilterCount').textContent=`${filteredOpen.length} de ${open.length} visibles`;if($('ctCheckinFilterTotal'))$('ctCheckinFilterTotal').textContent=String(open.length);if($('ctCheckinFilterVisible'))$('ctCheckinFilterVisible').textContent=String(filteredOpen.length);ctRenderActiveChips();
 rows.innerHTML=filteredOpen.map(r=>{const sel=String(selectedCheckinId)===String(r.transport_id);const canEdit=canModule('checkin','edit')&&(permissions.is_admin||permissions.can_manage_checkin);const cls=r.checkin_estado==='Pendiente'?'status-pendiente':'status-novedad';const beesStatus=getBeesStatus(r.transporte);const porteriaStatus=getPorteriaStatus(r.transporte);const beesClass=beesStatus==='REALIZADO'?'beesMatch':beesStatus==='N/A'?'beesMissing':'';
 return `<tr class="${sel?'checkinSelected':''}"><td><button type="button" class="${sel?'selectedTransportBtn':'secondary'}" onclick="selectCheckin(${r.transport_id})">${sel?'✓ Seleccionado':'Seleccionar'}</button></td><td>${esc(r.transporte)}</td><td>${esc(r.viaje)}</td><td><b>${esc(r.placa)}</b></td><td><input class="checkinPhysicalPlate" value="${esc(r.placa_fisica||'')}" readonly aria-label="Placa Física" /></td><td><span class="checkinLoadClass ${r.is_online||Number(r.transport_id)<0?'checkinLoadOnline':'checkinLoadPreventa'}">${r.is_online||Number(r.transport_id)<0?'En línea':'Preventa'}</span></td><td><select class="checkinStatus ${cls}" ${(!sel||!canEdit)?'disabled':''} onchange="saveCheckin(${r.transport_id},this.value,null)"><option value="Pendiente" ${r.checkin_estado==='Pendiente'?'selected':''}>Pendiente</option><option value="Realizado">Realizado</option><option value="Con novedad" ${r.checkin_estado==='Con novedad'?'selected':''}>Con novedad</option></select></td><td><input class="checkinNovelty" value="${esc(r.checkin_novedad||'')}" placeholder="Escribir novedad…" ${(!sel||!canEdit)?'disabled':''} onchange="saveCheckin(${r.transport_id},null,this.value)" /></td><td><select aria-label="Descargado para transporte ${esc(r.transporte)}" class="ctUnloadChoice ${ctUnloadedMap.has(checkinKey(r))?'yes': 'no'}" ${(!sel||!canEdit||!ctUnloadedReady)?'disabled':''} onchange="saveCheckinUnloaded(${r.transport_id},this.value)"><option value="no" ${!ctUnloadedMap.has(checkinKey(r))?'selected':''}>No</option><option value="si" ${ctUnloadedMap.has(checkinKey(r))?'selected':''}>Sí</option></select></td><td><span class="beesBadge ${beesClass}">${beesStatus}</span></td><td><span class="porteriaBadge ${porteriaStatus==='Con salida'?'porteriaYes':porteriaStatus==='Sin salida'?'porteriaNo':'porteriaUnknown'}">${porteriaStatus}</span></td></tr>`}).join('')||'<tr><td colspan="11">No se encontraron transportes con los filtros actuales.</td></tr>';
}
function selectCheckin(id){selectedCheckinId=String(selectedCheckinId)===String(id)?null:String(id);const r=checkinRecords.find(x=>String(x.transport_id)===String(id));toast(selectedCheckinId?`Seleccionado: ${r?.transporte||""} · Viaje ${r?.viaje||""}`:"Selección cancelada");renderCheckin()}
async function saveCheckin(id,status,novelty){if(!canModule("checkin","edit")){toast("Sin permiso de modificación en el módulo.");return}if(String(selectedCheckinId)!==String(id)){toast("Primero selecciona el transporte.");await refreshCheckin();return}if(!(permissions.is_admin||permissions.can_manage_checkin)){toast("No tienes permiso para modificar Checkin.");await refreshCheckin();return}const r=checkinRecords.find(x=>String(x.transport_id)===String(id));const isOnline=Number(id)<0;
const rpc=isOnline?"ct_online_trip_checkin_secure":"update_checkin_transport_secure";
const args=isOnline?{p_id:-1000000-Number(id),p_status:status===null?r?.checkin_estado:status,p_novedad:novelty===null?r?.checkin_novedad:novelty,p_pin:loginPin}:{p_transport_id:id,p_status:status===null?r?.checkin_estado:status,p_novedad:novelty===null?r?.checkin_novedad:novelty,p_pin:loginPin};
const{error}=await sb.rpc(rpc,args);if(error){toast(error.message);await refreshCheckin();return}toast("Check-in actualizado.");await refreshCheckin()}


let porteriaTransportes=null; // Map<transporte, estado> o null sin archivo
function normalizePorteriaHour(value){
 const raw=String(value??'').trim();
 if(!raw)return null;
 if(/^(?:0?0:0?0(?::0?0)?)(?:[.,]0+)?$/.test(raw)||/^(?:0+(?:[.,]0+)?)$/.test(raw))return false;
 // Excel puede representar las horas como fracciones de día.
 if(typeof value==='number')return value>0;
 if(/^\d+(?:[.,]\d+)?$/.test(raw)){const number=Number(raw.replace(',','.'));return Number.isFinite(number)?number>0:null;}
 const match=raw.match(/(?:^|\s)(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s|$)/);
 if(match){const h=Number(match[1]),m=Number(match[2]),sec=Number(match[3]||0);return h<24&&m<60&&sec<60?(h!==0||m!==0||sec!==0):null;}
 // Si Excel entrega fecha y hora juntas, aceptar una marca horaria inequívoca.
 return null;
}
function getPorteriaStatus(transporte){
 if(porteriaTransportes===null)return 'Sin datos';
 const value=porteriaTransportes.get(normalizeTransport(transporte));
 return value===true?'Con salida':value===false?'Sin salida':'Sin datos'; // Sin datos = transporte ausente o hora vacía/no interpretable.
}
async function loadPorteriaExcel(){if(!canModule("checkin","edit")){toast("Sin permiso de modificación en el módulo.");return}
 const file=$("porteriaExcelFile")?.files?.[0];
 if(!file){toast("Selecciona el archivo Excel Salidas Por Portería.");return}
 try{
   const wb=XLSX.read(await file.arrayBuffer(),{type:"array",raw:false});
   const sh=wb.Sheets[wb.SheetNames[0]];
   if(!sh)throw Error("No se encontró la primera hoja del Excel.");
   const rows=XLSX.utils.sheet_to_json(sh,{defval:"",raw:false});
   if(!rows.length)throw Error("El Excel no contiene filas de datos.");
   const normalizeHeader=t=>String(t||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().toLowerCase().replace(/\s+/g," ");
   const transportKey=Object.keys(rows[0]).find(k=>normalizeHeader(k)==="transporte");
   if(!transportKey)throw Error("No existe una columna llamada Transporte.");
   // Columna H = Hora Sal, con independencia de cómo se llame el encabezado.
   const arrayRows=XLSX.utils.sheet_to_json(sh,{header:1,defval:'',raw:false});
   const headerIndex=Object.keys(rows[0]).indexOf(transportKey);
   const columnNames=(arrayRows[0]||[]).map(normalizeHeader);
   const transportColumn=columnNames.findIndex(name=>name==='transporte');
   const ids=new Map();
   for(const excelRow of arrayRows.slice(1)){
     const id=normalizeTransport(excelRow[transportColumn>=0?transportColumn:headerIndex]);
     if(!id)continue;
     const hasDeparture=normalizePorteriaHour(excelRow[7]);
     // Si el transporte figura varias veces, cualquier hora de salida válida prevalece.
     const current=ids.get(id);
     if(hasDeparture===true||!ids.has(id))ids.set(id,hasDeparture);
     else if(current===null&&hasDeparture===false)ids.set(id,false);
   }
   if(!ids.size)throw Error('La columna Transporte no contiene identificadores válidos.');
   // Guardar el estado por transporte, no solo su presencia en el archivo.
   await CTShared.save('porteria',file.name,[...ids].map(([transporte,salida])=>({transporte,salida})),{source_rows:rows.length,columna_h:'Hora Sal'});
   porteriaTransportes=ids;
   const coincidencias=checkinRecords.filter(r=>ids.has(normalizeTransport(r.transporte))).length;
   const cargos=records.filter(r=>!r.is_online);
   const cargoCoinciden=cargos.filter(r=>ids.has(normalizeTransport(r.transporte))).length;
   const cargoNoEncontrados=cargos.length-cargoCoinciden;
   const salidas=[...ids.values()].filter(v=>v===true).length;
   const sinSalida=[...ids.values()].filter(v=>v===false).length;
   $('porteriaSummary').textContent=`Archivo: ${file.name} · ${rows.length.toLocaleString('es-CO')} registros · ${ids.size.toLocaleString('es-CO')} transportes únicos · ${salidas} con salida · ${sinSalida} sin salida · ${coincidencias} coincidencias en CHECKIN · ${cargoCoinciden} de ${cargos.length} transportes de Cargue y Despacho encontrados · ${cargoNoEncontrados} no encontrados (SIN DATOS). Cruce guardado en Supabase.`;
   renderCheckin();render();toast("Salidas por Portería cargadas correctamente.");
 }catch(err){console.error(err);$("porteriaSummary").textContent="Error: "+err.message;toast("No se pudo procesar Portería: "+err.message)}
}
async function clearPorteria(){if(!canModule('checkin','edit'))return toast('Sin permiso');try{await CTShared.clear('porteria')}catch(e){return toast(e.message)}porteriaTransportes=null;$("porteriaExcelFile").value="";$("porteriaSummary").textContent="Sin archivo de portería: el estado aparecerá como Sin datos.";renderCheckin();render();toast("Cruce de Portería limpiado.")}

let beesCsvRows=[];
function getBeesStatus(transport){if(!beesCsvRows.length)return "Sin datos";const first=beesCsvRows[0]||{};const routeKey=Object.keys(first).find(k=>String(k).trim().toLowerCase()==="route_external_id");if(!routeKey)return "Sin datos";const id=normalizeTransport(transport);return beesCsvRows.some(r=>normalizeTransport(r[routeKey])===id)?"REALIZADO":"N/A"}
function normalizeTransport(value){
  let s=String(value??"").trim().toUpperCase().replace(/\s+/g,"");
  s=s.replace(/^S(?=\d)/,"");
  return s.replace(/[^A-Z0-9]/g,"");
}
function csvCell(row,names){
  const keys=Object.keys(row||{});
  const key=keys.find(k=>names.includes(String(k).trim().toLowerCase()));
  return key?row[key]:"";
}
async function compareBeesCsv(){if(!canModule("checkin","edit")){toast("Sin permiso de modificación en el módulo.");return}
  const file=$("beesCsvFile")?.files?.[0];
  if(!file){toast("Selecciona primero el CSV descargado de BEES.");return}
  try{
    const buffer=await file.arrayBuffer();
    const workbook=XLSX.read(buffer,{type:"array",raw:false});
    const sheet=workbook.Sheets[workbook.SheetNames[0]];
    const raw=XLSX.utils.sheet_to_json(sheet,{defval:"",raw:false});
    if(!raw.length){toast("El archivo de BEES está vacío.");return}
    const first=raw[0], routeKey=Object.keys(first).find(k=>String(k).trim().toLowerCase()==="route_external_id");
    if(!routeKey){toast("No encuentro la columna route_external_id en el CSV.");return}
    const newBeesRows=raw.filter(r=>normalizeTransport(r[routeKey]));
    await CTShared.save('bees',file.name,newBeesRows,{source_rows:raw.length});
    beesCsvRows=newBeesRows;
    const byTransport=new Map();
    for(const r of beesCsvRows){
      const id=normalizeTransport(r[routeKey]);
      if(!byTransport.has(id))byTransport.set(id,{rows:[],plates:new Set(),drivers:new Set()});
      const item=byTransport.get(id);item.rows.push(r);
      const plate=csvCell(r,["vehicle_license_plate"]);if(plate)item.plates.add(String(plate).trim());
      const driver=csvCell(r,["driver_name"]);if(driver)item.drivers.add(String(driver).trim());
    }
    const appMap=new Map();
    for(const r of checkinRecords){const id=normalizeTransport(r.transporte);if(id&&!appMap.has(id))appMap.set(id,[]);if(id)appMap.get(id).push(r)}
    const results=[];
    for(const [id,appRows] of appMap){
      const b=byTransport.get(id);
      results.push({id,status:b?"Coincide":"Pendiente en BEES",cls:b?"beesMatch":"beesMissing",plates:b?[...b.plates].join(", "):"",drivers:b?[...b.drivers].join(", "):"",count:b?b.rows.length:0});
    }
    for(const [id,b] of byTransport){
      if(!appMap.has(id))results.push({id,status:"Solo en BEES",cls:"beesOnly",plates:[...b.plates].join(", "),drivers:[...b.drivers].join(", "),count:b.rows.length});
    }
    results.sort((a,b)=>a.id.localeCompare(b.id,undefined,{numeric:true}));
    $("beesReportRows").innerHTML=results.map(r=>`<tr class="${r.cls}"><td><b>${esc(r.id)}</b></td><td class="beesBadge">${esc(r.status)}</td><td>${esc(r.plates)}</td><td>${esc(r.drivers)}</td><td>${r.count}</td></tr>`).join("")||'<tr><td colspan="5">No hay diferencias ni coincidencias para mostrar.</td></tr>';
    const matched=results.filter(r=>r.status==="Coincide").length,missing=results.filter(r=>r.status==="Pendiente en BEES").length,only=results.filter(r=>r.status==="Solo en BEES").length;
    $("beesReportSummary").textContent=`Archivo: ${file.name} · ${byTransport.size} transportes únicos en BEES · ${appMap.size} transportes en Checkin · Coinciden: ${matched} · Pendientes en BEES: ${missing} · Solo en BEES: ${only}.`;
    $("beesReport").classList.remove("hidden");
    renderCheckin();
    toast("Cruce BEES completado. No se modificaron registros.");
  }catch(e){console.error(e);toast("No se pudo leer el CSV. Descárgalo nuevamente desde BEES.")}
}
async function clearBeesReport(){
  if(!canModule('checkin','edit'))return toast('Sin permiso');try{await CTShared.clear('bees')}catch(e){return toast(e.message)}
  beesCsvRows=[];$("beesCsvFile").value="";$("beesReportRows").innerHTML="";$("beesReport").classList.add("hidden");$("beesReportSummary").textContent="Todavía no se ha cargado un archivo de BEES.";renderCheckin();toast("Reporte limpiado.");
}

init();
// Restaurar la sesión al volver al inicio / recargar (Supabase valida otra vez permisos).
(()=>{const restore=()=>{const isEmbeddedModule=location.pathname.startsWith('/validaciones-operacion/');const isReturn=window.ctNavigationSession?.consumeReturn?.()===true;const p=(isEmbeddedModule||isReturn)?window.ctNavigationSession?.get():'';const input=document.getElementById('pin'),btn=document.getElementById('loginBtn');if(p&&input&&btn&&!input.value){input.value=p;btn.click();}};if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',restore,{once:true});else setTimeout(restore,0);})();

function deleteAllTransports(){if(!permissions.can_delete_all_transports&&!permissions.is_admin){toast("No tienes permiso para eliminar todos los transportes.");return}if(!records.length){toast("No hay transportes para eliminar.");return}$("deleteConfirmCount").textContent=String(records.length);$("deleteConfirmModal").classList.remove("hidden");$("confirmDeleteBtn").focus()}function closeDeleteModal(){$("deleteConfirmModal").classList.add("hidden")}async function confirmDeleteAll(){if(!permissions.can_delete_all_transports&&!permissions.is_admin){closeDeleteModal();toast("No tienes permiso para eliminar todos los transportes.");return}if(!records.length){closeDeleteModal();toast("No hay transportes para eliminar.");return}const count=records.length;$("confirmDeleteBtn").disabled=true;$("confirmDeleteBtn").textContent="Eliminando…";const{data,error}=await sb.rpc("delete_all_transports_secure",{p_pin:loginPin});$("confirmDeleteBtn").disabled=false;$("confirmDeleteBtn").textContent="Sí, eliminar todos";if(error){closeDeleteModal();toast("No se pudo eliminar: "+error.message);return}closeDeleteModal();toast(`Se eliminaron ${data?.deleted??count} transportes y se vació Tapa Códigos KA. El historial se conservó.`);await refresh()}

async function loadSharedCheckin(){
 if(!canModule('checkin','view')&&!canModule('cargo','view'))return;
 try{
  const [port,bees]=await Promise.all([CTShared.load('porteria'),canModule('checkin','view')?CTShared.load('bees'):Promise.resolve(null)]);
  porteriaTransportes=port?new Map((port.items||[]).map(item=>{
   if(typeof item==='string')return [normalizeTransport(item),null]; // Archivo anterior sin horas: no asumir salida.
   return [normalizeTransport(item.transporte),item.salida===true?true:item.salida===false?false:null];
  }).filter(([id])=>Boolean(id))):null;
  if(port){const cargoAll=records.filter(r=>!r.is_online);const matched=cargoAll.filter(r=>porteriaTransportes.has(normalizeTransport(r.transporte))).length;$('porteriaSummary').textContent=`Archivo compartido: ${port.filename} · ${port.items.length.toLocaleString('es-CO')} transportes · ${matched} de ${cargoAll.length} transportes de Cargue y Despacho encontrados · ${cargoAll.length-matched} no encontrados (SIN DATOS) · Actualizado: ${new Date(port.saved_at).toLocaleString('es-CO')}`;}
  else $('porteriaSummary').textContent='Sin archivo de portería guardado. El cruce permanecerá hasta pulsar Limpiar cruce.';
  beesCsvRows=bees?.items||[];
  if(bees){$('beesReportSummary').textContent=`BEES compartido: ${bees.filename} · ${beesCsvRows.length.toLocaleString('es-CO')} registros · Actualizado: ${new Date(bees.saved_at).toLocaleString('es-CO')}`;renderBeesSavedComparison();}
  renderCheckin();render();
 }catch(e){console.error(e);toast('No se pudieron recuperar los reportes compartidos: '+e.message)}
}
function renderBeesSavedComparison(){
 const key=Object.keys(beesCsvRows[0]||{}).find(k=>String(k).trim().toLowerCase()==='route_external_id');if(!key)return;
 const by=new Map();for(const row of beesCsvRows){const id=normalizeTransport(row[key]);if(!id)continue;let v=by.get(id);if(!v){v={plates:new Set(),drivers:new Set(),count:0};by.set(id,v)}v.count++;const plate=csvCell(row,['vehicle_license_plate']);const driver=csvCell(row,['driver_name']);if(plate)v.plates.add(plate);if(driver)v.drivers.add(driver)}
 const app=new Set(checkinRecords.map(r=>normalizeTransport(r.transporte)).filter(Boolean));const results=[];
 for(const id of app){const v=by.get(id);results.push({id,status:v?'Coincide':'Pendiente en BEES',cls:v?'beesMatch':'beesMissing',plates:v?[...v.plates].join(', '):'',drivers:v?[...v.drivers].join(', '):'',count:v?.count||0})}
 for(const [id,v] of by)if(!app.has(id))results.push({id,status:'Solo en BEES',cls:'beesOnly',plates:[...v.plates].join(', '),drivers:[...v.drivers].join(', '),count:v.count});
 results.sort((a,b)=>a.id.localeCompare(b.id,undefined,{numeric:true}));
 $('beesReportRows').innerHTML=results.map(r=>`<tr class="${r.cls}"><td><b>${esc(r.id)}</b></td><td>${esc(r.status)}</td><td>${esc(r.plates)}</td><td>${esc(r.drivers)}</td><td>${r.count}</td></tr>`).join('');
 $('beesReport').classList.remove('hidden');
}

/* v5.5: vehículos pendientes de salida en portería */
function getPendingPorteriaVehicles(){
  if(typeof porteriaTransportes==='undefined'||porteriaTransportes===null)return null;
  return (window.currentCargoFilteredRecords||[]).filter(r=>getPorteriaStatus(r.transporte)==='Sin salida');
}
function updatePorteriaPendingCount(){
  const counter=document.getElementById('porteriaPendingCount');
  const button=document.getElementById('openPorteriaPending');
  if(!counter||!button)return;
  const list=getPendingPorteriaVehicles();
  counter.textContent=list===null?'—':list.length.toLocaleString('es-CO');
  button.setAttribute('aria-label',list===null?'Consultar vehículos sin salida: no hay archivo de portería':`Ver ${list.length} vehículos sin salida`);
}
function openPorteriaPending(){
  if(!canModule('cargo','view'))return;
  const list=getPendingPorteriaVehicles();
  const summary=document.getElementById('porteriaPendingSummary');
  const rows=document.getElementById('porteriaPendingRows');
  if(list===null){summary.textContent='No hay archivo de Salidas por Portería cargado. Cárgalo desde CHECKIN para realizar el cruce.';rows.innerHTML='';}
  else{
    summary.textContent=`${list.length.toLocaleString('es-CO')} transporte(s) sin salida entre los registros filtrados.`;
    rows.innerHTML=list.length?list.map(r=>`<tr><td><strong>${esc(r.transporte)}</strong></td><td>${esc(r.viaje||'—')}</td><td>${esc(r.placa||'—')}</td></tr>`).join(''):'<tr><td colspan="3" class="porteriaNoPending">No hay vehículos sin salida con los filtros actuales.</td></tr>';
  }
  document.getElementById('porteriaPendingModal').classList.remove('hidden');
  document.getElementById('closePorteriaPending').focus();
}
function closePorteriaPending(){
  const modal=document.getElementById('porteriaPendingModal');
  if(!modal||modal.classList.contains('hidden'))return;
  modal.classList.add('hidden');
  document.getElementById('openPorteriaPending')?.focus();
}

/* v6.29: botón de refresco por pestaña y sincronización cruzada */
(()=>{'use strict';
 const excluded=new Set(['ctManualRefresh','ctT2SummaryRefresh']);
 function addButtons(){
  const selectors='button[role="tab"],button[data-handover-tab],button[data-rotation-tab],.categoryTab[data-category],.ctBillingSubTab';
  document.querySelectorAll(selectors).forEach(tab=>{
   if(tab.dataset.ctRefreshAttached||excluded.has(tab.id)||!tab.parentElement)return;
   tab.dataset.ctRefreshAttached='1';
   // Botón pequeño separado: conserva la función original de la pestaña.
   const btn=document.createElement('button');btn.type='button';btn.className='ctTabRefreshV629';btn.textContent='⟳';btn.title='Refrescar información de esta pestaña';btn.setAttribute('aria-label','Refrescar pestaña '+(tab.textContent||'').trim());
   btn.addEventListener('click',async ev=>{ev.preventDefault();ev.stopPropagation();btn.disabled=true;
    try{if(typeof ctManualRefreshAll==='function')await ctManualRefreshAll();else document.getElementById('ctManualRefresh')?.click()}finally{btn.disabled=false}
   });tab.insertAdjacentElement('afterend',btn);
  });
 }
 const run=()=>{addButtons();};if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',run);else run();
 document.addEventListener('click',ev=>{if(ev.target.closest('button[role="tab"],button[data-handover-tab],button[data-rotation-tab]'))setTimeout(run,0)});
 window.addEventListener('storage',ev=>{if(ev.key==='ct_refresh_signal_v629'&&document.visibilityState==='visible')window.dispatchEvent(new CustomEvent('ct-refresh-all',{detail:{source:'other-window'}}))});
})();
