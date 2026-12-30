(()=>{
'use strict';
const $=id=>document.getElementById(id);
const make=(tag,text,cls)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=String(text);if(cls)el.className=cls;return el};
const button=(text,fn,cls='subtle',disabled=false)=>{const el=make('button',text,cls);el.type='button';el.disabled=disabled;el.onclick=fn;return el};
const input=(label,opts={})=>{const el=make('input');Object.assign(el,opts);const l=make('label',label);if(opts.className==='code-input')l.className='code';l.append(el);return [l,el]};
const cell=(tr,val,cls)=>{const td=make('td',undefined,cls);if(val instanceof Node)td.append(val);else td.textContent=val??'—';tr.append(td);return td};
const col=(label,headers)=>{const t=make('table',undefined,'detail-table'),head=make('thead'),r=make('tr');for(const h of headers)r.append(make('th',h));head.append(r);const body=make('tbody');t.append(head,body);const scroll=make('div',undefined,'scroll');scroll.setAttribute('aria-label',label);scroll.append(t);return [scroll,body]};
let db,pin='',rights={},active=[],history=[],view='active',busy=false,logging=false,epoch=0,modal=null,catalog=null,modalSeq=0,timer,authBusy=false;
let zRows=[],zCounts=null,zTotal=0,zOffset=0,zLoading=false,zSeq=0,zSearchTimer,zRemoving=false;
const Z_VIEWS={zPending:'pending',zOk:'ok',zNovelty:'novelty'};
const isZtric=()=>Object.hasOwn(Z_VIEWS,view);
const canSeeDispatch=()=>rights.can_dispatch===true||rights.can_invoice===true;
const canSeeZtric=()=>rights.can_validate===true||rights.can_delete_ztric===true;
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
function logout(notify=false){epoch++;pin='';rights={};active=[];history=[];catalog=null;zRows=[];zCounts=null;zTotal=0;zOffset=0;zLoading=false;zSeq++;zRemoving=false;clearTimeout(zSearchTimer);view='active';modalSeq++;modal=null;busy=false;clearInterval(timer);if($('dialog').open)$('dialog').close();$('main').hidden=true;$('auth').hidden=false;$('exit').hidden=true;$('identity').textContent='';$('pin').value='';$('vehicles').replaceChildren();$('dialogBody').replaceChildren();if(notify)window.ctNavigationSession?.clear(true);setStatus($('authStatus'),'Sesión cerrada.')}
function applyRights(next){rights=next;
 for(const id of ['zPendingTab','zOkTab','zNoveltyTab'])$(id).hidden=!canSeeZtric();
 if(!canSeeZtric()){zRows=[];zCounts=null;zSeq++;zLoading=false;if(isZtric()){view='active';$('search').value=''}}
 $('identity').textContent=next.user_name||'Usuario';$('bdButton').hidden=!next.can_bd;$('permissionsButton').hidden=!next.is_admin;renderVehicles()}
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
  if(prev.can_bd!==r.can_bd||prev.can_incoming!==r.can_incoming||prev.can_validate!==r.can_validate||prev.can_dispatch!==r.can_dispatch||prev.can_invoice!==r.can_invoice)catalog=null;
  const [live,old]=await Promise.all([call('list'),view==='history'?call('history'):Promise.resolve(null)]);
  if(g!==epoch)return;if(!Array.isArray(live)||old!==null&&!Array.isArray(old))throw Error('Respuesta de Control Portería inválida.');
  active=live;if(old!==null)history=old;renderVehicles();
  if(canSeeZtric()){if(isZtric())void loadZtric();else void loadZtricCounts()}
  setStatus($('sync'),'Actualizado '+clock(Date.now())+' · '+active.length+' T1 en atención','ok');
  if(modal&&modal.visit&&modal.active&&!active.some(x=>String(x.id)===String(modal.visit.id))){
   modal.active=false;setStatus($('dialogStatus'),'El vehículo dejó de estar en atención. Actualiza la ventana antes de continuar.','error');
   $('dialogBody').querySelectorAll('form input,form button,button[data-write]').forEach(el=>el.disabled=true);
  }
  if(modal?.kind==='dispatch'&&modal.active&&!modal.busy){
   const d=active.find(x=>String(x.id)===String(modal.visit.id));
   if((d?.dispatch_billed&&!modal.data?.billing)||(prev.can_dispatch!==r.can_dispatch)||(prev.can_invoice!==r.can_invoice)){
    if(modal.dirty){$('dialogBody').querySelectorAll('form input,form select,form button,button[data-write]').forEach(el=>el.disabled=true);setStatus($('dialogStatus'),d?.dispatch_billed?'El despacho fue FACTURADO en otro dispositivo. Actualiza para consultar.':'Tus permisos de Despacho cambiaron. Actualiza antes de continuar.','error')}
    else {const m=modal;await fetchDetails(m);if(isCurrent(m))renderDetail(m)}
   }
  }
 }catch(e){if(g===epoch)setStatus($('sync'),'Sin actualización: '+errorText(e),'error')}
 finally{if(g===epoch)busy=false}}
