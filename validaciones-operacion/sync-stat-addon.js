(()=>{'use strict';
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const normalize=s=>String(s??'').trim().toUpperCase();
const clean=s=>normalize(s).replace(/[^A-Z0-9]/g,'');
const LS_GATE_RAW='ct_validation_gate_raw_v2';
const LS_GATE_META='ct_validation_gate_raw_meta_v2';
const LS_STAT_ROWS='ct_validation_stat_rows_v1';
const LS_STAT_META='ct_validation_stat_meta_v1';
const read=(k,f)=>{try{const v=localStorage.getItem(k);return v?JSON.parse(v):f}catch{return f}};
const write=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{}}
const del=k=>{try{localStorage.removeItem(k)}catch{}}
let gateRows=read(LS_GATE_RAW,[]);
let statRows=read(LS_STAT_ROWS,[]);
let observerReady=false;

function canUpload(){const excel=$('excel');return !!excel && !excel.disabled;}
function canDelete(){const clear=$('clear');return !!clear && !clear.hidden && !clear.disabled;}
function setMsg(id,msg,bad=false){const el=$(id);if(!el)return;el.textContent=msg;el.classList.toggle('ctError',!!bad);}
function syncRightsUI(){
  if($('ctStatRights')) $('ctStatRights').textContent=canUpload()?'Cargue autorizado':'Solo consulta del archivo STAT';
  if($('ctStatLabel')) $('ctStatLabel').disabled=!canUpload();
  if($('ctStatFile')) $('ctStatFile').disabled=!canUpload();
  if($('ctStatDelete')) $('ctStatDelete').hidden=!canDelete();
}
function statStatus(){const meta=read(LS_STAT_META,{});const n=Array.isArray(statRows)?statRows.length:0;return n?`Archivo STAT guardado: ${meta.fileName||'STAT'} · ${n} registros.`:'Sin archivo STAT guardado.'}
function gateStatusLocal(){const meta=read(LS_GATE_META,{});return meta?.fileName||''}
function refreshStatStatus(){if($('ctStatStatus')) $('ctStatStatus').textContent=statStatus();}

function parseGateMatrix(a){
  const head=a.findIndex(r=>normalize(r[1])==='TRANSPORTE'&&normalize(r[11])==='HORA SAL');
  if(head<0) throw Error('No se encontró Transporte en B y Hora Sal en L');
  const map=new Map();
  for(const r of a.slice(head+1)){
    const transporte=String(r[1]??'').trim();
    if(!/^\d{10}$/.test(transporte)) continue;
    let h=r[11];
    if(typeof h==='number'&&Number.isFinite(h)&&h>=0&&h<1){const sec=Math.round(h*86400);h=[Math.floor(sec/3600),Math.floor(sec/60)%60,sec%60].map(x=>String(x).padStart(2,'0')).join(':');}
    h=String(h??'').trim().padStart(8,'0');
    const g=String(r[9]??'').trim();
    map.set(transporte,{transporte,hora:h,g});
  }
  if(!map.size) throw Error('No hay transportes válidos en Salidas.');
  return [...map.values()];
}
async function parseGateFile(file){
  const buf=await file.arrayBuffer();
  const b=new Uint8Array(buf);
  let a;
  if((b[0]===255&&b[1]===254)||(b[0]===254&&b[1]===255)){
    a=new TextDecoder(b[0]===255?'utf-16le':'utf-16be').decode(buf).split(/\r?\n/).map(l=>l.split('\t'));
  }else{
    const wb=XLSX.read(buf,{type:'array'});
    a=XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{header:1,raw:true,defval:''});
  }
  return parseGateMatrix(a);
}
function parseStatMatrix(a){
  const rows=[];
  for(const r of a.slice(1)){
    const raw=String(r[1]??'').trim();
    const transporte=clean(raw.replace(/^S/i,''));
    if(!transporte) continue;
    const d=normalize(r[3]).replace(/[^A-Z]/g,'').slice(0,1);
    const e=normalize(r[4]).replace(/[^A-Z]/g,'').slice(0,1);
    const f=normalize(r[5]).replace(/[^A-Z]/g,'').slice(0,1);
    rows.push({transporte,statRuta:raw||('S'+transporte),placa:normalize(r[2]??''),d,e,f,ok:d==='S'&&e==='S'&&f==='U'});
  }
  if(!rows.length) throw Error('El archivo STAT no contiene filas válidas.');
  return rows;
}
async function parseStatFile(file){
  const wb=XLSX.read(await file.arrayBuffer(),{type:'array'});
  const a=XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{header:1,raw:false,defval:''});
  return parseStatMatrix(a);
}
function invoiceRows(){
  const all=[];
  [['readyRows',false],['restrictedRows',false],['deliveredRows',true]].forEach(([id,delivered])=>{
    const body=$(id); if(!body) return;
    [...body.querySelectorAll('tr')].forEach(tr=>{
      const tds=[...tr.children].map(td=>td.textContent.replace(/\s+/g,' ').trim());
      if(!tds.length||/^sin /i.test(tds.join(' '))) return;
      const item={transporte:tds[0]||'',viaje:tds[1]||'',placa:tds[2]||'',entregada:delivered};
      if(item.transporte) all.push(item);
    });
  });
  return all;
}
function computePending(){
  const gateMap=Object.fromEntries((gateRows||[]).map(r=>[clean(r.transporte),r]));
  const statMap=Object.fromEntries((statRows||[]).map(r=>[clean(r.transporte),r]));
  const inv=invoiceRows();
  const uniq=new Map();
  inv.forEach(r=>{const k=clean(r.transporte); if(k&&!uniq.has(k)) uniq.set(k,r)});
  return [...uniq.keys()].flatMap(k=>{
    const g=gateMap[k];
    if(!g || String(g.g).trim()!=='5') return [];
    const s=statMap[k];
    if(s && s.ok) return [];
    const row=uniq.get(k)||{};
    const reason=!s?'Sin coincidencia en STAT':`Secuencia ${(s.d||'—')}-${(s.e||'—')}-${(s.f||'—')} distinta de S-S-U`;
    return [{transporte:k,viaje:row.viaje||'',placa:row.placa||s?.placa||'',hora:g.hora||'',g:String(g.g||''),razon:reason}];
  });
}
function renderPending(selected=''){
  const items=computePending();
  if($('ctPendingSyncCount')) $('ctPendingSyncCount').textContent=String(items.length);
  if($('ctPendingSyncToggle')) $('ctPendingSyncToggle').classList.toggle('empty',!items.length);
  if($('ctPendingSyncSelect')){
    $('ctPendingSyncSelect').innerHTML='<option value="">Selecciona un transporte</option>'+items.map(x=>`<option value="${esc(x.transporte)}">${esc(x.transporte)} · ${esc(x.placa||'SIN PLACA')}</option>`).join('');
    if(selected && items.some(x=>x.transporte===selected)) $('ctPendingSyncSelect').value=selected;
  }
  const current=$('ctPendingSyncSelect')?.value||'';
  const visible=current?items.filter(x=>x.transporte===current):items;
  if($('ctPendingSyncList')) $('ctPendingSyncList').innerHTML=visible.length?visible.map(x=>`<div class="ctSyncTruckItem"><b>${esc(x.transporte)}</b><small>Viaje: ${esc(x.viaje||'—')} · Placa: ${esc(x.placa||'—')}</small><small>Salidas SAP → G: ${esc(x.g)} · Hora Sal: ${esc(x.hora||'—')}</small><small>STAT → ${esc(x.razon)}</small></div>`).join(''):'<div class="ctSyncTruckEmpty">No hay pendientes de sincronización.</div>';
}
function syncGateFromStorage(){gateRows=read(LS_GATE_RAW,[]);renderPending($('ctPendingSyncSelect')?.value||'');}
function syncStatFromStorage(){statRows=read(LS_STAT_ROWS,[]);refreshStatStatus();renderPending($('ctPendingSyncSelect')?.value||'');}

