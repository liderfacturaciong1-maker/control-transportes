/* Revisión SAP R1 · depósito independiente del Excel de salidas SAP.
 * Sin cruces, sin operaciones de transporte y sin modificar los RPC existentes.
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
 const link=el('link');link.id='ctSapReviewStyles';link.rel='stylesheet';link.href=new URL('revision-sap-r1.css?v=1',src).href;document.head.append(link);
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
 <div class="ctSapToolbar"><button type="button" id="ctSapReviewRefresh" class="ctSapSecondary">↻ Actualizar</button></div>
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
let session='',epoch=0,ready=false,working=false,loading=false,canManage=false,current=null;
const credential=()=>window.ctNavigationSession?.get()||'';
const authenticated=()=>!main.hidden&&!!credential();
const valid=version=>dialog.open&&version===epoch&&authenticated()&&session===credential();
const fmtDate=new Intl.DateTimeFormat('es-CO',{timeZone:'America/Bogota',dateStyle:'medium',timeStyle:'short'});
const fmtSize=v=>v<1024?String(v)+' B':v<1024*1024?(v/1024).toLocaleString('es-CO',{maximumFractionDigits:1})+' KB':(v/1024/1024).toLocaleString('es-CO',{maximumFractionDigits:1})+' MB';
function message(text='',bad=false){$('Message').textContent=text;$('Message').dataset.error=String(bad);}
function controls(){
 const manage=ready&&canManage;
 $('Manage').hidden=!manage;
 if(!manage)$('Manage').open=false;
 $('Input').disabled=!manage||working||loading;
 $('Upload').disabled=!manage||working||loading||!$('Input').files?.length;
 $('Delete').disabled=!manage||working||loading||!current;
 $('Refresh').disabled=working||loading;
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
async function call(action,p_data,version){
 if(!valid(version))throw Error('La sesión cambió. Abre de nuevo Revisión SAP.');
 if(typeof db==='undefined'||!db?.rpc)throw Error('No se encontró la conexión de Control Portería.');
 const result=await db.rpc('ct_porteria_sap_review_r1',{p_pin:session,p_action:action,p_data});
 if(!valid(version))throw Error('La sesión cambió. Abre de nuevo Revisión SAP.');
 if(result.error)throw Error(result.error.message||'Error de comunicación con Supabase.');
 return result.data;
}
async function load(success=''){
 if(!valid(epoch)||working||loading)return;
 const version=epoch;loading=true;ready=false;controls();$('Filename').textContent='Consultando archivo…';$('FileMeta').textContent='';message('');
 try{acceptState(await call('state',{},version));message(success);}
 catch(e){if(valid(version)){ready=false;current=null;render();message('No se pudo consultar Revisión SAP: '+e.message,true);}}
 finally{if(valid(version)){loading=false;controls();}}
}
// Se examina solamente la estructura. Se guarda el .xlsx original, no una
// reconstrucción de celdas, para conservar tipos, ceros iniciales y fechas.
function inspectWorkbook(buffer){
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
  matches.push({sheet:String(sheetName),rowCount});
 }
 if(!matches.length)throw Error('El archivo debe contener una hoja con los 14 encabezados del reporte SAP: '+HEADERS.join(', ')+'.');
 if(matches.length!==1)throw Error('Se encontraron varias hojas con el formato SAP. Conserva solo la hoja que quieres cargar.');
 if(matches[0].rowCount<1)throw Error('El archivo no contiene registros.');
 return matches[0];
}
function bytesToBase64(buffer){
 const bytes=new Uint8Array(buffer);let text='';
 for(let n=0;n<bytes.length;n+=0x8000)text+=String.fromCharCode(...bytes.subarray(n,n+0x8000));
 return btoa(text);
}
async function upload(){
 if(working||loading||!ready||!canManage||!valid(epoch))return;
 const file=$('Input').files?.[0];if(!file)return;
 const version=epoch,expected=current?.version||null;
 if(!/\.xlsx$/i.test(file.name)||file.size<4||file.size>MAX_BYTES){message('Selecciona un archivo .xlsx de máximo 8 MB.',true);return;}
 if(current&&!confirm('¿Reemplazar el archivo SAP «'+current.filename+'» por «'+file.name+'»? Se eliminará únicamente el Excel anterior de Revisión SAP.'))return;
 let attempted=false;working=true;controls();message('Validando el formato del Excel…');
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
 if(working||loading||!ready||!canManage||!current||!valid(epoch))return;
 const old=current,version=epoch;
 if(!confirm('¿Eliminar «'+old.filename+'» de Revisión SAP? Los registros de Control Portería y los demás módulos no se modificarán.'))return;
 working=true;controls();message('Eliminando únicamente el archivo SAP…');
 try{
  const result=await call('delete',{expected_version:old.version},version);
  if(result?.ok!==true||result.file!==null)throw Error('El servidor no confirmó la eliminación.');
  acceptState(result);$('Input').value='';message('✓ Archivo SAP eliminado.');
 }catch(e){if(valid(version)){ready=false;render();message('No se pudo confirmar la eliminación: '+e.message+' Pulsa Actualizar para comprobar el estado.',true);}}
 finally{if(valid(version)){working=false;controls();}}
}
function open(){
 if(!authenticated())return;
 session=credential();epoch++;ready=false;working=false;loading=false;canManage=false;current=null;
 $('Manage').open=false;$('Input').value='';message('');render();
 if(!dialog.open)dialog.showModal();
 void load();
}
launcher.onclick=open;
$('Input').addEventListener('change',controls);
$('Upload').onclick=()=>void upload();
$('Delete').onclick=()=>void remove();
$('Refresh').onclick=()=>void load();
$('Close').onclick=()=>{if(!working)dialog.close();};
dialog.addEventListener('cancel',e=>{if(working)e.preventDefault();});
dialog.addEventListener('close',()=>{epoch++;session='';ready=false;current=null;canManage=false;loading=working=false;$('Manage').open=false;$('Input').value='';message('');render();});
// La credencial de Portería puede pasar de PIN a token permanente. Si cambia,
// no se permite que una respuesta de la sesión anterior quede visible.
setInterval(()=>{
 if(!dialog.open)return;
 if(!authenticated()){dialog.close();return;}
 if(session!==credential()){epoch++;session=credential();ready=false;canManage=false;current=null;loading=working=false;$('Input').value='';message('');render();void load();}
},1000);
controls();
})();
