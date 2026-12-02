(()=>{'use strict';

function cameraError(error){
 const name=String(error?.name||'');
 if(name==='NotAllowedError'||name==='PermissionDeniedError'||name==='SecurityError')return 'Permiso de cámara denegado. Pulsa el candado junto a la dirección, permite Cámara y vuelve a intentar.';
 if(name==='NotFoundError'||name==='DevicesNotFoundError')return 'No se encontró una cámara. En computador conecta una webcam; en celular verifica que la cámara funcione.';
 if(name==='NotReadableError'||name==='TrackStartError')return 'La cámara está ocupada. Cierra otras aplicaciones o pestañas que estén utilizando la cámara.';
 if(name==='OverconstrainedError')return 'No se pudo seleccionar la cámara solicitada.';
 if(name==='AbortError')return 'La cámara interrumpió la conexión. Intenta abrirla de nuevo.';
 return String(error?.message||error||'Error desconocido al abrir la cámara.');
}
async function requestCamera(){
 if(!window.isSecureContext)throw Error('La cámara necesita una conexión HTTPS (abre la URL https://control-transportes-ten.vercel.app).');
 if(!navigator.mediaDevices?.getUserMedia)throw Error('Este navegador no permite acceso a cámara. Prueba Chrome o Safari actualizado en HTTPS.');
 try{return await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:720}}})}
 catch(e){if(e?.name==='OverconstrainedError'||e?.name==='NotFoundError')return navigator.mediaDevices.getUserMedia({audio:false,video:true});throw e}
}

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
async function fallback(video){if(!active)return;try{if(!window.ZXingBrowser){await new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/@zxing/browser@0.2.1/umd/zxing-browser.min.js';s.onload=resolve;s.onerror=()=>reject(Error('No se pudo cargar el lector ZXing'));document.head.appendChild(s)})}if(!active)return;reader=new window.ZXingBrowser.BrowserMultiFormatReader();controls=await reader.decodeFromVideoElement(video,result=>{if(result)acceptScan(result.getText())});}catch(e){message('La cámara está abierta, pero no se pudo iniciar el reconocimiento de códigos. '+e.message+'. Puedes usar un lector USB/Bluetooth o introducir el transporte.',true)}}
async function startCamera(){
 // Evitar que otro escáner retenga la cámara del dispositivo.
 if(!document.getElementById('ctInvoiceScanCameraPanel')?.hidden)document.getElementById('ctInvoiceScanStop')?.click();
 if(!document.getElementById('ctKeysCamera')?.hidden)document.getElementById('ctKeysCameraClose')?.click();
 stop();message('Solicitando permiso de cámara… Si aparece una solicitud del navegador, pulsa Permitir.');
 try{if(!navigator.mediaDevices?.getUserMedia)throw Error('El navegador no admite cámara o la página no utiliza HTTPS.');videoStream=await requestCamera();const video=$('ctReceiveVideo');video.srcObject=videoStream;$('ctReceiveCameraPanel').hidden=false;active=true;await video.play();message('Cámara activa. Enfoca el código de barras de la factura.');
 let formats=[];if(typeof BarcodeDetector!=='undefined')try{formats=await BarcodeDetector.getSupportedFormats()}catch{}
 if(typeof BarcodeDetector!=='undefined'&&formats.includes('code_128')){const detector=new BarcodeDetector({formats:['code_128']});let tries=0;const tick=async()=>{if(!active)return;try{for(const item of await detector.detect(video)){if(item.rawValue){await acceptScan(item.rawValue);return}}}catch{}if(++tries>=28){await fallback(video);return}timer=setTimeout(tick,250)};tick();}else await fallback(video);
 }catch(e){stop();message('No se pudo abrir la cámara: '+cameraError(e),true)}}
function init(){const card=$('ctInvoiceReceiveScanner'),workspace=$('workspace');if(!card||!workspace)return;
 const update=()=>{if(workspace.hidden)stop()};new MutationObserver(update).observe(workspace,{attributes:true,attributeFilter:['hidden']});update();
 $('ctReceiveProcess').addEventListener('click',process);
 $('ctReceiveBarcode').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();process()}});
 $('ctReceiveCamera').addEventListener('click',startCamera);$('ctReceiveStop').addEventListener('click',stop);
 $('ctReceiveClear').addEventListener('click',()=>{$('ctReceiveBarcode').value='';$('ctReceivePlate').value='';message('Campos limpiados.');$('ctReceiveBarcode').focus()});
 document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()});window.addEventListener('pagehide',stop);
}if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
