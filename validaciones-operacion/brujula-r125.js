(()=>{'use strict';const $=id=>document.getElementById(id), rpc=(action,data={})=>window.ctValidationKeysRpc('ct_r125_api',{p_action:action,p_data:data});const extra=(action,rows=[])=>window.ctValidationKeysRpc('ct_r1253_preventa_api',{p_action:action,p_rows:rows});const pendingRpc=()=>window.ctValidationKeysRpc('ct_r1262_pending',{});const tripNames=['Viajes 1','Viajes 1KA','Viajes 2','Viajes 2KA','Viajes 1HYM','Viajes 2HYM'];const tripIds=['r125V1','r125V1KA','r125V2','r125V2KA','r125V1HYM','r125V2HYM'];let pendingTrips=[],detailKind=null;let custodyRows=[],custodyOptionsKey='',custodyTableKey='',custodyUpdated='';let physical={},preventa=[],busySide=false;let rights={},busy=false,bdLoading=false,preventaLoading=false,boardRows=[],filters=['','','','','',''];const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n};const button=(text,fn)=>{const b=el('button',text);b.type='button';b.onclick=fn;return b};const msg=t=>{for(const id of ['r125BoardMsg','r125BdMsg'])$(id).textContent=t};const active=id=>!$('workspace').hidden&&!$(id).classList.contains('ctTruckCollapsed');function table(root,headers,rows){const t=el('table'),head=el('thead'),hr=el('tr'),body=el('tbody');headers.forEach(h=>hr.append(el('th',h)));head.append(hr);for(const r of rows){const tr=el('tr');if(r.used)tr.className='r125Used';for(const v of r.cells){const td=el('td');if(v instanceof Node)td.append(v);else td.textContent=v??'';tr.append(td)}body.append(tr)}t.append(head,body);$(root).replaceChildren(t)}async function run(fn){if(busy)return;busy=true;try{await fn()}catch(e){msg(e.message)}finally{busy=false}}async function permissions(){rights=await rpc('rights');for(const [id,ok] of [['r125Board',rights.board_view||rights.admin],['r125Bd',rights.bd_view||rights.admin]]){const p=$(id);p.hidden=!ok;const b=document.querySelector(`[aria-controls="${id}"]`);if(b)b.hidden=!ok||$('workspace').hidden;} $('r125Perm').hidden=!rights.admin;$('r1263ClearDt').hidden=!(rights.board_view&&rights.board_clear_dt);const canUpload=!!(rights.bd_view&&rights.bd_upload);$('r125BdUploadButton').hidden=false;$('r125BdUploadButton').disabled=!canUpload||bdLoading;$('r125Upload').disabled=!canUpload||bdLoading;$('r125BdPermission').textContent=canUpload?'Permiso de cargue habilitado':'Sin permiso de cargue: el administrador debe habilitar Ver BD y Cargar BD';$('r125ToggleImport').hidden=!(rights.board_edit||rights.preventa_delete);if(!(rights.board_edit||rights.preventa_delete))$('r125ImportPanel').hidden=true;$('r125ImportButton').hidden=!rights.board_edit;$('r125DeletePreventa').hidden=!rights.preventa_delete;$('r125Delete').hidden=!rights.bd_delete;}
async function board(){if(!rights.board_view)return;boardRows=await rpc('board');try{physical=await extra('physical')}catch(e){physical={};msg('No se pudo consultar placa física: '+e.message)}renderBoard();await refreshPending()}function renderBoard(){const rows=boardRows.filter(r=>[r.transporte,r.viaje,r.placa_documento,r.placa_fisica||r.placa,r.used?'OK UTILIZADA':'DISPONIBLE PENDIENTE',r.uc].every((v,i)=>String(v??'').toUpperCase().includes(filters[i].toUpperCase())));table('r125BoardTable',['TRANSPORTE','VIAJE','PLACA','PLACA FÍSICA','ESTADO','UC'],rows.map(r=>{const dt=el('input'),trip=el('input');dt.value=r.transporte;dt.maxLength=10;dt.inputMode='numeric';trip.value=r.viaje;trip.maxLength=50;dt.disabled=trip.disabled=r.used||!rights.board_edit;const save=button('Guardar',()=>run(async()=>{await rpc('assign',{placa:r.placa,transporte:dt.value,viaje:trip.value});await board();msg('Asignación guardada')}));save.disabled=r.used||!rights.board_edit;const ok=button(r.used?'✓ OK':'OK',()=>run(async()=>{if(dt.value!==r.transporte||trip.value!==r.viaje)throw Error('Guarda la asignación antes de confirmar OK');if(!confirm('¿Confirmar utilización de '+r.placa+'?'))return;await rpc('ok',{placa:r.placa});await board()}));ok.disabled=r.used||!rights.board_ok;const actions=el('div');actions.append(ok);if(rights.board_edit&&!r.used)actions.append(save);return {used:r.used,cells:[dt,trip,r.placa_documento||'—',r.placa_fisica||r.placa||'—',actions,r.uc]}}));$('r125BoardMsg').textContent=`${rows.length} de ${boardRows.length} placas`; $('r125Metrics').textContent=`${boardRows.length} placas  ·  ${boardRows.filter(r=>!r.used).length} disponibles  ·  ${boardRows.filter(r=>r.used).length} utilizadas`;const hr=$('r125BoardTable').querySelector('thead tr');Array.from(hr.children).forEach((th,i)=>{const f=el('input');f.type='search';f.placeholder='Filtrar';f.value=filters[i];f.setAttribute('aria-label','Filtrar '+th.textContent);f.oninput=()=>{const pos=f.selectionStart;filters[i]=f.value;renderBoard();const next=$('r125BoardTable').querySelectorAll('thead input')[i];next.focus();try{next.setSelectionRange(pos,pos)}catch{}};th.append(f)})}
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
 await loadPreventa();const fresh=await rpc('board'),plates=await extra('physical'),cust=await extra('custodias'),wb=XLSX.utils.book_new();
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
function init(){const clearDt=button('Eliminar todos los DT',()=>run(async()=>{if(!rights.board_view||!rights.board_clear_dt)throw Error('Sin permiso para eliminar DT');if(!confirm('¿Limpiar TODOS los transportes y viajes de Brújula, incluso las filas utilizadas y las ocultas por filtros? Se conservan placas, UC, estados, archivo PREVENTA APP y retornos. Los viajes no confirmados volverán a pendientes.'))return;const confirmation=prompt('Escribe ELIMINAR TODOS LOS DT para confirmar');if(confirmation!=='ELIMINAR TODOS LOS DT')return;const result=await rpc('clear_board_dt',{confirmation});await board();msg(result.cleared+' filas con DT/viaje limpiadas.');}));clearDt.id='r1263ClearDt';clearDt.className='danger';clearDt.style.background='#A52B3A';clearDt.style.color='#fff';clearDt.hidden=true;$('r125BoardRefresh').after(clearDt);for(const [id,label,kind] of [['r125V1','🚚 VIAJES 1','Viajes 1'],['r125V1KA','🚚 VIAJES 1KA','Viajes 1KA']]){const b=button(label,()=>side(kind));b.id=id;$('r125V2').before(b);}for(const [id,label,kind] of [['r125V1HYM','🚚 VIAJES 1HYM','Viajes 1HYM'],['r125V2HYM','🚚 VIAJES 2HYM','Viajes 2HYM']]){const b=button(label,()=>side(kind));b.id=id;$('r125Cust').before(b);}const panel=$('r125ImportPanel');for(const n of panel.childNodes){if(n.nodeType===3&&n.textContent.includes('Viajes 2KA'))n.textContent=n.textContent.replace('Viajes 2KA','Viajes 2KA y Viajes 1HYM / 2HYM');}const remove=button('Eliminar archivo PREVENTA APP',()=>run(async()=>{if(!confirm('¿Eliminar el archivo PREVENTA APP guardado y limpiar asignaciones disponibles que coincidan con el cargue? Se conservan retornos, UC y placas utilizadas.'))return;try{const result=await extra('delete',['ELIMINAR PREVENTA APP']);preventa=[];$('r125PreventaFile').value='';await board();$('r125ImportMsg').textContent='Archivo eliminado · '+result.cleared+' asignaciones limpiadas.';}catch(e){$('r125ImportMsg').textContent='No se pudo eliminar: '+e.message;}}));remove.id='r125DeletePreventa';remove.className='danger';remove.hidden=true;$('r125ImportButton').after(remove); $('r125V2').onclick=()=>side('Viajes 2');$('r125V2KA').onclick=()=>side('Viajes 2KA');$('r125Cust').onclick=()=>side('CUSTODIAS');$('r125Print').onclick=printBoard;$('r125DetailClose').onclick=()=>$('r125Detail').close(); $('r125ClearFilters').onclick=()=>{filters=['','','','','',''];renderBoard()};$('r125ToggleImport').onclick=()=>{$('r125ImportPanel').hidden=!$('r125ImportPanel').hidden};$('r125ImportButton').onclick=()=>$('r125PreventaFile').click();$('r125BdUploadButton').onclick=uploadBD;$('r125PreventaFile').onchange=uploadPreventa;const refresh=()=>{if(bdLoading||preventaLoading)return;return run(async()=>{await permissions();if(active('r125Board'))await board();if(active('r125Bd'))await bd()})};$('r125BoardRefresh').onclick=refresh;$('r125BdExport').onclick=()=>run(async()=>{const rows=await rpc('bd'),wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([['PLACA','UC'],...rows.map(r=>[r.placa,r.uc])]),'BD');XLSX.writeFile(wb,'BD_PLACAS.xlsx')});$('r125BdRefresh').onclick=refresh;$('r125Perm').onclick=()=>run(users);$('r125Delete').onclick=()=>run(async()=>{if(confirm('¿Eliminar toda la BD de placas?')){await rpc('delete_bd');await bd()}});$('r125Upload').onchange=()=>{const f=$('r125Upload').files[0];$('r125BdUploadStatus').textContent=f?'Archivo seleccionado: '+f.name+' · pulsa Cargar Excel BD':'Selecciona un archivo Excel';};window.addEventListener('ct-validation-keys-ready',refresh);document.addEventListener('click',e=>{if(e.target.closest('[aria-controls="r125Board"],[aria-controls="r125Bd"]'))refresh()});new MutationObserver(()=>{if($('workspace').hidden){rights={};physical={};preventa=[];pendingTrips=[];detailKind=null;resetCustodyList();boardRows=[];if($('r125Detail').open)$('r125Detail').close();for(const id of ['r125BoardTable','r125BdTable','r125Users'])$(id).replaceChildren();}else if(window.ctValidationKeysRpc)refresh()}).observe($('workspace'),{attributes:true,attributeFilter:['hidden']});setInterval(()=>{if(!document.hidden&&active('r125Board')&&$('r125Detail').open&&tripNames.includes(detailKind)&&!busySide&&!busy)refreshPending();else refreshCustodiasR12614();},15000);setInterval(()=>{if(!document.hidden&&(active('r125Board')||active('r125Bd'))&&!document.activeElement?.matches('input,textarea,select')&&!$('r125Detail').open)refresh()},10000);}document.addEventListener('DOMContentLoaded',init);})();