function bindEvents(){
  $('ctStatLabel')?.addEventListener('click',()=>{if(canUpload()) $('ctStatFile')?.click();});
  $('ctStatFile')?.addEventListener('change',async e=>{
    const file=e.target.files?.[0]; if(!file) return;
    if(!canUpload()){ setMsg('ctStatFeedback','Sin permiso para cargar STAT',true); e.target.value=''; return; }
    try{setMsg('ctStatFeedback',`Leyendo ${file.name}…`); statRows=await parseStatFile(file); write(LS_STAT_ROWS,statRows); write(LS_STAT_META,{fileName:file.name,updatedAt:new Date().toISOString(),total:statRows.length}); refreshStatStatus(); renderPending(); setMsg('ctStatFeedback',`Archivo STAT cargado: ${statRows.length} registros.`);}catch(err){setMsg('ctStatFeedback','Error de cargue STAT: '+err.message,true)}finally{e.target.value='';}
  });
  $('ctStatDelete')?.addEventListener('click',()=>{
    if(!canDelete()) return;
    if(!confirm('¿Eliminar el archivo STAT guardado en este navegador?')) return;
    del(LS_STAT_ROWS); del(LS_STAT_META); statRows=[]; refreshStatStatus(); renderPending(); setMsg('ctStatFeedback','Archivo STAT eliminado.');
  });
  $('ctPendingSyncToggle')?.addEventListener('click',()=>{const box=$('ctPendingSyncPopup'); if(box) box.hidden=!box.hidden; renderPending($('ctPendingSyncSelect')?.value||'');});
  $('ctPendingSyncClose')?.addEventListener('click',()=>{if($('ctPendingSyncPopup')) $('ctPendingSyncPopup').hidden=true;});
  $('ctPendingSyncSelect')?.addEventListener('change',e=>renderPending(e.target.value));
  document.addEventListener('click',e=>{const box=$('ctPendingSyncPopup'),btn=$('ctPendingSyncToggle'); if(!box||box.hidden) return; if(box.contains(e.target)||btn?.contains(e.target)) return; box.hidden=true;});
  $('ctGateFile')?.addEventListener('change',async e=>{
    const file=e.target.files?.[0]; if(!file) return;
    try{const parsed=await parseGateFile(file); gateRows=parsed; write(LS_GATE_RAW,gateRows); write(LS_GATE_META,{fileName:file.name,updatedAt:new Date().toISOString(),total:parsed.length}); renderPending($('ctPendingSyncSelect')?.value||'');}
    catch(err){console.warn('No se pudo guardar la lectura local de Salidas:',err.message)}
  },true);
  $('ctGateDelete')?.addEventListener('click',()=>{
    setTimeout(()=>{const t=( $('ctGateFeedback')?.textContent||'' )+' '+( $('ctGateStatus')?.textContent||'' ); if(/Reporte eliminado|SIN ARCHIVO SAP GUARDADO/i.test(t)){del(LS_GATE_RAW);del(LS_GATE_META);gateRows=[];renderPending($('ctPendingSyncSelect')?.value||'');}},1200);
  });
}
function observeTables(){
  if(observerReady) return; observerReady=true;
  ['readyRows','restrictedRows','deliveredRows','workspace','clear','excel'].forEach(id=>{
    const el=$(id); if(!el) return;
    new MutationObserver(()=>{syncRightsUI(); syncGateFromStorage();}).observe(el,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden','disabled','style']});
  });
}
function init(){
  syncRightsUI(); refreshStatStatus(); renderPending(); bindEvents(); observeTables();
  window.addEventListener('storage',e=>{if([LS_GATE_RAW,LS_STAT_ROWS,LS_GATE_META,LS_STAT_META].includes(e.key)) {syncGateFromStorage(); syncStatFromStorage();}});
  setInterval(()=>{syncRightsUI(); syncGateFromStorage();},4000);
}
if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',init); else init();
})();
