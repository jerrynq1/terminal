/* Single-instrument terminal: CME Nasdaq-100 E-mini futures symbol NQ only. */
const SYMS=[{k:'NQ',n:'Nasdaq-100 E-mini Futures',al:['NASDAQ','NASDAQ FUTURES']}];
const symNorm=s=>String(s||'').toUpperCase().replace(/[^A-Z0-9]/g,'');
const symEntry=k=>symNorm(k)==='NQ'?SYMS[0]:null;
function symCands(k){return symNorm(k)==='NQ'?['NQ']:[]}
function symCanon(text){return symNorm(text)==='NQ'?'NQ':null}
C.sym='NQ';try{localStorage.setItem('tp_sym','NQ')}catch{}
(function(){const inp=$('sym');if(!inp)return;inp.value='NQ';inp.readOnly=true;inp.setAttribute('aria-label','Symbol NQ (fixed)');inp.title='This terminal is configured for NQ only';const box=inp.closest('.symw');if(box){box.classList.add('qt-fixed-symbol');const dd=box.querySelector('#symDd');if(dd)dd.remove()}})();
