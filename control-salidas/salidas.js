'use strict';
/* R12.6 — eliminación de vista, persistente y auditada. */
function ctArchiveUI({module,client,getPin,getAdmin,labels,refresh}){
 let state={rights:[],hidden:{}},ready=false,working=false,revision=0,loadSerial=0;
 const reset=()=>{revision++;loadSerial++;state={rights:[],hidden:{}};ready=false;working=false};
 const call=async(action,data={})=>{const r=await client.rpc('ct_r126_archive',{p_pin:getPin(),p_module:module,p_action:action,p_data:data});if(r.error)throw Error(r.error.message);return r.data};
 const load=async()=>{const token=getPin(),rev=revision,serial=++loadSerial;ready=false;try{const next=await call('state');if(rev!==revision||serial!==loadSerial||token!==getPin())return;state={rights:Array.isArray(next?.rights)?next.rights:[],hidden:next?.hidden||{}};ready=true;}catch(e){if(rev!==revision||serial!==loadSerial||token!==getPin())return;state={rights:[],hidden:state.hidden};console.warn('R12.6: '+e.message)}};
 const visible=(scope,key)=>!(state.hidden[scope]||[]).includes(String(key));
 const can=scope=>ready&&state.rights.includes(scope);
 const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n};
 const button=(label,fn)=>{const b=el('button',label);b.type='button';b.className='danger ctArchiveButton';b.onclick=fn;return b};
 const archive=async(scope,keys,source=false,detail='')=>{keys=[...new Set(keys.map(String))];if(!can(scope)||working||!keys.length)return;if(!confirm(source?'ANULAR EN ORIGEN '+keys.length+' registro(s) de '+labels[scope]+'? Esto puede cambiar otros módulos, indicadores y cruces. Se guarda evidencia de auditoría.':'Retirar '+keys.length+' registro(s) de '+labels[scope]+(detail?' · '+detail:'')+'? Los datos originales se conservan.'))return;const motivo=prompt('Motivo obligatorio (mínimo 3 caracteres):');if(!motivo||motivo.trim().length<3)return;if(prompt('Escriba '+(source?'ANULAR':'ELIMINAR')+' para confirmar')!==(source?'ANULAR':'ELIMINAR'))return;const rev=revision,credential=getPin();working=true;try{const r=await call(source?'delete_source':'archive',{scope,keys,motivo});if(rev!==revision||credential!==getPin())return;await load();if(rev!==revision||credential!==getPin())return;await refresh();if(rev===revision&&credential===getPin())alert((source?'Registros anulados en origen: ':'Registros retirados: ')+r.count)}catch(e){if(rev===revision&&credential===getPin())alert(e.message)}finally{if(rev===revision)working=false}};
 const controls=(host,scope,keys,source=false)=>{host.querySelector('.ctArchiveTools')?.remove();if(!can(scope)||!keys.length)return;const box=el('div');box.className='ctArchiveTools';box.append(button('Eliminar registros de esta vista ('+keys.length+')',()=>archive(scope,keys)));if(source)box.append(button('Anular registros en origen',()=>archive(scope,keys,true)));host.prepend(box)};
 const admin=async(host)=>{host.querySelector('.ctArchiveAdmin')?.remove();if(!getAdmin())return;const box=el('section');box.className='ctArchiveAdmin';box.append(el('h3','Permisos de eliminación por pestaña'));host.append(box);try{const list=await call('users');for(const u of list){const row=el('div');row.className='ctArchiveUser';row.append(el('strong',u.name));const checks={};for(const [scope,label] of Object.entries(labels)){const l=el('label'),c=el('input');c.type='checkbox';c.checked=u.scopes.includes(scope);l.append(c,document.createTextNode(' '+label));row.append(l);checks[scope]=c}row.append(button('Guardar permisos',async()=>{try{await call('grant',{id:u.id,scopes:Object.keys(checks).filter(k=>checks[k].checked)});alert('Permisos guardados')}catch(e){alert(e.message)}}));box.append(row)}const restore=el('div');for(const [scope,label] of Object.entries(labels))restore.append(button('Restaurar vista: '+label,async()=>{if(!confirm('Restaurar todos los registros retirados de '+label+'?'))return;try{await call('restore',{scope});await load();await refresh();alert('Vista restaurada')}catch(e){alert(e.message)}}));box.append(restore)}catch(e){box.append(el('p',e.message))}};
 return {load,visible,can,archive,controls,admin,reset};
}

