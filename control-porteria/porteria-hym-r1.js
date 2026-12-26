/* HYM T2 — only the physical departure form; group display helpers. */
(()=>{
'use strict';
if(window.ctPorteriaHymR1)return;
const normalizeDTs=text=>String(text??'').trim().split(/[\s,;]+/).filter(Boolean);
function validateDTs(text){
 const dts=normalizeDTs(text);
 if(dts.length<2||dts.length>50)throw Error('Ingresa entre 2 y 50 DT.');
 if(dts.some(dt=>!/^\d{10}$/.test(dt)))throw Error('Cada DT debe tener exactamente 10 dígitos.');
 if(new Set(dts).size!==dts.length)throw Error('Hay DT repetidos. Corrige la lista.');
 return dts;
}
// One physical row per HYM group, never group ordinary rows merely by plate.
function group(rows,field='dt'){
 const groups=new Map(),out=[];
 for(const row of rows){
  const id=String(row.id),g=String(row.hym_salida_id??'');
  if(!/^\d+$/.test(g)||g==='0'){
   out.push({...row,hym_member_ids:[id]});continue;
  }
  if(!groups.has(g)){const list=[];groups.set(g,list);out.push(list);}
  groups.get(g).push(row);
 }
 return out.map(item=>{
  if(!Array.isArray(item))return item;
  const members=item.slice().sort((a,b)=>Number(a.hym_orden||0)-Number(b.hym_orden||0)||String(a.id).localeCompare(String(b.id),undefined,{numeric:true}));
  const first=members[0];
  return {...first,[field]:members.map(m=>String(m[field]??'')).filter(Boolean).join(' / '),
   hym_member_ids:members.map(m=>String(m.id))};
 });
}
window.ctPorteriaHymR1={normalizeDTs,validateDTs,group};
const form=document.getElementById('departure');
if(!form||typeof refresh!=='function'||typeof data==='undefined'||typeof rights==='undefined')return;
const selected=form.elements.id,condition=form.elements.condicion,dt=form.elements.dt,submit=form.querySelector('button:not([type]),button[type=submit]');
if(!selected||!condition||!dt||!submit)return;
const original=form.onsubmit;
const label=document.createElement('label');label.className='ctHymSelect';label.hidden=true;
const checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.id='ctHymCheckR1';
label.append(checkbox,document.createTextNode(' HYM'));
submit.before(label);
const panel=document.createElement('div');panel.className='ctHymPanel';panel.hidden=true;
const top=document.createElement('div');top.className='ctHymTop';
const name=document.createElement('label');name.htmlFor='ctHymListR1';name.textContent='DT de salida HYM';
const count=document.createElement('span');count.className='ctHymCount';top.append(name,count);
const list=document.createElement('textarea');list.id='ctHymListR1';list.inputMode='numeric';list.rows=3;list.placeholder='8000000001\n8000000002\n8000000003';list.setAttribute('aria-describedby','ctHymHintR1');
const hint=document.createElement('small');hint.id='ctHymHintR1';hint.textContent='Escribe un DT por línea o pega una columna de Excel. Todos tendrán la misma placa y hora de salida.';
const message=document.createElement('p');message.className='ctHymMessage';message.setAttribute('role','status');panel.append(top,list,hint,message);form.append(panel);
const style=document.createElement('style');style.textContent=`
#departure .ctHymSelect{display:inline-flex;gap:7px;align-items:center;padding:9px 12px;border:1px solid #4c6875;border-radius:12px;font-weight:850;color:#ffd13d;background:#172e36;cursor:pointer}
#departure .ctHymSelect:has(input:checked){background:#ffd13d;color:#14202a;border-color:#ffd13d}
#departure .ctHymSelect input{accent-color:#ffd13d;margin:0}
#departure .ctHymPanel{flex-basis:100%;width:100%;display:grid;gap:8px;border:1px solid #53717a;border-radius:14px;background:#14252e;padding:13px}
#departure .ctHymTop{display:flex;align-items:center;justify-content:space-between;gap:10px;font-weight:800}
#departure .ctHymCount{color:#4cc4b0;font-variant-numeric:tabular-nums}
#departure .ctHymPanel textarea{min-height:92px;resize:vertical;font-family:monospace;font-size:15px;line-height:1.6}
#departure .ctHymPanel small{color:#b1c6ce}
#departure .ctHymMessage{margin:0;font-size:13px;color:#ffd13d;overflow-wrap:anywhere}
#departure .ctHymMessage:empty{display:none}
#departure .ctHymMessage[data-error=true]{color:#ff9ba5}
#ctdLoadedRows td:nth-child(2),#ctReportRows td:nth-last-child(2){white-space:normal;min-width:125px;max-width:420px;overflow-wrap:anywhere;line-height:1.5}
`;document.head.append(style);
let active=false,sending=false,previousCondition='Vacío',previousDT='',boundID='';
const vehicle=()=>data.mov.find(m=>String(m.id)===String(selected.value)&&!m.salida&&archive.visible('operation',m.id));
function say(text,error=false){message.textContent=text;message.dataset.error=String(error)}
function updateCount(){const n=normalizeDTs(list.value).length;count.textContent=n+' DT';}
function exitMode(clear=true){
 if(active){condition.value=previousCondition;dt.value=previousDT;}
 active=false;checkbox.checked=false;panel.hidden=true;dt.hidden=false;
 if(clear){list.value='';say('');updateCount();}
}
function update(){
 const m=vehicle(),edit=!!rights.can_edit,allowed=!!m&&m.tipo==='T2'&&edit;
 if(sending)return;
 if(!allowed||(boundID&&boundID!==String(selected.value)))exitMode();
 boundID=String(selected.value||'');
 label.hidden=!allowed;checkbox.disabled=!allowed;
 if(active){condition.value='Cargado';dt.hidden=true;}
 condition.disabled=active||!edit;dt.disabled=active||!edit;list.disabled=!active||!edit;
}
checkbox.addEventListener('change',()=>{
 if(!checkbox.checked){exitMode(false);update();return;}
 update();
 if(!vehicle()||vehicle().tipo!=='T2'||!rights.can_edit){checkbox.checked=false;return;}
 previousCondition=condition.value;previousDT=dt.value;active=true;
 if(!list.value.trim()&&previousDT.trim())list.value=previousDT.trim();
 condition.value='Cargado';dt.hidden=true;panel.hidden=false;updateCount();update();list.focus();
});
selected.addEventListener('change',update);
list.addEventListener('input',()=>{say('');updateCount()});
form.addEventListener('reset',()=>{queueMicrotask(()=>{if(!sending){exitMode();boundID='';update()}})});
function lock(flag){
 sending=flag;for(const e of [selected,checkbox,list,form.elements.placa_documento,form.elements.segundo,submit])if(e)e.disabled=flag||!rights.can_edit;
 if(!flag)update();
}
form.onsubmit=async function(e){
 if(!active)return original?.call(form,e);
 e.preventDefault();if(sending)return;
 const m=vehicle();if(!rights.can_edit||!m||m.tipo!=='T2'){say('Selecciona un T2 disponible.',true);return;}
 let dts;try{dts=validateDTs(list.value)}catch(err){say(err.message,true);list.focus();return;}
 const payload={id:String(m.id),condicion:'Cargado',dts,placa_documento:form.elements.placa_documento.value,segundo:form.elements.segundo.checked};
 const session=ctNavigationSession.get();
 if(!session||!pin){say('Sesión finalizada.',true);return;}
 if(!confirm('Registrar salida HYM de '+m.placa+' con '+dts.length+' DT?'))return;
 lock(true);say('Registrando todos los DT…');
 try{
  const {data:res,error}=await db.rpc('ct_porteria_departure_hym_r1',{p_pin:pin,p_data:payload});
  if(error||res?.ok!==true||Number(res.cantidad)!==dts.length)throw Error(error?.message||'No se confirmó la salida HYM.');
  exitMode();form.reset();boundID='';
  const status=document.getElementById('status');if(status)status.textContent='Salida HYM guardada: '+dts.length+' DT.';
  alert('Salida HYM registrada: '+dts.length+' DT para '+m.placa+'.');
  await refresh();
 }catch(err){say(err.message+' Si la conexión falló, revisa el historial antes de repetir.',true)}
 finally{lock(false)}
};
setInterval(update,500);
update();
})();