function renderVehicles(){const hist=view==='history',list=hist?history:active,z=isZtric();
 $('activeTab').classList.toggle('selected',view==='active');$('historyTab').classList.toggle('selected',hist);$('activeCount').textContent=active.length;
 for(const [key,id] of [['zPending','zPendingTab'],['zOk','zOkTab'],['zNovelty','zNoveltyTab']])$(id).classList.toggle('selected',view===key);
 for(const [key,id] of [['pending','zPendingCount'],['ok','zOkCount'],['novelty','zNoveltyCount']])$(id).textContent=zCounts?String(zCounts[key]||0):'—';
 $('zScopeLabel').hidden=!z;$('zPager').hidden=!z;$('zDeleteAll').hidden=!(z&&rights.can_delete_ztric&&zTotal>0);$('zDeleteAll').disabled=zLoading||zRemoving;$('zDeleteAll').textContent='Eliminar todos ('+zTotal+')';
 $('searchLabel').textContent=z?'Buscar placa, SKU, lote o referencia':'Buscar placa';$('search').placeholder=z?'Buscar en las posiciones':'Ej. COTMW767';
 if(z){renderZtric();return}
 $('vehicles').parentElement?.classList.remove('ztric-list');
 $('viewTitle').textContent=hist?'Historial de atenciones T1':'Vehículos T1 en atención';
 $('viewSubtitle').textContent=hist?'Últimas 500 atenciones con registros guardados, en consulta.':'Ingresos T1 activos en Control Portería · Hora de atención = tiempo transcurrido desde el ingreso.';
 const trh=make('tr');for(const h of (hist?['PLACA','HORA DE INGRESO','SALIDA','ESTADO','ACCIONES']:['PLACA','HORA DE INGRESO','HORA DE ATENCIÓN','ACCIONES']))trh.append(make('th',h,h==='ACCIONES'?'right':''));
 $('vehicleHead').replaceChildren(trh);const body=$('vehicles');body.replaceChildren();const filtered=list.filter(x=>fold(x.placa).includes(fold($('search').value)));
 if(!filtered.length){const tr=make('tr'),td=make('td',hist?'No hay atenciones registradas en el historial.':'No hay vehículos T1 en atención.','empty');td.colSpan=hist?5:4;tr.append(td);body.append(tr);return}
 for(const v of filtered){const tr=make('tr');cell(tr,v.placa,'plate');const t=cell(tr,clock(v.ingreso),'mono');t.append(make('span',fmtDate(v.ingreso).split(',')[0],'data-meta'));if(hist){cell(tr,fmtDate(v.salida),'mono');cell(tr,v.state||'FINALIZADA')}else{const timer=cell(tr,duration(v.ingreso),'mono');timer.dataset.start=v.ingreso}
 const list=make('div',undefined,'actions');const a=button('PRODUCTO ENTRANTE',()=>openVisit(v,'incoming'), 'entry',!rights.can_incoming);
 const b=button('VALIDACIÓN',()=>openVisit(v,'validate'),'validation',!canSeeZtric());
 const c=button('DESPACHO',()=>openVisit(v,'dispatch'),'dispatch',!canSeeDispatch());
 if(v.incoming!==undefined)a.append(make('span',String(v.incoming),'smallcount'));
 if(v.validated!==undefined)b.append(make('span',v.validated+'/'+(v.validation_total??v.incoming),'smallcount'));
 if(v.dispatch!==undefined)c.append(make('span',String(v.dispatch),'smallcount'));if(v.dispatch_billed)c.append(make('span','FACTURADO','billing-mark'));
 for(const x of [a,b,c]){if(x.disabled)x.title='No tienes permiso para esta etapa';list.append(x)}cell(tr,list,'right');body.append(tr)}
}
function renderZtric(){
 const bucket=Z_VIEWS[view],title={pending:'PENDIENTES',ok:'OK PARA ZTRIC',novelty:'ZTRIC CON NOVEDAD'}[bucket];
 $('viewTitle').textContent=title;$('viewSubtitle').textContent='Posiciones consolidadas por vehículo · '+($('zScope').value==='all'?'incluye historial':'atenciones activas');
 const h=make('tr');for(const label of ['PLACA','INGRESO','SKU','CANT. INGRESADA','LOTE','CANT. CONTADA','DIFERENCIA','ESTADO','RESPONSABLE','ACCIONES'])h.append(make('th',label));$('vehicleHead').replaceChildren(h);
 const tbody=$('vehicles');tbody.replaceChildren();tbody.parentElement?.classList.add('ztric-list');
 if(!zRows.length)emptyRow(tbody,10,zLoading?'Consultando…':'No hay posiciones para mostrar.');
 for(const row of zRows){const tr=make('tr');cell(tr,row.placa,'plate');const at=cell(tr,fmtDate(row.ingreso),'mono');if(!row.active)at.append(make('span','Historial · solo consulta','data-meta'));
  const sku=cell(tr,row.sku);if(row.descripcion)sku.append(make('span',row.descripcion,'data-meta'));cell(tr,qtyText(row.cantidad),'mono');cell(tr,row.lote);
  cell(tr,row.counted==null?'—':qtyText(row.counted),'mono');
  if(row.counted==null)cell(tr,'—');else{const diff=Math.round((Number(row.counted)-Number(row.cantidad))*1000)/1000;cell(tr,(diff>0?'+':'')+qtyText(diff),'mono '+(diff?'delta':'delta-zero'))}
  cell(tr,statusTag(row.status));const name=cell(tr,row.validated_name||'—');if(row.validated_at)name.append(make('span',fmtDate(row.validated_at),'data-meta'));if(row.observation)name.append(make('span',row.observation,'data-meta'));
  const actions=make('div',undefined,'cell-actions');
  actions.append(button(row.active?'Abrir validación':'Consultar',()=>openVisit({id:row.movement_id,placa:row.placa,ingreso:row.ingreso,active:row.active},'validate',bucket),'subtle',!canSeeZtric()||zRemoving));
  if(rights.can_delete_ztric)actions.append(button('Eliminar',()=>removeZtricGlobal(row),'danger',zLoading||zRemoving));
  cell(tr,actions);tbody.append(tr);
 }
 const pager=$('zPager');pager.replaceChildren();
 if(zLoading||zRemoving){pager.append(make('span',zRemoving?'Retirando registros…':'Consultando…'));return}
 pager.append(make('span',zTotal?((zOffset+1)+'–'+Math.min(zOffset+zRows.length,zTotal)+' de '+zTotal+' posiciones'):'0 posiciones'));

 pager.append(button('Anterior',()=>{zOffset=Math.max(0,zOffset-100);void loadZtric()},'subtle',zOffset===0),button('Siguiente',()=>{zOffset+=100;void loadZtric()},'subtle',zOffset+100>=zTotal));
}
async function removeZtricGlobal(row=null){
 if(!isZtric()||!rights.can_delete_ztric||zRemoving||zLoading||(!row&&!zTotal))return;
 const bucket=Z_VIEWS[view],title={pending:'PENDIENTES',ok:'OK PARA ZTRIC',novelty:'ZTRIC CON NOVEDAD'}[bucket];
 const scope=$('zScope').value||'active',q=$('search').value.trim(),num=row?1:zTotal;
 const summary=row?'SKU '+row.sku+' · placa '+row.placa:('TODAS las '+num+' posiciones de '+title+' con el filtro actual ('+(q?'búsqueda: '+q+', ':'')+(scope==='all'?'incluye historial':'solo activas')+')');
 if(!confirm('¿Eliminar de ZTRIC '+summary+'? Producto entrante conservará el registro original.'))return;
 const payload={bucket,scope,q,mode:row?'one':'all',...(row?{id:row.id,revision:row.revision}:{expected_count:num})};
 zRemoving=true;renderVehicles();
 try{const res=await call('ztric_remove',payload);if(!res?.ok)throw Error('No se confirmó la eliminación.');
  zRows=[];zCounts=null;zOffset=0;zTotal=0;
  setStatus($('sync'),res.count+' posición(es) retiradas de ZTRIC. Producto entrante se conserva.','ok');
 }catch(e){setStatus($('sync'),errorText(e),'error')}
 finally{zRemoving=false;if(isZtric())await loadZtric();void refresh()}
}
async function loadZtricCounts(){
 if(isZtric()||!canSeeZtric())return;
 const g=++zSeq;
 try{const res=await call('ztric',{bucket:'pending',scope:'active',q:'',offset:0,counts_only:true});
  if(g===zSeq&&!isZtric()&&canSeeZtric()&&res?.counts){zCounts=res.counts;renderVehicles()}
 }catch(_){/* La vista de vehículos sigue operativa aun si la consulta de contadores falla. */}
}
async function loadZtric(){
 if(!isZtric()||!canSeeZtric())return;
 const current=view,g=++zSeq,query=$('search').value.trim(),scope=$('zScope').value||'active',offset=zOffset;
 zLoading=true;renderVehicles();
 try{const res=await call('ztric',{bucket:Z_VIEWS[current],scope,q:query,offset});
  if(g!==zSeq||view!==current||!canSeeZtric()||query!==$('search').value.trim()||scope!==($('zScope').value||'active'))return;
  if(!Array.isArray(res?.rows)||!res.counts||!Number.isFinite(Number(res.total)))throw Error('Respuesta ZTRIC inválida.');
  zRows=res.rows;zCounts=res.counts;zTotal=Number(res.total);zLoading=false;
  if(zOffset>0&&zOffset>=zTotal){zOffset=Math.max(0,Math.floor(Math.max(0,zTotal-1)/100)*100);void loadZtric();return}
  renderVehicles();
 }catch(e){if(g===zSeq&&view===current){zLoading=false;zRows=[];zCounts=null;zTotal=0;renderVehicles();setStatus($('sync'),'No se pudo consultar ZTRIC: '+errorText(e),'error')}}
}
async function selectView(v){
 if(Z_VIEWS[v]&&!canSeeZtric())return;
 view=v;zSeq++;clearTimeout(zSearchTimer);$('search').value='';zRows=[];zCounts=null;zTotal=0;zOffset=0;zLoading=isZtric();
 renderVehicles();
 if(isZtric()){await loadZtric();return}
 if(v==='history'){try{const result=await call('history');if(view==='history'){history=result;renderVehicles()}}catch(e){setStatus($('sync'),errorText(e),'error')}}
 if(canSeeZtric()&&!isZtric())void loadZtricCounts();
}
function allowedModal(kind){return !!({incoming:rights.can_incoming,validate:canSeeZtric(),dispatch:canSeeDispatch(),bd:rights.can_bd,permissions:rights.is_admin}[kind])}
function clearModal(){modalSeq++;modal=null;$('dialogBody').replaceChildren();if($('dialog').open)$('dialog').close()}
function openModal(kind,title,subtitle,visit=null){if(!allowedModal(kind))return null;modalSeq++;modal={kind,visit,active:visit?.active===true,seq:modalSeq,data:null,busy:false,dirty:false,validationTab:'pending'};$('dialogTitle').textContent=title;$('dialogSubtitle').textContent=subtitle;$('dialogBody').replaceChildren(make('p','Consultando…','note'));setStatus($('dialogStatus'),'');$('dialogRefresh').hidden=false;
 if(!$('dialog').open)$('dialog').showModal();return modal}