const $=id=>document.getElementById(id), db=supabase.createClient(APP_CONFIG.SUPABASE_URL,APP_CONFIG.SUPABASE_ANON_KEY,{auth:{persistSession:false}}), key='ct_salidas_pin_r112';
let pin='', rights={}, rows=[], busy=false, generation=0, refreshTimer;
let returnState="PENDIENTE",returnBusy=false,returnRevision=0;
let crossRows=[],crossBusy=false,crossReady=false,crossError='',crossUpdated=''; const crossTabs=['asignar','retorno','custodias','retraso-ruta','retraso'];
const fmt=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Bogota',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
const parts=r=>{const [d,t]=fmt.format(new Date(r.creado)).split(' ');return {d,t,h:Number(t.slice(0,2))}};
const node=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e};
const status=t=>$('status').textContent=t;
async function rpc(action,data={},credential=pin){const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),20000);let response;try{response=await db.rpc('ct_salidas_api',{p_pin:credential,p_action:action,p_data:data}).abortSignal(controller.signal);}finally{clearTimeout(timer)}const {data:result,error}=response;if(error)throw Error(error.message);return result;}
function logout(message='Sesión cerrada'){closeCrew();archive.reset();returnState='PENDIENTE';generation++;clearInterval(refreshTimer);crossRows=[];crossReady=false;crossError='';crossUpdated='';for(const t of crossTabs){$('cross-'+t).replaceChildren();$('count-'+t).textContent='—';$('info-'+t).textContent='';}pin='';rights={};rows=[];try{sessionStorage.removeItem(key)}catch(_){}$('work').hidden=true;$('auth').hidden=false;$('pin').value='';for(const id of ['ruta','users','daily','hours','roads'])$(id).replaceChildren();$('register').reset();status(message);}
let loginBusy=false;
async function login(p){if(loginBusy)return; p=String(p||'').trim();const msg=$('auth-message'),btn=$('login').querySelector('button');if(!p){msg.textContent='Escribe tu PIN.';return;}loginBusy=true;btn.disabled=true;msg.textContent='Validando acceso con Supabase…';try{const r=await rpc('rights',{},p);if(!r?.can_view)throw Error('Sin permiso de acceso a CONTROL SALIDAS');archive.reset();pin=p;rights=r;try{sessionStorage.setItem(key,p)}catch(_){}$('auth').hidden=true;$('work').hidden=false;$('who').textContent='● '+(rights.name||'Usuario')+' · Sesión activa';applyRights();const first=tabs.find(t=>allowed(t))||(rights.is_admin?'admin':null);if(!first)throw Error('No tienes pestañas autorizadas. Solicita al administrador revisar tus permisos.');show(first);$('pin').value='';msg.textContent='';await refresh();clearInterval(refreshTimer);if(pin)refreshTimer=setInterval(refresh,15000);}catch(e){const reason=e?.message||'Error desconocido';try{logout(reason)}catch(_){pin='';rights={};clearInterval(refreshTimer);$('work').hidden=true;$('auth').hidden=false;}msg.textContent='No se pudo ingresar: '+reason;}finally{loginBusy=false;btn.disabled=false;}}

const tabs=['form','ruta','asignar','chart','retorno','custodias','retraso-ruta','retraso'];
const archive=ctArchiveUI({module:'salidas',client:db,getPin:()=>pin,getAdmin:()=>rights.is_admin,labels:{ruta:'Viajes en ruta',asignar:'Viajes por asignar',chart:'Gráfico',retorno_pendiente:'Retorno · Pendientes',retorno_retornado:'Retorno · Retornos',retorno_utilizada:'Retorno · Utilizadas',custodias:'Posibles custodias','retraso-ruta':'Retraso en salidas a ruta',retraso:'Retraso'},refresh:async()=>{await refresh();await refreshCross()}});
const crossScope=t=>t==='retorno'?'retorno_'+returnState.toLowerCase():t;
const crossKey=r=>JSON.stringify([String(r.transporte),r.hora_salidas?new Date(r.hora_salidas).toISOString():null]);

const allowed=(t,mode='view')=>!!rights.is_admin||rights.tabs?.[t]?.[mode]===true;
function applyRights(){if(crewTab&&!allowed(crewTab))closeCrew();for(const b of document.querySelectorAll('[data-tab]'))b.hidden=b.dataset.tab==='admin'?!rights.is_admin:!allowed(b.dataset.tab);$('register').hidden=!allowed('form','modify');$('readonly').hidden=allowed('form','modify');for(const b of document.querySelectorAll('[data-cross-refresh]'))b.hidden=!allowed(b.closest('[data-panel]').dataset.panel,'modify');const active=document.querySelector('[data-tab][aria-selected=true]')?.dataset.tab;if(active&&!(active==='admin'?rights.is_admin:allowed(active)))show(tabs.find(t=>allowed(t))||'admin');}

