(()=>{'use strict';const $=id=>document.getElementById(id), rpc=(action,data={})=>window.ctValidationKeysRpc('ct_r125_api',{p_action:action,p_data:data});const extra=(action,rows=[])=>window.ctValidationKeysRpc('ct_r1253_preventa_api',{p_action:action,p_rows:rows});const pendingRpc=()=>window.ctValidationKeysRpc('ct_r1262_pending',{});const tripNames=['Viajes 1','Viajes 1KA','Viajes 2','Viajes 2KA','Viajes 1HYM','Viajes 2HYM'];const tripIds=['r125V1','r125V1KA','r125V2','r125V2KA','r125V1HYM','r125V2HYM'];let pendingTrips=[],detailKind=null;let custodyRows=[],custodyOptionsKey='',custodyTableKey='',custodyUpdated='';let physical={},preventa=[],busySide=false;let rights={},busy=false,bdLoading=false,preventaLoading=false,boardRows=[],filters=['','','','','',''];const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n};const button=(text,fn)=>{const b=el('button',text);b.type='button';b.onclick=fn;return b};const msg=t=>{for(const id of ['r125BoardMsg','r125BdMsg'])$(id).textContent=t};const active=id=>!$('workspace').hidden&&!$(id).classList.contains('ctTruckCollapsed');function table(root,headers,rows){const t=el('table'),head=el('thead'),hr=el('tr'),body=el('tbody');headers.forEach(h=>hr.append(el('th',h)));head.append(hr);for(const r of rows){const tr=el('tr');if(r.transport)tr.dataset.transport=r.transport;if(r.physical)tr.dataset.physical=r.physical;if(r.used)tr.className='r125Used';if(r.onSelect){tr.classList.add('r1273Selectable');tr.classList.toggle('r1273Selected',!!r.selected);tr.onclick=e=>{if(!e.target.closest('button'))r.onSelect();};}for(const v of r.cells){const td=el('td');if(v instanceof Node)td.append(v);else td.textContent=v??'';tr.append(td)}body.append(tr)}t.append(head,body);$(root).replaceChildren(t)}async function run(fn){if(busy)return;busy=true;try{await fn()}catch(e){msg(e.message)}finally{busy=false}}async function permissions(){rights=await rpc('rights');for(const [id,ok] of [['r125Board',rights.board_view||rights.admin],['r125Bd',rights.bd_view||rights.admin]]){const p=$(id);p.hidden=!ok;const b=document.querySelector(`[aria-controls="${id}"]`);if(b)b.hidden=!ok||$('workspace').hidden;} $('r125Perm').hidden=!rights.admin;$('r1263ClearDt').hidden=!(rights.board_view&&rights.board_clear_dt);const canUpload=!!(rights.bd_view&&rights.bd_upload);$('r125BdUploadButton').hidden=false;$('r125BdUploadButton').disabled=!canUpload||bdLoading;$('r125Upload').disabled=!canUpload||bdLoading;$('r125BdPermission').textContent=canUpload?'Permiso de cargue habilitado':'Sin permiso de cargue: el administrador debe habilitar Ver BD y Cargar BD';$('r125ToggleImport').hidden=!(rights.board_edit||rights.preventa_delete);if(!(rights.board_edit||rights.preventa_delete))$('r125ImportPanel').hidden=true;$('r125ImportButton').hidden=!rights.board_edit;$('r125DeletePreventa').hidden=!rights.preventa_delete;$('r125Delete').hidden=!rights.bd_delete;}
// CAMBIOS DE PLACA Y VEHICULOS CON NOVEDAD: backend persistente, permisos de Brújula.
const plateApi=(action,data={})=>window.ctValidationKeysRpc('ct_r1270_plate_api',{p_action:action,p_data:data});
let plateEvents=[],vehicleIncidents=[],plateReady=false,plateTab='pending',plateLoading=false,plateAccessError='',boardSnapshotStale=false,selectedIncidentId=null;
const physicalOf=r=>r.placa_fisica||r.placa||'';
const simpleBase=v=>{let p=String(v??'').trim().toUpperCase().replace(/-\d+$/,'');if(/^CO[A-Z0-9]{6}$/.test(p))p=p.slice(2);return /^[A-Z0-9]{6}$/.test(p)?p:'';};
const dateCO=v=>v?new Date(v).toLocaleString('es-CO',{timeZone:'America/Bogota'}):'';
function plateEventFor(r){return plateEvents.find(e=>!e.sustituido_en&&e.transporte===r.transporte&&e.viaje===r.viaje&&e.placa===r.placa_documento&&simpleBase(e.placa_fisica)===simpleBase(physicalOf(r)));}
function pendingPlateEvents(){return plateEvents.filter(e=>e.reportable&&!e.sustituido_en&&!e.enviado_en);}
function sentPlateEvents(){return plateEvents.filter(e=>e.reportable&&e.enviado_en);}
function updatePlateCounts(){const b=$('r1270Changes'),n=$('r1270Incidents');if(b)b.textContent='CAMBIOS DE PLACA ('+pendingPlateEvents().length+')';if(n){n.querySelector('.r1270IncidentLabel').textContent='VEHÍCULOS CON NOVEDAD ('+vehicleIncidents.length+')';n.classList.toggle('r1270Pulse',vehicleIncidents.length>0);}}
function fieldWrap(name,input){const label=el('label',name);label.append(input);return label;}
function makePlateDialog(id,title){const d=el('dialog');d.id=id;d.className='r1270Dialog';const head=el('div');head.className='r1270Head';head.append(el('h2',title),button('Cerrar ✕',()=>d.close()));const body=el('div');body.id=id+'Body';const status=el('p');status.id=id+'Status';status.className='r1270Status';status.setAttribute('role','status');d.append(head,status,body);document.body.append(d);return d;}
function openPlateDialog(id){const d=$(id);if(!d.open)d.showModal();return d;}
function reasonView(r){const e=r.motivo&&r.origen?r:plateEventFor(r);const d=$('r1270ReasonBody');d.replaceChildren();const p=(label,value)=>{const line=el('p');const b=el('strong',label+': ');line.append(b,document.createTextNode(value||'—'));d.append(line);};if(!e){p('Motivo','No se ha registrado un motivo para esta diferencia.');}else{p('Transporte',e.transporte);p('Viaje',e.viaje);p('Placa documento',e.placa);p('Placa anterior',e.placa_anterior);p('Placa física nueva',e.placa_fisica);p('Motivo',e.motivo);p('Registrado por',e.nombre_registro);p('Fecha',dateCO(e.registrado_en));if(e.enviado_en)p('Enviado',dateCO(e.enviado_en)+' · '+(e.nombre_envio||''));}openPlateDialog('r1270Reason');}
function physicalCell(r,dt,trip){
 const wrap=el('div');wrap.className='r1270PhysicalCell';const event=plateEventFor(r),mismatch=!!simpleBase(r.placa_documento)&&simpleBase(r.placa_documento)!==simpleBase(physicalOf(r));
 if(event||mismatch){const chip=button(physicalOf(r)||'—',()=>reasonView(r));chip.className='r1270ChangedPlate';chip.title='Consultar motivo del cambio de placa';wrap.append(chip);}else wrap.append(el('span',physicalOf(r)||'—'));
 if(rights.board_edit&&!r.used&&r.transporte&&r.viaje&&simpleBase(r.placa_documento)){const change=button('Cambiar',()=>{if(dt.value!==r.transporte||trip.value!==r.viaje){msg('Guarda primero el transporte y viaje antes de cambiar la placa');return;}editPhysical(r);});change.className='r1270ChangeButton';change.disabled=!plateReady;change.title=plateReady?'Cambiar placa física':'Instala la actualización SQL de cambios de placa';wrap.append(change);}
 return wrap;
}
// A successful R12.7.2 response includes the same verified row used by list.
function applyConfirmedPlateChange(original,replacement,result){
 const row=result?.board_row,e=result?.change_event,newBase=simpleBase(replacement);
 if(!row||!e||row.transporte!==original.transporte||row.viaje!==original.viaje
    ||row.placa_documento!==original.placa_documento||simpleBase(physicalOf(row))!==newBase
    ||e.transporte!==row.transporte||e.viaje!==row.viaje||e.placa!==row.placa_documento
    ||simpleBase(e.placa_fisica)!==newBase||!e.id||e.sustituido_en)return false;
 const next=[];let inserted=false;
 for(const old of boardRows){
  if(old.transporte===row.transporte&&old.viaje===row.viaje){
   if(!inserted){next.push(row);inserted=true;}
  }else if(simpleBase(old.placa)===newBase){continue;}
  else next.push(old);
 }
 if(!inserted)next.push(row);
 boardRows=next;
 plateEvents=plateEvents.filter(x=>x.id!==e.id&&(x.transporte!==e.transporte||x.sustituido_en||x.enviado_en))
   .map(x=>x.transporte===e.transporte&&!x.sustituido_en?{...x,sustituido_en:e.registrado_en}:x);
 plateEvents.unshift(e);
 vehicleIncidents=vehicleIncidents.filter(n=>n.placa!==e.placa_anterior);
 vehicleIncidents.unshift({id:result.novedad_id,cambio_id:e.id,placa:e.placa_anterior,motivo:e.motivo,transporte:e.transporte,viaje:e.viaje,placa_reemplazo:e.placa_fisica,puede_revertir:false,bloqueo_reversion:'Actualiza para verificar si se puede revertir.'});
 updatePlateCounts();drawPlateChanges();drawVehicleIncidents();
 return revealChangedAssignment(original,replacement);
}
function editPhysical(r){
 const body=$('r1270EditBody'),status=$('r1270EditStatus'),d=$('r1270Edit');body.replaceChildren();status.textContent='';
 const info=el('p','Transporte '+r.transporte+' · Viaje '+r.viaje+' · Placa documento '+r.placa_documento+' · Física actual '+physicalOf(r));
 const form=el('form');form.className='r1270Form';const newPlate=el('input');newPlate.required=true;newPlate.maxLength=8;newPlate.placeholder='Ej. COABC123';newPlate.autocomplete='off';newPlate.setAttribute('aria-label','Nueva placa física');newPlate.oninput=()=>{newPlate.value=newPlate.value.toUpperCase().replace(/[^A-Z0-9]/g,'')};
 const reason=el('textarea');reason.required=true;reason.maxLength=1000;reason.rows=4;reason.placeholder='Escribe el motivo del cambio';reason.setAttribute('aria-label','Motivo obligatorio');
 const summary=el('p','La placa anterior se retira de la disponibilidad y quedará en Vehículos con novedad hasta una nueva salida de Control Portería. Solo volverá a Brújula al realizar un nuevo CHECKIN.');
 const submit=button('Confirmar cambio',null);submit.type='submit';submit.className='r1270Confirm';
 form.append(fieldWrap('Nueva placa física',newPlate),fieldWrap('Motivo obligatorio',reason),summary,submit);
 body.append(info,form);
 form.onsubmit=async e=>{e.preventDefault();if(plateLoading||busy){status.textContent='Hay una consulta en curso. Intenta nuevamente.';return;}const replacement=newPlate.value.trim().toUpperCase();if(!/^(CO)?[A-Z0-9]{6}$/.test(replacement)||simpleBase(replacement)===simpleBase(physicalOf(r))||!reason.value.trim()){status.textContent='Escribe una placa válida y diferente, y un motivo.';return;}if(!confirm('¿Cambiar '+physicalOf(r)+' por CO'+simpleBase(replacement)+' y retirar el vehículo anterior?'))return;
  plateLoading=true;submit.disabled=true;status.textContent='Guardando cambio…';let saved=false;
  try{const result=await plateApi('change',{transporte:r.transporte,viaje:r.viaje,placa_documento:r.placa_documento,placa_anterior:physicalOf(r),placa_nueva:replacement,motivo:reason.value.trim()});saved=true;
  const confirmed=applyConfirmedPlateChange(r,replacement,result);d.close();
  await board();const visible=revealChangedAssignment(r,replacement);
  if(visible&&plateReady)msg('Cambio guardado y fila comprobada en la consulta de Brújula.');
  else if(visible&&confirmed&&boardSnapshotStale)msg('Cambio confirmado por la base de datos. Se muestra la última fila confirmada; la consulta está temporalmente sin actualizar. Pulsa Actualizar.');
  else msg('El cambio se guardó, pero no se pudo comprobar la fila actual. No repitas el cambio; revisa la conexión y el transporte.');}
  catch(err){if(saved){msg('Cambio guardado. No se pudo refrescar la vista: '+err.message);}else status.textContent=err.message||String(err);}
  finally{plateLoading=false;submit.disabled=false;}
 };
 openPlateDialog('r1270Edit');newPlate.focus();
}
function currentPlateList(){return plateTab==='pending'?pendingPlateEvents():sentPlateEvents();}
function drawPlateChanges(){
 const body=$('r1270ChangesDialogBody'),status=$('r1270ChangesDialogStatus'),d=$('r1270ChangesDialog');if(!d?.open)return;
 if(!plateReady){status.textContent=plateAccessError||'No se ha podido consultar Cambios de placa.';body.replaceChildren();return;}
 status.textContent='';
 const rows=currentPlateList(),tabs=el('div');tabs.className='r1270Tabs';
 for(const [key,label,count] of [['pending','PENDIENTES',pendingPlateEvents().length],['sent','ENVIADOS',sentPlateEvents().length]]){const b=button(label+' ('+count+')',()=>{plateTab=key;drawPlateChanges()});b.className='r1270RedTab'+(plateTab===key?' r1270Selected':'');b.setAttribute('aria-pressed',String(plateTab===key));tabs.append(b);}
 const actions=el('div');actions.className='r1270Toolbar';const all=button('COPIAR '+(plateTab==='pending'?'PENDIENTES':'ENVIADOS')+' · IMAGEN',()=>copyPlateImage(rows,status));all.disabled=!rows.length;actions.append(all);
 const tableRoot=el('div');tableRoot.id='r1270ChangeTable';tableRoot.className='table-scroll';body.replaceChildren(tabs,actions,tableRoot);
 table('r1270ChangeTable',['TRANSPORTE','VIAJE','PLACA','PLACA FÍSICA','ACCIÓN'],rows.map(r=>{
  const plate=button(r.placa_fisica,()=>reasonView(r));plate.className='r1270ChangedPlate';const a=el('div');a.className='r1270RowActions';a.append(button('COPIAR',()=>copyPlateImage([r],status)));
  if(plateTab==='pending'&&rights.board_edit){const sent=button('ENVIADO',async()=>{if(plateLoading||busy){status.textContent='Hay una consulta en curso. Intenta nuevamente.';return;}if(!confirm('¿Marcar el transporte '+r.transporte+' como enviado?'))return;plateLoading=true;sent.disabled=true;status.textContent='Guardando envío…';try{await plateApi('sent',{id:r.id});await board();}catch(e){status.textContent=e.message;sent.disabled=false;}finally{plateLoading=false;}});sent.className='r1270Confirm';a.append(sent);}
  else if(plateTab==='sent')a.append(el('small',dateCO(r.enviado_en)+' · '+(r.nombre_envio||'')));
  return {cells:[r.transporte,r.viaje,r.placa,plate,a]};
 }));
 if(!rows.length)status.textContent=plateTab==='pending'?'No hay cambios pendientes de envío.':'No hay cambios marcados como enviados.';
}
function drawVehicleIncidents(){
 const body=$('r1270IncidentDialogBody'),status=$('r1270IncidentDialogStatus'),d=$('r1270IncidentDialog');if(!d?.open)return;
 if(!plateReady){status.textContent=plateAccessError||'No se pudo consultar las novedades.';body.replaceChildren();return;}
 const chosen=vehicleIncidents.find(r=>r.id&&r.id===selectedIncidentId);
 if(!chosen)selectedIncidentId=null;
 const root=el('div');root.id='r1270IncidentTable';root.className='table-scroll';
 if(rights.board_edit){
  const toolbar=el('div');toolbar.className='r1270Toolbar';
  const revert=button('REVERTIR',()=>revertSelectedIncident());revert.className='r1273Revert';revert.disabled=!chosen||chosen.puede_revertir!==true||plateLoading;
  toolbar.append(revert);
  const note=el('small',chosen?(chosen.puede_revertir===true?'Seleccionado: '+chosen.placa:(chosen.bloqueo_reversion||'No se puede revertir este cambio.')):'Selecciona la fila o la placa que deseas revertir.');
  toolbar.append(note);body.replaceChildren(toolbar,root);
 }else body.replaceChildren(root);
 table('r1270IncidentTable',['PLACA','NOVEDAD'],vehicleIncidents.map(r=>{
  if(!rights.board_edit||!r.id)return {cells:[r.placa,r.motivo]};
  const select=()=>{if(plateLoading)return;selectedIncidentId=r.id;drawVehicleIncidents();};
  const plate=button(r.placa,select);plate.className='r1273PlateSelect';plate.disabled=plateLoading;plate.setAttribute('aria-pressed',String(r.id===selectedIncidentId));plate.title='Seleccionar '+r.placa;
  return {cells:[plate,r.motivo],onSelect:select,selected:r.id===selectedIncidentId};
 }));
 status.textContent=vehicleIncidents.length?vehicleIncidents.length+' vehículos pendientes de una nueva salida en Control Portería.':'No hay vehículos con novedad pendientes.';
}
async function revertSelectedIncident(){
 const status=$('r1270IncidentDialogStatus'),r=vehicleIncidents.find(n=>n.id===selectedIncidentId);
 if(!rights.board_edit||!plateReady||!r||r.puede_revertir!==true||plateLoading||busy)return;
 if(!confirm('¿Revertir el cambio de placa?\n\nTransporte: '+r.transporte+'\nViaje: '+r.viaje+'\nPlaca actual: '+r.placa_reemplazo+'\nRestaurar: '+r.placa+'\n\nSe conservará el historial de la corrección.'))return;
 plateLoading=true;drawVehicleIncidents();status.textContent='Verificando y restaurando la asignación…';
 let confirmed=false,message='';
 try{
  const result=await plateApi('revert',{incidente_id:r.id});
  if($('workspace').hidden||!rights.board_view)return;
  if(result?.revertido!==true||result.incidente_id!==r.id||result.cambio_id!==r.cambio_id||!Array.isArray(result.board)||!result.board_row||result.board_row.transporte!==r.transporte||result.board_row.viaje!==r.viaje||simpleBase(physicalOf(result.board_row))!==simpleBase(r.placa))throw Error('No se recibió una confirmación válida. Actualiza antes de volver a intentar.');
  confirmed=true;
  boardRows=result.board;vehicleIncidents=vehicleIncidents.filter(n=>n.id!==r.id);
  plateEvents=plateEvents.filter(e=>e.id!==r.cambio_id&&e.id!==result.cambio_restaurado?.id);
  if(result.cambio_restaurado)plateEvents.unshift(result.cambio_restaurado);
  selectedIncidentId=null;
  renderBoard();updatePlateCounts();drawPlateChanges();drawVehicleIncidents();
  try{await board();}catch(e){plateReady=false;boardSnapshotStale=true;plateAccessError='No se pudo refrescar la consulta: '+(e.message||String(e));renderBoard();}
  message='Cambio revertido. '+r.placa+' restaurada en el transporte '+r.transporte+'.'+(!plateReady?' La consulta no se pudo refrescar; pulsa Actualizar.':'');
 }catch(e){
  message=(confirmed?'Reversión confirmada. No se pudo refrescar la pantalla: ':'No se pudo confirmar la reversión: ')+(e.message||String(e));
  if(!confirmed){
   // Ante un error, volver a consultar: otro usuario pudo enviar o cerrar la novedad.
   try{await board();}catch(_){}
  }
 }finally{
  plateLoading=false;
  if(!$('workspace').hidden&&rights.board_view){drawVehicleIncidents();status.textContent=message||status.textContent;if(confirmed)msg(message);}
 }
}
async function showPlateList(kind){
 if(!rights.board_view)return;
 if(kind==='changes'){plateTab='pending';openPlateDialog('r1270ChangesDialog');drawPlateChanges();}else{openPlateDialog('r1270IncidentDialog');drawVehicleIncidents();}
 if(!busy&&!plateLoading)await run(board);
}
// PNG generado localmente; copiar solo estas cuatro columnas, sin motivo/acciones.
function buildPlateCanvas(rows){
 if(!rows.length)throw Error('No hay datos para copiar.');
 const cols=[230,190,220,220],width=cols.reduce((a,v)=>a+v,0),rowH=43,headH=49,pad=14;
 // Divide una lista larga en varios bloques de columnas, contenidos en UNA sola imagen.
 const chunk=300,blocks=Math.ceil(rows.length/chunk),height=headH+Math.min(rows.length,chunk)*rowH;
 const c=document.createElement('canvas');c.width=width*blocks+pad*(blocks-1);c.height=height;
 if(c.width>16000||c.height>16000||c.width*c.height>80000000)throw Error('El listado es demasiado grande para una sola imagen. Copia los transportes por fila.');
 const ctx=c.getContext('2d');if(!ctx)throw Error('No se pudo crear la imagen');
 ctx.fillStyle='#ffffff';ctx.fillRect(0,0,c.width,c.height);ctx.textAlign='center';ctx.textBaseline='middle';
 const names=['TRANSPORTE','VIAJE','PLACA','PLACA FÍSICA'];
 for(let b=0;b<blocks;b++){let start=b*(width+pad);ctx.fillStyle='#196989';ctx.fillRect(start,0,width,headH);ctx.font='bold 18px Arial';ctx.fillStyle='#ffffff';let left=start;cols.forEach((w,i)=>{ctx.fillText(names[i],left+w/2,headH/2);left+=w;});
  rows.slice(b*chunk,(b+1)*chunk).forEach((r,i)=>{const y=headH+i*rowH;ctx.fillStyle=i%2===0?'#E5EFF5':'#F7FAFC';ctx.fillRect(start,y,width,rowH);ctx.strokeStyle='#C8D5DF';ctx.beginPath();ctx.moveTo(start,y+rowH-.5);ctx.lineTo(start+width,y+rowH-.5);ctx.stroke();
   left=start;[r.transporte,r.viaje,r.placa,r.placa_fisica].forEach((v,j)=>{ctx.fillStyle=j===3?'#07573D':'#173C57';ctx.font=j===3?'bold 18px Arial':'18px Arial';ctx.fillText(String(v??''),left+cols[j]/2,y+rowH/2,cols[j]-12);left+=cols[j];});
  });
 }
 return c;
}
async function copyPlateImage(rows,status){
 try{const canvas=buildPlateCanvas(rows),png=new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('No se pudo generar el PNG')),'image/png'));
  if(navigator.clipboard?.write&&typeof ClipboardItem!=='undefined'){try{await navigator.clipboard.write([new ClipboardItem({'image/png':png})]);status.textContent='Imagen copiada. Pégala directamente en el correo con Ctrl + V.';return;}catch(e){/* Descarga fiable si el navegador bloquea el portapapeles. */}}
  const blob=await png,url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download='CAMBIOS_DE_PLACA_'+new Date().toISOString().slice(0,10)+'.png';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),3000);status.textContent='El navegador no permitió copiar la imagen. Se descargó un PNG para adjuntarlo al correo.';
 }catch(e){status.textContent=e.message||String(e);}
}
function initPlateModule(){
 const css=el('style');css.textContent=`
.r1270PhysicalCell,.r1270RowActions,.r1270Toolbar{display:flex;gap:7px;align-items:center;justify-content:center;flex-wrap:wrap}.r1270ChangedPlate{background:#07573d!important;color:#fff!important;font-weight:800!important;border:1px solid #459b76!important;border-radius:7px;padding:7px 10px;text-decoration:underline;text-underline-offset:3px}.r1270ChangeButton{font-size:12px;padding:5px 8px}.r1270Dialog{background:#132839;color:#ecf5fc;border:1px solid #4cc4b0;border-radius:14px;width:min(1080px,94vw);max-width:94vw;max-height:90vh;padding:20px;box-sizing:border-box;overflow:auto}.r1270Dialog::backdrop{background:#0009}.r1270Dialog h2{color:#fcd039;margin:0;font-size:23px}.r1270Head{display:flex;align-items:center;justify-content:space-between;gap:15px;margin-bottom:12px}.r1270Dialog button{background:#196989;color:white;border:1px solid #4a8399;border-radius:8px;padding:9px 13px;font-weight:700;cursor:pointer}.r1270Dialog button:disabled{opacity:.5;cursor:not-allowed}.r1270Dialog table{border-collapse:collapse;width:100%;min-width:680px}.r1270Dialog td,.r1270Dialog th{padding:11px 8px;border-bottom:1px solid #365262;text-align:center}.r1270Dialog th{background:#196989;color:white}.r1270Dialog .table-scroll{overflow:auto}.r1270Status{min-height:1.4em;color:#d6e9f6}.r1270Tabs{display:flex;gap:10px;flex-wrap:wrap;margin:10px 0}.r1270Dialog .r1270RedTab{background:#b90018!important;border:2px solid #ec4154!important;font-weight:900;padding:12px 20px}.r1270Dialog .r1270Selected{background:#e00021!important;box-shadow:0 0 0 2px #ff9ca7 inset}.r1270Toolbar{justify-content:flex-start;margin-bottom:14px}.r1270Dialog .r1270Confirm{background:#126a49;border-color:#3d9b73}.r1270Form{display:grid;gap:15px}.r1270Form label{display:grid;gap:6px;font-weight:700}.r1270Form input,.r1270Form textarea{padding:12px;border:1px solid #4e7188;border-radius:8px;background:#102331;color:white;font:inherit;width:100%;box-sizing:border-box}.r1270Form textarea{resize:vertical}#r1270Edit,#r1270Reason{width:min(590px,94vw)}#r1270IncidentDialog{width:min(780px,94vw)}#r1270IncidentDialog table{min-width:0}#r1270IncidentTable th:first-child{width:32%}#r1270IncidentTable td:last-child{text-align:left;white-space:normal;overflow-wrap:anywhere}#r1270ReasonBody p{overflow-wrap:anywhere}#r1270Incidents{background:#b8001d!important;color:#fff!important;border:2px solid #ff6378!important;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;min-height:80px;font-weight:900}.r1270TruckIcon{position:relative;font-size:29px;line-height:1.15}.r1270TruckX{position:absolute;top:0;left:50%;transform:translateX(-50%);font-size:31px;font-weight:1000;color:#ff253e;text-shadow:1px 1px 2px #fff,-1px -1px 2px #fff}.r1273Selectable{cursor:pointer}.r1273Selected{background:#0b5748!important;outline:2px solid #4cc4b0;outline-offset:-2px}.r1270Dialog .r1273PlateSelect{background:transparent;border-color:transparent;text-decoration:underline;text-underline-offset:3px}.r1270Dialog .r1273PlateSelect[aria-pressed=true]{background:#07573d;border-color:#4cc4b0}.r1270Dialog .r1273Revert{background:#b90018;border-color:#ff6378}.r1270Pulse{animation:r1270Glow 1.2s ease-in-out infinite alternate}@keyframes r1270Glow{from{filter:brightness(.76);box-shadow:0 0 0 0 #ff335500}to{filter:brightness(1.22);box-shadow:0 0 14px 3px #ff335566}}@media(prefers-reduced-motion:reduce){.r1270Pulse{animation:none!important}}`;
 document.head.append(css);
 makePlateDialog('r1270ChangesDialog','CAMBIOS DE PLACA');makePlateDialog('r1270IncidentDialog','VEHÍCULOS CON NOVEDAD');makePlateDialog('r1270Edit','CAMBIAR PLACA FÍSICA');makePlateDialog('r1270Reason','MOTIVO DEL CAMBIO');
 const b=button('CAMBIOS DE PLACA (0)',()=>showPlateList('changes'));b.id='r1270Changes';$('r125Print').before(b);
 const n=button('',()=>showPlateList('incidents'));n.id='r1270Incidents';const icon=el('span','🚚');icon.className='r1270TruckIcon';icon.setAttribute('aria-hidden','true');const x=el('span','✕');x.className='r1270TruckX';icon.append(x);const label=el('span','VEHÍCULOS CON NOVEDAD (0)');label.className='r1270IncidentLabel';n.append(icon,label);$('r125Print').before(n);
}
function resetPlateModule(){selectedIncidentId=null;plateEvents=[];vehicleIncidents=[];plateReady=false;plateAccessError='';boardSnapshotStale=false;for(const id of ['r1270ChangesDialog','r1270IncidentDialog','r1270Edit','r1270Reason']){const d=$(id);if(d?.open)d.close();$(id+'Body')?.replaceChildren();if($(id+'Status'))$(id+'Status').textContent='';}updatePlateCounts();}

