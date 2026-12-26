/* Control Portería — Alerta crítica aprobada.
   Usa exclusivamente el indicador .vehicle-clock.late que aplica porteria.js.
   No cambia el umbral, datos, registros, permisos ni las otras pestañas. */
(()=>{
'use strict';
const bay=document.getElementById('bay');
if(!bay||document.getElementById('ctBayCriticalStylesR1'))return;
const styles=document.createElement('style');
styles.id='ctBayCriticalStylesR1';
styles.textContent=`
#bay .vehicle.ct-bay-critical{
  background:#582a34;
  border-color:#ff5665;
  box-shadow:0 0 0 3px #e4445266;
  animation:ctBayCriticalPulseR1 2s ease-in-out infinite;
}
#bay .vehicle .ct-bay-critical-badge{
  display:inline-block;
  justify-self:center;
  color:#fff4f4;
  background:#a22635;
  border:1px solid #ed6977;
  border-radius:20px;
  padding:5px 11px;
  font-size:11px;
  font-weight:800;
  line-height:1.25;
  letter-spacing:.02em;
  white-space:normal;
  text-align:center;
}
#bay .vehicle.ct-bay-critical .vehicle-clock.late{
  color:#ffd2d8;
  background:#472f39;
  border-color:#a85a67;
}
@keyframes ctBayCriticalPulseR1{
  0%,100%{background:#3c2530;border-color:#ee5565;box-shadow:0 0 0 2px #e4445533}
  50%{background:#84323e;border-color:#ff9ba4;box-shadow:0 0 0 4px #e4445577,0 0 16px #e4445544}
}
@media(prefers-reduced-motion:reduce){
  #bay .vehicle.ct-bay-critical{animation:none!important;background:#582a34;border-color:#ff5665;box-shadow:0 0 0 3px #e4445266}
}
`;
document.head.append(styles);
const ALERT='ct-bay-critical',BADGE='ct-bay-critical-badge';
function scan(){
  for(const card of bay.querySelectorAll('.vehicle')){
    const clock=card.querySelector('.vehicle-clock');
    const late=!!clock&&clock.classList.contains('late');
    if(card.classList.contains(ALERT)!==late)card.classList.toggle(ALERT,late);
    const badge=card.querySelector('.'+BADGE);
    if(late&&!badge){
      const label=document.createElement('span');
      label.className=BADGE;label.textContent='⚠ TIEMPO EXCEDIDO';
      card.prepend(label);
    }else if(!late&&badge){badge.remove();}
  }
}
let scheduled=false;
function queue(){
  if(scheduled)return;
  scheduled=true;
  const run=()=>{scheduled=false;scan()};
  // Agrupa los cambios del cronómetro y las recreaciones de tarjetas.
  if(typeof requestAnimationFrame==='function'&&!document.hidden)requestAnimationFrame(run);
  else setTimeout(run,0);
}
scan();
if(typeof MutationObserver==='function'){
  const observer=new MutationObserver(queue);
  observer.observe(bay,{subtree:true,childList:true,attributes:true,attributeFilter:['class']});
}else setInterval(scan,1000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden){scheduled=false;scan()}});
})();