function show(tab){if(tab==='admin'?!rights.is_admin:!allowed(tab))return;closeCrew();document.querySelectorAll('[data-panel]').forEach(e=>e.hidden=e.dataset.panel!==tab);document.querySelectorAll('[data-tab]').forEach(e=>e.setAttribute('aria-selected',String(e.dataset.tab===tab)));if(tab==='admin'){loadUsers().catch(e=>status(e.message));archive.admin(document.querySelector('[data-panel=admin]'));}if(crossTabs.includes(tab)){crossRows=[];crossReady=false;crossError='';renderCross();refreshCross();}}
async function refresh(){if(!pin||busy)return;busy=true;const g=generation;try{const r=await rpc('rights');if(g!==generation)return;if(!r.can_view){logout('Permiso revocado');return;}rights=r;applyRights();const all=[];for(let offset=0;;offset+=500){const page=await rpc('list',{offset});if(g!==generation)return;if(!Array.isArray(page))throw Error('Respuesta inválida');all.push(...page);if(page.length<500)break;}rows=Array.from(new Map(all.map(r=>[r.id,r])).values());await archive.load();if(g!==generation)return;render();status('Actualizado '+new Date().toLocaleTimeString('es-CO',{timeZone:'America/Bogota'}));}catch(e){if(g===generation){if(/PIN inválido|Sin permiso/.test(e.message))logout(e.message);else status('No se pudo actualizar: '+e.message);}}finally{busy=false;}}
const f=$('register').elements;f.transporte.oninput=()=>f.transporte.value=f.transporte.value.replace(/\D/g,'').slice(0,10);f.viaje.oninput=()=>f.viaje.value=f.viaje.value.toUpperCase().replace(/[^A-Z0-9 ]/g,'');f.placa.oninput=()=>f.placa.value=f.placa.value.toUpperCase().replace(/[^A-Z0-9]/g,'').replace(/^CO/,'');
/* R2 — Tripulación opcional: nombres en mayúsculas y estado visible del guardado. */
const crewForm=$('register'), crewAux=$('crew-aux-list'), crewDialog=$('crew-dialog');
const CREW_MAX_AUX=30;
let crewRequest=0,crewTab=null;
let savingTrip=false;
const crewName=value=>String(value??'').toLocaleUpperCase('es-CO');
function tripMessage(text,kind=''){
 const message=$('save-trip-message');message.textContent=text;message.dataset.kind=kind;
}
function upperNameField(el){
 if(!el||!['conductor','rr','auxiliar'].includes(el.name))return;
 const original=el.value,upper=crewName(original);
 if(original===upper)return;
 const start=el.selectionStart,end=el.selectionEnd;
 el.value=upper;
 if(typeof el.setSelectionRange==='function'&&start!=null&&end!=null){
  try{el.setSelectionRange(crewName(original.slice(0,start)).length,crewName(original.slice(0,end)).length)}catch(_){}
 }
}
crewForm.addEventListener('input',ev=>{if(!ev.isComposing)upperNameField(ev.target)});
crewForm.addEventListener('compositionend',ev=>upperNameField(ev.target));
crewForm.addEventListener('invalid',ev=>{
 if(savingTrip)return;
 const label={transporte:'TRANSPORTE (10 dígitos)',viaje:'VIAJE',placa:'PLACA',conductor:'CONDUCTOR',rr:'RR',auxiliar:'AUXILIAR'}[ev.target.name]||'el formulario';
 tripMessage('Revisa '+label+': '+(ev.target.validationMessage||'dato inválido'),'error');
},true);

function updateAuxControls(){
 const list=[...crewAux.querySelectorAll('.crew-aux-row')];
 list.forEach((row,i)=>{
  const input=row.querySelector('input');
  input.setAttribute('aria-label','Auxiliar '+(i+1));
  input.placeholder='Nombre del auxiliar '+(i+1);
  const remove=row.querySelector('.crew-remove');
  if(remove)remove.setAttribute('aria-label','Quitar auxiliar '+(i+1));
 });
 $('crew-add').disabled=list.length>=CREW_MAX_AUX;
}
function addAuxiliary(){
 if(savingTrip||crewAux.querySelectorAll('.crew-aux-row').length>=CREW_MAX_AUX)return;
 const row=node('div');row.className='crew-aux-row';
 const input=node('input');input.type='text';input.name='auxiliar';input.maxLength=160;input.autocomplete='off';input.autocapitalize='characters';
 const remove=button('−',()=>{if(!savingTrip){row.remove();updateAuxControls()}},'crew-remove');
 remove.title='Quitar este auxiliar';row.append(input,remove);crewAux.append(row);updateAuxControls();input.focus();
}
$('crew-add').onclick=addAuxiliary;
crewForm.addEventListener('reset',()=>{
 const list=[...crewAux.querySelectorAll('.crew-aux-row')];
 list.slice(1).forEach(row=>row.remove());updateAuxControls();tripMessage('');
});
updateAuxControls();
function collectCrew(){
 return {conductor:crewName(crewForm.querySelector('input[name="conductor"]')?.value).trim(),
  rr:crewName(crewForm.querySelector('input[name="rr"]')?.value).trim(),
  auxiliares:[...crewAux.querySelectorAll('input[name="auxiliar"]')].map(el=>crewName(el.value).trim()).filter(Boolean)};
}
function hasCrew(c){return !!(c.conductor||c.rr||c.auxiliares.length)}
async function crewRpc(action,data,credential=pin){
 const controller=new AbortController(), timer=setTimeout(()=>controller.abort(),20000);
 try{
  const {data:out,error}=await db.rpc('ct_salidas_tripulacion_r1',{p_pin:credential,p_action:action,p_data:data}).abortSignal(controller.signal);
  if(error){
   const message=error.message||'No se pudo completar la consulta';
   if(error.code==='PGRST202'||/Could not find the function|schema cache/i.test(message))throw Error('La API de tripulación no está disponible. Ejecuta el SQL R2 en Supabase y recarga.');
   throw Error(message+(error.code?' ['+error.code+']':''));
  }
  return out;
 }finally{clearTimeout(timer)}
}
function closeCrew(){
 crewRequest++;crewTab=null;
 if(crewDialog.open)crewDialog.close();
 $('crew-title').textContent='Tripulación';$('crew-context').textContent='';$('crew-body').replaceChildren();
}
$('crew-close').onclick=closeCrew;
crewDialog.addEventListener('cancel',ev=>{ev.preventDefault();closeCrew()});
crewDialog.addEventListener('click',ev=>{if(ev.target===crewDialog){const r=crewDialog.getBoundingClientRect();if(ev.clientX<r.left||ev.clientX>r.right||ev.clientY<r.top||ev.clientY>r.bottom)closeCrew()}});
function showCrewDetails(out){
 const host=$('crew-body');host.replaceChildren();
 if(!out?.found){
  host.append(node('p','Sin tripulación registrada para esta salida.'));
  return;
 }
 const dl=node('dl');dl.className='crew-details';
 for(const [label,value] of [['CONDUCTOR',out.conductor],['RR',out.rr]]){
  const block=node('div');block.append(node('dt',label),node('dd',crewName(value).trim()||'Sin registrar'));dl.append(block);
 }
 const block=node('div');block.append(node('dt','AUXILIAR / AUXILIARES'));
 const dd=node('dd'),names=Array.isArray(out.auxiliares)?out.auxiliares.filter(v=>typeof v==='string'&&v.trim()):[];
 if(names.length){const list=node('ul');for(const name of names)list.append(node('li',crewName(name)));dd.append(list)}
 else dd.textContent='Sin registrar';
 block.append(dd);dl.append(block);host.append(dl);
}
async function openCrew(tab,r){
 if(!pin||!allowed(tab)||!['ruta','retorno'].includes(tab))return;
 const token=++crewRequest,g=generation,credential=pin;
 crewTab=tab;$('crew-title').textContent='Tripulación · '+r.transporte;
 $('crew-context').textContent=[r.viaje,r.placa,tab==='retorno'&&r.hora_salidas?crossTime(r.hora_salidas):tab==='ruta'&&r.creado?crossTime(r.creado):''].filter(Boolean).join(' · ');
 $('crew-body').replaceChildren(node('p','Consultando tripulación…'));
 if(!crewDialog.open)crewDialog.showModal();
 if(tab==='retorno'&&!r.hora_salidas){$('crew-body').replaceChildren(node('p','No hay una hora de salida vinculada a este transporte.'));return}
 try{
  const out=await crewRpc(tab==='ruta'?'get_ruta':'get_retorno',
   tab==='ruta'?{id:String(r.id)}:{transporte:String(r.transporte),hora_salidas:r.hora_salidas},credential);
  if(token!==crewRequest||g!==generation||credential!==pin||!crewDialog.open||!allowed(tab))return;
  if(typeof out?.found!=='boolean')throw Error('Respuesta de tripulación inválida');
  showCrewDetails(out);
 }catch(err){
  if(token!==crewRequest||g!==generation||credential!==pin||!crewDialog.open||!allowed(tab))return;
  $('crew-body').replaceChildren(node('p','No se pudo consultar la tripulación: '+(err?.message||'Error de conexión')));
 }
}
function crewTransport(tab,r){
 const b=button(String(r.transporte??'—'),()=>openCrew(tab,r),'crew-transport');
 b.title='Consultar tripulación';b.setAttribute('aria-label','Consultar tripulación del transporte '+r.transporte);return b;
}

