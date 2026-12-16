(()=>{'use strict';const $=id=>document.getElementById(id);const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));let sb,pin='',rows=[],restrictions=[],keyStates={},write=false,canUpload=false,canDelete=false,canPurge=false,restrictionsOk=false;const normalize=s=>String(s??'').trim().toUpperCase();const clean=s=>normalize(s).replace(/[^A-Z0-9]/g,'');const alertStatus=(m,bad=false)=>{$('message').textContent=m;$('message').classList.toggle('error',bad)};
async function rpc(name,params={}){const {data,error}=await sb.rpc(name,{p_pin:pin,...params});if(error)throw Error(error.message);if(/^(ct_validation_invoices_import|ct_validation_invoice_status|ct_validation_invoices_clear|ct_validation_invoices_purge|ct_validation_keys_set|ct_validation_keys_history_clear|ct_validation_key_receivers_modify)$/.test(name))window.ctSyncNotify?.('validation');return data}
function groupRestricted(row){
 if(row.entregada||row.recibido!==true)return false;
 const plate=clean(row.placa),transport=clean(row.transporte);
 return restrictions.some(r=>{
  if(String(r.estado_liberacion||'ACTIVA').trim().toUpperCase()!=='ACTIVA')return false;
  // La restricción aplica a la placa aun si el transporte de Restricciones
  // es distinto al transporte del archivo de facturas para entrega.
  const restrictedPlate=clean(r.placa),restrictedTransport=clean(r.transporte);
  return (plate&&restrictedPlate===plate)||
         (transport&&restrictedTransport===transport);
 });
}
function keyBadge(row){const k=keyStates[clean(row.placa)];if(!k)return '<span class="ctInvoiceKeyBadge unset">SIN REGISTRO</span>';const cls=k.estado==='LLAVE RECIBIDA'?'received':k.estado==='LLAVE PRESTADA'?'loaned':'delivered';return '<span class="ctInvoiceKeyBadge '+cls+'" title="'+esc(k.estado+(k.prestada_a?' · '+k.prestada_a:''))+'">'+esc(k.estado.replace('LLAVE ','').replace('ENTREGADA','ENTREGADA').replace('RECIBIDA','RECIBIDA'))+(k.estado==='LLAVE PRESTADA'&&k.prestada_a?'<small style="display:block">'+esc(k.prestada_a)+'</small>':'')+'</span>';}
function pick(row,...keys){for(const key of keys){const value=row?.[key];if(value!==undefined&&value!==null&&String(value).trim()!=='')return String(value).trim()}return ''}
let gateCanUpload=false,gateCanDelete=false;
let gateData={},gateError=false,gateBusy=false,sapData={},sapError=false,sapTotal=0;
function gateNovelty(estado,porteria,error){
 if(error||typeof porteria!=='boolean')return '';
 if(estado==='SIN SALIDA'&&porteria)return 'REALIZAR SALIDA';
 if(estado==='CON SALIDA')return porteria?'OK':'REALIZAR SALIDA EN APP';
 return '';
}
function extraInfo(row){const placaFisica=physicalPlates[clean(row.transporte)]||'';const g=gateData[clean(row.transporte)];const estado=sapError?'ERROR CONSULTA SAP':sapData[clean(row.transporte)]||(sapTotal===0?'SIN ARCHIVO CARGADO':'SIN INFORMACIÓN');const novedad=gateNovelty(estado,g?.porteria,gateError||sapError);return `<td>${placaFisica?'<b>'+esc(placaFisica)+'</b>':'—'}</td><td class="${estado==='CON SALIDA'?'ctGateOk':estado==='SIN SALIDA'?'ctGateNo':''}">${esc(estado)}</td><td>${novedad?'<span class="'+(novedad==='OK'?'ctGateMatch':'ctGateRealizar')+'">'+esc(novedad)+'</span>':''}</td>`;}
let physicalPlates={};
async function gateLoad(){const ids=[...new Set(rows.map(r=>clean(r.transporte)).filter(x=>/^\d{10}$/.test(x)))];const [sap,gate,physical]=await Promise.allSettled([rpc('ct_validation_gate_sap_get',{p_transports:ids}),rpc('ct_validation_gate_get',{p_transports:ids}),rpc('ct_val_placas_r116',{p_transports:ids})]);physicalPlates=physical.status==='fulfilled'?(physical.value||{}):{};sapError=sap.status!=='fulfilled';gateError=gate.status!=='fulfilled';sapData=sapError?{}:(sap.value?.estados||{});sapTotal=sapError?0:Number(sap.value?.total||0);gateData=gateError?{}:(gate.value||{});const found=Object.keys(sapData).length;const msg=sapError?'ERROR CONSULTA SAP: '+sap.reason.message:sapTotal===0?'SIN ARCHIVO SAP GUARDADO. Carga Salidas.XLS.':'SAP guardado: '+sapTotal+' transportes · '+found+' coincidencias de '+ids.length+' · '+Object.values(sapData).filter(x=>x==='CON SALIDA').length+' CON SALIDA · '+Object.values(sapData).filter(x=>x==='SIN SALIDA').length+' SIN SALIDA · '+(ids.length-found)+' no encontrados';$('ctGateStatus').textContent=(physical.status==='rejected'?'Error placas físicas: '+physical.reason.message+' | ':'')+msg+(gateError?' | Error Control Portería: '+gate.reason.message:' | Control Portería: '+Object.values(gateData).filter(g=>g.porteria===true).length+' salidas');}
function parseGateRows(a){
 const keys=r=>r.map(c=>normalize(c).replace(/\s+/g,' '));
 const head=a.findIndex(r=>{const h=keys(r);return ['TRANSPORTE','PLACA','G','HORA SAL'].every(k=>h.includes(k));});
 if(head<0)throw Error('Encabezados requeridos: Transporte, G y Hora Sal (XLSX A/G/H o SAP clásico B/J/L).');
 const h=keys(a[head]),[ti,pi,gi,hi]=['TRANSPORTE','PLACA','G','HORA SAL'].map(k=>h.indexOf(k));
 const map=new Map();for(const r of a.slice(head+1)){
 const dt=String(r[ti]??'').trim();if(!/^\d{10}$/.test(dt))continue;
 let hora=r[hi];if(typeof hora==='number'&&Number.isFinite(hora)&&hora>=0&&hora<1){const sec=Math.min(86399,Math.round(hora*86400));hora=[Math.floor(sec/3600),Math.floor(sec/60)%60,sec%60].map(x=>String(x).padStart(2,'0')).join(':');}
 hora=String(hora??'').trim();if(!/^([01]?\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(hora))throw Error('Hora inválida para transporte '+dt);hora=hora.padStart(8,'0');
 const placa=String(r[pi]??'').trim().toUpperCase();const g=String(r[gi]??'').trim();if(g&&!/^\d+$/.test(g))throw Error('Indicador G inválido para transporte '+dt);
 if(map.has(dt)&&(map.get(dt).hora!==hora||map.get(dt).g!==g||map.get(dt).placa!==placa))throw Error('Transporte duplicado con datos distintos: '+dt);map.set(dt,{transporte:dt,hora,g,placa});}
 if(!map.size)throw Error('No hay transportes válidos');return [...map.values()];}
async function gateImport(file){if(!file||gateBusy)return;if(!gateCanUpload){gateFeedback("Sin permiso de carga SAP",true);return;}gateBusy=true;$("ctGateLabel").disabled=true;gateFeedback("Leyendo "+file.name+"…");try{const buf=await file.arrayBuffer(),b=new Uint8Array(buf);let a;if(b[0]===255&&b[1]===254||b[0]===254&&b[1]===255){a=new TextDecoder(b[0]===255?'utf-16le':'utf-16be').decode(buf).split(/\r?\n/).map(l=>l.split('\t'));}else{const wb=XLSX.read(buf,{type:'array'});a=XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{header:1,raw:true,defval:''});}const list=parseGateRows(a);if(!confirm('¿Actualizar el reporte SAP con '+list.length+' transportes? Se actualizarán los transportes coincidentes y se conservarán los anteriores.')){gateFeedback('Cargue cancelado.');return;}const result=await rpc('ct_validation_gate_import_r12624',{p_rows:list});const saved=result?.guardados;if(!Number(result?.sap_placas)||!Number(result?.sap_con_g))throw Error('No se confirmaron placas e indicadores G en Supabase');const verify=await rpc('ct_validation_gate_sap_get',{p_transports:list.map(r=>r.transporte)});const wrong=list.filter(r=>verify?.estados?.[r.transporte]!== (r.hora==='00:00:00'?'SIN SALIDA':'CON SALIDA'));if(Number(saved)!==list.length||wrong.length)throw Error('El reporte no coincide con lo guardado en Supabase. Revisa el SQL R3 y vuelve a cargar.');window.dispatchEvent(new CustomEvent('ct-sap-import-confirmed',{detail:{rows:list,fileName:file.name}}));await load();gateFeedback('Cargue verificado R12.6.24: '+saved+' transportes; '+result.sap_placas+' registros con placa; '+result.sap_con_g+' con G válido.');window.ctSyncNotify?.('validation');}catch(e){gateFeedback('Error de cargue: '+e.message,true);}finally{gateBusy=false;$('ctGateFile').value='';$('ctGateLabel').disabled=!gateCanUpload;}}
function gateFeedback(msg,bad=false){const e=$('ctGateFeedback');e.textContent=msg;e.classList.toggle('ctError',bad);}
async function gateRights(){gateCanUpload=false;gateCanDelete=false;try{const r=await rpc('ct_validation_gate_rights');gateCanUpload=r?.upload===true;gateCanDelete=r?.delete===true;$('ctGateRights').textContent=gateCanUpload?'Cargue autorizado':'Solo consulta del reporte SAP';}catch(e){$('ctGateRights').textContent='No se pudieron validar permisos SAP: '+e.message;}$('ctGateLabel').disabled=!gateCanUpload;$('ctGateFile').disabled=!gateCanUpload;$('ctGateDelete').hidden=!gateCanDelete;}
async function gateDelete(){if(!gateCanDelete||gateBusy||!confirm('¿Eliminar todo el reporte SAP guardado? No se eliminarán facturas ni movimientos de portería.'))return;gateBusy=true;try{const n=await rpc('ct_validation_gate_delete',{p_confirmation:'ELIMINAR REPORTE SAP'});window.dispatchEvent(new Event('ct-sap-delete-confirmed'));await load();gateFeedback('Reporte eliminado: '+n+' transportes.');}catch(e){gateFeedback(e.message,true);}finally{gateBusy=false;}}
function buttons(row){let state=row.recibido===true?'yes':row.recibido===false?'no':'';return `<td><button class="status ${state}" title="Alternar entre recibido y no recibido" data-id="${row.id}" data-field="recibido" ${!write?'disabled':''}>${row.recibido===true?'✓':row.recibido===false?'✕':'—'}</button></td><td><button class="status deliverAction" title="Marcar como entregada" data-id="${row.id}" data-field="entregada" ${(!write||row.recibido!==true||groupRestricted(row))?'disabled':''}>✓ Entregar</button></td><td>${keyBadge(row)}</td>`;}
function renderReceptionCounters(){
 // Contadores globales: no cambian al filtrar por placa o transporte.
 // La fuente es la misma lista que devuelve Supabase para las tres tablas.
 const total=rows.length;
 const received=rows.filter(r=>r.recibido===true).length;
 const missing=total-received;
 const metrics={ctKpiTotalInvoices:total,ctKpiReceivedInvoices:received,ctKpiMissingInvoices:missing};
 for(const [id,value] of Object.entries(metrics)){const node=$(id);if(node)node.textContent=String(value).replace(/\B(?=(\d{3})+(?!\d))/g,'.')}
}
function render(){renderReceptionCounters();const active=rows.filter(r=>!r.entregada),allWaiting=active.filter(r=>!groupRestricted(r)),allHeld=active.filter(groupRestricted),allDone=rows.filter(r=>r.entregada);$('readyCount').textContent=allWaiting.length;$('restrictedCount').textContent=allHeld.length;$('deliveredCount').textContent=allDone.length;
const transportFilter=clean($('ctInvoiceFilterTransport')?.value||''),plateFilter=clean($('ctInvoiceFilterPlate')?.value||'');
const matches=r=>(!transportFilter||clean(r.transporte).includes(transportFilter))&&(!plateFilter||clean(r.placa).includes(plateFilter));
const waiting=allWaiting.filter(matches),held=allHeld.filter(matches),done=allDone.filter(matches);
$('ctReadyFilteredCount').textContent=waiting.length+' / '+allWaiting.length;
$('ctRestrictedFilteredCount').textContent=held.length+' / '+allHeld.length;
$('ctDeliveredFilteredCount').textContent=done.length+' / '+allDone.length;
if($('ctDeliveredTopCount'))$('ctDeliveredTopCount').textContent=done.length+' / '+allDone.length;
$('ctInvoiceFilterSummary').textContent=(transportFilter||plateFilter)?'Mostrando '+(waiting.length+held.length+done.length)+' de '+rows.length+' facturas':'Todas las facturas · '+rows.length+' registros';
const tr=r=>`<td>${esc(r.transporte)}</td><td>${esc(r.viaje)}</td><td><b>${esc(r.placa)}</b></td>`;
$('readyRows').innerHTML=waiting.map(r=>`<tr>${tr(r)}${buttons(r)}${extraInfo(r)}</tr>`).join('')||'<tr><td colspan="9" class="empty">Sin facturas pendientes.</td></tr>';
$('restrictedRows').innerHTML=held.map(r=>`<tr>${tr(r)}<td>${keyBadge(r)}</td>${extraInfo(r)}</tr>`).join('')||'<tr><td colspan="7" class="empty">Sin facturas restringidas.</td></tr>';
$('deliveredRows').innerHTML=done.map(r=>`<tr>${tr(r)}<td><span class="ctInvoiceDeliveredBlue">✓ ENTREGADA</span><small style="display:block;margin-top:5px">${r.entregada_el?new Date(r.entregada_el).toLocaleString('es-CO'):'—'}</small></td><td>${keyBadge(r)}</td>${extraInfo(r)}</tr>`).join('')||'<tr><td colspan="8" class="empty">Sin facturas entregadas.</td></tr>';
window.dispatchEvent(new Event('ct-validation-rendered'));
}
async function load(){rows=await rpc('ct_validation_invoices_get');try{const states=await rpc('ct_validation_invoice_key_states_get');keyStates=states||{}}catch(e){keyStates={};console.warn('Estados de llaves no disponibles:',e.message)}let restrictionError='';try{restrictions=await rpc('ct_finance_restrictions_list')}catch(e){restrictions=[];restrictionError=e.message}restrictionsOk=!restrictionError;await gateLoad();render();if(restrictionError)alertStatus('No se pudieron consultar restricciones. No se puede determinar con seguridad cuáles facturas están restringidas: '+restrictionError,true);else alertStatus('Información actualizada. Cruce con Reporte Restricciones activo.');$('complete').disabled=!write||!restrictionsOk||!rows.some(r=>!r.entregada&&r.recibido!==true);}
async function connect(){pin=$('pin').value.trim();if(!/^\d{1,8}$/.test(pin))return alertStatus('Ingresa un PIN válido.',true);try{const cfg=window.CT_CONFIG||window.config||window.APP_CONFIG||{};let url=cfg.SUPABASE_URL,key=cfg.SUPABASE_ANON_KEY;if(!url||!key){for(const keyName of Object.keys(window)){if(keyName.toLowerCase().includes('config')){const obj=window[keyName];if(obj&&typeof obj==='object'&&obj.SUPABASE_URL){url=obj.SUPABASE_URL;key=obj.SUPABASE_ANON_KEY;break}}}}if(!url||!key)throw Error('No se encontró la configuración Supabase de la aplicación.');sb=window.supabase.createClient(url,key,{auth:{persistSession:false}});const access=await rpc('ct_validaciones_can_access');if(access!==true)throw Error('Este usuario no tiene autorización para Validaciones Operación.');write=(await rpc('ct_validation_invoice_auth',{p_write:true}))===true;
// Los permisos complementarios no deben impedir el ingreso al módulo.
// Ante errores, se dejan bloqueadas las acciones administrativas.
canUpload=false;canDelete=false;canPurge=false;
let rightsWarning='';
try{
 const rights=await rpc('ct_validation_invoice_rights_get');
 canUpload=rights?.upload===true;
 canDelete=rights?.delete===true;
}catch(err){
 rightsWarning='No se pudieron consultar permisos de carga/eliminación. Verifica ACTUALIZAR_PERMISOS_VALIDACIONES_v608.sql. '+err.message;
 // Fallar de forma segura: no habilitar cargas ni eliminación por omisión.
}
try{canPurge=(await rpc('ct_validation_invoice_can_purge'))===true;}
catch(err){rightsWarning+=(rightsWarning?' | ':'')+'No se pudo consultar permiso de borrado total: '+err.message;}
window.ctValidationKeysRpc=rpc;window.ctValidationKeysCanEdit=()=>write;document.getElementById('ctValidKeysPanel').hidden=false;window.dispatchEvent(new Event('ct-validation-keys-ready'));$('purgeAll').hidden=!canPurge;$('workspace').hidden=false;$('authState').textContent=write?'Administrador · Puede modificar':'Autorizado · Solo visualizar';$('pin').value='';['excel','fileLabel'].forEach(id=>{$(id).disabled=!canUpload;if(id==='fileLabel')$(id).style.display=canUpload?'':'none'});await gateRights();$('clear').disabled=!canDelete;$('clear').hidden=!canDelete;$('complete').disabled=!write;await load();if(rightsWarning)alertStatus('Ingreso permitido. '+rightsWarning,true);}catch(e){alertStatus('No se pudo iniciar sesión: '+e.message,true)}}
async function purgeAll(){
 if(!canPurge)return alertStatus('No tienes autorización para eliminar todos los datos.',true);
 const total=rows.length;
 if(!confirm(`ADVERTENCIA: se eliminarán definitivamente ${total} registros de Validaciones Operación, incluidos pendientes, restringidos y entregados. ¿Continuar?`))return;
 try{
  const deleted=await rpc('ct_validation_invoices_purge',{p_confirmation:'ELIMINAR TODO'});
  $('meta').textContent='Base reiniciada · Sin archivo activo';
  await load();
  alertStatus(`Se eliminaron ${deleted} registros. La base de Facturas para entrega quedó vacía.`);
 }catch(e){alertStatus('No se pudo eliminar: '+e.message,true)}
}
async function importFile(file){if(!file||!canUpload)return;try{const book=XLSX.read(await file.arrayBuffer(),{type:'array'}),ws=book.Sheets[book.SheetNames[0]];let a=XLSX.utils.sheet_to_json(ws,{header:1,raw:false,defval:''});let at=a.findIndex(r=>r.some(c=>normalize(c)==='TRANSPORTE')&&r.some(c=>normalize(c)==='VIAJE')&&r.some(c=>normalize(c)==='PLACA'));if(at<0)throw Error('El archivo debe tener las columnas Transporte, Viaje y Placa.');const header=a[at].map(normalize);const indices=['TRANSPORTE','VIAJE','PLACA'].map(x=>header.indexOf(x));const loaded=a.slice(at+1).map(r=>({transporte:String(r[indices[0]]||'').trim(),viaje:String(r[indices[1]]||'').trim(),placa:normalize(r[indices[2]])})).filter(r=>r.transporte&&r.placa);if(!loaded.length)throw Error('El Excel no contiene filas válidas.');if(!confirm(`¿Agregar ${loaded.length} registros del Excel? Se conservarán todas las facturas pendientes, restringidas y entregadas de días anteriores, sin duplicar registros abiertos.`))return;await rpc('ct_validation_invoices_import',{p_rows:loaded});await load();$('meta').textContent=`Último archivo: ${file.name} · ${loaded.length} registros importados`;}catch(e){alertStatus('Error de importación: '+e.message,true)}finally{$('excel').value=''}}
async function modify(id,field){if(!write)return;const item=rows.find(r=>r.id===id);if(!item)return;if(!restrictionsOk)return alertStatus('No se puede modificar: primero debe funcionar el cruce con restricciones.',true);const val=field==='recibido'?item.recibido!==true:true;if(field==='entregada'&&groupRestricted(item))return alertStatus('La factura está en restricción y no se puede entregar hasta que se libere.',true);if(field==='entregada'&&item.recibido!==true)return alertStatus('FACTURA NO RECIBIDA. Primero registra la recepción antes de entregar.',true);if(field==='entregada'&&!confirm(`¿Marcar como entregada la factura del transporte ${item.transporte}?`))return;try{await rpc('ct_validation_invoice_status',{p_id:id,p_field:field,p_value:val});await load()}catch(e){alertStatus(e.message,true)}}
async function complete(){if(!write||!restrictionsOk)return;const pending=rows.filter(r=>!r.entregada&&r.recibido!==true);if(!pending.length)return;if(!confirm(`¿Marcar las ${pending.length} facturas pendientes como recibidas?`))return;let errors=0;for(const r of pending){try{await rpc('ct_validation_invoice_status',{p_id:r.id,p_field:'recibido',p_value:true})}catch(e){errors++}}await load();if(errors)alertStatus(`${errors} facturas no se pudieron actualizar.`,true)}
// v6.34: Recepción por escaneo. Se conserva la misma autorización de edición del servidor.
// Nunca marca "entregada" ni modifica registros si el transporte no coincide.
window.ctInvoiceReceiveApi={
 snapshot:()=>({rows:rows.map(r=>({...r})),write}),
 receive:async(id)=>{
  if(!write)throw Error('Usuario sin permiso para registrar facturas recibidas.');
  const row=rows.find(r=>String(r.id)===String(id));
  if(!row)throw Error('La factura ya no está en el listado. Actualiza e intenta nuevamente.');
  if(row.entregada)throw Error('Esta factura ya figura como entregada; no se modificó.');
  if(row.recibido===true)throw Error('Esta factura ya estaba marcada como recibida.');
  await rpc('ct_validation_invoice_status',{p_id:row.id,p_field:'recibido',p_value:true});
  // Actualiza las tres tablas para reflejar el chulito verde al instante.
  await load();
  return {transporte:row.transporte,placa:row.placa,viaje:row.viaje};
 }
};
// v6.33: API privada para escaneo de facturas. No expone PIN ni cliente Supabase.
window.ctInvoiceScanApi={
 snapshot:()=>({rows:rows.map(r=>({...r})),write,restrictionsOk,restrictedIds:rows.filter(r=>groupRestricted(r)).map(r=>r.id)}),
 refresh:load,
 deliver:async(id)=>{
  if(!write||!restrictionsOk)throw Error('Sin permiso de edición o sin consulta de restricciones');
  const row=rows.find(r=>r.id===id);if(!row||row.entregada)throw Error('Factura no encontrada o ya entregada');
  if(row.recibido!==true)throw Error('FACTURA NO RECIBIDA. Primero debes registrar la recepción de esta factura.');
  await rpc('ct_validation_invoice_status',{p_id:id,p_field:'entregada',p_value:true});await load();
 }
};
function init(){$('ctGateLabel').onclick=()=>{if(gateCanUpload&&!gateBusy)$('ctGateFile').click()};$('ctGateDelete').onclick=gateDelete;$('ctGateFile').onchange=e=>gateImport(e.target.files?.[0]);if(new URLSearchParams(location.search).get('embedded')==='t2'&&window.parent!==window){window.addEventListener('message',ev=>{if(ev.origin!==location.origin||ev.source!==window.parent||ev.data?.type!=='CT_T2_PIN_REPLY')return;const field=$('pin');if(!field||!ev.data.pin)return;field.value=String(ev.data.pin);connect();},{once:true});window.parent.postMessage({type:'CT_T2_PIN_REQUEST'},location.origin);}document.querySelectorAll('[data-panel]').forEach(b=>b.onclick=()=>{const box=$(b.dataset.panel);box.classList.toggle('ctCollapsed');b.textContent=box.classList.contains('ctCollapsed')?'Mostrar ▼':'Ocultar ▲'});document.querySelectorAll('[data-show]').forEach(b=>b.onclick=()=>{const box=$(b.dataset.show);box.classList.remove('ctCollapsed');box.querySelector('.ctHidePanel').textContent='Ocultar ▲';});$('ctInvoiceFilterTransport').addEventListener('input',render);$('ctInvoiceFilterPlate').addEventListener('input',render);$('ctInvoiceClearFilters').onclick=()=>{$('ctInvoiceFilterTransport').value='';$('ctInvoiceFilterPlate').value='';render();};$('connect').onclick=connect;$('purgeAll').onclick=purgeAll;$('reload').onclick=()=>load().catch(e=>alertStatus(e.message,true));$('excel').onchange=e=>importFile(e.target.files?.[0]);$('clear').onclick=async()=>{if(!canDelete||!confirm('¿Quitar la referencia del archivo cargado? Las facturas pendientes, restringidas y entregadas permanecerán registradas.'))return;try{await rpc('ct_validation_invoices_clear');$('meta').textContent='Archivo diario retirado · El historial y los pendientes se conservan';await load()}catch(e){alertStatus(e.message,true)}};$('complete').onclick=complete;$('readyRows').onclick=e=>{const b=e.target.closest('button[data-id]');if(b)modify(Number(b.dataset.id),b.dataset.field)};
  // v6.29: actualización activa sin interrumpir formularios en edición.
  let autoBusy=false,autoLast=0;const safeReload=()=>{const el=document.activeElement;if(document.hidden||document.getElementById("ctTruckPanel1")?.classList.contains("ctTruckCollapsed")||!pin||!sb||autoBusy||Date.now()-autoLast<12000||['INPUT','TEXTAREA','SELECT'].includes(el?.tagName)||gateBusy)return;autoBusy=true;autoLast=Date.now();load().catch(e=>console.warn('Actualización automática:',e.message)).finally(()=>{autoBusy=false});};
  setInterval(safeReload,20000);window.addEventListener('focus',safeReload);
  window.addEventListener('storage',e=>{if(e.key==='ct_refresh_signal_v629')safeReload()});window.addEventListener('ct-external-change',safeReload);
  window.addEventListener('message',e=>{if(e.origin===location.origin&&e.data?.type==='CT_SYNC_REFRESH')safeReload()});
  document.getElementById('ctValidationRefreshV629')?.addEventListener('click',()=>load().catch(e=>alertStatus(e.message,true)));
  const cfg=window.APP_CONFIG||{};
  if(cfg.SUPABASE_URL&&cfg.SUPABASE_ANON_KEY&&window.supabase){
    const liveClient=window.supabase.createClient(cfg.SUPABASE_URL,cfg.SUPABASE_ANON_KEY,{auth:{persistSession:false}});
    liveClient.channel('ct-validation-live-v629').on('postgres_changes',{event:'*',schema:'public',table:'ct_validation_invoices'},safeReload).on('postgres_changes',{event:'*',schema:'public',table:'ct_keys_t2'},safeReload).subscribe();
  }
  }if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();})();
