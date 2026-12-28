/* Revisión SAP R2 · validación de T2 del Dashboard frente al Excel vigente.
 * Consulta no destructiva; conserva el depósito y RPC de carga R1.
 * Ejecutar después de porteria.js y sus complementos. */
(()=>{
'use strict';
const main=document.getElementById('main'),operation=main?.querySelector('[data-panel="operation"]');
if(!operation||document.getElementById('ctSapReviewLauncher'))return;

const HEADERS=['Transporte','ClTr','PTrp','AgServTran','Número de transportista','Placa','G','Hora Sal','RegSal','Hora Ent','RegEnt','Fecha Desp','Fecha Sal','Fecha Ent'];
const MAX_BYTES=8*1024*1024,MAX_ROWS=100000;
const normalize=v=>String(v??'').trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,' ').toUpperCase();
const required=HEADERS.map(normalize),canonicalHeaders=Object.freeze([...required]);
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
const src=document.currentScript?.src;
if(src&&!document.getElementById('ctSapReviewStyles')){
 const link=el('link');link.id='ctSapReviewStyles';link.rel='stylesheet';link.href=new URL('revision-sap-r2.css?v=2',src).href;document.head.append(link);
}

const launcher=el('button','Revisión SAP');launcher.id='ctSapReviewLauncher';launcher.type='button';launcher.setAttribute('aria-haspopup','dialog');launcher.setAttribute('aria-controls','ctSapReviewDialog');operation.prepend(launcher);
const dialog=el('dialog');dialog.id='ctSapReviewDialog';dialog.setAttribute('aria-labelledby','ctSapReviewTitle');
dialog.innerHTML=`
<div class="ctSapHeader"><h2 id="ctSapReviewTitle">Revisión SAP</h2><button type="button" id="ctSapReviewClose" class="ctSapSecondary">Cerrar ✕</button></div>
<div class="ctSapBody">
 <div class="ctSapFile" id="ctSapReviewFile" role="status" aria-live="polite">
  <strong id="ctSapReviewFilename">Consultando archivo…</strong>
  <small id="ctSapReviewFileMeta"></small>
 </div>
 <div class="ctSapToolbar"><button type="button" id="ctSapReviewValidate" class="ctSapValidate" disabled>Validación</button><button type="button" id="ctSapReviewRefresh" class="ctSapSecondary">↻ Actualizar</button></div>
 <section id="ctSapReviewResults" class="ctSapResults" hidden aria-labelledby="ctSapReviewResultsTitle">
  <div class="ctSapResultsHead"><h3 id="ctSapReviewResultsTitle">T2 pendientes de salida SAP</h3><span id="ctSapReviewCount" aria-live="polite"></span></div>
  <p id="ctSapReviewValidationStatus" role="status" aria-live="polite"></p>
  <div class="ctSapTableScroll" id="ctSapReviewTableWrap" tabindex="0" aria-label="Listado deslizable de DT">
   <table><thead><tr><th scope="col">DT</th><th scope="col">Placa</th><th scope="col">Placa en documento</th></tr></thead><tbody id="ctSapReviewRows"></tbody></table>
  </div>
 </section>
 <details id="ctSapReviewManage" hidden>
  <summary>Gestionar archivo Excel</summary>
  <div class="ctSapManageBody">
   <label for="ctSapReviewInput" class="ctSapLabel">Archivo de salidas SAP (.xlsx)</label>
   <input id="ctSapReviewInput" type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet">
   <small class="ctSapHint">Formato de 14 columnas del reporte de salidas SAP · máximo 8 MB.</small>
   <div class="ctSapToolbar">
    <button type="button" id="ctSapReviewUpload" disabled>Cargar archivo</button>
    <button type="button" id="ctSapReviewDelete" class="ctSapDanger" disabled>Eliminar archivo cargado</button>
   </div>
  </div>
 </details>
 <p id="ctSapReviewMessage" role="status" aria-live="polite"></p>
</div>`;
document.body.append(dialog);
const $=id=>dialog.querySelector('#ctSapReview'+id);
let session='',epoch=0,ready=false,working=false,loading=false,validating=false,canManage=false,current=null;
const credential=()=>window.ctNavigationSession?.get()||'';
const authenticated=()=>!main.hidden&&!!credential();
const valid=version=>dialog.open&&version===epoch&&authenticated()&&session===credential();
const fmtDate=new Intl.DateTimeFormat('es-CO',{timeZone:'America/Bogota',dateStyle:'medium',timeStyle:'short'});
const fmtSize=v=>v<1024?String(v)+' B':v<1024*1024?(v/1024).toLocaleString('es-CO',{maximumFractionDigits:1})+' KB':(v/1024/1024).toLocaleString('es-CO',{maximumFractionDigits:1})+' MB';
function message(text='',bad=false){$('Message').textContent=text;$('Message').dataset.error=String(bad);}
function controls(){
 const manage=ready&&canManage;
 const busy=working||loading||validating;
 $('Manage').hidden=!manage;
 if(!manage)$('Manage').open=false;
 $('Input').disabled=!manage||busy;
 $('Upload').disabled=!manage||busy||!$('Input').files?.length;
 $('Delete').disabled=!manage||busy||!current;
 $('Refresh').disabled=busy;
 $('Validate').disabled=!ready||!current||busy;
 $('Close').disabled=working; // no cerrar durante una modificación aún no confirmada
}
function render(){
 $('Filename').textContent=ready?(current?current.filename:'Sin archivo cargado'):'Archivo pendiente de verificación';
 let meta='';
 if(ready&&current){const loaded=new Date(current.uploaded_at);meta=current.row_count.toLocaleString('es-CO')+' registros · '+fmtSize(current.size_bytes)+(Number.isFinite(+loaded)?' · Cargado '+fmtDate.format(loaded)+' (Colombia)':'');}
 $('FileMeta').textContent=meta;controls();
}
function acceptState(value){
 if(typeof value?.can_manage!=='boolean'||!Object.prototype.hasOwnProperty.call(value,'file'))throw Error('La respuesta del servidor no es válida.');
 const f=value.file;
 if(f!==null&&(!f||typeof f.version!=='string'||typeof f.filename!=='string'||!Number.isInteger(f.row_count)||!Number.isInteger(f.size_bytes)||typeof f.uploaded_at!=='string'))throw Error('No se pudieron verificar los datos del archivo.');
 canManage=value.can_manage;current=f;ready=true;render();
}
async function call(action,p_data,version,rpcName='ct_porteria_sap_review_r1'){
 if(!valid(version))throw Error('La sesión cambió. Abre de nuevo Revisión SAP.');
 if(typeof db==='undefined'||!db?.rpc)throw Error('No se encontró la conexión de Control Portería.');
 const result=await db.rpc(rpcName,{p_pin:session,p_action:action,p_data});
 if(!valid(version))throw Error('La sesión cambió. Abre de nuevo Revisión SAP.');
 if(result.error)throw Error(result.error.message||'Error de comunicación con Supabase.');
 return result.data;
}
async function load(success=''){
 if(!valid(epoch)||working||loading||validating)return;
 const version=epoch;loading=true;ready=false;resetResults();controls();$('Filename').textContent='Consultando archivo…';$('FileMeta').textContent='';message('');
 try{acceptState(await call('state',{},version));message(success);}
 catch(e){if(valid(version)){ready=false;current=null;render();message('No se pudo consultar Revisión SAP: '+e.message,true);}}
 finally{if(valid(version)){loading=false;controls();}}
}
// La carga comprueba la estructura; Validación extrae los DT de A con hora
// cero en H. Se conserva el .xlsx original, sin reconstruir sus celdas.
function inspectWorkbook(buffer,includePending=false){
 if(!window.XLSX?.read||!XLSX.utils?.sheet_to_json)throw Error('No se cargó el lector Excel. Recarga la aplicación.');
 if(buffer.byteLength<4||buffer.byteLength>MAX_BYTES)throw Error('El tamaño del archivo no es válido.');
 const sig=new Uint8Array(buffer,0,4);
 if(sig[0]!==0x50||sig[1]!==0x4b||sig[2]!==0x03||sig[3]!==0x04)throw Error('El archivo no es un .xlsx válido.');
 let workbook;try{workbook=XLSX.read(buffer,{type:'array',raw:true,sheetRows:MAX_ROWS+2,cellHTML:false,cellNF:false,cellStyles:false});}catch(_){throw Error('No fue posible abrir el Excel. Verifica que sea el reporte original de SAP.');}
 const matches=[];
 for(const sheetName of workbook.SheetNames){
  const ws=workbook.Sheets[sheetName];if(!ws||!ws['!ref'])continue;
  const matrix=XLSX.utils.sheet_to_json(ws,{header:1,blankrows:false,defval:'',raw:true});
  if(!matrix.length)continue;
  const cols=(matrix[0]||[]).map(normalize).filter(Boolean);
  if(cols.length!==required.length||new Set(cols).size!==cols.length||required.some(h=>!cols.includes(h)))continue;
  if(ws['!fullref']&&XLSX.utils.decode_range(ws['!fullref']).e.r-XLSX.utils.decode_range(ws['!fullref']).s.r>MAX_ROWS)throw Error('El Excel supera '+MAX_ROWS.toLocaleString('es-CO')+' registros.');
  const rowCount=matrix.slice(1).filter(row=>row.some(v=>String(v??'').trim()!=='')).length;
  if(rowCount>MAX_ROWS)throw Error('El Excel supera '+MAX_ROWS.toLocaleString('es-CO')+' registros.');
  // A y H son posiciones físicas, no índices relativos al primer valor.
  if(normalize(ws.A1?.v)!=='TRANSPORTE'||normalize(ws.H1?.v)!=='HORA SAL')throw Error('El formato SAP debe tener Transporte en A1 y Hora Sal en H1.');
  const info={sheet:String(sheetName),rowCount};
  if(includePending){
   const pending=new Set(),range=XLSX.utils.decode_range(ws['!ref']);
   for(let r=1;r<=range.e.r;r++){
    const dt=dtValue(ws[XLSX.utils.encode_cell({r,c:0})]);
    const hour=ws[XLSX.utils.encode_cell({r,c:7})];
    if(dt&&zeroHour(hour))pending.add(dt);
   }
   info.pending=[...pending];
  }
  matches.push(info);
 }
 if(!matches.length)throw Error('El archivo debe contener una hoja con los 14 encabezados del reporte SAP: '+HEADERS.join(', ')+'.');
 if(matches.length!==1)throw Error('Se encontraron varias hojas con el formato SAP. Conserva solo la hoja que quieres cargar.');
 if(matches[0].rowCount<1)throw Error('El archivo no contiene registros.');
 return matches[0];
}
// La exportación SAP real guarda las horas como cadenas. Excel también puede
// representar medianoche como un número 0. Las celdas vacías nunca son cero.
function dtValue(cell){
 if(!cell||cell.t==='e'||cell.t==='b'||cell.v==null)return '';
 const v=cell.v;
 if(typeof v==='number'&&(!Number.isSafeInteger(v)||v<0))return '';
 const t=String(v).trim();
 return /^\d{10}$/.test(t)?t:'';
}
function zeroHour(cell){
 if(!cell||cell.t==='e'||cell.t==='b'||cell.v==null)return false;
 return (typeof cell.v==='string'&&cell.v.trim()==='00:00:00')||(cell.t==='n'&&cell.v===0);
}
function base64ToBuffer(text,size){
 if(typeof text!=='string'||!Number.isInteger(size)||size<4||size>MAX_BYTES||text.length>Math.ceil(MAX_BYTES/3)*4+200000)throw Error('El archivo guardado no es válido.');
 const decoded=atob(text),bytes=new Uint8Array(decoded.length);
 if(decoded.length!==size)throw Error('El contenido del Excel no coincide con el tamaño registrado.');
 for(let i=0;i<decoded.length;i++)bytes[i]=decoded.charCodeAt(i);
 return bytes.buffer;
}
function resetResults(){
 $('Results').hidden=true;$('Rows').replaceChildren();$('Count').textContent='';$('ValidationStatus').textContent='';$('ValidationStatus').dataset.error='false';$('TableWrap').hidden=true;
}
function validationStatus(text,error=false){
 $('ValidationStatus').textContent=text;$('ValidationStatus').dataset.error=String(error);
}
function showResults(rows){
 const fragment=document.createDocumentFragment();
 for(const item of rows){const row=el('tr');row.append(el('td',item.dt),el('td',item.placa||'—'),el('td',item.placa_documento||'—'));fragment.append(row);}
 $('Rows').replaceChildren(fragment);$('Count').textContent=rows.length.toLocaleString('es-CO')+(rows.length===1?' coincidencia':' coincidencias');
 $('TableWrap').hidden=!rows.length;$('TableWrap').scrollTop=0;
 validationStatus(rows.length?'T2 con salida en Portería y hora de salida SAP 00:00:00.':'No hay transportes T2 que cumplan las condiciones.');
}
async function validate(){
 if(!ready||!current||working||loading||validating||!valid(epoch))return;
 const version=epoch,expected=current.version;
 resetResults();$('Results').hidden=false;$('Manage').open=false;validating=true;controls();message('');
 validationStatus('Consultando el Excel vigente…');
 try{
  // El binario se obtiene sólo tras verificar el permiso vigente de Portería.
  const rpcName='ct_porteria_sap_validation_r2';
  const file=await call('read',{expected_version:expected},version,rpcName);
  if(file?.ok!==true||file.version!==expected||typeof file.sheet!=='string')throw Error('No se pudo confirmar el archivo vigente.');
  const info=inspectWorkbook(base64ToBuffer(file.file_base64,file.size_bytes),true);
  if(info.sheet!==file.sheet||info.rowCount!==current.row_count)throw Error('El contenido no coincide con el archivo registrado. Carga nuevamente el Excel.');
  validationStatus('Buscando DT tipo T2 en el Dashboard…');
  const result=await call('match',{expected_version:expected,dts:info.pending},version,rpcName);
  if(result?.ok!==true||result.version!==expected||!Array.isArray(result.rows))throw Error('No se pudo confirmar el cruce del Dashboard.');
  const candidates=new Set(info.pending),seen=new Set();
  for(const row of result.rows){
   if(!row||typeof row.dt!=='string'||!candidates.has(row.dt)||seen.has(row.dt)||!(row.placa==null||typeof row.placa==='string')||!(row.placa_documento==null||typeof row.placa_documento==='string'))throw Error('El servidor devolvió una lista no válida.');
   seen.add(row.dt);
  }
  showResults(result.rows);
 }catch(e){if(valid(version)){resetResults();$('Results').hidden=false;validationStatus('No se pudo completar la validación: '+e.message,true);}}
 finally{if(valid(version)){validating=false;controls();}}
}
function bytesToBase64(buffer){
 const bytes=new Uint8Array(buffer);let text='';
 for(let n=0;n<bytes.length;n+=0x8000)text+=String.fromCharCode(...bytes.subarray(n,n+0x8000));
 return btoa(text);
}
async function upload(){
 if(working||loading||validating||!ready||!canManage||!valid(epoch))return;
 const file=$('Input').files?.[0];if(!file)return;
 const version=epoch,expected=current?.version||null;
 if(!/\.xlsx$/i.test(file.name)||file.size<4||file.size>MAX_BYTES){message('Selecciona un archivo .xlsx de máximo 8 MB.',true);return;}
 if(current&&!confirm('¿Reemplazar el archivo SAP «'+current.filename+'» por «'+file.name+'»? Se eliminará únicamente el Excel anterior de Revisión SAP.'))return;
 let attempted=false;working=true;resetResults();controls();message('Validando el formato del Excel…');
 try{
  const buffer=await file.arrayBuffer();if(!valid(version))throw Error('La sesión cambió.');
  const info=inspectWorkbook(buffer);
  message('Guardando archivo en Supabase…');attempted=true;
  const result=await call('save',{expected_version:expected,filename:file.name,sheet:info.sheet,row_count:info.rowCount,size_bytes:buffer.byteLength,headers:canonicalHeaders,file_base64:bytesToBase64(buffer)},version);
  if(result?.ok!==true)throw Error('El servidor no confirmó la carga.');
  acceptState(result);$('Input').value='';message('✓ Archivo cargado y guardado correctamente.');
 }catch(e){if(valid(version)){if(attempted){ready=false;render();}message('No se pudo confirmar la carga: '+e.message+(attempted?' Pulsa Actualizar para comprobar el estado.':''),true);}}
 finally{if(valid(version)){working=false;controls();}}
}
async function remove(){
 if(working||loading||validating||!ready||!canManage||!current||!valid(epoch))return;
 const old=current,version=epoch;
 if(!confirm('¿Eliminar «'+old.filename+'» de Revisión SAP? Los registros de Control Portería y los demás módulos no se modificarán.'))return;
 working=true;resetResults();controls();message('Eliminando únicamente el archivo SAP…');
 try{
  const result=await call('delete',{expected_version:old.version},version);
  if(result?.ok!==true||result.file!==null)throw Error('El servidor no confirmó la eliminación.');
  acceptState(result);$('Input').value='';message('✓ Archivo SAP eliminado.');
 }catch(e){if(valid(version)){ready=false;render();message('No se pudo confirmar la eliminación: '+e.message+' Pulsa Actualizar para comprobar el estado.',true);}}
 finally{if(valid(version)){working=false;controls();}}
}
function open(){
 if(!authenticated())return;
 session=credential();epoch++;ready=false;working=false;loading=false;validating=false;canManage=false;current=null;resetResults();
 $('Manage').open=false;$('Input').value='';message('');render();
 if(!dialog.open)dialog.showModal();
 void load();
}
launcher.onclick=open;
$('Input').addEventListener('change',controls);
$('Upload').onclick=()=>void upload();
$('Delete').onclick=()=>void remove();
$('Refresh').onclick=()=>void load();
$('Validate').onclick=()=>void validate();
$('Close').onclick=()=>{if(!working)dialog.close();};
dialog.addEventListener('cancel',e=>{if(working)e.preventDefault();});
dialog.addEventListener('close',()=>{epoch++;session='';ready=false;current=null;canManage=false;loading=working=validating=false;resetResults();$('Manage').open=false;$('Input').value='';message('');render();});
// La credencial de Portería puede pasar de PIN a token permanente. Si cambia,
// no se permite que una respuesta de la sesión anterior quede visible.
setInterval(()=>{
 if(!dialog.open)return;
 if(!authenticated()){dialog.close();return;}
 if(session!==credential()){epoch++;session=credential();ready=false;canManage=false;current=null;loading=working=validating=false;resetResults();$('Input').value='';message('');render();void load();}
},1000);
controls();
})();
