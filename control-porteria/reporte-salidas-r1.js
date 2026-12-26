/* Reporte Salidas R2: filtros por tipo y fecha de salida. Complemento independiente de Control Portería. */
(()=>{
'use strict';
const main=document.getElementById('main'),nav=main?.querySelector('nav.tabs');
if(!nav||document.getElementById('ctReportLauncher'))return;
const script=document.currentScript;
if(script?.src&&!document.getElementById('ctReportStyles')){
 const link=document.createElement('link');link.id='ctReportStyles';link.rel='stylesheet';
 link.href=new URL('reporte-salidas-r1.css?v=2',script.src).href;document.head.append(link);
}
const el=(tag,text,cls)=>{const x=document.createElement(tag);if(text!==undefined)x.textContent=text;if(cls)x.className=cls;return x;};
const launcher=el('button');launcher.id='ctReportLauncher';launcher.type='button';launcher.setAttribute('aria-haspopup','dialog');
const icon=el('span','📒','ctReportIcon');icon.setAttribute('aria-hidden','true');launcher.append(icon,el('span','REPORTE SALIDAS'));nav.append(launcher);

const dialog=el('dialog');dialog.id='ctReportDialog';dialog.setAttribute('aria-labelledby','ctReportTitle');
dialog.innerHTML=`
<div class="ctReportTop"><h2 id="ctReportTitle">📒 REPORTE SALIDAS</h2><button id="ctReportClose" class="ctReportSecondary" type="button">Cerrar ✕</button></div>
<div class="ctReportBody">
 <div class="ctReportToolbar">
  <input class="ctReportSearch" id="ctReportSearch" type="search" placeholder="Buscar placa, transporte o placa documento" aria-label="Buscar placa, transporte o placa documento">
  <button id="ctReportRefresh" type="button" class="ctReportSecondary">Actualizar</button>
  <button id="ctReportExcel" type="button" disabled>Descargar Excel</button>
  <button id="ctReportPermissions" type="button" class="ctReportSecondary" hidden>Permisos</button>
 </div>
 <div class="ctReportFilters" role="group" aria-label="Filtros de salidas">
  <label>Tipo de salida<select id="ctReportType"><option value="">Todos los tipos</option><option value="T1">T1</option><option value="T2">T2</option><option value="SOCIO">Socio</option><option value="OTRO">Otro</option></select></label>
  <label>Fecha de salida<select id="ctReportDateMode"><option value="all">Todas las fechas</option><option value="day">Un día</option><option value="range">Rango de fechas</option></select></label>
  <label id="ctReportDayWrap" hidden>Día<input id="ctReportDay" type="date"></label>
  <label id="ctReportFromWrap" hidden>Desde<input id="ctReportFrom" type="date"></label>
  <label id="ctReportToWrap" hidden>Hasta<input id="ctReportTo" type="date"></label>
  <button id="ctReportClear" type="button" class="ctReportSecondary">Limpiar filtros</button>
 </div>
 <p id="ctReportFilterHint" class="ctReportFilterHint" aria-live="polite">Fechas de salida · Hora Colombia</p>
 <div class="ctReportPermissionBox" id="ctReportPermissionBox" hidden>
  <h3>Permiso para eliminar del reporte</h3>
  <p class="ctReportMsg">El usuario también debe tener acceso a Control Portería.</p>
  <input id="ctReportUserSearch" type="search" class="ctReportSearch" placeholder="Buscar usuario" aria-label="Buscar usuario">
  <div id="ctReportUsers" class="ctReportUsers"></div>
  <div class="ctReportActions"><button type="button" id="ctReportRestore" class="ctReportSecondary">Restaurar registros retirados</button><button type="button" id="ctReportHidePermissions" class="ctReportSecondary">Cerrar permisos</button></div>
 </div>
 <div class="ctReportActions"><span id="ctReportCount" class="ctReportCount">0 registros</span>
  <button type="button" id="ctReportRemoveSelected" class="ctReportDanger" hidden disabled>Eliminar seleccionados</button>
  <button type="button" id="ctReportRemoveAll" class="ctReportDanger" hidden disabled>Eliminar todo el reporte</button>
 </div>
 <p id="ctReportMsg" class="ctReportMsg" role="status" aria-live="polite"></p>
 <div class="ctReportScroll"><table aria-label="Reporte de salidas"><thead id="ctReportHead"></thead><tbody id="ctReportRows"></tbody></table></div>
 <div class="ctReportPages"><span id="ctReportPageInfo">Página 1 de 1</span><button id="ctReportPrev" type="button" class="ctReportSecondary" disabled>Anterior</button><button id="ctReportNext" type="button" class="ctReportSecondary" disabled>Siguiente</button></div>
</div>`;
document.body.append(dialog);
const $=id=>dialog.querySelector('#ctReport'+id);
const PAGE=100;
let session='',version=0,loading=false,working=false,ready=false,canRemove=false,admin=false,rows=[],page=0,selected=new Set(),userRows=[];
const currentSession=()=>window.ctNavigationSession?.get()||'';
const valid=v=>v===version&&dialog.open&&!!session&&currentSession()===session&&!main.hidden;
function msg(text,bad=false){$('Msg').textContent=text;$('Msg').dataset.error=String(bad);}
function getClient(){
 if(typeof db!=='undefined'&&db?.rpc)return db;
 throw Error('No se encontró la conexión de Control Portería.');
}
async function call(action,p_data={},v=version){
 if(!valid(v))throw Error('La sesión cambió; cierra y vuelve a abrir el reporte.');
 const {data,error}=await getClient().rpc('ct_porteria_report_r1',{p_pin:session,p_action:action,p_data});
 if(!valid(v))throw Error('Consulta cancelada.');
 if(error)throw Error(error.message||'Error de conexión');
 return data;
}
const dateFormatter=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Bogota',year:'numeric',month:'2-digit',day:'2-digit'});
function colombiaDay(value){
 const d=new Date(value);if(!Number.isFinite(d.getTime()))return '';
 const parts=Object.fromEntries(dateFormatter.formatToParts(d).map(p=>[p.type,p.value]));
 return parts.year+'-'+parts.month+'-'+parts.day;
}
function filterInfo(){
 const mode=$('DateMode').value,type=$('Type').value;
 let from='',to='',error='';
 if(mode==='day'){
  from=to=$('Day').value;
  if(!from)error='Selecciona el día de salida.';
 }else if(mode==='range'){
  from=$('From').value;to=$('To').value;
  if(!from||!to)error='Selecciona las fechas Desde y Hasta.';
  else if(from>to)error='La fecha Desde no puede ser posterior a Hasta.';
 }
 return {type,from,to,error};
}
function updateDateFields(){
 const mode=$('DateMode').value;
 $('DayWrap').hidden=mode!=='day';
 $('FromWrap').hidden=$('ToWrap').hidden=mode!=='range';
}
function clearFilterValues(){
 $('Type').value='';$('DateMode').value='all';$('Day').value='';
 $('From').value='';$('To').value='';$('Search').value='';updateDateFields();
}
function onFilterChange(){page=0;selected.clear();render();}
function filtered(){
 const {type,from,to,error}=filterInfo();
 if(error)return [];
 const q=$('Search').value.toUpperCase().trim();
 return rows.filter(r=>(!type||r.tipo===type)
  &&(!from||(r.dia&&r.dia>=from))
  &&(!to||(r.dia&&r.dia<=to))
  &&(!q||[r.placa,r.transporte,r.placa_documento].some(x=>String(x??'').toUpperCase().includes(q))));
}
function controls(){
 const available=ready&&!loading&&!working;
 $('Excel').disabled=!available||!filtered().length;
 $('Refresh').disabled=loading||working;
 for(const id of ['Search','Type','DateMode','Day','From','To','Clear'])$(id).disabled=!available;
 $('Permissions').hidden=!admin;
 $('Permissions').disabled=loading||working;
 $('RemoveSelected').hidden=!canRemove;
 $('RemoveAll').hidden=!canRemove;
 $('RemoveSelected').disabled=!available||!selected.size;
 $('RemoveSelected').textContent='Eliminar seleccionados'+(selected.size?' ('+selected.size+')':'');
 $('RemoveAll').disabled=!available||!rows.length;
 $('Close').disabled=working;
 $('Restore').disabled=working||loading;
}
function render(){
 const all=filtered(),pages=Math.max(1,Math.ceil(all.length/PAGE));
 page=Math.max(0,Math.min(page,pages-1));const visible=all.slice(page*PAGE,(page+1)*PAGE);
 const info=filterInfo();
 $('FilterHint').textContent=info.error||'Fechas de salida · Hora Colombia · Excel: todos los registros filtrados';
 $('FilterHint').dataset.error=String(!!info.error);
 $('Count').textContent=all.length+' de '+rows.length+' salidas'+(selected.size?' · '+selected.size+' seleccionados':'');
 $('PageInfo').textContent='Página '+(page+1)+' de '+pages;
 $('Prev').disabled=loading||working||!ready||page===0;
 $('Next').disabled=loading||working||!ready||page+1>=pages;
 const head=el('tr');
 if(canRemove){
  const th=el('th',undefined,'ctReportSelect'),cb=el('input');cb.type='checkbox';cb.setAttribute('aria-label','Seleccionar todos los registros de esta página');
  cb.checked=visible.length>0&&visible.every(r=>selected.has(r.id));cb.indeterminate=!cb.checked&&visible.some(r=>selected.has(r.id));
  cb.disabled=loading||working||!ready||!visible.length;
  cb.onchange=()=>{for(const r of visible)cb.checked?selected.add(r.id):selected.delete(r.id);render();};th.append(cb);head.append(th);
 }
 for(const h of ['PLACA','TRANSPORTE','PLACA DOCUMENTO'])head.append(el('th',h));
 $('Head').replaceChildren(head);
 const fragment=document.createDocumentFragment();
 for(const r of visible){
  const tr=el('tr');
  if(canRemove){const td=el('td',undefined,'ctReportSelect'),cb=el('input');cb.type='checkbox';cb.checked=selected.has(r.id);
   cb.setAttribute('aria-label','Seleccionar '+r.placa+' '+r.transporte);cb.disabled=loading||working||!ready;
   cb.onchange=()=>{cb.checked?selected.add(r.id):selected.delete(r.id);render();};td.append(cb);tr.append(td);}
  for(const k of ['placa','transporte','placa_documento'])tr.append(el('td',r[k]||'—'));
  fragment.append(tr);
 }
 if(!visible.length){const tr=el('tr'),td=el('td',loading?'Consultando registros…':ready?(info.error||'No hay registros para mostrar.'):'Actualiza para consultar el reporte.','ctReportEmpty');td.colSpan=canRemove?4:3;tr.append(td);fragment.append(tr);}
 $('Rows').replaceChildren(fragment);controls();
}
async function loadAll(successMessage=''){
 if(loading||working||!valid(version))return;
 const v=version;loading=true;ready=false;canRemove=false;admin=false;rows=[];selected.clear();page=0;
 $('PermissionBox').hidden=true;render();msg('Consultando todas las salidas…');
 try{
  let cursor=null;const received=new Map();
  do{
   const result=await call('list',cursor?{before_id:cursor}:{},v);
   if(!result||!Array.isArray(result.rows)||typeof result.can_remove!=='boolean'||typeof result.is_admin!=='boolean')throw Error('Respuesta del servidor inválida.');
   canRemove=result.can_remove;admin=result.is_admin;
   for(const r of result.rows){
    const id=String(r.id??'');
    if(!/^\d+$/.test(id))throw Error('Registro sin identificador válido.');
    if(!Object.prototype.hasOwnProperty.call(r,'tipo'))throw Error('Instala primero el SQL de filtros R2 en Supabase.');
    if(!Object.prototype.hasOwnProperty.call(r,'hym_salida_id'))throw Error('Instala primero el SQL HYM R1 en Supabase.');
    const salida=String(r.salida??'');
    received.set(id,{id,placa:String(r.placa??''),transporte:String(r.transporte??''),placa_documento:String(r.placa_documento??''),salida,tipo:String(r.tipo??'').trim().toUpperCase(),dia:salida?colombiaDay(salida):'',hym_salida_id:r.hym_salida_id==null?null:String(r.hym_salida_id),hym_orden:Number(r.hym_orden||0)});
   }
   const next=result.next_cursor==null?null:String(result.next_cursor);
   if(next!==null&&(!/^\d+$/.test(next)||(cursor!==null&&BigInt(next)>=BigInt(cursor))))throw Error('Paginación inválida.');
   cursor=next;
   msg('Consultando salidas… '+received.size+' registros encontrados.');
  }while(cursor!==null);
  if(!valid(v))return;
  // Primero las salidas recientes; ID únicamente como desempate.
  rows=window.ctPorteriaHymR1.group([...received.values()].sort((a,b)=>(Date.parse(b.salida)||0)-(Date.parse(a.salida)||0)||(BigInt(a.id)>BigInt(b.id)?-1:BigInt(a.id)<BigInt(b.id)?1:0)),'transporte');
  ready=true;msg(successMessage||'Reporte actualizado. Puedes filtrar por tipo y fecha de salida.');
 }catch(e){if(valid(v)){rows=[];ready=false;canRemove=false;admin=false;msg('No se pudo consultar el reporte: '+e.message,true);}}
 finally{if(valid(v)){loading=false;render();}}
}
function download(){
 if(!ready||loading||working)return;
 const all=filtered();if(!all.length)return;
 if(typeof XLSX==='undefined'||!XLSX?.utils){msg('No está disponible el lector de Excel.',true);return;}
 const wb=XLSX.utils.book_new();
 const ws=XLSX.utils.aoa_to_sheet([['PLACA','TRANSPORTE','PLACA DOCUMENTO'],...all.map(r=>[String(r.placa),String(r.transporte),String(r.placa_documento)])]);
 ws['!cols']=[{wch:18},{wch:Math.min(72,all.reduce((max,r)=>Math.max(max,String(r.transporte||'').length),20))},{wch:22}];
 XLSX.utils.book_append_sheet(wb,ws,'Reporte Salidas');
 const f=filterInfo();
 const periodo=f.from?(f.from===f.to?f.from:f.from+'_al_'+f.to):colombiaDay(new Date());
 XLSX.writeFile(wb,'Reporte_Salidas_Porteria'+(f.type?'_'+f.type:'')+'_'+periodo+'.xlsx');
 msg('Excel generado: '+all.length+' salidas.');
}
async function remove(all=false){
 if(!ready||!canRemove||loading||working||(!all&&!selected.size))return;
 const v=version;working=true;render();let done=false,success='';
 try{
  let request={},count;
  if(all){
   const preview=await call('preview_all',{},v);
   if(!Number.isSafeInteger(preview?.count)||typeof preview.token!=='string')throw Error('No se pudo verificar la cantidad actual.');
   count=preview.count;request.token=preview.token;
   if(!count){msg('El reporte ya está vacío.');done=true;success='El reporte ya está vacío.';return;}
  }else{request.ids=rows.filter(r=>selected.has(r.id)).flatMap(r=>r.hym_member_ids||[r.id]);count=request.ids.length;}
  if(!confirm('¿Retirar '+count+' registro(s) de DT '+(all?'de TODO el reporte, incluidas las filas fuera de filtros':'seleccionados')+'?\nLos movimientos originales de Control Portería se conservarán.'))return;
  const reason=prompt('Motivo de eliminación del reporte (mínimo 3 caracteres):');
  if(reason===null)return;
  if(reason.trim().length<3||reason.trim().length>1000){msg('Escribe un motivo de 3 a 1000 caracteres.',true);return;}
  if(prompt('Escribe ELIMINAR para confirmar')!=='ELIMINAR'){msg('Eliminación cancelada.');return;}
  request={...request,reason:reason.trim(),confirmation:'ELIMINAR'};
  const result=await call(all?'remove_all':'remove_selected',request,v);
  if(!Number.isSafeInteger(result?.count))throw Error('Respuesta no confirmada; actualiza el reporte.');
  done=true;success=result.count+' registro(s) retirados del reporte. Los movimientos originales se conservaron.';
 }catch(e){if(valid(v)){msg('No se pudo confirmar la eliminación: '+e.message,true);ready=false;}}
 finally{if(valid(v)){working=false;render();if(done)await loadAll(success);}}
}
function renderUsers(){
 const q=$('UserSearch').value.trim().toUpperCase(),root=$('Users');root.replaceChildren();
 for(const u of userRows.filter(u=>String(u.name).toUpperCase().includes(q))){
  const row=el('div',undefined,'ctReportUserRow'),name=el('strong',u.name),label=el('label'),cb=el('input');cb.type='checkbox';cb.checked=!!u.can_remove;
  label.append(cb,document.createTextNode(' Puede eliminar'));const save=el('button','Guardar','ctReportSecondary');save.type='button';
  save.onclick=async()=>{if(!admin||working||loading)return;const v=version;save.disabled=cb.disabled=true;
   working=true;controls();try{const res=await call('grant',{user_id:u.id,can_remove:cb.checked},v);if(res?.ok!==true)throw Error('No se guardó el permiso.');
    u.can_remove=cb.checked;msg('Permiso guardado para '+u.name+'.');
   }catch(e){if(valid(v)){cb.checked=!!u.can_remove;msg(e.message,true);}}
   finally{if(valid(v)){working=false;save.disabled=cb.disabled=false;controls();}}
  };row.append(name,label,save);root.append(row);
 }
 if(!root.children.length)root.append(el('p','No hay usuarios que coincidan.','ctReportMsg'));
}
async function openPermissions(){
 if(!admin||loading||working)return;
 const v=version;$('PermissionBox').hidden=false;$('Users').replaceChildren(el('p','Consultando usuarios…','ctReportMsg'));$('UserSearch').value='';
 try{const data=await call('users',{},v);if(!Array.isArray(data))throw Error('Respuesta de permisos inválida.');userRows=data;renderUsers();}
 catch(e){if(valid(v)){$('Users').replaceChildren(el('p',e.message,'ctReportMsg'));msg(e.message,true);}}
}
async function restore(){
 if(!admin||loading||working)return;
 if(!confirm('¿Restaurar TODOS los registros retirados del reporte? Los movimientos originales no se modificarán.'))return;
 if(prompt('Escribe RESTAURAR para confirmar')!=='RESTAURAR')return;
 const v=version;working=true;render();let success='';
 try{const result=await call('restore',{confirmation:'RESTAURAR'},v);if(!Number.isSafeInteger(result?.count))throw Error('Respuesta no confirmada.');success=result.count+' registro(s) restaurados.';}
 catch(e){if(valid(v))msg('No se pudo confirmar la restauración: '+e.message,true);}
 finally{if(valid(v)){working=false;render();if(success)await loadAll(success);}}
}
function reset(){version++;session='';loading=working=ready=canRemove=admin=false;rows=[];userRows=[];selected.clear();page=0;clearFilterValues();$('PermissionBox').hidden=true;$('Users').replaceChildren();render();}
launcher.onclick=()=>{
 if(main.hidden||dialog.open)return;const pin=currentSession();if(!pin)return;
 reset();session=pin;dialog.showModal();loadAll();
};
$('Close').onclick=()=>{if(!working)dialog.close();};
dialog.addEventListener('cancel',e=>{if(working)e.preventDefault();});
dialog.addEventListener('close',reset);
$('Search').oninput=onFilterChange;
$('Type').onchange=onFilterChange;
$('DateMode').onchange=()=>{
 updateDateFields();
 if($('DateMode').value==='day'&&!$('Day').value)$('Day').value=colombiaDay(new Date());
 onFilterChange();
};
for(const id of ['Day','From','To'])$(id).onchange=onFilterChange;
$('Clear').onclick=()=>{clearFilterValues();onFilterChange();};
$('Refresh').onclick=()=>loadAll();$('Excel').onclick=download;
$('Prev').onclick=()=>{page--;render();};$('Next').onclick=()=>{page++;render();};
$('RemoveSelected').onclick=()=>remove(false);$('RemoveAll').onclick=()=>remove(true);
$('Permissions').onclick=openPermissions;$('HidePermissions').onclick=()=>{$('PermissionBox').hidden=true;};
$('UserSearch').oninput=renderUsers;$('Restore').onclick=restore;
setInterval(()=>{if(dialog.open&&(main.hidden||!session||currentSession()!==session))dialog.close();},1000);
})();