async function board(){if(!rights.board_view)return;const hadConfirmed=plateReady||boardSnapshotStale;
 try{const data=await plateApi('list');if($('workspace').hidden||!rights.board_view)return;if(!Array.isArray(data?.board)||!Array.isArray(data?.changes)||!Array.isArray(data?.incidents))throw Error('Respuesta inválida de Cambios de placa');boardRows=data.board;plateEvents=data.changes;vehicleIncidents=data.incidents;plateReady=true;plateAccessError='';boardSnapshotStale=false;}
 catch(e){plateReady=false;plateAccessError='No se pudieron consultar los cambios de placa: '+(e.message||String(e));
 // Nunca sustituir una fila confirmada por una consulta antigua que puede
 // omitir los cambios manuales. Indicar explícitamente la vista sin refrescar.
 if(hadConfirmed||boardRows.length&&plateEvents.some(x=>x.origen==='MANUAL'&&!x.sustituido_en)){
  boardSnapshotStale=true;plateAccessError+=' · Mostrando última vista confirmada; edición deshabilitada.';
 }else{
  const fallback=await rpc('board');if($('workspace').hidden||!rights.board_view)return;boardRows=fallback;boardSnapshotStale=false;
 }}
 try{physical=await extra('physical')}catch(e){physical={};msg('No se pudo consultar placa física: '+e.message)}
 renderBoard();updatePlateCounts();drawPlateChanges();drawVehicleIncidents();await refreshPending();
 if(!plateReady)msg(plateAccessError)
 }function boardFilterValues(r){return [r.transporte,r.viaje,r.placa_documento,physicalOf(r),r.used?'OK UTILIZADA':'DISPONIBLE PENDIENTE',r.uc];}
