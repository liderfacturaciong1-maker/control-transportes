/* Inventario · búsqueda de productos usando únicamente el catálogo autorizado.
 * No realiza RPC, no altera SKU/cantidades en la base y funciona offline.
 */
(function(root){
'use strict';
const clean=v=>String(v??'').trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase();
const skuKey=v=>String(v??'').trim().toUpperCase();
const family=v=>{const f=clean(v);return f==='LTA'?'LATA':f==='RNBRL'?'RN':f;};
const collator=new Intl.Collator('es-CO',{numeric:true,sensitivity:'base'});
const unique=a=>[...new Set(a.filter(Boolean))];
const tokens=v=>clean(v).match(/[0-9]+(?:[.,][0-9]+)?|[A-Z]+/g)||[];
const niceSize=n=>Number.isInteger(n)?String(n):String(+n.toFixed(3));
function getSizes(text){
 const out=[],s=clean(text);
 const pattern=/(\d+(?:[.,]\d+)?)\s*(MILILITROS?|ML|CC|CM3|LITROS?|LTS?|LT|L|ONZAS?|OZ)(?![A-Z0-9])/g;
 for(const match of s.matchAll(pattern)){
  let raw=match[1],unit=match[2],n;
  if(/^(?:MILILITRO|ML$|CC$|CM3$)/.test(unit)){
   // 1.500 ML y 1,500 ML suelen representar miles de mililitros.
   if(/^\d{1,3}[.,]\d{3}$/.test(raw))raw=raw.replace(/[.,]/g,'');
   n=Number(raw.replace(',','.'));if(n>0&&Number.isFinite(n))out.push(niceSize(n)+' ML');
  }else if(/^(?:ONZA|OZ$)/.test(unit)){
   n=Number(raw.replace(',','.'));if(n>0&&Number.isFinite(n))out.push(niceSize(n)+' OZ');
  }else{
   n=Number(raw.replace(',','.'))*1000;if(n>0&&Number.isFinite(n))out.push(niceSize(n)+' ML');
  }
 }
 return unique(out);
}
function getPresentations(text,f){
 const s=clean(text).replace(/[^A-Z0-9]+/g,' '), t=' '+s+' ',out=[];
 const has=re=>re.test(t);
 if(has(/\b(?:PET)\b/)||f==='PET')out.push('PET');
 if(has(/\b(?:LATAS?|LAT|LTA|CAN|CANS)\b/)||f==='LATA')out.push('LATA');
 if(has(/\b(?:VIDRIO|CRISTAL)\b/))out.push('VIDRIO');
 if(has(/\b(?:BOT|BOTELLA|BOTELLAS)\b/))out.push('BOTELLA');
 const nonreturn=has(/\b(?:NO RET(?:ORNABLE)?|NO RETORNABLES|NR|NRET|DESECHABLE)\b/);
 if(nonreturn)out.push('NO RETORNABLE');
 else if(has(/\b(?:RET|RETORNABLES?|RN|RNBRL)\b/)||f==='RN')out.push('RETORNABLE');
 if(has(/\b(?:TW)\b/)||f==='TW')out.push('TW');
 if(has(/\b(?:KEG|BARRIL|BARRILES)\b/))out.push('BARRIL');
 if(has(/\b(?:GARRAFA|GARRAFAS)\b/))out.push('GARRAFA');
 if(has(/\b(?:BOLSA|BOLSAS)\b/))out.push('BOLSA');
 return unique(out);
}
function indexCatalog(catalog,allowed=''){
 const seen=new Set(),result=[],scope=family(allowed);
 for(const r of Array.isArray(catalog)?catalog:[]){
  if(!r||r.seccion&&r.seccion!=='BD')continue;
  const sku=skuKey(r.sku),descripcion=String(r.descripcion??'').trim(),f=family(r.familia);
  if(!sku||seen.has(sku)||scope&&f!==scope)continue;
  seen.add(sku);
  const sizes=getSizes(descripcion),presentations=getPresentations(descripcion,f);
  const words=unique([...tokens(descripcion),...tokens(f),...presentations.flatMap(tokens),...sizes.flatMap(tokens),
   ...(f==='LATA'?['LTA','LAT']:f==='RN'?['RNBRL','RET']:[])]);
  result.push({sku,descripcion,familia:f,presentations,sizes,words});
 }
 return result;
}
// Todos los términos deben corresponder a palabras de la descripción o
// atributos derivados. Los números coinciden exactamente (330 no es 3300).
function compileQuery(query){
 const sizes=getSizes(query);
 // Permite '1.5 L' y '1500 ML' indistintamente, sin perder otros términos.
 const rest=sizes.length?clean(query).replace(/\d+(?:[.,]\d+)?\s*(MILILITROS?|ML|CC|CM3|LITROS?|LTS?|LT|L|ONZAS?|OZ)(?![A-Z0-9])/g,' '):query;
 return {terms:tokens(rest),sizes};
}
function scorePrepared(item,query){
 if(query.sizes.some(size=>!item.sizes.includes(size)))return -1;
 let total=query.sizes.length*5;
 for(const q of query.terms){
  let best=-1;const isNumber=/^\d/.test(q);
  for(const w of item.words){
   if(w===q)best=Math.max(best,10);
   else if(!isNumber&&w.startsWith(q))best=Math.max(best,7);
   else if(!isNumber&&q.length>=3&&w.includes(q))best=Math.max(best,3);
  }
  if(best<0)return -1;
  total+=best;
 }
 return total;
}
function score(item,query){return scorePrepared(item,compileQuery(query));}
const UNKNOWN='__SIN_IDENTIFICAR__';
function filterCatalog(index,query='',filters={}){
 const prepared=compileQuery(query);
 return index.filter(i=>(!filters.family||(filters.family===UNKNOWN?!i.familia:i.familia===filters.family))
   &&(!filters.presentation||(filters.presentation===UNKNOWN?!i.presentations.length:i.presentations.includes(filters.presentation)))
   &&(!filters.size||(filters.size===UNKNOWN?!i.sizes.length:i.sizes.includes(filters.size))))
  .map(item=>({item,score:scorePrepared(item,prepared)})).filter(x=>x.score>=0)
  .sort((a,b)=>b.score-a.score||collator.compare(a.item.descripcion,b.item.descripcion)||collator.compare(a.item.sku,b.item.sku)).map(x=>x.item);
}
function facets(index){
 return {
  family:unique(index.map(i=>i.familia||UNKNOWN)).sort(collator.compare),
  presentation:unique(index.flatMap(i=>i.presentations.length?i.presentations:[UNKNOWN])).sort(collator.compare),
  size:unique(index.flatMap(i=>i.sizes.length?i.sizes:[UNKNOWN])).sort(collator.compare)
 };
}
function mount(opts){
 const doc=root.document,sku=opts.skuInput,wrap=sku?.closest('label');
 if(!doc||!wrap||!opts.form||!wrap.parentNode)return null;
 const make=(tag,cls,text)=>{const node=doc.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;return node;};
 const button=(txt,cls='secondary')=>{const b=make('button',cls,txt);b.type='button';return b;};
 const host=make('div','ctProductFinder');host.id='ctProductFinder';
 const modes=make('div','ctProductModes');modes.setAttribute('role','group');modes.setAttribute('aria-label','Buscar producto por');
 const bySku=button('Por SKU','ctProductMode'),byDesc=button('Por descripción','ctProductMode');modes.append(bySku,byDesc);
 const panel=make('div','ctProductPanel'),queryLabel=make('label','ctProductLabel','Buscar descripción'),query=make('input','ctProductQuery');
 query.id='ctProductQuery';query.type='search';query.inputMode='text';query.autocomplete='off';query.spellcheck=false;query.maxLength=120;query.placeholder='Ej. CERV LAT 330';query.enterKeyHint='search';queryLabel.htmlFor=query.id;queryLabel.append(query);
 const filterBar=make('div','ctProductFilters'),sels={};
 for(const [key,title] of [['family','Familia'],['presentation','Presentación'],['size','Tamaño']]){
  const label=make('label','ctProductLabel',title),select=make('select','ctProductFilter');select.id='ctProductFilter_'+key;label.htmlFor=select.id;label.append(select);filterBar.append(label);sels[key]=select;
 }
 const info=make('div','ctProductInfo');info.setAttribute('role','status');info.setAttribute('aria-live','polite');
 const list=make('div','ctProductResults');list.setAttribute('role','group');list.setAttribute('aria-label','Productos encontrados');
 const more=button('Ver más resultados','secondary ctProductMore');
 const change=button('Buscar otro producto','secondary ctProductChange');
 panel.append(queryLabel,filterBar,info,list,more);host.append(modes,panel,change);wrap.parentNode.insertBefore(host,wrap);
 const originalRequired=sku.required;
 let mode='sku',context='',catalogRef=null,scopeKey='',index=[],facetValues=facets([]),filters={family:'',presentation:'',size:''},limit=30,lastRender='',selected='';
 const locked=()=>!!opts.locked();
 function clearQuantities(){for(const input of opts.quantityInputs||[])if(input)input.value='';}
 function notify(){opts.onSkuChange?.();}
 function rebuild(){
  const next=opts.catalog()||[],scope=family(opts.allowedFamily()),ctx=String(opts.context());
  if(ctx!==context){context=ctx;filters={family:'',presentation:'',size:''};query.value='';limit=30;lastRender='';}
  if(next!==catalogRef||scope!==scopeKey){catalogRef=next;scopeKey=scope;index=indexCatalog(next,scope);facetValues=facets(index);lastRender='';}
  if(scope)filters.family=scope;
 }
 function fillSelect(key,values,allLabel){
  const s=sels[key],optsArr=key==='family'&&scopeKey?[[scopeKey,scopeKey]]:[['',allLabel],...values.map(v=>[v,v===UNKNOWN?'Sin identificar':v])];
  const stamp=JSON.stringify(optsArr);
  if(s.dataset.options!==stamp){s.replaceChildren();for(const [value,text] of optsArr){const o=make('option','',text);o.value=value;s.append(o);}s.dataset.options=stamp;}
  if(!optsArr.some(([v])=>v===filters[key]))filters[key]=optsArr[0]?.[0]||'';
  s.value=filters[key];s.disabled=locked()||(key==='family'&&!!scopeKey);
 }
 function renderResults(){
  rebuild();const values=facetValues;
  fillSelect('family',values.family,'Todas');fillSelect('presentation',values.presentation,'Todas');fillSelect('size',values.size,'Todos');
  const stamp=JSON.stringify([query.value,filters,limit,locked(),index.length]);
  if(stamp===lastRender)return;lastRender=stamp;
  const found=filterCatalog(index,query.value,filters),visible=found.slice(0,limit);
  info.textContent=found.length?found.length+' producto'+(found.length===1?'':'s')+(found.length>limit?' · mostrando '+visible.length:''):(index.length?'Sin coincidencias. Prueba otras abreviaciones o filtros.':'No hay productos disponibles en el catálogo de esta familia.');
  const fragment=doc.createDocumentFragment();
  for(const item of visible){
   const b=button('','ctProductResult');b.disabled=locked();
   const desc=make('strong','ctProductDesc',item.descripcion||'Sin descripción');
   const meta=make('span','ctProductMeta','SKU '+item.sku+(item.familia?' · '+item.familia:''));
   const hint=make('span','ctProductMeta',unique([...item.presentations,...item.sizes]).join(' · '));
   if(hint.textContent)b.append(desc,meta,hint);else b.append(desc,meta);
   b.setAttribute('aria-label','Seleccionar SKU '+item.sku+' '+item.descripcion);
   b.addEventListener('click',()=>choose(item.sku));fragment.append(b);
  }
  list.replaceChildren(fragment);more.hidden=found.length<=limit;more.disabled=locked();
 }
 function refresh(){
  const descMode=mode==='description',off=locked();
  bySku.disabled=byDesc.disabled=query.disabled=change.disabled=off;
  bySku.setAttribute('aria-pressed',String(!descMode));byDesc.setAttribute('aria-pressed',String(descMode));
  sku.readOnly=descMode;sku.required=descMode?false:originalRequired;
  // La caja SKU sólo se oculta si no existe una selección. Sigue siendo la
  // única fuente autorizada de SKU para el guardado existente.
  wrap.hidden=descMode&&!selected;wrap.classList.toggle('ctProductSkuHidden',wrap.hidden);
  panel.hidden=!descMode||!!selected;change.hidden=!descMode||!selected;
  if(descMode&&!selected)renderResults();
 }
 function reset(clearFilters=false){
  selected='';sku.value='';query.value='';limit=30;lastRender='';
  if(clearFilters){filters={family:'',presentation:'',size:''};context='';catalogRef=null;index=[];}
  refresh();
 }
 function focus(){
  if(mode==='description'&&!selected){if(!query.disabled)query.focus({preventScroll:true});}
  else if(mode==='description'&&selected){const first=(opts.quantityInputs||[]).find(x=>x&&!x.disabled);if(first)first.focus({preventScroll:true});else if(!change.disabled)change.focus();}
  else if(!sku.disabled)sku.focus({preventScroll:true});
 }
 function choose(value){
  if(locked()||mode!=='description')return;
  rebuild();const item=index.find(i=>i.sku===skuKey(value));if(!item){lastRender='';renderResults();return;}
  clearQuantities();selected=item.sku;sku.value=item.sku;refresh();notify();focus();
 }
 function setMode(next){
  if(locked()||next===mode)return;
  mode=next;reset(false);clearQuantities();notify();focus();
 }
 function voiceSku(value){
  // Dictar explícitamente un SKU conserva el circuito nativo de dictado.
  if(locked())return;
  if(skuKey(sku.value)!==skuKey(value))clearQuantities();
  mode='sku';selected='';query.value='';lastRender='';sku.value=skuKey(value);refresh();
 }
 bySku.addEventListener('click',()=>setMode('sku'));byDesc.addEventListener('click',()=>setMode('description'));
 change.addEventListener('click',()=>{if(locked())return;reset(false);clearQuantities();notify();focus();});
 query.addEventListener('input',()=>{limit=30;lastRender='';list.scrollTop=0;renderResults();});
 query.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();renderResults();list.querySelector('button:not(:disabled)')?.focus();}});
 for(const [key,sel] of Object.entries(sels))sel.addEventListener('change',()=>{filters[key]=sel.value;limit=30;lastRender='';list.scrollTop=0;renderResults();});
 more.addEventListener('click',()=>{limit+=30;lastRender='';renderResults();});
 refresh();
 return {refresh,reset,focus,voiceSku,isDescription:()=>mode==='description',selection:()=>selected};
}
root.InventoryProductSearch={indexCatalog,filterCatalog,facets,score,getSizes,getPresentations,mount};
if(typeof module==='object'&&module.exports)module.exports=root.InventoryProductSearch;
})(typeof window==='object'?window:globalThis);
