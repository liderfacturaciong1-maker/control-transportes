(()=>{'use strict';
const $=id=>document.getElementById(id);
const compact=x=>String(x??'').trim().toUpperCase().replace(/[^A-Z0-9]/g,'');
let videoStream=null,active=false,reader=null,controls=null,timer=null,processing=false,count=0;
const message=(value,error=false)=>{const el=$('ctReceiveFeedback');if(!el)return;el.textContent=value;el.style.color=error?'#aa2626':'#137448'};
function parseTransport(input){
 const raw=String(input??'').trim();if(!raw)throw Error('Escanea primero un código de barras.');
 // Formato GS1 de la factura, AI (8020) seguido del transporte de 10 dígitos.
 let match=raw.match(/\(8020\)\s*(\d{10,})/);
 if(!match){const i=raw.indexOf('8020');if(i>=0){match=raw.slice(i+4).replace(/^[\x1d\s]+/,'').match(/^(\d{10,})/)}}
 if(match)return match[1].slice(0,10);
 if(/^\d{10}$/.test(raw))return raw;
 throw Error('No se encontró un transporte válido de 10 dígitos en el código (AI 8020).');
}
function stop(){active=false;clearTimeout(timer);try{controls?.stop?.()}catch{}controls=null;try{reader?.reset?.()}catch{}reader=null;videoStream?.getTracks().forEach(t=>t.stop());videoStream=null;const v=$('ctReceiveVideo');if(v)v.srcObject=null;const panel=$('ctReceiveCameraPanel');if(panel)panel.hidden=true}
async function process(){if(processing)return;const api=window.ctInvoiceReceiveApi;if(!api)return message('Primero ingresa con tu PIN y carga las facturas.',true);
 const state=api.snapshot();if(!state.write)return message('Tu usuario no tiene permiso para modificar facturas.',true);
 let transport;try{transport=parseTransport($('ctReceiveBarcode').value)}catch(e){return message(e.message,true)}
 const plate=compact($('ctReceivePlate').value);
 const matches=state.rows.filter(r=>!r.entregada&&String(r.transporte??'').trim()===transport);
 if(!matches.length)return message('No se encontró el transporte '+transport+' en las facturas pendientes del Excel. No se modificó ningún registro.',true);
 const selected=plate?matches.filter(r=>compact(r.placa)===plate):matches;
 if(!selected.length)return message('El transporte '+transport+' está cargado, pero no corresponde a la placa '+plate+'. No se modificó nada.',true);
 if(selected.length!==1)return message('El transporte '+transport+' tiene '+selected.length+' registros. Escribe una placa para identificar el correcto. Si coinciden placa y transporte, marca la factura manualmente.',true);
 const row=selected[0];if(row.recibido===true)return message('✓ Ya estaba RECIBIDO: transporte '+transport+' · placa '+row.placa+'. No se hizo un registro duplicado.');
 processing=true;$('ctReceiveProcess').disabled=true;
 try{const result=await api.receive(row.id);count++;$('ctReceiveScanCount').textContent=count+' registradas en esta sesión';message('✓ RECIBIDO confirmado · Transporte '+result.transporte+' · Placa '+result.placa+' · El chulito verde ya aparece en la tabla.');$('ctReceiveBarcode').value='';$('ctReceiveBarcode').focus({preventScroll:true});}
 catch(e){message('No se pudo marcar RECIBIDO: '+e.message,true)}
 finally{processing=false;$('ctReceiveProcess').disabled=false}
}
async function acceptScan(raw){if(!active||processing)return;try{parseTransport(raw)}catch{return} $('ctReceiveBarcode').value=raw;stop();await process()}
async function fallback(video){if(!active)return;try{if(!window.ZXingBrowser){await new Promise((resolve,reject)=>{const existing=document.querySelector('script[data-ct-zxing-receive]');if(existing){if(window.ZXingBrowser)return resolve();existing.addEventListener('load',resolve,{once:true});existing.addEventListener('error',()=>reject(Error('Error cargando ZXing')),{once:true});return}const s=document.createElement('script');s.dataset.ctZxingReceive='1';s.src='https://cdn.jsdelivr.net/npm/@zxing/browser@0.2.1/umd/zxing-browser.min.js';s.onload=resolve;s.onerror=()=>reject(Error('No se pudo cargar el lector ZXing'));document.head.appendChild(s)})}if(!active)return;reader=new window.ZXingBrowser.BrowserMultiFormatReader();controls=await reader.decodeFromVideoElement(video,result=>{if(result)acceptScan(result.getText())});}catch(e){message('El lector alternativo no está disponible: '+e.message,true)}}
async function startCamera(){const state=window.ctInvoiceReceiveApi?.snapshot();if(!state?.write)return message('Debes ingresar con un usuario autorizado para escanear.',true);stop();
 try{if(!navigator.mediaDevices?.getUserMedia)throw Error('El navegador no admite cámara o la página no utiliza HTTPS.');videoStream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:720}}});const video=$('ctReceiveVideo');video.srcObject=videoStream;$('ctReceiveCameraPanel').hidden=false;await video.play();active=true;message('Cámara activa. Enfoca el código de barras de la factura.');
 let formats=[];if(typeof BarcodeDetector!=='undefined')try{formats=await BarcodeDetector.getSupportedFormats()}catch{}
 if(typeof BarcodeDetector!=='undefined'&&formats.includes('code_128')){const detector=new BarcodeDetector({formats:['code_128']});let tries=0;const tick=async()=>{if(!active)return;try{for(const item of await detector.detect(video)){if(item.rawValue){await acceptScan(item.rawValue);return}}}catch{}if(++tries>=28){await fallback(video);return}timer=setTimeout(tick,250)};tick();}else await fallback(video);
 }catch(e){stop();message('No se pudo abrir la cámara: '+e.message,true)}}
function init(){const card=$('ctInvoiceReceiveScanner'),workspace=$('workspace');if(!card||!workspace)return;
 const update=()=>{card.hidden=workspace.hidden;if(workspace.hidden)stop()};new MutationObserver(update).observe(workspace,{attributes:true,attributeFilter:['hidden']});update();
 $('ctReceiveProcess').addEventListener('click',process);
 $('ctReceiveBarcode').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();process()}});
 $('ctReceiveCamera').addEventListener('click',startCamera);$('ctReceiveStop').addEventListener('click',stop);
 $('ctReceiveClear').addEventListener('click',()=>{$('ctReceiveBarcode').value='';$('ctReceivePlate').value='';message('Campos limpiados.');$('ctReceiveBarcode').focus()});
 document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()});window.addEventListener('pagehide',stop);
}if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