$('register').append(button('Limpiar formulario',()=>{if(!savingTrip)$('register').reset()}));
$('register').onsubmit=async e=>{
 e.preventDefault();
 const b=$('save-trip')||e.target.querySelector('button[type="submit"]');
 if(savingTrip)return;
 if(!pin||!allowed('form','modify')){tripMessage('No tienes una sesión con permiso para registrar salidas.','error');return}
 if(!b){tripMessage('La versión del formulario no coincide. Recarga con Ctrl+F5.','error');return}
 const g=generation,credential=pin;
 savingTrip=true;b.disabled=true;b.textContent='GUARDANDO…';
 tripMessage('Guardando viaje en Supabase…','pending');
 // Mientras se realiza la solicitud, conserva los valores enviados.
 const inputStates=[...crewForm.querySelectorAll('input')].map(el=>[el,el.readOnly]);
 inputStates.forEach(([el])=>{el.readOnly=true});
 try{
  if(!crewForm.querySelector('input[name="conductor"]')||!crewForm.querySelector('input[name="rr"]')){
   throw Error('La versión del formulario no coincide. Recarga con Ctrl+F5.');
  }
  const data={transporte:f.transporte.value,viaje:f.viaje.value.trim().replace(/ +/g,' '),placa:'CO'+f.placa.value};
  const crew=collectCrew();
  if(!/^\d{10}$/.test(data.transporte)||!data.viaje||data.placa==='CO')throw Error('Completa TRANSPORTE, VIAJE y PLACA.');
  if([crew.conductor,crew.rr,...crew.auxiliares].some(n=>n.length>160))throw Error('Máximo 160 caracteres por nombre.');
  if(hasCrew(crew)){
    const out=await crewRpc('add',{...data,...crew},credential);
    if(out?.ok!==true)throw Error('No se confirmó el guardado. Consulta Viajes en ruta antes de repetir.');
  }else{
    const out=await rpc('add',data,credential);
    if(out?.ok===false||out?.success===false)throw Error(out.error||out.message||'Control Salidas rechazó el registro.');
  }
  if(g!==generation||credential!==pin)return;
  e.target.reset();
  tripMessage('✓ VIAJE GUARDADO CORRECTAMENTE · '+data.transporte,'success');
  status('Viaje guardado correctamente');
  // No depende de que se complete la actualización de las tablas para mostrar el éxito.
  void refresh();
 }catch(err){
  if(g!==generation||credential!==pin)return;
  const reason=err?.name==='AbortError'?'No se recibió confirmación. Consulta Viajes en ruta antes de volver a guardar.':(err?.message||'Error de conexión.');
  tripMessage('NO SE PUDO CONFIRMAR EL REGISTRO: '+reason,'error');
  status(reason);
 }finally{
  inputStates.forEach(([el,previous])=>{el.readOnly=previous});
  savingTrip=false;b.disabled=false;b.textContent='GUARDAR VIAJE';updateAuxControls();
 }
};
function table(headers,body){const wrap=node('div');wrap.className='tablewrap';const t=node('table'),th=node('thead'),tr=node('tr');headers.forEach(h=>tr.append(node('th',h)));th.append(tr);t.append(th);const tb=node('tbody');body.forEach(r=>{const tr=node('tr');r.forEach(v=>{const td=node('td');if(v instanceof Node)td.append(v);else td.textContent=v??'';tr.append(td)});tb.append(tr)});t.append(tb);wrap.append(t);return wrap;}
function exportRows(list){const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(list.map(r=>({Transporte:r.transporte,Viaje:r.viaje,Placa:r.placa,...(r.estado==='ruta'?{'Placa documento':r.placa_documento||''}:{}),Fecha:parts(r).d,Hora:parts(r).t,Usuario:r.usuario,Estado:r.estado}))), 'Historial');XLSX.writeFile(wb,'Control-Salidas.xlsx');}
function button(t,fn,cls=''){const b=node('button',t);b.type='button';b.className=cls;b.onclick=fn;return b;}
async function remove(list){if(!rights.is_admin||!list.length)return;if(!confirm('Eliminar '+list.length+' registro(s) del historial visible? Se conservará auditoría.'))return;const reason=prompt('Motivo obligatorio de eliminación:');if(!reason||reason.trim().length<3)return;const credential=prompt('Confirma con tu PIN de administrador:');if(!credential)return;try{const r=await rpc('rights',{},credential);if(!r.is_admin||r.name!==rights.name)throw Error('Se requiere el PIN del administrador de esta sesión');if(!confirm('Descargar respaldo Excel y confirmar eliminación?'))return;exportRows(list);await rpc('delete',{ids:list.map(r=>r.id),motivo:reason},credential);await refresh();status('Eliminación registrada en auditoría.');}catch(e){status(e.message)}}
async function editRecord(r){if(!allowed(r.estado,'modify'))return;const transporte=prompt('Transporte (10 dígitos)',r.transporte);if(transporte===null)return;const viaje=prompt('Viaje',r.viaje);if(viaje===null)return;const placa=prompt('Placa',r.placa);if(placa===null)return;try{await rpc('edit',{id:r.id,transporte,viaje:viaje.trim().toUpperCase(),placa:placa.trim().toUpperCase()});await refresh();status('Registro actualizado');}catch(e){status(e.message)}}
function renderList(state){const root=$(state),list=rows.filter(r=>r.estado===state&&archive.visible(state,r.id));const selected=new Set(Array.from(root.querySelectorAll('input[data-record]:checked'),c=>c.dataset.record));const actions=node('div');actions.className='actions';actions.append(node('strong',list.length+' registros'),button('Descargar Excel',()=>exportRows(list)));if(archive.can(state)){actions.append(button('Eliminar seleccionados',()=>archive.archive(state,list.filter(r=>selected.has(r.id)).map(r=>r.id)),'danger'),button('Eliminar historial de esta pestaña',()=>archive.archive(state,list.map(r=>r.id)),'danger'),button('Anular seleccionados en origen',()=>archive.archive(state,list.filter(r=>selected.has(r.id)).map(r=>r.id),true),'danger'),button('Anular todo en origen',()=>archive.archive(state,list.map(r=>r.id),true),'danger'));}const headers=['Transporte','Viaje','Placa',...(state==='ruta'?['Placa documento']:[]),'Fecha','Hora','Usuario'];if(archive.can(state))headers.push('Seleccionar','Acción');if(allowed(state,'modify'))headers.push('Modificar');const body=list.map(r=>{const {d,t}=parts(r),cells=[state==='ruta'?crewTransport('ruta',r):r.transporte,r.viaje,r.placa,...(state==='ruta'?[r.placa_documento||'—']:[]),d,t,r.usuario];if(archive.can(state)){const c=node('input');c.type='checkbox';c.dataset.record=r.id;c.checked=selected.has(r.id);c.onchange=()=>c.checked?selected.add(r.id):selected.delete(r.id);cells.push(c,button('Eliminar',()=>archive.archive(state,[r.id]),'danger'));}if(allowed(state,'modify'))cells.push(button('Editar',()=>editRecord(r)));return cells});root.replaceChildren(actions,list.length?table(headers,body):node('p',state==='asignar'?'Sin viajes por asignar. Configuración pendiente.':'Sin viajes registrados.'));}
function renderChart(){const day=$('day').value,month=$('month').value,year=$('year').value,plate=$('plate').value.trim().toUpperCase(),trip=$('trip').value.trim().toUpperCase();const list=rows.filter(r=>{const {d}=parts(r),[y,m,dd]=d.split('-').map(Number);return r.estado==='ruta'&&archive.visible('chart',r.id)&&(!day||dd===+day)&&(!month||m===+month)&&(!year||y===+year)&&(!plate||r.placa.includes(plate))&&(!trip||r.viaje.includes(trip));});archive.controls(document.querySelector('[data-panel=chart]'),'chart',list.map(r=>r.id));const counts=Array(24).fill(0), daily=new Map();list.forEach(r=>{const {d,h}=parts(r);counts[h]++;if(!daily.has(d))daily.set(d,Array(24).fill(0));daily.get(d)[h]++});const sum=(a,b)=>counts.slice(a,b).reduce((s,n)=>s+n,0);$('roads').replaceChildren(...[['Antes de 06:00',sum(0,6),'#4cc4b0'],['06:00 a 07:59',sum(6,8),'#fcd039'],['Desde 08:00',sum(8,24),'#ff7777']].map(([t,v,c])=>{const e=node('div');e.className='road';e.style.setProperty('--c',c);e.append(node('strong',v),node('span',t));return e}));$('chartTotal').textContent=list.length+' viajes en el periodo filtrado';$('hours').replaceChildren(...counts.map((v,h)=>{const e=node('div');e.className='column';const bar=node('i');bar.style.height=(v/Math.max(1,...counts)*150)+'px';e.append(node('span',v),bar,node('small',String(h).padStart(2,'0')+':00'));return e}));$('daily').replaceChildren(table(['Fecha',...counts.map((_,h)=>String(h).padStart(2,'0')+':00'),'Total'],[...daily.entries()].sort((a,b)=>b[0].localeCompare(a[0])).map(([d,a])=>[d,...a,a.reduce((s,n)=>s+n,0)])));}
function render(){for(const t of ['ruta']){if(allowed(t))renderList(t);else $(t).replaceChildren();}if(allowed('chart'))renderChart();if(crossTabs.includes(document.querySelector('[data-tab][aria-selected=true]')?.dataset.tab))refreshCross();}
async function loadUsers(){const list=await rpc('users');const labels=['Registro','En ruta','Por asignar','Gráfico','Retorno','Custodias','Retraso a ruta','Retraso'];$('users').replaceChildren(table(['Usuario',...labels,'Acción'],list.map(u=>{const controls={};const cells=tabs.map(t=>{const box=node('div');box.className='permPair';const v=node('input'),m=node('input');v.type=m.type='checkbox';v.checked=u.admin||!!u.tabs?.[t]?.view;m.checked=u.admin||!!u.tabs?.[t]?.modify;v.disabled=m.disabled=!!u.admin;m.disabled=!!u.admin||!v.checked;v.onchange=()=>{m.disabled=!v.checked;if(!v.checked)m.checked=false};for(const [label,c] of [['Ver',v],['Modificar',m]]){const l=node('label');l.append(c,document.createTextNode(label));box.append(l)}controls[t]={v,m};return box});const b=button('Guardar',async()=>{try{await rpc('permissions',{id:u.id,tabs:Object.fromEntries(tabs.map(t=>[t,{view:controls[t].v.checked,modify:controls[t].v.checked&&controls[t].m.checked}]))});status('Permisos actualizados');}catch(e){status(e.message)}});b.disabled=u.admin;return [u.name,...cells,b]})));}
function duration(a,b){if(!a||!b)return 'SIN CÁLCULO';const diff=Math.round((new Date(b)-new Date(a))/1000);if(!Number.isFinite(diff))return 'SIN CÁLCULO';const n=Math.abs(diff),d=Math.floor(n/86400),pad=x=>String(x).padStart(2,'0');return (diff<0?'−':'')+d+(d===1?' DÍA ':' DÍAS ')+pad(Math.floor(n/3600)%24)+':'+pad(Math.floor(n/60)%60)+':'+pad(n%60);}
const crossTime=value=>value?fmt.format(new Date(value)):'—';
function crossList(tab){if(!allowed(tab)||tab!==document.querySelector('[data-tab][aria-selected=true]')?.dataset.tab)return [];return crossRows.filter(r=>(tab==='retorno'?r.estado_retorno===returnState:['asignar','custodias'].includes(tab)?!r.hora_salidas:true)&&archive.visible(crossScope(tab),crossKey(r)));}
function crossFiltered(tab){const q=document.querySelector(`[data-cross-filter="${tab}"]`).value.trim().toUpperCase();return crossList(tab).filter(r=>!q||[r.transporte,r.viaje,r.placa,r.placa_fisica,r.origen].some(v=>String(v??'').toUpperCase().includes(q)));}
function crossColumns(tab){return ['Transporte','Viaje','Placa',...(tab==='retorno'?['Placa física','Salida Control Salidas','Origen','Estado de retorno']:['asignar','custodias'].includes(tab)?['Placa física','Salida Control Porteria','Origen','Estado']:['Salida Control Porteria','Salida Control Salidas','Retraso'])];}
function crossCells(tab,r){const base=[r.transporte,r.viaje,r.placa];if(tab==='retorno')return [...base,r.placa_fisica||'—',crossTime(r.hora_salidas),r.origen||'FACTURAS',(r.estado_retorno==='PENDIENTE'?(r.retorno_confirmado===true?'RETORNO CONFIRMADO · CHECKIN PENDIENTE':'RETORNO PENDIENTE'):(r.estado_retorno||'PENDIENTE'))];if(['asignar','custodias'].includes(tab))return [...base,r.placa_fisica||'—',crossTime(r.hora_porteria),r.origen||'CONTROL PORTERIA','PENDIENTE DE REGISTRO'];return [...base,crossTime(r.hora_porteria),crossTime(r.hora_salidas),duration(r.hora_porteria,r.hora_salidas)];}
// R2: eliminación individual de Viajes por asignar. Permiso R12.6 por pestaña.
function canDeleteAsignar(){
 return crossReady && !crossError && allowed('asignar','view') && archive.can('asignar');
}
function eliminarAsignarButton(r){
 const dt=String(r.transporte), key=crossKey(r);
 const b=button('Eliminar',async()=>{
  if(!canDeleteAsignar() || !crossList('asignar').some(x=>crossKey(x)===key))return;
  b.disabled=true;
  try{
   // La RPC existente valida de nuevo el permiso y conserva la auditoría.
   // false = retiro de vista, nunca anulación en origen.
   await archive.archive('asignar',[key],false,'DT '+dt);
   renderCross();
  }finally{b.disabled=false}
 },'danger ctArchiveButton');
 b.title='Retirar únicamente el DT '+dt+' de Viajes por asignar';
 b.setAttribute('aria-label','Eliminar DT '+dt);
 return b;
}
function renderCross(){for(const tab of crossTabs){if(!allowed(tab)||tab!==document.querySelector('[data-tab][aria-selected=true]')?.dataset.tab){$('count-'+tab).textContent='—';$('cross-'+tab).replaceChildren();continue;}if(tab==='retorno'){for(const b of document.querySelectorAll('[data-return-state]')){b.setAttribute('aria-pressed',String(b.dataset.returnState===returnState));b.textContent=({PENDIENTE:'Pendientes',RETORNADO:'Retornos',UTILIZADA:'Utilizadas'})[b.dataset.returnState]+' ('+crossRows.filter(r=>r.estado_retorno===b.dataset.returnState&&archive.visible('retorno_'+b.dataset.returnState.toLowerCase(),crossKey(r))).length+')';}}const all=crossList(tab),list=crossFiltered(tab);$('count-'+tab).textContent=crossReady?String(all.length):'—';const info=$('info-'+tab);info.textContent=crossError?'No se pudo consultar: '+crossError+(crossReady?' · Última consulta: '+crossUpdated:''):crossReady?`${list.length} de ${all.length} transportes · Actualizado ${crossUpdated} · Hora Colombia`:'Consultando fuentes…';const panel=document.querySelector(`[data-panel="${tab}"]`);if(panel.hidden)continue;if(tab==='asignar'&&crossReady&&!crossError&&rights.is_admin&&!archive.can('asignar'))info.textContent+=' · Permiso de eliminación no disponible; revisar Permisos R12.6.';archive.controls(panel,crossScope(tab),crossReady&&!crossError?list.map(crossKey):[]);const root=$('cross-'+tab);if(!crossReady){root.replaceChildren(node('p',crossError?'Consulta no disponible.':'Consultando…'));continue;}if(!list.length){root.replaceChildren(node('p','Sin transportes en esta vista.'));continue;}const individual=tab==='asignar'&&canDeleteAsignar();const columns=crossColumns(tab);if(individual)columns.push('Acción');const t=table(columns,list.map(r=>{const cells=crossCells(tab,r);if(tab==='retorno')cells[0]=crewTransport('retorno',r);if(tab==='retorno'&&r.estado_retorno==='PENDIENTE'&&allowed('retorno','modify'))cells[cells.length-1]=returnButtons(r);if(individual)cells.push(eliminarAsignarButton(r));return cells}));if(tab==='retorno'){for(const tr of t.querySelectorAll('tbody tr'))tr.lastElementChild.style.color=returnState==='PENDIENTE'?'#ff7777':returnState==='RETORNADO'?'#4cc4b0':'#91d5f9';}if(['retraso','retraso-ruta'].includes(tab))for(const tr of t.querySelectorAll('tbody tr')){const td=tr.lastElementChild;td.classList.add(td.textContent==='SIN CÁLCULO'?'cross-muted':td.textContent.startsWith('−')?'cross-negative':'cross-positive');}root.replaceChildren(t);}}
async function refreshCross(){const tab=document.querySelector('[data-tab][aria-selected=true]')?.dataset.tab;if(!pin||crossBusy||document.hidden||!crossTabs.includes(tab)||!allowed(tab)||(tab==='retorno'&&returnBusy))return;crossBusy=true;const g=generation,rv=returnRevision;try{const {data,error}=await (tab==='retorno'?db.rpc('ct_r125_api',{p_pin:pin,p_action:'returns'}):db.rpc('ct_salidas_cruce_r116',{p_pin:pin,p_tab:tab}));if(g!==generation||tab!==document.querySelector('[data-tab][aria-selected=true]')?.dataset.tab||(tab==='retorno'&&rv!==returnRevision))return;if(error)throw Error(error.message);if(!Array.isArray(data))throw Error('Respuesta de cruce inválida');crossRows=data;crossReady=true;crossError='';crossUpdated=new Date().toLocaleTimeString('es-CO',{timeZone:'America/Bogota'});}catch(e){if(g===generation&&(tab!=='retorno'||rv===returnRevision))crossError=e.message;}finally{crossBusy=false;if(g===generation){const current=document.querySelector('[data-tab][aria-selected=true]')?.dataset.tab;if((current!==tab&&crossTabs.includes(current))||(current==='retorno'&&rv!==returnRevision&&!returnBusy))refreshCross();else renderCross();}}}
document.querySelectorAll('[data-cross-refresh]').forEach(b=>b.onclick=refreshCross);
document.querySelectorAll('[data-cross-filter]').forEach(i=>i.oninput=renderCross);
document.querySelectorAll('[data-cross-export]').forEach(b=>b.onclick=()=>{if(!allowed(b.dataset.crossExport)||!crossReady||crossError)return status('Actualiza el cruce antes de descargar.');const tab=b.dataset.crossExport;const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([crossColumns(tab),...crossFiltered(tab).map(r=>crossCells(tab,r))]),'Cruce');XLSX.writeFile(wb,'Control-Salidas-'+tab+'.xlsx');});
$('print-retorno').onclick=()=>{if(!allowed('retorno')||!crossReady||crossError)return status('Actualiza el cruce antes de imprimir.');const panel=node('section');panel.id='return-print';panel.append(node('h2','CD GIRARDOTA · RETORNO PARA CHECKIN'),node('p','Hora Colombia · '+crossUpdated),table(crossColumns('retorno'),crossFiltered('retorno').map(r=>crossCells('retorno',r))));document.body.append(panel);try{window.print()}finally{panel.remove()}};
$('login').onsubmit=e=>{e.preventDefault();login($('pin').value)};$('logout').onclick=()=>logout();document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>show(b.dataset.tab));for(let m=1;m<=12;m++){const o=node('option',new Intl.DateTimeFormat('es-CO',{month:'long',timeZone:'UTC'}).format(new Date(Date.UTC(2026,m-1,1))));o.value=m;$('month').append(o)}['day','month','year','plate','trip'].forEach(id=>$(id).oninput=renderChart);$('clearFilters').onclick=()=>{['day','month','year','plate','trip'].forEach(id=>$(id).value='');renderChart()};for(let i=0;i<35;i++){const s=node('span','❄');s.className='flake';s.style.left=(i*37%100)+'%';s.style.fontSize=(9+i%9)+'px';s.style.animationDuration=(8+i%9)+'s';s.style.animationDelay=-(i%13)+'s';$('snow').append(s)}try{const bc=new BroadcastChannel('ct_navigation_logout_v3');bc.onmessage=e=>{if(e.data==='logout')logout()};const old=sessionStorage.getItem(key);if(old)login(old)}catch(_){}

