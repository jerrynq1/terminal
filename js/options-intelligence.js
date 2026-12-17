/* OPTIONS INTELLIGENCE OVERLAY — GEXADECIMAL QQQ -> NAS100
 * Independent module. Does not modify stock-options.js or the core chart calculations.
 */
(function () {
  'use strict';
  const API = 'https://api.gexadecimal.dev';
  const CFG = { symbol: 'QQQ', refreshMs: 60_000, expiriesRefreshMs: 300_000, riskFreeRate: 0.04, dividendYield: 0.0045 };
  const state = { enabled: true, expiry: null, expiryList: [], spot: null, chain: [], lines: [], lastLoad: 0, lastExpiryLoad: 0, busy: false, error: '', levels: [], quality: null, nyDate: '' };
  const $ = id => document.getElementById(id);
  const num = v => { if (v === null || v === undefined || v === '') return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
  const nyDate = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const fmt = v => Number.isFinite(v) ? v.toLocaleString('en-US', { maximumFractionDigits: 2 }) : '—';
  const api = async (path) => {
    const r = await fetch(API + path, { cache: 'no-store', headers: { Accept: 'application/json' } });
    if (!r.ok) throw new Error(`API ${r.status}: ${path}`);
    const j = await r.json(); if (j && j.ok === false) throw new Error(j.error || 'API returned ok=false'); return j;
  };
  function chooseExpiry(rows) {
    const today = nyDate();
    const valid = (rows || []).map(x => typeof x === 'string' ? x : x.expiry).filter(x => /^\d{4}-\d{2}-\d{2}$/.test(x || '') && x >= today).sort();
    return valid[0] || null;
  }
  async function loadExpiry(force) {
    if (!force && Date.now() - state.lastExpiryLoad < CFG.expiriesRefreshMs && state.nyDate === nyDate()) return state.expiry;
    const j = await api(`/api/options-cache/expiries?symbol=${encodeURIComponent(CFG.symbol)}`);
    state.expiryList = Array.isArray(j.expiries) ? j.expiries : [];
    state.expiry = chooseExpiry(state.expiryList);
    state.nyDate = nyDate(); state.lastExpiryLoad = Date.now();
    if (!state.expiry) throw new Error('API không có expiry hiện tại hoặc expiry tương lai còn hiệu lực.');
    return state.expiry;
  }
  function cdf(x) {
    const a = Math.abs(x), t = 1 / (1 + 0.2316419 * a);
    const p = Math.exp(-0.5 * a * a) / Math.sqrt(2 * Math.PI) * t * (0.319381530 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
    return x >= 0 ? 1 - p : p;
  }
  function bsGamma(S, K, T, iv) {
    if (!(S > 0 && K > 0 && T > 0 && iv > 0)) return 0;
    const s = iv * Math.sqrt(T), d1 = (Math.log(S / K) + (CFG.riskFreeRate - CFG.dividendYield + 0.5 * iv * iv) * T) / s;
    return Math.exp(-CFG.dividendYield * T) * Math.exp(-0.5 * d1 * d1) / Math.sqrt(2 * Math.PI) / (S * s);
  }
  function expiryYears(expiry) {
    const [y, m, d] = expiry.split('-').map(Number);
    // Expiration-day estimate: end of expiry date in New York, converted safely via a conservative 16:00 ET convention.
    const end = Date.UTC(y, m - 1, d, 21, 0, 0);
    return Math.max(1 / (365 * 24), (end - Date.now()) / (365 * 86400000));
  }
  function normalize(rows) {
    return (rows || []).map(x => ({
      side: String(x.side || '').toUpperCase(), strike: num(x.strike), oi: num(x.openInterest), volume: num(x.volume),
      gamma: num(x.gamma), iv: num(x.iv), multiplier: num(x.multiplier) || 100
    })).filter(x => (x.side === 'C' || x.side === 'P') && x.strike > 0);
  }
  function calculate(rows, spot, expiry) {
    const usableOI = rows.filter(x => x.oi !== null && x.oi >= 0);
    const oiCoverage = rows.length ? usableOI.length / rows.length : 0;
    const call = new Map(), put = new Map(), callVol = new Map(), putVol = new Map();
    const byStrike = new Map();
    // Volume coverage is independent of OI coverage: a contract with null OI may still carry valid traded volume.
    for (const x of rows) {
      if (x.volume !== null && x.volume >= 0) {
        const vm = x.side === 'C' ? callVol : putVol; vm.set(x.strike, (vm.get(x.strike) || 0) + x.volume);
      }
    }
    for (const x of usableOI) {
      const map = x.side === 'C' ? call : put;
      map.set(x.strike, (map.get(x.strike) || 0) + x.oi);
      const g = byStrike.get(x.strike) || { call: 0, put: 0, callOI: 0, putOI: 0 };
      if (x.side === 'C') { g.callOI += x.oi; if (x.gamma !== null && x.gamma > 0) g.call += x.gamma * x.oi * x.multiplier * spot * spot * 0.01; }
      else { g.putOI += x.oi; if (x.gamma !== null && x.gamma > 0) g.put += x.gamma * x.oi * x.multiplier * spot * spot * 0.01; }
      byStrike.set(x.strike, g);
    }
    const maxKey = m => [...m.entries()].sort((a,b) => b[1]-a[1])[0]?.[0] ?? null;
    const callWall = maxKey(call), putWall = maxKey(put), callVolumeWall = maxKey(callVol), putVolumeWall = maxKey(putVol);
    const pain = [...new Set(rows.map(x => x.strike))].map(settle => {
      let payout = 0;
      for (const x of usableOI) payout += (x.side === 'C' ? Math.max(0, settle - x.strike) : Math.max(0, x.strike - settle)) * x.oi * x.multiplier;
      return { strike: settle, payout };
    }).sort((a,b) => a.payout-b.payout)[0]?.strike ?? null;
    // Model-based zero-gamma: reprice each contract's gamma over candidate QQQ spots and find a sign change.
    // Dealer sign convention: long-call gamma positive, long-put gamma negative; this is an estimate, not disclosed dealer inventory.
    const T = expiryYears(expiry), modelRows = usableOI.filter(x => x.oi > 0 && x.iv !== null && x.iv > 0);
    const netAt = S => modelRows.reduce((sum,x) => sum + (x.side === 'C' ? 1 : -1) * bsGamma(S, x.strike, T, x.iv) * x.oi * x.multiplier * S * S * 0.01, 0);
    const strikes = rows.map(x => x.strike), lo = Math.max(1, Math.min(...strikes, spot) * 0.85), hi = Math.max(...strikes, spot) * 1.15;
    let prevS = lo, prevG = netAt(lo), gammaFlip = null;
    for (let i=1;i<=160;i++) { const s=lo+(hi-lo)*i/160, g=netAt(s); if (Number.isFinite(g) && Number.isFinite(prevG) && g*prevG<0) { let a=prevS,b=s,ga=prevG; for(let k=0;k<35;k++){const mid=(a+b)/2,gm=netAt(mid);if(gm*ga<=0)b=mid;else{a=mid;ga=gm;}} gammaFlip=(a+b)/2;break;} prevS=s;prevG=g; }
    const sorted = [...byStrike.entries()].sort((a,b)=>a[0]-b[0]);
    const strongestGamma = sorted.map(([strike,g])=>({strike,net:g.call-g.put,abs:Math.abs(g.call-g.put)})).sort((a,b)=>b.abs-a.abs)[0]?.strike ?? null;
    const gexUsable = modelRows.some(x => x.gamma !== null && x.gamma > 0) || modelRows.length > 0;
    const quality = { contracts: rows.length, oiCoverage, gammaCoverage: rows.length ? rows.filter(x=>x.gamma!==null&&x.gamma>0).length/rows.length : 0, modelContracts: modelRows.length };
    return { callWall, putWall, callVolumeWall, putVolumeWall, maxPain: pain, gammaFlip: gexUsable ? gammaFlip : null, gammaConcentration: strongestGamma, quality };
  }
  function chartIsNas() { const s=String((typeof C!=='undefined'&&C.sym)||'').toUpperCase(); return /NAS100|US100|USTEC|NAS\s*100/.test(s); }
  function currentNasPrice() { const last = typeof agg!=='undefined' && Array.isArray(agg) && agg.length ? agg[agg.length-1].close : null; return num(last); }
  function clearLines() { if (typeof cs!=='undefined' && state.lines.length) state.lines.forEach(line=>{ try{cs.removePriceLine(line);}catch(_){ } }); state.lines=[]; }
  function render() {
    clearLines(); if (!state.enabled || typeof cs==='undefined' || !chartIsNas() || !state.spot || !state.levels.length) return;
    const nas = currentNasPrice(); if (!(nas > 0)) return;
    const ratio = nas / state.spot;
    const defs = [
      ['CALL WALL','callWall','#ff657a'], ['PUT WALL','putWall','#42d6a4'], ['GAMMA FLIP','gammaFlip','#f5c451'],
      ['MAX PAIN','maxPain','#b18cff'], ['CALL VOL','callVolumeWall','#ff9a62'], ['PUT VOL','putVolumeWall','#67b8ff'], ['GAMMA HVL','gammaConcentration','#e5e7eb']
    ];
    const used=new Set();
    for (const [label,key,color] of defs) { const q=state.levels[0][key]; if (!(q>0)) continue; const price=q*ratio; if(!Number.isFinite(price)||used.has(key))continue;used.add(key);
      try { state.lines.push(cs.createPriceLine({price,color,lineWidth:key==='gammaFlip'?2:1,lineStyle:key==='gammaFlip'?0:2,axisLabelVisible:true,title:`${label} ${fmt(price)}`})); } catch(e) { console.warn('[Options Intelligence] draw',label,e); }
    }
    const info=$('oi-overlay-status'); if(info) info.textContent=`QQQ ${fmt(state.spot)} · ${state.expiry} · ${state.quality ? Math.round(state.quality.oiCoverage*100)+'% OI' : ''} · NAS/QQQ ${ratio.toFixed(4)}`;
  }
  async function refresh(forceExpiry) {
    if (state.busy) return; state.busy=true;
    try {
      if(forceExpiry || state.nyDate!==nyDate() || !state.expiry) await loadExpiry(true); else await loadExpiry(false);
      const [chain, spot] = await Promise.all([
        api(`/api/options-cache/chain?symbol=${encodeURIComponent(CFG.symbol)}&expiry=${encodeURIComponent(state.expiry)}`),
        api(`/api/spot?symbol=${encodeURIComponent(CFG.symbol)}`)
      ]);
      if (chain.expiry && chain.expiry !== state.expiry) throw new Error(`API trả chain expiry ${chain.expiry}, khác expiry đã chọn ${state.expiry}.`);
      const price=num(spot.price); if(!(price>0)) throw new Error('Spot QQQ không hợp lệ.');
      const rows=normalize(chain.contracts); if(!rows.length) throw new Error('Option chain không có contracts hợp lệ.');
      state.spot=price;state.chain=rows;state.levels=[calculate(rows,price,state.expiry)];state.quality=state.levels[0].quality;state.lastLoad=Date.now();state.error='';render();
      const info=$('oi-overlay-status');if(info)info.textContent=`LIVE · ${state.expiry} · ${rows.length} contracts · OI ${Math.round(state.quality.oiCoverage*100)}%`;
    } catch(e) { state.error=e.message||String(e);const info=$('oi-overlay-status');if(info)info.textContent=`OPTIONS ERROR · ${state.error}`;console.warn('[Options Intelligence]',e); }
    finally { state.busy=false; }
  }
  function mount() {
    const host=$('chartCard'); if(!host || $('oi-overlay-control'))return;
    const panel=document.createElement('div');panel.id='oi-overlay-control';panel.innerHTML='<button type="button" id="oi-overlay-toggle" aria-pressed="true">OPTIONS LEVELS <b>ON</b></button><span id="oi-overlay-status">Đang kết nối options gateway…</span>';
    host.appendChild(panel);
    $('oi-overlay-toggle').addEventListener('click',()=>{state.enabled=!state.enabled;$('oi-overlay-toggle').setAttribute('aria-pressed',String(state.enabled));$('oi-overlay-toggle').innerHTML=`OPTIONS LEVELS <b>${state.enabled?'ON':'OFF'}</b>`;if(state.enabled)render();else clearLines();});
  }
  function boot(){mount();refresh(true);setInterval(()=>{const dayChanged=state.nyDate!==nyDate();refresh(dayChanged);},CFG.refreshMs);}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();
  window.OptionsIntelligence={refresh:()=>refresh(true),render,disable:()=>{state.enabled=false;clearLines();},enable:()=>{state.enabled=true;render();},getState:()=>({...state,chain:undefined,lines:undefined})};
  // Re-render after chart rebuilds / symbol changes without touching chart core logic.
  setInterval(()=>{if(state.enabled)render();},5000);
})();
