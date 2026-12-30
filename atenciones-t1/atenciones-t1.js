(()=>{
'use strict';
const $=id=>document.getElementById(id);
const make=(tag,text,cls)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=String(text);if(cls)el.className=cls;return el};
const button=(text,fn,cls='subtle',disabled=false)=>{const el=make('button',text,cls);el.type='button';el.disabled=disabled;el.onclick=fn;return el};
const input=(label,opts={})=>{const el=make('input');Object.assign(el,opts);const l=make('label',label);if(opts.className==='code-input')l.className='code';l.append(el);return [l,el]};
const cell=(tr,val,cls)=>{const td=make('td',undefined,cls);if(val instanceof Node)td.append(val);else td.textContent=val??'—';tr.append(td);return td};
const col=(label,headers)=>{const t=make('table',undefined,'detail-table'),head=make('thead'),r=make('tr');for(const h of headers)r.append(make('th',h));head.append(r);const body=make('tbody');t.append(head,body);const scroll=make('div',undefined,'scroll');scroll.setAttribute('aria-label',label);scroll.append(t);return [scroll,body]};
let db,pin='',rights={},active=[],history=[],view='active',busy=false,logging=false,epoch=0,modal=null,catalog=null,modalSeq=0,timer,authBusy=false;
const fmtDate=t=>{if(!t)return '—';const d=new Date(t);return Number.isFinite(d.getTime())?new Intl.DateTimeFormat('es-CO',{timeZone:'America/Bogota',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(d):'—'};
const clock=t=>{if(!t)return '—';const d=new Date(t);return Number.isFinite(d.getTime())?new Intl.DateTimeFormat('es-CO',{timeZone:'America/Bogota',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(d):'—'};
const duration=(from,to=Date.now())=>{const ms=Number(new Date(to))-Number(new Date(from));if(!Number.isFinite(ms))return '—';const s=Math.max(0,Math.floor(ms/1000));return [Math.floor(s/3600),Math.floor(s/60)%60,s%60].map(x=>String(x).padStart(2,'0')).join(':')};
const fold=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().trim();
const code=s=>String(s??'').toUpperCase().trim();
const qty=v=>{const s=String(v).trim();if(!/^\d+(?:\.\d{1,3})?$/.test(s))throw Error('Ingresa una cantidad válida (máximo 3 decimales).');const n=Number(s);if(!Number.isFinite(n)||n<=0||n>=1e12)throw Error('La cantidad debe ser mayor a cero.');return n};
const qtyText=n=>Number(n).toLocaleString('es-CO',{maximumFractionDigits:3});
const setStatus=(el,t,type='')=>{el.textContent=t;el.className='status'+(type?' '+type:'')};
const errorText=e=>e?.message||String(e);
const initDb=()=>{if(!window.APP_CONFIG?.SUPABASE_URL||!window.APP_CONFIG?.SUPABASE_ANON_KEY||!window.supabase?.createClient)throw Error('No se pudo cargar la conexión a Supabase.');return db||=supabase.createClient(APP_CONFIG.SUPABASE_URL,APP_CONFIG.SUPABASE_ANON_KEY,{auth:{persistSession:false}})};
async function raw(name,arg){const {data,error}=await initDb().rpc(name,arg);if(error)throw Error(error.message);return data}
async function call(action,data={}){const g=epoch,credential=pin;if(!credential||window.ctNavigationSession?.get()!==credential)throw Error('Sesión finalizada. Ingresa nuevamente.');const val=await raw('ct_at1_api_r1',{p_pin:credential,p_action:action,p_data:data});if(g!==epoch||pin!==credential)throw Error('Sesión finalizada.');return val}
function logout(notify=false){epoch++;pin='';rights={};active=[];history=[];catalog=null;modalSeq++;modal=null;busy=false;clearInterval(timer);if($('dialog').open)$('dialog').close();$('main').hidden=true;$('auth').hidden=false;$('exit').hidden=true;$('identity').textContent='';$('pin').value='';$('vehicles').replaceChildren();$('dialogBody').replaceChildren();if(notify)window.ctNavigationSession?.clear(true);setStatus($('authStatus'),'Sesión cerrada.')}
function applyRights(next){rights=next;$('identity').textContent=next.user_name||'Usuario';$('bdButton').hidden=!next.can_bd;$('permissionsButton').hidden=!next.is_admin;renderVehicles()}
async function login(e){e?.preventDefault();if(logging)return;logging=true;const g=++epoch;const credential=$('pin').value.trim()||window.ctNavigationSession?.get()||'';if(!/^\d{1,8}$/.test(credential)){setStatus($('authStatus'),'Ingresa un PIN válido.','error');logging=false;return}
 $('enter').disabled=true;setStatus($('authStatus'),'Validando permisos…');
 try{const r=await raw('ct_at1_rights_r1',{p_pin:credential});if(g!==epoch)return;if(r?.can_view!==true)throw Error('PIN inválido o sin permiso de Atenciones T1.');
 pin=credential;window.ctNavigationSession?.save(credential);$('pin').value='';$('auth').hidden=true;$('main').hidden=false;$('exit').hidden=false;applyRights(r);
 await refresh();if(g!==epoch)return;clearInterval(timer);timer=setInterval(()=>{if(document.hidden)return;void refresh()},12000);
 }catch(e){if(g===epoch){pin='';setStatus($('authStatus'),errorText(e),'error');$('auth').hidden=false;$('main').hidden=true;$('exit').hidden=true}}
 finally{$('enter').disabled=false;logging=false}}
async function refresh({manual=false}={}){if(!pin||busy)return;busy=true;const g=epoch;
 try{
  if(window.ctNavigationSession?.get()!==pin){logout();return}
  const r=await raw('ct_at1_rights_r1',{p_pin:pin});if(g!==epoch)return;
  if(r?.can_view!==true){logout();setStatus($('authStatus'),'Tu acceso a Atenciones T1 fue revocado.','error');return}
  const prev=rights;applyRights(r);
  if(modal&&!allowedModal(modal.kind)){clearModal();setStatus($('sync'),'El permiso para esta operación cambió.','error')}
  if(prev.can_bd!==r.can_bd||prev.can_incoming!==r.can_incoming||prev.can_validate!==r.can_validate||prev.can_dispatch!==r.can_dispatch)catalog=null;
  const [live,old]=await Promise.all([call('list'),view==='history'?call('history'):Promise.resolve(null)]);
  if(g!==epoch)return;if(!Array.isArray(live)||old!==null&&!Array.isArray(old))throw Error('Respuesta de Control Portería inválida.');
  active=live;if(old!==null)history=old;renderVehicles();
  setStatus($('sync'),'Actualizado '+clock(Date.now())+' · '+active.length+' T1 en atención','ok');
  if(modal&&modal.visit&&modal.active&&!active.some(x=>String(x.id)===String(modal.visit.id))){
   modal.active=false;setStatus($('dialogStatus'),'El vehículo dejó de estar en atención. Actualiza la ventana antes de continuar.','error');
   $('dialogBody').querySelectorAll('form input,form button,button[data-write]').forEach(el=>el.disabled=true);
  }
 }catch(e){if(g===epoch)setStatus($('sync'),'Sin actualización: '+errorText(e),'error')}
 finally{if(g===epoch)busy=false}}
function renderVehicles(){const hist=view==='history',list=hist?history:active;
 $('activeTab').classList.toggle('selected',!hist);$('historyTab').classList.toggle('selected',hist);$('activeCount').textContent=active.length;
 $('viewTitle').textContent=hist?'Historial de atenciones T1':'Vehículos T1 en atención';
 $('viewSubtitle').textContent=hist?'Últimas 500 atenciones con registros guardados, en consulta.':'Ingresos T1 activos en Control Portería · Hora de atención = tiempo transcurrido desde el ingreso.';
 const trh=make('tr');for(const h of (hist?['PLACA','HORA DE INGRESO','SALIDA','ESTADO','ACCIONES']:['PLACA','HORA DE INGRESO','HORA DE ATENCIÓN','ACCIONES']))trh.append(make('th',h,h==='ACCIONES'?'right':''));
 $('vehicleHead').replaceChildren(trh);const body=$('vehicles');body.replaceChildren();const filtered=list.filter(x=>fold(x.placa).includes(fold($('search').value)));
 if(!filtered.length){const tr=make('tr'),td=make('td',hist?'No hay atenciones registradas en el historial.':'No hay vehículos T1 en atención.','empty');td.colSpan=hist?5:4;tr.append(td);body.append(tr);return}
 for(const v of filtered){const tr=make('tr');cell(tr,v.placa,'plate');const t=cell(tr,clock(v.ingreso),'mono');t.append(make('span',fmtDate(v.ingreso).split(',')[0],'data-meta'));if(hist){cell(tr,fmtDate(v.salida),'mono');cell(tr,v.state||'FINALIZADA')}else{const timer=cell(tr,duration(v.ingreso),'mono');timer.dataset.start=v.ingreso}
 const list=make('div',undefined,'actions');const a=button('PRODUCTO ENTRANTE',()=>openVisit(v,'incoming'), 'entry',!rights.can_incoming);
 const b=button('VALIDACIÓN',()=>openVisit(v,'validate'),'validation',!rights.can_validate);
 const c=button('DESPACHO',()=>openVisit(v,'dispatch'),'dispatch',!rights.can_dispatch);
 if(v.incoming!==undefined)a.append(make('span',String(v.incoming),'smallcount'));
 if(v.validated!==undefined)b.append(make('span',v.validated+'/'+v.incoming,'smallcount'));
 if(v.dispatch!==undefined)c.append(make('span',String(v.dispatch),'smallcount'));
 for(const x of [a,b,c]){if(x.disabled)x.title='No tienes permiso para esta etapa';list.append(x)}cell(tr,list,'right');body.append(tr)}
}
async function selectView(v){view=v;$('search').value='';renderVehicles();if(v==='history'){try{const result=await call('history');if(view==='history'){history=result;renderVehicles()}}catch(e){setStatus($('sync'),errorText(e),'error')}}}
function allowedModal(kind){return !!({incoming:rights.can_incoming,validate:rights.can_validate,dispatch:rights.can_dispatch,bd:rights.can_bd,permissions:rights.is_admin}[kind])}
function clearModal(){modalSeq++;modal=null;$('dialogBody').replaceChildren();if($('dialog').open)$('dialog').close()}
function openModal(kind,title,subtitle,visit=null){if(!allowedModal(kind))return null;modalSeq++;modal={kind,visit,active:visit?.active===true,seq:modalSeq,data:null,busy:false,dirty:false,validationTab:'pending'};$('dialogTitle').textContent=title;$('dialogSubtitle').textContent=subtitle;$('dialogBody').replaceChildren(make('p','Consultando…','note'));setStatus($('dialogStatus'),'');$('dialogRefresh').hidden=false;
 if(!$('dialog').open)$('dialog').showModal();return modal}
const isCurrent=m=>modal===m&&m.seq===modalSeq;
async function fetchDetails(m){if(!isCurrent(m))return;const data=await call('details',{movement_id:String(m.visit.id)});if(!isCurrent(m))return;m.active=data.active===true;m.data=data;}
async function getCatalog(force=false){if(!catalog||force)catalog=await call('catalog');return catalog}
async function openVisit(v,kind){const names={incoming:'Producto entrante',validate:'Validación',dispatch:'Despacho'};const m=openModal(kind,names[kind],v.placa+' · Ingreso '+fmtDate(v.ingreso),v);if(!m)return;
 try{await fetchDetails(m);if(kind!=='validate'){try{await getCatalog(true)}catch(e){if(isCurrent(m))setStatus($('dialogStatus'),'BD no disponible: puedes digitar el código.','error')}}if(isCurrent(m))renderDetail(m)}
 catch(e){if(isCurrent(m))setStatus($('dialogStatus'),errorText(e),'error')}}
function emptyRow(tbody,num,t){const tr=make('tr'),td=make('td',t,'empty');td.colSpan=num;tr.append(td);tbody.append(tr)}
function statusTag(status){return make('span',status||'PENDIENTE','tag '+(status||'PENDIENTE'))}
const VALIDATION_TABS=[['pending','PENDIENTES',''],['ok','OK PARA ZTRIC','z-ok'],['novelty','ZTRIC CON NOVEDAD','z-novelty']];
function validationBucket(status){return status==='OK'?'ok':status==='DIFERENCIA'||status==='FALTANTE'?'novelty':'pending'}
function validationDestination(status){return status==='OK'?'OK PARA ZTRIC':'ZTRIC CON NOVEDAD'}
function validationGroups(items){const groups={pending:[],ok:[],novelty:[]};for(const row of items)groups[validationBucket(row.status)].push(row);return groups}

function showDesc(field,kind,label,container){const box=make('p',undefined,'form-message');const suggestions=make('div',undefined,'actions-line');suggestions.style.flex='1 1 100%';container.append(box,suggestions);
 const rows=Array.isArray(catalog?.rows)?catalog.rows:[],key='sku';
 function update(){
  const q=fold(field.value);suggestions.replaceChildren();if(!q){box.textContent='';return}
  const possible=rows.filter(r=>r[key]&&(fold(r[key]).includes(q)||q.split(/\s+/).every(part=>fold(r.descripcion).includes(part))));
  const exact=possible.find(r=>fold(r[key])===q);box.textContent=exact?exact.descripcion||'Código encontrado en BD':possible.length?'Selecciona una coincidencia de la BD o digita el código.':rows.length?'No coincide con la BD. Se permite ingresar el código manualmente.':'No hay BD cargada. Puedes digitar el código.';
  for(const row of possible.filter(r=>fold(r[key])!==q).slice(0,8)){const b=button(row[key]+' · '+row.descripcion,()=>{field.value=row[key];update();field.focus()},'subtle');b.style.whiteSpace='normal';b.style.fontSize='12px';suggestions.append(b)}
 }
 field.addEventListener('input',update);update();
}
async function mutate(m,action,payload,message){
 if(!isCurrent(m)||m.busy)return false;
 if(m.visit&&!m.active){setStatus($('dialogStatus'),'La atención está cerrada; solo consulta.','error');return false}
 m.busy=true;let committed=false;
 const buttons=[...$('dialogBody').querySelectorAll('button')];const old=buttons.map(b=>b.disabled);buttons.forEach(b=>b.disabled=true);
 $('closeDialog').disabled=true;$('dialogRefresh').disabled=true;setStatus($('dialogStatus'),'Guardando…');
 try{
  const res=await call(action,{...(m.visit?{movement_id:String(m.visit.id)}:{}),...payload});
  if(!res?.ok)throw Error('No se confirmó el guardado. Actualiza antes de repetir.');
  committed=true;if(!isCurrent(m))return true;m.dirty=false;
  if(m.visit){
   await fetchDetails(m);
   if(isCurrent(m)){
    if(action==='validate'){
     const groups=validationGroups(m.data.incoming||[]),target=validationBucket(res.status||payload.status);
     // Mantener disponibles los pendientes; si se corrigió una línea o ya no quedan pendientes,
     // mostrar la pestaña de destino. El estado confirmado por la BD define su ubicación.
     if(m.validationTab!=='pending'||groups.pending.length===0)m.validationTab=target;
    }
    renderDetail(m);
   }
  }
  else if(m.kind==='bd'){await getCatalog(true);if(isCurrent(m))renderBD(m)}
  else if(m.kind==='permissions'){await loadUsers(m)}
  if(isCurrent(m))setStatus($('dialogStatus'),message,'ok');void refresh();return true;
 }catch(e){
  if(isCurrent(m)){
   if(committed){setStatus($('dialogStatus'),message+' No se pudo recargar la vista. Pulsa Actualizar antes de continuar.','ok');
    // Evitar repetir una acción ya confirmada usando una revisión anterior.
    $('dialogBody').replaceChildren(make('p','El guardado fue confirmado. Actualiza para consultar el registro.','note'));
   }else setStatus($('dialogStatus'),errorText(e)+' Si la conexión falló, actualiza antes de repetir.','error');
  }
  if(committed)void refresh();return committed;
 }finally{if(isCurrent(m)){m.busy=false;$('closeDialog').disabled=false;$('dialogRefresh').disabled=false;buttons.forEach((b,i)=>b.disabled=old[i])}}
}
function editor(m,kind,record=null){const form=make('form',undefined,'row-form');const incoming=kind==='incoming';
 let codeLabel,codeField;
 if(incoming){[codeLabel,codeField]=input('SKU',{placeholder:'SKU o descripción',required:true,maxLength:100,autocomplete:'off',className:'code-input',value:record?.sku||''});}
 else{
  codeLabel=make('label','SKU','code'); const search=make('input');search.placeholder='Buscar SKU o referencia';search.autocomplete='off';search.setAttribute('aria-label','Buscar SKU o referencia');codeField=make('select');codeField.required=true;codeField.setAttribute('aria-label','SKU');
  const meta=make('span',undefined,'data-meta');codeLabel.append(search,codeField,meta);
  const existing=record?.sku;const rows=[...(catalog?.rows||[])];if(existing&&!rows.some(r=>r.sku===existing))rows.unshift({sku:existing,descripcion:record.descripcion,estibado:null});
  const update=(preferred=codeField.value)=>{const query=fold(search.value);codeField.replaceChildren();const blank=make('option','Selecciona un SKU');blank.value='';codeField.append(blank);
   for(const r of rows.filter(r=>r.sku===preferred||!query||fold(r.sku).includes(query)||query.split(/\s+/).every(part=>fold(r.descripcion).includes(part)))){const opt=make('option',r.sku+' · '+r.descripcion);opt.value=r.sku;codeField.append(opt)}
   codeField.value=preferred||'';const r=rows.find(x=>x.sku===codeField.value);meta.textContent=r?'Estibado: '+(r.estibado??'Sin dato'):rows.length?'Selecciona el código de la BD.':'No hay BD cargada; solicita la carga al usuario autorizado.';};
  search.oninput=()=>update();codeField.onchange=()=>update();update(existing||'');
 }
 const [qtyLabel,qtyField]=input('CANTIDAD',{type:'number',min:'0.001',step:'0.001',required:true,placeholder:'0',value:record?.cantidad??''});
 form.append(codeLabel,qtyLabel);let lotField;
 if(incoming){const [lotLabel,lot]=input('LOTE',{required:true,maxLength:100,placeholder:'Lote',autocomplete:'off',value:record?.lote||''});form.append(lotLabel);lotField=lot}
 const save=make('button',record?'Guardar cambios':'＋ Agregar posición','primary');save.type='submit';form.append(save);if(record)form.append(button('Cancelar',()=>{m.dirty=false;renderDetail(m)}));
 if(incoming)showDesc(codeField,kind,codeLabel,form);
 form.addEventListener('input',()=>m.dirty=true);const id=record?.id||crypto.randomUUID();
 form.onsubmit=async e=>{e.preventDefault();try{if(!code(codeField.value))throw Error('Digita un código.');const payload={id,cantidad:qty(qtyField.value),sku:code(codeField.value)};
 if(incoming){if(!code(lotField.value))throw Error('Digita el lote.');payload.lote=code(lotField.value)}
 if(record)payload.revision=record.revision;
 await mutate(m,kind+'_'+(record?'edit':'add'),payload,'Posición '+(record?'actualizada':'registrada')+'.');
 }catch(e){setStatus($('dialogStatus'),errorText(e),'error')}};
 return form;
}
function renderDetail(m,edit=null){if(!m.data||!isCurrent(m))return;const kind=m.kind,body=$('dialogBody');body.replaceChildren();m.dirty=false;const open=m.active;
 if(!open)body.append(make('p','Atención finalizada o retirada de Portería. Los registros se conservan en modo consulta.','note'));
 if(kind==='incoming'||kind==='dispatch'){
  const incoming=kind==='incoming',items=m.data[incoming?'incoming':'dispatch']||[];
  if(open)body.append(editor(m,kind,edit));
  body.append(make('h3',incoming?'Posiciones de producto entrante':'Posiciones para despacho'));
  const [table,tb]=col('Posiciones',incoming?['SKU','DESCRIPCIÓN','CANTIDAD','LOTE','VALIDACIÓN','REGISTRÓ','ACCIONES']:['SKU','REFERENCIA','CANTIDAD','REGISTRÓ','ACCIONES']);
  if(!items.length)emptyRow(tb,incoming?7:5,'No se han registrado posiciones.');
  for(const r of items){const tr=make('tr');cell(tr,r.sku);cell(tr,r.descripcion||'—');cell(tr,qtyText(r.cantidad),'mono');if(incoming){cell(tr,r.lote);cell(tr,statusTag(r.status))}
   const at=cell(tr,r.entered_name);at.append(make('span',fmtDate(r.entered_at),'data-meta'));
   const actions=make('div',undefined,'cell-actions'),locked=!open||(incoming&&r.status!=='PENDIENTE');
   const editB=button('Editar',()=>{if(m.dirty&&!confirm('¿Descartar los cambios no guardados?'))return;renderDetail(m,r);$('dialogBody').querySelector('input')?.focus()},'subtle',locked);editB.dataset.write='1';
   const delB=button('Eliminar',()=>{if(confirm('¿Eliminar esta posición?'))void mutate(m,kind+'_delete',{id:r.id,revision:r.revision},'Posición eliminada.')},'danger',locked);delB.dataset.write='1';
   actions.append(editB,delB);if(locked&&incoming&&r.status!=='PENDIENTE')actions.title='Posición ya validada';cell(tr,actions);tb.append(tr)}
  body.append(table);return;
 }
 const items=m.data.incoming||[],groups=validationGroups(items);
 const selected=m.validationTab||'pending';const visible=groups[selected]||groups.pending;
 const tabs=make('nav',undefined,'validation-tabs');tabs.setAttribute('aria-label','Pestañas de validación');
 for(const [key,label,cls] of VALIDATION_TABS){
  const tab=button(label,()=>{if(m.busy)return;if(m.dirty&&!confirm('¿Descartar la validación no guardada?'))return;m.validationTab=key;renderDetail(m)},'tab '+cls+(selected===key?' selected':''));
  tab.setAttribute('aria-pressed',String(selected===key));tab.append(make('span',String(groups[key].length),'chip'));tabs.append(tab);
 }
 body.append(tabs);
 const slot=make('div');body.append(slot);
 const headers=['SKU','CANTIDAD INGRESADA','LOTE','CANTIDAD CONTADA','DIFERENCIA','ESTADO','RESPONSABLE',selected==='pending'?'VALIDAR':'CORREGIR'];
 const [table,tb]=col('Validación por posición',headers);
 if(!visible.length)emptyRow(tb,headers.length,selected==='pending'?'No hay posiciones pendientes de validar.':selected==='ok'?'No hay posiciones OK PARA ZTRIC.':'No hay posiciones ZTRIC CON NOVEDAD.');
 for(const r of visible){
  const tr=make('tr');const c=cell(tr,r.sku);if(r.descripcion)c.append(make('span',r.descripcion,'data-meta'));
  cell(tr,qtyText(r.cantidad),'mono');cell(tr,r.lote);cell(tr,r.counted==null?'—':qtyText(r.counted),'mono');
  if(r.counted==null)cell(tr,'—','mono');else{const diff=Math.round((Number(r.counted)-Number(r.cantidad))*1000)/1000;cell(tr,(diff>0?'+':'')+qtyText(diff),'mono '+(diff?'delta':'delta-zero'))}
  cell(tr,statusTag(r.status));const info=cell(tr,r.validated_name||'—');if(r.validated_at)info.append(make('span',fmtDate(r.validated_at),'data-meta'));if(r.observation)info.append(make('span',r.observation,'data-meta'));
  const act=make('div',undefined,'cell-actions');
  if(open){for(const [state,cls] of [['OK','success'],['DIFERENCIA','warning'],['FALTANTE','danger']]){
   const b=button(state,()=>showValidationForm(m,slot,r,state),cls);b.dataset.write='1';act.append(b)
  }}else act.append(make('span','Solo consulta','data-meta'));
  cell(tr,act);tb.append(tr)
 }
 body.append(table);
}

function showValidationForm(m,slot,r,state){if(!m.active)return;if(m.dirty&&!confirm('¿Descartar la validación no guardada?'))return;slot.replaceChildren();
 const box=make('div',undefined,'validation-form'),title=make('strong',r.sku+' · Lote '+r.lote+' · Esperado '+qtyText(r.cantidad)+' · '+state);box.append(title);
 const form=make('form',undefined,'row-form');let counted;
 if(state==='DIFERENCIA'){const [label,f]=input('CANTIDAD REAL CONTADA',{type:'number',min:'0.001',step:'0.001',required:true,value:r.counted>0&&Number(r.counted)!==Number(r.cantidad)?r.counted:''});form.append(label);counted=f}
 else{const l=make('label','CANTIDAD CONTADA'),fixed=make('input');fixed.readOnly=true;fixed.value=state==='OK'?r.cantidad:0;l.append(fixed);form.append(l)}
 const [noteLabel,note]=input('OBSERVACIÓN (opcional)',{maxLength:1000,placeholder:'Detalle de la validación',value:r.observation||''});form.append(noteLabel);
 const save=make('button','Guardar validación',state==='OK'?'success':state==='DIFERENCIA'?'warning':'danger');save.type='submit';form.append(save,button('Cancelar',()=>{m.dirty=false;slot.replaceChildren()}));
 form.addEventListener('input',()=>m.dirty=true);form.onsubmit=async e=>{e.preventDefault();try{const p={id:r.id,revision:r.revision,status:state,observation:note.value.trim()};if(state==='DIFERENCIA'){p.counted=qty(counted.value);if(p.counted===Number(r.cantidad))throw Error('Para una cantidad igual, usa OK. Para cero, FALTANTE.');}
 await mutate(m,'validate',p,'Validación guardada: '+state+' · Trasladada a '+validationDestination(state)+'.')}catch(e){setStatus($('dialogStatus'),errorText(e),'error')}};
 box.append(form);slot.append(box);m.dirty=true;(counted||note).focus();box.scrollIntoView({block:'nearest',behavior:'smooth'});
}
async function openBD(){const m=openModal('bd','Base de datos (BD)','Catálogo de SKU, referencia y estibado');if(!m)return;try{await getCatalog(true);if(isCurrent(m))renderBD(m)}catch(e){if(isCurrent(m))setStatus($('dialogStatus'),errorText(e),'error')}}
function template(){const book=XLSX.utils.book_new(),sheet=XLSX.utils.aoa_to_sheet([['CODIGO','REFERENCIA','Estibado']]);sheet['!cols']=[{wch:20},{wch:48},{wch:20}];XLSX.utils.book_append_sheet(book,sheet,'BD');XLSX.writeFile(book,'Plantilla_BD_Atenciones_T1.xlsx')}
async function parseBD(file){if(!window.XLSX)throw Error('No se pudo cargar el lector de Excel.');if(!file||file.size>8*1024*1024)throw Error('Selecciona un Excel de hasta 8 MB.');
 const wb=XLSX.read(await file.arrayBuffer(),{type:'array'}),sheet=wb.Sheets[wb.SheetNames[0]],raw=XLSX.utils.sheet_to_json(sheet,{header:1,raw:false,defval:'',blankrows:false});
 if(!raw.length)throw Error('Archivo vacío.');const head=raw[0].map(fold),idx=aliases=>head.findIndex(x=>aliases.includes(x));
 const si=idx(['SKU','CODIGO','MATERIAL','CODIGO SKU']),di=idx(['REFERENCIA','DESCRIPCION','DESCRIPCION SKU','TEXTO BREVE DE MATERIAL']),bi=idx(['ESTIBADO']);
 if(si<0||di<0||bi<0)throw Error('La primera hoja debe tener las columnas CÓDIGO, REFERENCIA y Estibado. Descarga la plantilla.');
 const rows=[];const seen=new Set();for(let i=1;i<raw.length;i++){const r=raw[i];const sku=code(r[si]),descripcion=String(r[di]??'').trim(),est=String(r[bi]??'').trim();if(!sku&&!descripcion&&!est)continue;
 if(!sku||!descripcion||sku.length>100||descripcion.length>300)throw Error('Fila '+(i+1)+': código o referencia inválidos.');
 const estibado=est===''?null:Number(est.replace(',','.'));if(estibado!==null&&(!Number.isFinite(estibado)||estibado<=0||estibado>=1e12))throw Error('Fila '+(i+1)+': estibado debe ser positivo o vacío.');
 if(seen.has(sku))throw Error('Fila '+(i+1)+': SKU repetido '+sku+'.');seen.add(sku);rows.push({sku,descripcion,estibado})}
 if(!rows.length||rows.length>30000||new TextEncoder().encode(JSON.stringify(rows)).length>4800000)throw Error('BD vacía o demasiado grande (30.000 filas / 4,8 MB).');return rows}
function renderBD(m){if(!isCurrent(m))return;m.dirty=false;const body=$('dialogBody');body.replaceChildren();
 const current=catalog||{rows:[],version:null};body.append(make('p',current.version?'BD actual: '+current.filename+' · '+current.rows.length+' filas · '+fmtDate(current.updated):'No hay BD cargada.','note'));
 const bar=make('div',undefined,'actions-line');bar.append(button('Descargar plantilla Excel',()=>{try{template()}catch(e){setStatus($('dialogStatus'),errorText(e),'error')}}));
 const file=make('input');file.type='file';file.accept='.xlsx,.xls,.csv';file.setAttribute('aria-label','Archivo Excel BD');bar.append(file);
 const upload=button('Cargar archivo',async()=>{try{const f=file.files[0];if(!f)throw Error('Selecciona un archivo.');const rows=await parseBD(f);if(!isCurrent(m))return;if(!confirm('¿Guardar '+rows.length+' filas de '+f.name+'? Esto reemplaza la BD anterior, no los registros de atenciones.'))return;await mutate(m,'catalog_save',{expected_version:current.version??null,filename:f.name,rows},'BD guardada.')}catch(e){if(isCurrent(m))setStatus($('dialogStatus'),errorText(e),'error')}},'primary');bar.append(upload);
 bar.append(button('Eliminar BD',()=>{if(confirm('¿Eliminar la BD actual? No se eliminarán los registros de atenciones.'))void mutate(m,'catalog_delete',{expected_version:current.version},'BD eliminada.')},'danger',!current.version));body.append(bar);
 body.append(make('p','Formato: primera hoja con CÓDIGO, REFERENCIA y Estibado. Estibado puede estar vacío; no modifica automáticamente la cantidad.','note'));
 if(current.rows.length){const [table,tb]=col('Vista previa de BD',['SKU','REFERENCIA','ESTIBADO']);for(const row of current.rows.slice(0,100)){const tr=make('tr');cell(tr,row.sku);cell(tr,row.descripcion);cell(tr,row.estibado??'—');tb.append(tr)}body.append(make('h3','Vista previa · '+Math.min(current.rows.length,100)+' de '+current.rows.length),table)}
}
async function openPermissions(){const m=openModal('permissions','Permisos de Atenciones T1','Asigna los permisos a cada usuario activo. El administrador tiene acceso total.');if(!m)return;try{await loadUsers(m)}catch(e){if(isCurrent(m))setStatus($('dialogStatus'),errorText(e),'error')}}
async function loadUsers(m){const users=await call('users');if(!isCurrent(m))return;m.dirty=false;m.data=users;const body=$('dialogBody');body.replaceChildren();const [table,tb]=col('Usuarios',['USUARIO','VER MÓDULO','PRODUCTO ENTRANTE','VALIDACIÓN','DESPACHO','BD','ACCIÓN']);
 if(!users.length)emptyRow(tb,7,'No hay usuarios activos disponibles.');
 for(const u of users){const tr=make('tr');cell(tr,u.name);const checks={};for(const [key,label] of [['can_view','Ver módulo'],['can_incoming','Producto entrante'],['can_validate','Validación'],['can_dispatch','Despacho'],['can_bd','BD']]){const f=make('input');f.type='checkbox';f.checked=!!u[key];f.setAttribute('aria-label',u.name+' · '+label);checks[key]=f;cell(tr,f);f.onchange=()=>{if(key==='can_view'&&!f.checked){for(const [k,c] of Object.entries(checks))if(k!=='can_view')c.checked=false}else if(key!=='can_view'&&f.checked)checks.can_view.checked=true;rowChanges.add(u.id);m.dirty=true}}
 const save=button('Guardar',async()=>{if(rowChanges.size>1&&!confirm('Solo se guardarán los permisos de '+u.name+'. Los cambios de otras filas se descartarán. ¿Continuar?'))return;const payload={id:u.id};for(const [k,f] of Object.entries(checks))payload[k]=f.checked;await mutate(m,'grant',payload,'Permisos de '+u.name+' guardados.')},'primary');cell(tr,save);tb.append(tr)}
 const rowChanges=new Set();body.append(table)}
function requestClose(){if(!modal)return;if(modal.busy)return;if(modal.dirty&&!confirm('¿Cerrar y descartar los cambios no guardados?'))return;clearModal()}
$('closeDialog').onclick=requestClose;$('dialog').addEventListener('cancel',e=>{e.preventDefault();requestClose()});
$('dialogRefresh').onclick=async()=>{const m=modal;if(!m||m.busy)return;if(m.dirty&&!confirm('¿Descartar los cambios sin guardar y actualizar?'))return;try{if(m.visit){await fetchDetails(m);if(m.kind!=='validate')await getCatalog(true);renderDetail(m)}else if(m.kind==='bd'){await getCatalog(true);renderBD(m)}else if(m.kind==='permissions')await loadUsers(m);if(isCurrent(m))setStatus($('dialogStatus'),'Información actualizada.','ok')}catch(e){if(isCurrent(m))setStatus($('dialogStatus'),errorText(e),'error')}};
$('authForm').onsubmit=login;$('exit').onclick=()=>{if(confirm('¿Cerrar sesión de Control Transportes?'))logout(true)};
$('activeTab').onclick=()=>selectView('active');$('historyTab').onclick=()=>selectView('history');$('search').oninput=renderVehicles;
$('refresh').onclick=()=>refresh({manual:true});$('bdButton').onclick=openBD;$('permissionsButton').onclick=openPermissions;
setInterval(()=>{if(pin&&!document.hidden)for(const td of document.querySelectorAll('[data-start]'))td.textContent=duration(td.dataset.start)},1000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&pin)void refresh()});window.addEventListener('online',()=>{if(pin)void refresh()});
window.addEventListener('storage',()=>{if(pin&&window.ctNavigationSession?.get()!==pin)logout()});
window.addEventListener('message',e=>{if(e.origin===location.origin&&(e.source===parent||e.source===opener)&&pin&&window.ctNavigationSession?.get()!==pin)logout()});
try{const logoutChannel=new BroadcastChannel('ct_navigation_logout_v3');logoutChannel.onmessage=e=>{if(e.data==='logout'&&pin)logout()}}catch(_){}
const auto=window.ctNavigationSession?.get();if(auto){$('pin').value=auto;void login()}
})();