// Los dos pasos se guardan en Supabase: no depende de memoria local ni de una sola sesion.
function returnButtons(r){
 const confirmed=r.retorno_confirmado===true;
 const box=node('div');box.className='ct-return-actions';
 const first=button(confirmed?'RETORNO ✓':'RETORNO',()=>confirmReturnStep(r,'confirm_return'),'ct-return-button'+(confirmed?' ct-return-done':''));
 first.disabled=confirmed||returnBusy||!!crossError;
 first.title=confirmed?'Retorno confirmado; pendiente Checkin':'Confirmar llegada del viaje';
 const second=button('CHECKIN',()=>confirmReturnStep(r,'checkin'),'ct-checkin-button'+(confirmed?' ct-checkin-active':''));
 second.disabled=!confirmed||returnBusy||!!crossError;
 second.title=confirmed?'Confirmar Checkin y enviar placa a Brújula Preventa':'Primero confirme RETORNO';
 box.append(first,second);return box;
}
async function confirmReturnStep(r,action){
 const confirmed=r.retorno_confirmado===true;
 if(returnBusy||crossError||!allowed('retorno','view')||!allowed('retorno','modify')||r.estado_retorno!=='PENDIENTE')return;
 if((action==='confirm_return'&&confirmed)||(action==='checkin'&&!confirmed)||!['confirm_return','checkin'].includes(action))return;
 const question=action==='confirm_return'?'¿Confirmar RETORNO de '+r.transporte+'?':'¿Confirmar CHECKIN de '+r.transporte+' y habilitar la placa '+(r.placa_fisica||r.placa||'')+' en Brújula Preventa?';
 if(!confirm(question))return;
 const g=generation;
 returnBusy=true;returnRevision++;renderCross();
 try{
  const {data,error}=await db.rpc('ct_r125_api',{p_pin:pin,p_action:action,p_data:{transporte:r.transporte,hora_salidas:r.hora_salidas}});
  if(error)throw Error(error.message);
  if(action==='confirm_return'?data?.retorno_confirmado!==true:data?.checkin_confirmado!==true)throw Error('Respuesta no confirmada. Actualice el módulo y consulte nuevamente.');
  if(g!==generation)return;
  if(document.querySelector('[data-tab][aria-selected=true]')?.dataset.tab==='retorno'){
   crossRows=crossRows.map(x=>crossKey(x)===crossKey(r)?(action==='confirm_return'?{...x,retorno_confirmado:true}:{...x,estado_retorno:'RETORNADO',retorno_confirmado:true}):x);
  }
  status(action==='confirm_return'?'RETORNO confirmado. CHECKIN habilitado.':'CHECKIN confirmado. Placa enviada a Brújula Preventa.');
 }catch(e){
  if(g===generation){status(e.message);if(document.querySelector('[data-tab][aria-selected=true]')?.dataset.tab==='retorno')$('info-retorno').textContent=e.message;}
 }finally{
  returnBusy=false;
  if(g===generation){renderCross();await refreshCross();}
 }
}
document.querySelectorAll('[data-return-state]').forEach(b=>b.onclick=()=>{returnState=b.dataset.returnState;renderCross();});