const isCurrent=m=>modal===m&&m.seq===modalSeq;
async function fetchDetails(m){if(!isCurrent(m))return;const data=await call('details',{movement_id:String(m.visit.id)});if(!isCurrent(m))return;m.active=data.active===true;m.data=data;}
async function getCatalog(force=false){if(!catalog||force)catalog=await call('catalog');return catalog}
async function openVisit(v,kind,initialTab='pending'){const names={incoming:'Producto entrante',validate:'Validación',dispatch:'Despacho'};const m=openModal(kind,names[kind],v.placa+' · Ingreso '+fmtDate(v.ingreso),v);if(!m)return;m.validationTab=initialTab;
 try{await fetchDetails(m);if(kind==='incoming'||(kind==='dispatch'&&rights.can_dispatch&&!m.data.billing)){try{await getCatalog(true)}catch(e){if(isCurrent(m))setStatus($('dialogStatus'),'BD no disponible: puedes digitar el código.','error')}}if(isCurrent(m))renderDetail(m)}
 catch(e){if(isCurrent(m))setStatus($('dialogStatus'),errorText(e),'error')}}
function emptyRow(tbody,num,t){const tr=make('tr'),td=make('td',t,'empty');td.colSpan=num;tr.append(td);tbody.append(tr)}
function statusTag(status){return make('span',status||'PENDIENTE','tag '+(status||'PENDIENTE'))}
const VALIDATION_TABS=[['pending','PENDIENTES',''],['ok','OK PARA ZTRIC','z-ok'],['novelty','ZTRIC CON NOVEDAD','z-novelty']];
function validationBucket(status){return status==='OK'?'ok':status==='DIFERENCIA'||status==='FALTANTE'?'novelty':'pending'}
function validationDestination(status){return status==='OK'?'OK PARA ZTRIC':'ZTRIC CON NOVEDAD'}
function validationGroups(items){const groups={pending:[],ok:[],novelty:[]};for(const row of items)if(!row.ztric_removed)groups[validationBucket(row.status)].push(row);return groups}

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
 if(m.visit&&!m.active&&action!=='ztric_remove'){setStatus($('dialogStatus'),'La atención está cerrada; solo consulta.','error');return false}
 if(m.kind==='dispatch'&&action.startsWith('dispatch_')&&(!rights.can_dispatch||m.data?.billing)){setStatus($('dialogStatus'),'Despacho bloqueado o sin permiso de edición.','error');return false}
 if(action==='ztric_remove'&&!rights.can_delete_ztric){setStatus($('dialogStatus'),'Sin permiso ELIMINAR ZTRIC.','error');return false}
 if(action==='invoice_dispatch'&&(!rights.can_invoice||m.data?.billing)){setStatus($('dialogStatus'),'Sin permiso FACTURADO o despacho ya facturado.','error');return false}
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
  if(isCurrent(m))setStatus($('dialogStatus'),message,'ok');if(isZtric())void loadZtric();void refresh();return true;
 }catch(e){
  if(isCurrent(m)){
   if(committed){setStatus($('dialogStatus'),message+' No se pudo recargar la vista. Pulsa Actualizar antes de continuar.','ok');
    // Evitar repetir una acción ya confirmada usando una revisión anterior.
    $('dialogBody').replaceChildren(make('p','El guardado fue confirmado. Actualiza para consultar el registro.','note'));
   }else setStatus($('dialogStatus'),errorText(e)+' Si la conexión falló, actualiza antes de repetir.','error');
  }
  if(committed){if(isZtric())void loadZtric();void refresh()}return committed;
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
async function confirmInvoice(m,items){
 if(!isCurrent(m)||m.busy||!m.active||!rights.can_invoice||m.data?.billing||!items.length)return;
 if(m.dirty){setStatus($('dialogStatus'),'Guarda o descarta los cambios en el formulario antes de FACTURAR.','error');return}
 if(!confirm('¿Confirmar FACTURADO para '+m.visit.placa+' con '+items.length+' posición(es) guardadas? Después de confirmar no podrás agregar, editar ni eliminar datos de Despacho. Esta acción no se puede deshacer.'))return;
 const positions=items.map(x=>({id:String(x.id),revision:Number(x.revision)})).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
 await mutate(m,'invoice_dispatch',{positions},'Despacho FACTURADO correctamente. Los datos quedaron bloqueados.');
}
function renderDetail(m,edit=null){if(!m.data||!isCurrent(m))return;const kind=m.kind,body=$('dialogBody');body.replaceChildren();m.dirty=false;const open=m.active;
 if(!open)body.append(make('p','Atención finalizada o retirada de Portería. Los registros se conservan en modo consulta.','note'));
 if(kind==='incoming'||kind==='dispatch'){
  const incoming=kind==='incoming',items=m.data[incoming?'incoming':'dispatch']||[];
  const billed=!incoming&&!!m.data.billing,editable=open&&(incoming?rights.can_incoming:rights.can_dispatch&&!billed);
  if(!incoming){
   const strip=make('div',undefined,'billing-strip'+(billed?' billed':''));
   const info=make('div');info.append(make('strong',billed?'FACTURADO':items.length?'PENDIENTE DE FACTURAR':'SIN POSICIONES','billing-title'));
   if(billed)info.append(make('span','Confirmado por '+m.data.billing.billed_by_name+' · '+fmtDate(m.data.billing.billed_at)+' · Despacho bloqueado','data-meta'));
   else if(items.length)info.append(make('span',items.length+' posición(es) guardadas · '+(!open?'Atención cerrada; solo consulta.':rights.can_invoice?'Revisa las cantidades antes de confirmar.':'Solo un usuario autorizado puede facturar.'),'data-meta'));
   strip.append(info);
   if(open&&!billed&&items.length>0&&rights.can_invoice){const fact=button('FACTURADO',()=>confirmInvoice(m,items),'success');fact.dataset.write='1';strip.append(fact)}
   body.append(strip);
  }
  if(editable)body.append(editor(m,kind,edit));
  body.append(make('h3',incoming?'Posiciones de producto entrante':'Posiciones para despacho'));
  const [table,tb]=col('Posiciones',incoming?['SKU','DESCRIPCIÓN','CANTIDAD','LOTE','VALIDACIÓN','REGISTRÓ','ACCIONES']:['SKU','REFERENCIA','CANTIDAD','REGISTRÓ','ACCIONES']);
  if(!items.length)emptyRow(tb,incoming?7:5,'No se han registrado posiciones.');
  for(const r of items){const tr=make('tr');cell(tr,r.sku);cell(tr,r.descripcion||'—');cell(tr,qtyText(r.cantidad),'mono');if(incoming){cell(tr,r.lote);cell(tr,statusTag(r.ztric_removed?'RETIRADO ZTRIC':r.status))}
   const at=cell(tr,r.entered_name);at.append(make('span',fmtDate(r.entered_at),'data-meta'));
   const actions=make('div',undefined,'cell-actions'),locked=!editable||(incoming&&(r.status!=='PENDIENTE'||r.ztric_removed));
   const editB=button('Editar',()=>{if(m.dirty&&!confirm('¿Descartar los cambios no guardados?'))return;renderDetail(m,r);$('dialogBody').querySelector('input')?.focus()},'subtle',locked);editB.dataset.write='1';
   const delB=button('Eliminar',()=>{if(confirm('¿Eliminar esta posición?'))void mutate(m,kind+'_delete',{id:r.id,revision:r.revision},'Posición eliminada.')},'danger',locked);delB.dataset.write='1';
   actions.append(editB,delB);if(locked&&incoming&&r.status!=='PENDIENTE')actions.title='Posición ya validada';if(billed)actions.title='Despacho facturado: solo consulta';if(incoming&&r.ztric_removed)actions.title='Retirado de ZTRIC; conservado para trazabilidad.';cell(tr,actions);tb.append(tr)}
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
 if(rights.can_delete_ztric&&visible.length){const bar=make('div',undefined,'ztric-deletebar');const all=button('Eliminar todos ('+visible.length+')',()=>removeZtricVisit(m,null,visible.length),'danger');all.dataset.remove='1';bar.append(all);body.append(bar)}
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
  if(open&&rights.can_validate){for(const [state,cls] of [['OK','success'],['DIFERENCIA','warning'],['FALTANTE','danger']]){
   const b=button(state,()=>showValidationForm(m,slot,r,state),cls);b.dataset.write='1';act.append(b)
  }}else if(!rights.can_delete_ztric)act.append(make('span','Solo consulta','data-meta'));
  if(rights.can_delete_ztric){const remove=button('Eliminar',()=>removeZtricVisit(m,r),'danger');remove.dataset.remove='1';act.append(remove)}
  cell(tr,act);tb.append(tr)
 }
 body.append(table);
}

async function removeZtricVisit(m,row=null,count=0){
 if(!isCurrent(m)||m.busy||!rights.can_delete_ztric)return;
 if(m.dirty){setStatus($('dialogStatus'),'Guarda o descarta la validación pendiente antes de eliminar.','error');return}
 const bucket=m.validationTab||'pending',title={pending:'PENDIENTES',ok:'OK PARA ZTRIC',novelty:'ZTRIC CON NOVEDAD'}[bucket],num=row?1:count;
 if(!num)return;
 if(!confirm('¿Eliminar '+(row?'el SKU '+row.sku:'las '+num+' posiciones de '+title)+' del vehículo '+m.visit.placa+'? Se conservará Producto entrante.'))return;
 await mutate(m,'ztric_remove',{bucket,scope:'all',q:'',mode:row?'one':'all',...(row?{id:row.id,revision:row.revision}:{expected_count:num})},'Posición(es) retirada(s) de ZTRIC. Producto entrante se conserva.');
}
function showValidationForm(m,slot,r,state){if(!m.active||!rights.can_validate)return;if(m.dirty&&!confirm('¿Descartar la validación no guardada?'))return;slot.replaceChildren();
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
async function loadUsers(m){const users=await call('users');if(!isCurrent(m))return;m.dirty=false;m.data=users;const body=$('dialogBody');body.replaceChildren();const [table,tb]=col('Usuarios',['USUARIO','VER MÓDULO','PRODUCTO ENTRANTE','VALIDACIÓN','DESPACHO','FACTURADO','ELIMINAR ZTRIC','BD','ACCIÓN']);
 if(!users.length)emptyRow(tb,9,'No hay usuarios activos disponibles.');
 for(const u of users){const tr=make('tr');cell(tr,u.name);const checks={};for(const [key,label] of [['can_view','Ver módulo'],['can_incoming','Producto entrante'],['can_validate','Validación'],['can_dispatch','Despacho'],['can_invoice','FACTURADO'],['can_delete_ztric','Eliminar ZTRIC'],['can_bd','BD']]){const f=make('input');f.type='checkbox';f.checked=!!u[key];f.setAttribute('aria-label',u.name+' · '+label);checks[key]=f;cell(tr,f);f.onchange=()=>{if(key==='can_view'&&!f.checked){for(const [k,c] of Object.entries(checks))if(k!=='can_view')c.checked=false}else if(key!=='can_view'&&f.checked)checks.can_view.checked=true;rowChanges.add(u.id);m.dirty=true}}
 const save=button('Guardar',async()=>{if(rowChanges.size>1&&!confirm('Solo se guardarán los permisos de '+u.name+'. Los cambios de otras filas se descartarán. ¿Continuar?'))return;const payload={id:u.id};for(const [k,f] of Object.entries(checks))payload[k]=f.checked;await mutate(m,'grant',payload,'Permisos de '+u.name+' guardados.')},'primary');cell(tr,save);tb.append(tr)}
 const rowChanges=new Set();body.append(table)}
function requestClose(){if(!modal)return;if(modal.busy)return;if(modal.dirty&&!confirm('¿Cerrar y descartar los cambios no guardados?'))return;clearModal()}
$('closeDialog').onclick=requestClose;$('dialog').addEventListener('cancel',e=>{e.preventDefault();requestClose()});
$('dialogRefresh').onclick=async()=>{const m=modal;if(!m||m.busy)return;if(m.dirty&&!confirm('¿Descartar los cambios sin guardar y actualizar?'))return;try{if(m.visit){await fetchDetails(m);if(m.kind==='incoming'||(m.kind==='dispatch'&&rights.can_dispatch&&!m.data.billing))await getCatalog(true);renderDetail(m)}else if(m.kind==='bd'){await getCatalog(true);renderBD(m)}else if(m.kind==='permissions')await loadUsers(m);if(isCurrent(m))setStatus($('dialogStatus'),'Información actualizada.','ok')}catch(e){if(isCurrent(m))setStatus($('dialogStatus'),errorText(e),'error')}};
$('authForm').onsubmit=login;$('exit').onclick=()=>{if(confirm('¿Cerrar sesión de Control Transportes?'))logout(true)};
$('activeTab').onclick=()=>selectView('active');$('historyTab').onclick=()=>selectView('history');
 $('zPendingTab').onclick=()=>selectView('zPending');$('zOkTab').onclick=()=>selectView('zOk');$('zNoveltyTab').onclick=()=>selectView('zNovelty');
 $('search').oninput=()=>{if(!isZtric()){renderVehicles();return}zSeq++;zOffset=0;zRows=[];zTotal=0;zCounts=null;zLoading=true;renderVehicles();clearTimeout(zSearchTimer);zSearchTimer=setTimeout(()=>void loadZtric(),220)};
 $('zDeleteAll').onclick=()=>removeZtricGlobal();
 $('zScope').onchange=()=>{if(!isZtric())return;zSeq++;zOffset=0;zRows=[];zCounts=null;zTotal=0;void loadZtric()};
$('refresh').onclick=()=>refresh({manual:true});$('bdButton').onclick=openBD;$('permissionsButton').onclick=openPermissions;
setInterval(()=>{if(pin&&!document.hidden)for(const td of document.querySelectorAll('[data-start]'))td.textContent=duration(td.dataset.start)},1000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&pin)void refresh()});window.addEventListener('online',()=>{if(pin)void refresh()});
window.addEventListener('storage',()=>{if(pin&&window.ctNavigationSession?.get()!==pin)logout()});
window.addEventListener('message',e=>{if(e.origin===location.origin&&(e.source===parent||e.source===opener)&&pin&&window.ctNavigationSession?.get()!==pin)logout()});
try{const logoutChannel=new BroadcastChannel('ct_navigation_logout_v3');logoutChannel.onmessage=e=>{if(e.data==='logout'&&pin)logout()}}catch(_){}
const auto=window.ctNavigationSession?.get();if(auto){$('pin').value=auto;void login()}
})();