function boardMatches(r){return boardFilterValues(r).every((v,i)=>String(v??'').toUpperCase().includes(filters[i].toUpperCase()));}
function revealChangedAssignment(original,replacement){
 const row=boardRows.find(r=>r.transporte===original.transporte&&r.viaje===original.viaje&&r.placa_documento===original.placa_documento&&simpleBase(physicalOf(r))===simpleBase(replacement));
 if(!row||!plateEventFor(row))return false;
 // Si el usuario filtró por la placa anterior o una UC distinta, quitar solo el
 // filtro incompatible; los filtros de DT/viaje/documento permanecen.
 const vals=boardFilterValues(row);filters=filters.map((v,i)=>String(vals[i]??'').toUpperCase().includes(v.toUpperCase())?v:'');
 renderBoard();
 const tr=Array.from($('r125BoardTable').querySelectorAll('tbody tr')).find(t=>t.dataset.transport===row.transporte&&simpleBase(t.dataset.physical)===simpleBase(replacement));
 tr?.scrollIntoView?.({block:'nearest',inline:'nearest'});
 return !!tr;
}
function renderBoard(){const rows=boardRows.filter(boardMatches);table('r125BoardTable',['TRANSPORTE','VIAJE','PLACA','PLACA FÍSICA','ESTADO','UC'],rows.map(r=>{const dt=el('input'),trip=el('input');dt.value=r.transporte;dt.maxLength=10;dt.inputMode='numeric';trip.value=r.viaje;trip.maxLength=50;dt.disabled=trip.disabled=r.used||!rights.board_edit||boardSnapshotStale;const save=button('Guardar',()=>run(async()=>{await rpc('assign',{placa:r.placa,transporte:dt.value,viaje:trip.value});await board();msg('Asignación guardada')}));save.disabled=r.used||!rights.board_edit||boardSnapshotStale;const ok=button(r.used?'✓ OK':'OK',()=>run(async()=>{if(dt.value!==r.transporte||trip.value!==r.viaje)throw Error('Guarda la asignación antes de confirmar OK');if(!confirm('¿Confirmar utilización de '+r.placa+'?'))return;await rpc('ok',{placa:r.placa});await board()}));ok.disabled=r.used||!rights.board_ok||boardSnapshotStale;const actions=el('div');actions.append(ok);if(rights.board_edit&&!r.used)actions.append(save);return {used:r.used,transport:r.transporte,physical:physicalOf(r),cells:[dt,trip,r.placa_documento||'—',physicalCell(r,dt,trip),actions,r.uc]}}));$('r125BoardMsg').textContent=`${rows.length} de ${boardRows.length} placas`; $('r125Metrics').textContent=`${boardRows.length} placas  ·  ${boardRows.filter(r=>!r.used).length} disponibles  ·  ${boardRows.filter(r=>r.used).length} utilizadas`;const hr=$('r125BoardTable').querySelector('thead tr');Array.from(hr.children).forEach((th,i)=>{const f=el('input');f.type='search';f.placeholder='Filtrar';f.value=filters[i];f.setAttribute('aria-label','Filtrar '+th.textContent);f.oninput=()=>{const pos=f.selectionStart;filters[i]=f.value;renderBoard();const next=$('r125BoardTable').querySelectorAll('thead input')[i];next.focus();try{next.setSelectionRange(pos,pos)}catch{}};th.append(f)})}
async function bd(){if(!rights.bd_view)return;const rows=await rpc('bd');table('r125BdTable',['PLACA','UC'],rows.map(r=>({cells:[r.placa,r.uc]})));$('r125BdMsg').textContent=rows.length+' placas en BD';}
async function users(){const keys=['board_view','board_edit','board_ok','bd_view','bd_upload','bd_delete','sap_delete','preventa_delete','board_clear_dt'];const rows=await rpc('users');table('r125Users',['Usuario','Ver brújula','Modificar','OK','Ver BD','Cargar BD','Eliminar BD','Eliminar SAP','Eliminar preventa','Eliminar DT brújula','Acción'],rows.map(r=>{const controls=keys.map(k=>{const c=el('input');c.type='checkbox';c.checked=!!r.perms[k];return c});return {cells:[r.name,...controls,button('Guardar',()=>run(async()=>{await rpc('permissions',{id:r.id,perms:Object.fromEntries(keys.map((k,i)=>[k,controls[i].checked]))});msg('Permisos guardados')}))]}}))}
const norm=v=>String(v??'').trim().toUpperCase().replace(/[^A-Z0-9]/g,'').replace(/^CO(?=[A-Z0-9]{6}$)/,'');
function parseSheet(wb,name,keys){const actual=wb.SheetNames.find(n=>n.trim().toUpperCase()===name.toUpperCase());if(!actual)throw Error('No existe la hoja '+name);const sheet=wb.Sheets[actual];if(!sheet||!sheet['!ref'])return [];const a=XLSX.utils.sheet_to_json(sheet,{header:1,defval:'',raw:false});if(!a.some(r=>r.some(v=>String(v).trim())))return [];const ix=a.findIndex(r=>keys.every(k=>r.some(v=>String(v).trim().toUpperCase()===k)));if(ix<0)throw Error('Encabezados requeridos en '+name+': '+keys.join(', '));const h=a[ix].map(v=>String(v).trim().toUpperCase());return a.slice(ix+1).filter(r=>r.some(v=>String(v).trim())).map(r=>Object.fromEntries(keys.map(k=>[k.toLowerCase(),String(r[h.indexOf(k)]??'').trim()])))}
const basePlate=v=>norm(String(v??'').replace(/-\d+$/,''));const hymSheet=s=>/HYM$/i.test(s);const documentSuffixSheet=s=>hymSheet(s)||s==='Viajes 2'||s==='Viajes 2KA';const importedPlate=(v,s)=>{const text=String(v??'').trim().toUpperCase();const keep=documentSuffixSheet(s);const suffix=keep?(text.match(/-\d+$/)||[''])[0]:'';return 'CO'+(keep?basePlate(text):norm(text))+suffix};
function unique(rows,fields){const m=new Map();for(const r of rows){r.placa=norm(r.placa);if(!/^[A-Z0-9]{6}$/.test(r.placa))throw Error('Placa inválida: '+r.placa);if(fields.some(k=>!r[k]))throw Error('Datos incompletos para '+r.placa);if(m.has(r.placa)&&fields.some(k=>m.get(r.placa)[k]!==r[k]))throw Error('Asignaciones diferentes para '+r.placa+'; corrija el Excel');m.set(r.placa,r)}return [...m.values()]}
async function uploadBD(){
 const status=$('r125BdUploadStatus'),file=$('r125Upload'),f=file.files[0];
 if(bdLoading)return;
 if(!f){status.textContent='Selecciona primero el archivo BD.xlsx';return;}
 bdLoading=true;file.disabled=true;$('r125BdUploadButton').disabled=true;
 let saved=false;
 try{
  status.textContent='Verificando permisos y archivo…';
  // Wait for an in-flight refresh rather than discarding a user upload.
  for(let n=0;busy&&n<100;n++)await new Promise(resolve=>setTimeout(resolve,100));
  if(busy)throw Error('Hay otra consulta en curso. Pulsa Cargar Excel BD nuevamente.');
  rights=await rpc('rights');
  if(!rights.bd_view||!rights.bd_upload)throw Error('Se requieren los permisos Ver BD y Cargar BD.');
  if(typeof XLSX==='undefined')throw Error('No se cargó el lector Excel. Recarga la página y verifica la conexión.');
  const wb=XLSX.read(await f.arrayBuffer(),{type:'array'});
  const rows=unique(parseSheet(wb,wb.SheetNames[0],['PLACA','UC']),['uc']);
  if(!rows.length)throw Error('BD sin registros');
  if(!confirm('¿Reemplazar BD por '+rows.length+' placas?')){status.textContent='Cargue cancelado. El archivo sigue seleccionado.';return;}
  status.textContent='Guardando '+rows.length+' placas en Supabase…';
  await rpc('upload',{rows});saved=true;file.value='';
  await bd();status.textContent='BD guardada correctamente: '+rows.length+' placas. El UC se actualizará al consultar Brújula.';
 }catch(e){status.textContent=(saved?'BD guardada, pero falló la actualización de la vista: ':'No se pudo cargar BD: ')+(e?.message||String(e));}
 finally{bdLoading=false;const allowed=!!(rights.bd_view&&rights.bd_upload);file.disabled=!allowed;$('r125BdUploadButton').disabled=!allowed;}
}
async function loadPreventa(){const d=await extra('read');preventa=Array.isArray(d.rows)?d.rows:[];return d;}
function drawPending(kind){const rows=pendingTrips.filter(r=>r.sheet===kind);table('r125DetailTable',['TRANSPORTE','VIAJE','PLACA'],rows.map(r=>({cells:[r.transporte,r.viaje,r.placa]})));$('r125DetailMsg').textContent=rows.length+' viajes pendientes de asignar';}async function refreshPending(){try{pendingTrips=await pendingRpc();if(!Array.isArray(pendingTrips))throw Error('Respuesta inválida');tripNames.forEach((n,i)=>{const b=$(tripIds[i]);if(b)b.textContent='🚚 '+n.toUpperCase()+' ('+pendingTrips.filter(r=>r.sheet===n).length+')'});if($('r125Detail').open&&tripNames.includes(detailKind))drawPending(detailKind);}catch(e){tripNames.forEach((n,i)=>{const b=$(tripIds[i]);if(b)b.textContent='🚚 '+n.toUpperCase()+' (—)'});if($('r125Detail').open&&tripNames.includes(detailKind))$('r125DetailMsg').textContent=e.message;msg('No se pudieron consultar pendientes: '+e.message);}}// CUSTODIAS: la fuente es exactamente el API de Posibles custodias de Control Salidas.
// Todos los DT recibidos están disponibles en el desplegable, sin recortes de historial.
function custodyControls(){
 let root=$('r125CustodyControls');
 if(root)return root;
 root=el('div');root.id='r125CustodyControls';root.className='actions';root.hidden=true;
 root.style.cssText='gap:10px;flex-wrap:wrap;align-items:end;margin:8px 0 12px';
 const searchLabel=el('label','Buscar transporte, viaje o placa');
 const search=el('input');search.id='r125CustodySearch';search.type='search';search.placeholder='Todos los viajes';search.setAttribute('aria-label','Buscar custodias');search.style.minWidth='220px';searchLabel.append(search);
 const selectLabel=el('label','Listado desplegable de custodias');
 const select=el('select');select.id='r125CustodySelect';select.setAttribute('aria-label','Seleccionar viaje de Custodias');select.style.minWidth='260px';select.style.maxWidth='100%';selectLabel.append(select);
 root.append(searchLabel,selectLabel);
 $('r125DetailTable').before(root);
 search.oninput=()=>{select.value='';renderCustodyList();};select.onchange=renderCustodyList;
 return root;
}
function custodyOption(value,label){const o=el('option',label);o.value=value;return o;}
function custodyMatches(r,q){return !q||[r.transporte,r.viaje,r.placa,r.placa_fisica].some(v=>String(v??'').toUpperCase().includes(q));}
function renderCustodyList(){
 if(detailKind!=='CUSTODIAS'||!$('r125Detail').open)return;
 const root=custodyControls();root.hidden=false;
 const search=$('r125CustodySearch'),select=$('r125CustodySelect');
 const q=search.value.trim().toUpperCase(),matches=custodyRows.filter(r=>custodyMatches(r,q));
 const selected=select.value||'';
 const optionsKey=JSON.stringify(matches.map(r=>[r.transporte,r.viaje,r.placa,r.placa_fisica]));
 if(optionsKey!==custodyOptionsKey){
  const options=[custodyOption('','Todos los viajes ('+matches.length+')'),...matches.map(r=>custodyOption(String(r.transporte),[r.transporte,r.viaje,r.placa||r.placa_fisica].filter(Boolean).join(' · ')))];
  select.replaceChildren(...options);
  select.value=matches.some(r=>String(r.transporte)===selected)?selected:'';
  custodyOptionsKey=optionsKey;
 }
 const dt=select.value||'',visible=dt?matches.filter(r=>String(r.transporte)===dt):matches;
 const tableKey=JSON.stringify(visible.map(r=>[r.transporte,r.viaje,r.placa,r.placa_fisica]));
 if(tableKey!==custodyTableKey){
  const scroll=$('r125DetailTable').scrollTop;
  table('r125DetailTable',['TRANSPORTE','VIAJE','PLACA','PLACA FÍSICA'],visible.map(r=>({cells:[r.transporte,r.viaje,r.placa,r.placa_fisica||'—']})));
  $('r125DetailTable').scrollTop=scroll;
  custodyTableKey=tableKey;
 }
 $('r125DetailMsg').textContent=visible.length+' de '+custodyRows.length+' registros de Posibles custodias'+(custodyUpdated?' · Actualizado '+custodyUpdated:'');
}
function setCustodyRows(rows){
 if(!Array.isArray(rows))throw Error('Respuesta inválida de Custodias');
 custodyRows=rows;custodyUpdated=new Date().toLocaleTimeString('es-CO',{timeZone:'America/Bogota'});renderCustodyList();
}
function resetCustodyList(){
 custodyRows=[];custodyOptionsKey='';custodyTableKey='';custodyUpdated='';
 const root=$('r125CustodyControls');
 if(root){$('r125CustodySearch').value='';$('r125CustodySelect').replaceChildren();root.hidden=true;}
}
async function side(kind){
 if(busySide||!rights.board_view)return;
 detailKind=kind;busySide=true;const d=$('r125Detail');
 resetCustodyList();$('r125DetailTitle').textContent=kind;$('r125DetailMsg').textContent='Consultando…';$('r125DetailTable').replaceChildren();
 if(!d.open)d.showModal();
 try{
  if(kind==='CUSTODIAS'){
   const rows=await extra('custodias');
   if(!d.open||detailKind!=='CUSTODIAS'||!active('r125Board'))return;
   setCustodyRows(rows);
  }else{
   pendingTrips=await pendingRpc();if(!Array.isArray(pendingTrips))throw Error('Respuesta inválida');
   if(!d.open||detailKind!==kind)return;
   drawPending(kind);
  }
 }catch(e){if(d.open&&detailKind===kind)$('r125DetailMsg').textContent='No se pudo consultar: '+(e?.message||String(e));}
 finally{busySide=false;}
}
async function refreshCustodiasR12614(){
 if(busySide||busy||!rights.board_view||document.hidden||!active('r125Board')||!$('r125Detail').open||detailKind!=='CUSTODIAS')return;
 busySide=true;
 try{
  const rows=await extra('custodias');
  if(!$('r125Detail').open||detailKind!=='CUSTODIAS'||!active('r125Board'))return;
  setCustodyRows(rows);
 }catch(e){
  if($('r125Detail').open&&detailKind==='CUSTODIAS')$('r125DetailMsg').textContent='No se pudo actualizar: '+(e?.message||String(e))+(custodyUpdated?' · Última consulta válida '+custodyUpdated:'');
 }finally{busySide=false;}
}
function isKA(r){const match=preventa.find(x=>x.transporte===r.transporte&&['Viajes 1','Viajes 1KA'].includes(x.sheet));return match?match.sheet==='Viajes 1KA':/KA/i.test(r.viaje||'');}
async function printBoard(){if(busySide||!rights.board_view)return;busySide=true;try{
 await loadPreventa();const boardResult=plateReady?await plateApi('list'):null,fresh=Array.isArray(boardResult?.board)?boardResult.board:await rpc('board'),plates=await extra('physical'),cust=await extra('custodias'),wb=XLSX.utils.book_new();
 const isHymBoard=r=>preventa.some(x=>x.sheet==='Viajes 1HYM'&&x.transporte===r.transporte);
 for(const group of ['PREV','KA','HYM']){const ka=group==='KA',hym=group==='HYM';
 const first=hym?'VIAJES 1HYM':ka?'VIAJES 1KA':'VIAJES 1',secondName=hym?'VIAJES 2HYM':ka?'VIAJES 2KA':'VIAJES 2';
 const isHymCust=r=>preventa.some(x=>hymSheet(x.sheet)&&x.transporte===r.transporte)||/HYM/i.test(r.viaje||'');const board=hym?preventa.filter(r=>r.sheet==='Viajes 1HYM'):fresh.filter(r=>!isHymBoard(r)&&isKA(r)===ka),second=preventa.filter(r=>r.sheet===(hym?'Viajes 2HYM':ka?'Viajes 2KA':'Viajes 2')),c=cust.filter(r=>hym?isHymCust(r):!isHymCust(r)&&/KA/i.test(r.viaje||'')===ka);
 const ws=XLSX.utils.aoa_to_sheet([['BRÚJULA PREVENTA CD GIRARDOTA · '+group],['FECHA',new Date().toLocaleDateString('es-CO',{timeZone:'America/Bogota'})],[first+' / BRÚJULA',board.length],[secondName,second.length],['CUSTODIAS',c.length],['TOTAL',board.length+second.length+c.length]]);
 const set=(r,c,v,head=false,band=false)=>{const key=XLSX.utils.encode_cell({r,c});ws[key]={t:typeof v==='number'?'n':'s',v:v??'',s:{font:{name:'Calibri',sz:11,bold:head,color:{rgb:head?'FFFFFF':'173C57'}},fill:{patternType:'solid',fgColor:{rgb:head?'196989':band?'E9F1F5':'FFFFFF'}},alignment:{horizontal:'center',vertical:'center',wrapText:true}}};};
 const merges=[];const bar=(r,col,width,title)=>{for(let j=0;j<width;j++)set(r,col+j,j===0?title:'',true);merges.push({s:{r,c:col},e:{r,c:col+width-1}})};
 bar(0,0,9,'BRÚJULA PREVENTA CD GIRARDOTA · '+group);
 const summary=[['FECHA',new Date().toLocaleDateString('es-CO',{timeZone:'America/Bogota'})],[first+' / BRÚJULA',board.length],[secondName,second.length],['CUSTODIAS',c.length],['TOTAL',board.length+second.length+c.length]];
 summary.forEach((r,i)=>r.forEach((v,j)=>set(i+1,j,v,i===3,i%2===0)));
 const block=(start,col,title,rows,physicalFn)=>{bar(start,col,4,title);['TRANSPORTE','VIAJE','PLACA','PLACA FÍSICA'].forEach((h,j)=>set(start+1,col+j,h,true));rows.forEach((r,i)=>[r.transporte,r.viaje,r.placa,physicalFn(r)].forEach((v,j)=>set(start+2+i,col+j,v??'',false,i%2===0)));};
 block(7,0,'BRÚJULA / '+first,hym?board:board.map(r=>({...r,placa:r.placa_documento||'',placa_fisica:r.placa_fisica||r.placa||''})),r=>r.placa_fisica||plates[r.transporte]||'');block(7,5,'BRÚJULA / '+secondName,second,r=>plates[r.transporte]||'');
 const cr=10+Math.max(board.length,second.length);block(cr,0,'CUSTODIAS',c,r=>r.placa_fisica||'');
 ws['!ref']=XLSX.utils.encode_range({s:{r:0,c:0},e:{r:cr+1+c.length,c:8}});ws['!merges']=merges;ws['!cols']=[{wch:15},{wch:13},{wch:13},{wch:16},{wch:2},{wch:15},{wch:13},{wch:13},{wch:16}];ws['!rows']=[{hpt:19},{hpt:18},{hpt:30},{hpt:18},{hpt:18},{hpt:18}];
 XLSX.utils.book_append_sheet(wb,ws,group);}
 XLSX.writeFile(wb,'BRUJULA_PREVENTA_CD_GIRARDOTA.xlsx');
 }catch(e){msg('No se pudo descargar: '+e.message);}finally{busySide=false;}}
