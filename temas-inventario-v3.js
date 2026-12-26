(()=>{"use strict";
 const options=['oscuro','claro','grafito'];let theme='oscuro';
 try{const saved=localStorage.getItem('ctInventarioTemaV3');if(options.includes(saved))theme=saved;}catch(_){}
 document.documentElement.dataset.theme=theme;
 function selectTheme(value){if(!options.includes(value))return;theme=value;document.documentElement.dataset.theme=value;try{localStorage.setItem('ctInventarioTemaV3',value);}catch(_){}document.querySelectorAll('[data-theme-picker]').forEach(s=>s.value=value);}
 document.addEventListener('DOMContentLoaded',()=>document.querySelectorAll('[data-theme-picker]').forEach(s=>{s.value=theme;s.addEventListener('change',()=>selectTheme(s.value));}));
})();