function readPreventaWorkbook(wb){
 const rows=tripNames.flatMap(sheet=>parseSheet(wb,sheet,['TRANSPORTE','VIAJE','PLACA']).map(r=>({...r,sheet,placa:importedPlate(r.placa,sheet)})));
 if(!rows.length)throw Error('El archivo no contiene registros en las seis hojas');
 for(const r of rows){
  if(!/^\d{10}$/.test(r.transporte)||!(documentSuffixSheet(r.sheet)?/^CO[A-Z0-9]{6}(-[0-9]+)?$/:/^CO[A-Z0-9]{6}$/).test(r.placa)||!r.viaje||r.viaje.length>50)
   throw Error('Registro inválido en '+r.sheet+' · DT '+(r.transporte||'sin transporte')+' · placa '+(r.placa||'vacía'));
 }
 unique(rows.filter(r=>r.sheet==='Viajes 1'||r.sheet==='Viajes 1KA').map(r=>({...r})),['transporte','viaje']);
 return rows;
}
async function uploadPreventa(){
 const status=$('r125ImportMsg'),input=$('r125PreventaFile'),f=input.files[0],btn=$('r125ImportButton');
 if(!f||preventaLoading)return;
 preventaLoading=true;input.disabled=true;btn.disabled=true;
 let acquired=false,saved=false;
 try{
  status.textContent='Leyendo '+f.name+' y verificando las seis hojas…';
  for(let n=0;busy&&n<150;n++)await new Promise(resolve=>setTimeout(resolve,100));
  if(busy)throw Error('Otra consulta sigue en curso; vuelve a seleccionar el archivo.');
  busy=true;acquired=true;
  rights=await rpc('rights');
  if(!rights.board_view||!rights.board_edit)throw Error('Se requieren permisos Ver Brújula y Modificar.');
  if(typeof XLSX==='undefined')throw Error('No se cargó el lector Excel. Recarga la página.');
  const wb=XLSX.read(await f.arrayBuffer(),{type:'array'});
  const rows=readPreventaWorkbook(wb);
  const summary=tripNames.map(s=>s+': '+rows.filter(r=>r.sheet===s).length).join(' · ');
  status.textContent=rows.length+' transportes leídos · '+summary;
  if(!confirm('¿Guardar PREVENTA APP con '+rows.length+' viajes?\n'+summary)){status.textContent='Cargue cancelado.';return;}
  status.textContent='Guardando '+rows.length+' viajes en Supabase…';
  const result=await extra('load',rows);saved=true;preventa=rows;
  const final=rows.length+' viajes guardados · '+(result.updated??0)+' placas actualizadas · '+summary;
  status.textContent=final;
  try{await board();status.textContent=final;}catch(e){status.textContent=final+' · No se pudo refrescar la vista: '+(e?.message||String(e));}
 }catch(e){status.textContent=(saved?'Archivo guardado; error de actualización: ':'No se pudo cargar PREVENTA APP: ')+(e?.message||String(e));}
 finally{if(acquired)busy=false;preventaLoading=false;input.value='';input.disabled=false;btn.disabled=false;}
}
function init(){initPlateModule();const clearDt=button('Eliminar todos los DT',()=>run(async()=>{if(!rights.board_view||!rights.board_clear_dt)throw Error('Sin permiso para eliminar DT');if(!confirm('¿Limpiar TODOS los transportes y viajes de Brújula, incluso las filas utilizadas y las ocultas por filtros? Se conservan placas, UC, estados, archivo PREVENTA APP y retornos. Los viajes no confirmados volverán a pendientes.'))return;const confirmation=prompt('Escribe ELIMINAR TODOS LOS DT para confirmar');if(confirmation!=='ELIMINAR TODOS LOS DT')return;const result=await rpc('clear_board_dt',{confirmation});await board();msg(result.cleared+' filas con DT/viaje limpiadas.');}));clearDt.id='r1263ClearDt';clearDt.className='danger';clearDt.style.background='#A52B3A';clearDt.style.color='#fff';clearDt.hidden=true;$('r125BoardRefresh').after(clearDt);for(const [id,label,kind] of [['r125V1','🚚 VIAJES 1','Viajes 1'],['r125V1KA','🚚 VIAJES 1KA','Viajes 1KA']]){const b=button(label,()=>side(kind));b.id=id;$('r125V2').before(b);}for(const [id,label,kind] of [['r125V1HYM','🚚 VIAJES 1HYM','Viajes 1HYM'],['r125V2HYM','🚚 VIAJES 2HYM','Viajes 2HYM']]){const b=button(label,()=>side(kind));b.id=id;$('r125Cust').before(b);}const panel=$('r125ImportPanel');for(const n of panel.childNodes){if(n.nodeType===3&&n.textContent.includes('Viajes 2KA'))n.textContent=n.textContent.replace('Viajes 2KA','Viajes 2KA y Viajes 1HYM / 2HYM');}const remove=button('Eliminar archivo PREVENTA APP',()=>run(async()=>{if(!confirm('¿Eliminar el archivo PREVENTA APP guardado y limpiar asignaciones disponibles que coincidan con el cargue? Se conservan retornos, UC y placas utilizadas.'))return;try{const result=await extra('delete',['ELIMINAR PREVENTA APP']);preventa=[];$('r125PreventaFile').value='';await board();$('r125ImportMsg').textContent='Archivo eliminado · '+result.cleared+' asignaciones limpiadas.';}catch(e){$('r125ImportMsg').textContent='No se pudo eliminar: '+e.message;}}));remove.id='r125DeletePreventa';remove.className='danger';remove.hidden=true;$('r125ImportButton').after(remove); $('r125V2').onclick=()=>side('Viajes 2');$('r125V2KA').onclick=()=>side('Viajes 2KA');$('r125Cust').onclick=()=>side('CUSTODIAS');$('r125Print').onclick=printBoard;$('r125DetailClose').onclick=()=>$('r125Detail').close(); $('r125ClearFilters').onclick=()=>{filters=['','','','','',''];renderBoard()};$('r125ToggleImport').onclick=()=>{$('r125ImportPanel').hidden=!$('r125ImportPanel').hidden};$('r125ImportButton').onclick=()=>$('r125PreventaFile').click();$('r125BdUploadButton').onclick=uploadBD;$('r125PreventaFile').onchange=uploadPreventa;const refresh=()=>{if(bdLoading||preventaLoading||plateLoading)return;return run(async()=>{await permissions();if(active('r125Board'))await board();if(active('r125Bd'))await bd()})};$('r125BoardRefresh').onclick=refresh;$('r125BdExport').onclick=()=>run(async()=>{const rows=await rpc('bd'),wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([['PLACA','UC'],...rows.map(r=>[r.placa,r.uc])]),'BD');XLSX.writeFile(wb,'BD_PLACAS.xlsx')});$('r125BdRefresh').onclick=refresh;$('r125Perm').onclick=()=>run(users);$('r125Delete').onclick=()=>run(async()=>{if(confirm('¿Eliminar toda la BD de placas?')){await rpc('delete_bd');await bd()}});$('r125Upload').onchange=()=>{const f=$('r125Upload').files[0];$('r125BdUploadStatus').textContent=f?'Archivo seleccionado: '+f.name+' · pulsa Cargar Excel BD':'Selecciona un archivo Excel';};window.addEventListener('ct-validation-keys-ready',refresh);document.addEventListener('click',e=>{if(e.target.closest('[aria-controls="r125Board"],[aria-controls="r125Bd"]'))refresh()});new MutationObserver(()=>{if($('workspace').hidden){rights={};physical={};preventa=[];pendingTrips=[];detailKind=null;resetCustodyList();resetPlateModule();boardRows=[];if($('r125Detail').open)$('r125Detail').close();for(const id of ['r125BoardTable','r125BdTable','r125Users'])$(id).replaceChildren();}else if(window.ctValidationKeysRpc)refresh()}).observe($('workspace'),{attributes:true,attributeFilter:['hidden']});setInterval(()=>{if(!document.hidden&&active('r125Board')&&$('r125Detail').open&&tripNames.includes(detailKind)&&!busySide&&!busy)refreshPending();else refreshCustodiasR12614();},15000);setInterval(()=>{if(!document.hidden&&(active('r125Board')||active('r125Bd'))&&!document.activeElement?.matches('input,textarea,select')&&!$('r125Detail').open)refresh()},10000);}document.addEventListener('DOMContentLoaded',init);})();
