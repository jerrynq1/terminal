/* OPTIONS INTELLIGENCE — FULL STRUCTURE
 * QQQ options -> NAS100 chart overlay. Independent from chart/core calculations.
 * Exposure conventions are model assumptions; listed options data does not disclose dealer inventory.
 */
(function () {
  'use strict';

  const API = 'https://api.gexadecimal.dev';
  const CFG = {
    symbol: 'QQQ', refreshMs: 60_000, expiriesRefreshMs: 300_000,
    riskFreeRate: 0.04, dividendYield: 0.0045,
    zonePercentile: 0.68, maxClusters: 3
  };
  const GROUPS = {
    gamma: { label: 'Gamma Structure', color: '#f2c14e', enabled: true },
    positioning: { label: 'OI & Positioning', color: '#9b8cff', enabled: true },
    flow: { label: 'Volume & Flow', color: '#5bb8ff', enabled: true },
    dealer: { label: 'Dealer Greeks', color: '#ff9d66', enabled: true },
    volatility: { label: 'Expected Move', color: '#4bd6b0', enabled: true }
  };
  const state = {
    enabled: true, expiry: null, expiryList: [], spot: null, chain: [], lines: [],
    lastLoad: 0, lastExpiryLoad: 0, busy: false, error: '', levels: null,
    quality: null, nyDate: '', groupEnabled: Object.fromEntries(Object.keys(GROUPS).map(k => [k, true])),
    zoneHost: null, panel: null
  };
  const $ = id => document.getElementById(id);
  const num = v => { if (v === null || v === undefined || v === '') return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
  const fmt = v => Number.isFinite(v) ? v.toLocaleString('en-US', { maximumFractionDigits: 2 }) : '—';
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const nyDate = () => new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(new Date());
  const api = async path => {
    const r = await fetch(API + path, { cache: 'no-store', headers: { Accept: 'application/json' } });
    if (!r.ok) throw new Error(`API ${r.status}: ${path}`);
    const j = await r.json();
    if (j && j.ok === false) throw new Error(j.error || 'API returned ok=false');
    return j;
  };
  function chooseExpiry(rows) {
    const today = nyDate();
    const valid = (rows || []).map(x => typeof x === 'string' ? x : x && x.expiry)
      .filter(x => /^\d{4}-\d{2}-\d{2}$/.test(x || '') && x >= today).sort();
    return valid[0] || null;
  }
  async function loadExpiry(force) {
    if (!force && Date.now() - state.lastExpiryLoad < CFG.expiriesRefreshMs && state.nyDate === nyDate()) return state.expiry;
    const j = await api(`/api/options-cache/expiries?symbol=${encodeURIComponent(CFG.symbol)}`);
    state.expiryList = Array.isArray(j.expiries) ? j.expiries : [];
    state.expiry = chooseExpiry(state.expiryList);
    state.nyDate = nyDate();
    state.lastExpiryLoad = Date.now();
    if (!state.expiry) throw new Error('API không có expiry hiện tại hoặc expiry tương lai còn hiệu lực.');
    return state.expiry;
  }

  // Black-Scholes helpers. Rates/yield are approximate model inputs, not a dealer-position feed.
  const pdf = x => Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);
  function cdf(x) {
    const a = Math.abs(x), t = 1 / (1 + 0.2316419 * a);
    const p = pdf(a) * t * (0.319381530 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + 1.330274429 * t))));
    return x >= 0 ? 1 - p : p;
  }
  function yearsToExpiry(expiry) {
    const [y, m, d] = expiry.split('-').map(Number);
    // Convert 16:00 New York local time using the offset applicable on that expiry date.
    const probe = new Date(`${expiry}T12:00:00Z`);
    const zone = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', timeZoneName: 'shortOffset' })
      .formatToParts(probe).find(p => p.type === 'timeZoneName')?.value || 'GMT-5';
    const match = zone.match(/GMT([+-])(\d{1,2})(?::(\d{2}))?/);
    const offset = match ? (match[1] === '-' ? -1 : 1) * (Number(match[2]) * 60 + Number(match[3] || 0)) : -300;
    const expiryMs = Date.UTC(y, m - 1, d, 16, 0) - offset * 60000;
    return Math.max(1 / (365 * 24), (expiryMs - Date.now()) / (365 * 86400000));
  }
  function bs(side, S, K, T, iv) {
    if (!(S > 0 && K > 0 && T > 0 && iv > 0)) return { delta: 0, gamma: 0, vega: 0, theta: 0 };
    const r = CFG.riskFreeRate, q = CFG.dividendYield, st = iv * Math.sqrt(T);
    const d1 = (Math.log(S / K) + (r - q + 0.5 * iv * iv) * T) / st;
    const d2 = d1 - st, eq = Math.exp(-q * T), er = Math.exp(-r * T), call = side === 'C';
    const delta = call ? eq * cdf(d1) : -eq * cdf(-d1);
    const gamma = eq * pdf(d1) / (S * st);
    const vega = S * eq * pdf(d1) * Math.sqrt(T);
    const common = -S * eq * pdf(d1) * iv / (2 * Math.sqrt(T));
    const theta = call
      ? common - r * K * er * cdf(d2) + q * S * eq * cdf(d1)
      : common + r * K * er * cdf(-d2) - q * S * eq * cdf(-d1);
    return { delta, gamma, vega, theta };
  }
  function normalize(rows) {
    return (rows || []).map(x => ({
      side: String(x.side || '').toUpperCase(), strike: num(x.strike),
      oi: num(x.openInterest), volume: num(x.volume), gamma: num(x.gamma),
      delta: num(x.delta), theta: num(x.theta), vega: num(x.vega),
      iv: num(x.iv), multiplier: num(x.multiplier),
      bid: num(x.bid), ask: num(x.ask), quoteUpdatedAt: num(x.quoteUpdatedAt)
    })).filter(x => (x.side === 'C' || x.side === 'P') && x.strike > 0);
  }
  const sumBy = (rows, key, valueFn) => {
    const m = new Map();
    for (const x of rows) { const v = valueFn(x); if (Number.isFinite(v)) m.set(x.strike, (m.get(x.strike) || 0) + v); }
    return m;
  };
  const topKey = map => [...map.entries()].filter(([,v])=>Number.isFinite(v)&&v>0).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  const percentile = (arr, p) => {
    const a = arr.filter(Number.isFinite).sort((x, y) => x - y);
    return a.length ? a[Math.min(a.length - 1, Math.floor((a.length - 1) * p))] : 0;
  };
  function makeClusters(entries, threshold, max = CFG.maxClusters, strikeLadder = null) {
    if (!(threshold > 0)) return [];
    // Use the complete chain strike ladder so a one-strike cluster can use its
    // real neighboring strikes as boundaries instead of collapsing to a 2px line.
    const ladder = [...new Set((strikeLadder || entries.map(x=>x.strike))
      .filter(x => Number.isFinite(x) && x > 0))].sort((a,b)=>a-b);
    if (ladder.length < 2) return [];
    const gaps = ladder.slice(1).map((v,i)=>v-ladder[i]).filter(v=>v>0);
    if (!gaps.length) return [];
    const step = percentile(gaps, .5);
    const sorted = entries.filter(x => Number.isFinite(x.value) && x.value > 0 && x.value >= threshold)
      .sort((a, b) => a.strike - b.strike);
    if (!sorted.length) return [];
    const groups = []; let cur = null;
    for (const x of sorted) {
      if (!cur || x.strike - cur.last > step * 1.6) {
        cur = { first: x.strike, last: x.strike, total: 0, peak: x.value, peakStrike: x.strike };
        groups.push(cur);
      }
      cur.last = x.strike; cur.total += x.value;
      if (x.value > cur.peak) { cur.peak = x.value; cur.peakStrike = x.strike; }
    }
    const withBounds = groups.map(g => {
      const loIndex = ladder.indexOf(g.first), hiIndex = ladder.indexOf(g.last);
      const prevGap = loIndex > 0 ? ladder[loIndex] - ladder[loIndex-1] : (ladder[1] - ladder[0]);
      const nextGap = hiIndex < ladder.length-1 ? ladder[hiIndex+1] - ladder[hiIndex] : (ladder[ladder.length-1] - ladder[ladder.length-2]);
      return { low: g.first - prevGap/2, high: g.last + nextGap/2,
        total: g.total, peak: g.peak, peakStrike: g.peakStrike };
    }).filter(z => Number.isFinite(z.low) && Number.isFinite(z.high) && z.high > z.low);
    return withBounds.sort((a,b)=>b.total-a.total).slice(0,max);
  }
  function exposureAt(rows, S, T, kind) {
    let total = 0;
    for (const x of rows) {
      if (!(x.oi > 0 && x.iv > 0 && x.multiplier > 0)) continue;
      const now = bs(x.side, S, x.strike, T, x.iv);
      if (kind === 'gamma') total += (x.side === 'C' ? 1 : -1) * now.gamma * x.oi * x.multiplier * S * S * .01;
      else if (kind === 'delta') total += now.delta * x.oi * x.multiplier * S;
    }
    return total;
  }
  function rootFor(rows, spot, T, kind) {
    let lo = spot * .72, hi = spot * 1.28, prevS = lo, prev = exposureAt(rows, lo, T, kind);
    for (let i = 1; i <= 180; i++) {
      const s = lo + (hi - lo) * i / 180, v = exposureAt(rows, s, T, kind);
      if (Number.isFinite(prev) && Number.isFinite(v) && prev * v < 0) {
        let a = prevS, b = s, fa = prev;
        for (let k = 0; k < 36; k++) {
          const mid = (a + b) / 2, fm = exposureAt(rows, mid, T, kind);
          if (fm * fa <= 0) b = mid; else { a = mid; fa = fm; }
        }
        return (a + b) / 2;
      }
      prevS = s; prev = v;
    }
    return null;
  }
  function calculate(rows, spot, expiry) {
    const oiRows = rows.filter(x => x.oi !== null && x.oi >= 0);
    const modelRows = oiRows.filter(x => x.oi > 0 && x.iv !== null && x.iv > 0 && x.multiplier > 0);
    const oiCoverage = rows.length ? oiRows.length / rows.length : 0;
    const ivCoverage = rows.length ? rows.filter(x => x.iv > 0).length / rows.length : 0;
    const validGamma = rows.filter(x => x.gamma !== null && x.gamma > 0).length;
    const validDelta = rows.filter(x => x.delta !== null && Math.abs(x.delta) > 0).length;
    const T = yearsToExpiry(expiry);
    const oiCall = sumBy(oiRows.filter(x => x.side === 'C'), 'strike', x => x.oi);
    const oiPut = sumBy(oiRows.filter(x => x.side === 'P'), 'strike', x => x.oi);
    const volCall = sumBy(rows.filter(x => x.side === 'C'), 'strike', x => x.volume);
    const volPut = sumBy(rows.filter(x => x.side === 'P'), 'strike', x => x.volume);

    const gexCall = new Map(), gexPut = new Map(), gexNet = new Map();
    const deltaGross = new Map(), vannaGross = new Map(), charmGross = new Map();
    const strikeSet = [...new Set(rows.map(x => x.strike))].sort((a,b)=>a-b);
    const perStrike = [];
    for (const strike of strikeSet) {
      const contracts = rows.filter(x => x.strike === strike);
      let gc=0,gp=0,dg=0,vg=0,cg=0,oi=0,vol=0,oiKnown=0,volKnown=0;
      for (const x of contracts) {
        if (x.oi !== null && x.oi >= 0) {
          oi += x.oi; oiKnown++;
          if (x.oi > 0 && x.iv > 0 && x.multiplier > 0) {
            const model = bs(x.side, spot, x.strike, T, x.iv);
            const gamma = x.gamma > 0 ? x.gamma : model.gamma; // zero API gamma is treated as unavailable for model-based estimate
            const g = gamma * x.oi * x.multiplier * spot * spot * .01;
            if (x.side === 'C') gc += g; else gp += g;
            dg += model.delta * x.oi * x.multiplier * spot;
            const dVol = 0.0005, dTime = Math.max(1/(365*24), T - 1/365);
            const up = bs(x.side, spot, x.strike, T, x.iv + dVol).delta;
            const dn = bs(x.side, spot, x.strike, T, Math.max(.0001, x.iv - dVol)).delta;
            const vanna = (up - dn) / (2*dVol);
            const charm = (bs(x.side, spot, x.strike, dTime, x.iv).delta - model.delta);
            vg += vanna * x.oi * x.multiplier;
            cg += charm * x.oi * x.multiplier;
          }
        }
        if (x.volume !== null && x.volume >= 0) { vol += x.volume; volKnown++; }
      }
      gexCall.set(strike,gc); gexPut.set(strike,gp); gexNet.set(strike,gc-gp);
      deltaGross.set(strike,Math.abs(dg)); vannaGross.set(strike,Math.abs(vg)); charmGross.set(strike,Math.abs(cg));
      perStrike.push({strike,callGex:gc,putGex:gp,netGex:gc-gp,
        oi:oiKnown?oi:null,oiKnownContracts:oiKnown,volume:volKnown?vol:null,volumeKnownContracts:volKnown});
    }
    const callWall=topKey(oiCall), putWall=topKey(oiPut), callGammaWall=topKey(gexCall), putGammaWall=topKey(gexPut);
    const callVolumeWall=topKey(volCall), putVolumeWall=topKey(volPut);
    const hasPositiveOI=oiRows.some(x=>x.oi>0);
    const multiplierComplete=oiRows.every(x=>x.oi===0||x.multiplier>0);
    const pain = hasPositiveOI && multiplierComplete ? strikeSet.map(settle => {
      let payout=0;
      for(const x of oiRows) payout += (x.side==='C'?Math.max(0,settle-x.strike):Math.max(0,x.strike-settle))*x.oi*x.multiplier;
      return {strike:settle,payout};
    }).sort((a,b)=>a.payout-b.payout)[0]?.strike ?? null : null;
    const gammaFlip = modelRows.length ? rootFor(modelRows,spot,T,'gamma') : null;
    const deltaFlip = modelRows.length ? rootFor(modelRows,spot,T,'delta') : null;
    const strongestGamma = perStrike.filter(x=>Math.abs(x.netGex)>0).sort((a,b)=>Math.abs(b.netGex)-Math.abs(a.netGex))[0]?.strike ?? null;
    const vannaWall = topKey(vannaGross), charmWall = topKey(charmGross);
    const atm = rows.filter(x=>x.iv>0).sort((a,b)=>Math.abs(a.strike-spot)-Math.abs(b.strike-spot))[0];
    const atmIV = atm ? atm.iv : null;
    const move = atmIV && T>0 ? spot*atmIV*Math.sqrt(T) : null;
    const gexAbs=perStrike.map(x=>Math.abs(x.netGex));
    const gexThreshold=percentile(gexAbs.filter(x=>x>0),CFG.zonePercentile);
    const posZones=makeClusters(perStrike.filter(x=>x.netGex>0).map(x=>({strike:x.strike,value:x.netGex})),gexThreshold,CFG.maxClusters,strikeSet);
    const negZones=makeClusters(perStrike.filter(x=>x.netGex<0).map(x=>({strike:x.strike,value:Math.abs(x.netGex)})),gexThreshold,CFG.maxClusters,strikeSet);
    const oiEntries=perStrike.filter(x=>x.oi!==null).map(x=>({strike:x.strike,value:x.oi}));
    const oiZones=makeClusters(oiEntries,percentile(oiEntries.map(x=>x.value).filter(x=>x>0),.78),CFG.maxClusters,strikeSet);
    const volEntries=perStrike.filter(x=>x.volume!==null).map(x=>({strike:x.strike,value:x.volume}));
    const volZones=makeClusters(volEntries,percentile(volEntries.map(x=>x.value).filter(x=>x>0),.90),CFG.maxClusters,strikeSet);
    const anomaly=perStrike.map(x=>({strike:x.strike,
      ratio:x.oi===null?null:(x.oi>0?x.volume/x.oi:(x.volume>0?Infinity:0)),volume:x.volume,oi:x.oi}))
      .filter(x=>x.volume!==null&&x.volume>0&&x.ratio!==null&&x.ratio>=3)
      .sort((a,b)=>b.ratio-a.ratio).slice(0,5);
    const quality = {
      contracts: rows.length, oiCoverage, ivCoverage,
      volumeCoverage: rows.length ? rows.filter(x=>x.volume!==null&&x.volume>=0).length/rows.length : 0,
      multiplierCoverage: rows.length ? rows.filter(x=>x.multiplier!==null&&x.multiplier>0).length/rows.length : 0,
      validModelCoverage: rows.length ? modelRows.length/rows.length : 0,
      apiGammaCoverage: rows.length ? validGamma/rows.length : 0,
      apiDeltaCoverage: rows.length ? validDelta/rows.length : 0,
      modelContracts: modelRows.length
    };
    return {
      callWall,putWall,callGammaWall,putGammaWall,gammaFlip,deltaFlip,maxPain:pain,
      callVolumeWall,putVolumeWall,gammaConcentration:strongestGamma,vannaWall,charmWall,
      atmIV,expectedMove:move,expectedHigh:move?spot+move:null,expectedLow:move?spot-move:null,
      expectedHigh2:move?spot+2*move:null,expectedLow2:move?spot-2*move:null,
      positiveGexZones:posZones,negativeGexZones:negZones,oiZones,volumeZones:volZones,anomaly,
      perStrike,quality,T
    };
  }

  function chartIsNas() {
    const s=String((typeof C!=='undefined'&&C.sym)||'').toUpperCase();
    return /NAS100|US100|USTEC|NAS\s*100/.test(s);
  }
  function currentNasPrice() {
    // Prefer the live cTrader bid when it belongs to the active chart symbol and
    // the quote is fresh. Fall back to the latest completed/aggregated candle.
    try {
      if(typeof CT!=='undefined'&&CT.sym&&CT.sym.req===C.sym&&CT.bid>0&&CT.lastSpot&&Date.now()-CT.lastSpot<=120000)
        return CT.bid/1e5;
    } catch(_) {}
    const last=typeof agg!=='undefined'&&Array.isArray(agg)&&agg.length?agg[agg.length-1].close:null;
    return num(last);
  }
  function chartRoot() { return $('chart'); }
  function clearLines() {
    if(typeof cs!=='undefined'&&state.lines.length) state.lines.forEach(line=>{try{cs.removePriceLine(line);}catch(_){}});
    state.lines=[];
  }
  function ensureZoneHost() {
    const host=chartRoot(); if(!host) return null;
    if(!state.zoneHost) {
      state.zoneHost=document.createElement('div');
      state.zoneHost.id='oi-zone-layer';
      host.appendChild(state.zoneHost);
    }
    return state.zoneHost;
  }
  function levelDefs(L) {
    const line=(label,key,group,color,weight=1)=>({label,key,group,color,weight,type:'line'});
    const zone=(label,key,group,color)=>({label,key,group,color,type:'zone'});
    return [
      line('CALL OI WALL','callWall','positioning','#b18cff',2),
      line('PUT OI WALL','putWall','positioning','#9b8cff',2),
      line('CALL GEX WALL','callGammaWall','gamma','#ff687d',2),
      line('PUT GEX WALL','putGammaWall','gamma','#42d6a4',2),
      line('MODEL GAMMA FLIP','gammaFlip','gamma','#f5c451',3),
      line('GAMMA HVL','gammaConcentration','gamma','#f3a9ff',2),
      line('MODEL DELTA FLIP','deltaFlip','dealer','#ff9d66',2),
      line('VANNA CONC.','vannaWall','dealer','#ffb36b',1),
      line('CHARM CONC.','charmWall','dealer','#f28f5b',1),
      line('MAX PAIN','maxPain','positioning','#a78bfa',1),
      line('CALL VOL WALL','callVolumeWall','flow','#5bb8ff',1),
      line('PUT VOL WALL','putVolumeWall','flow','#4a91ff',1),
      line('EXPECTED +1σ','expectedHigh','volatility','#4bd6b0',1),
      line('EXPECTED -1σ','expectedLow','volatility','#4bd6b0',1),
      line('EXPECTED +2σ','expectedHigh2','volatility','#80c9b4',1),
      line('EXPECTED -2σ','expectedLow2','volatility','#80c9b4',1),
      zone('POSITIVE GEX','positiveGexZones','gamma','rgba(66,214,164,.16)'),
      zone('NEGATIVE GEX','negativeGexZones','gamma','rgba(255,104,125,.15)'),
      zone('OI CLUSTER','oiZones','positioning','rgba(177,140,255,.13)'),
      zone('VOLUME CLUSTER','volumeZones','flow','rgba(91,184,255,.12)')
    ];
  }
  function addPriceLine(price, title, color, width=1, dashed=false) {
    if(!(price>0)||typeof cs==='undefined')return;
    try {
      state.lines.push(cs.createPriceLine({
        price,color,lineWidth:width,lineStyle:dashed?2:0,
        axisLabelVisible:true,title:`${title} ${fmt(price)}`
      }));
    } catch(e) { console.warn('[Options Intelligence] line',title,e); }
  }
  function addZone(host, low, high, color, label, ratio) {
    if(!(low>0&&high>0)||!host)return;
    const a=cs.priceToCoordinate(low*ratio),b=cs.priceToCoordinate(high*ratio);
    if(a===null||b===null||!Number.isFinite(a)||!Number.isFinite(b))return;
    const top=Math.min(a,b),height=Math.abs(a-b);
    // A zone must have a real price interval. Do not disguise a single-price
    // level as a filled zone; cluster boundaries are computed from strike gaps.
    if(!(height>0.5))return;
    const el=document.createElement('div');el.className='oi-zone';
    el.style.top=`${top}px`;el.style.height=`${height}px`;el.style.background=color;
    const tag=document.createElement('span');tag.className='oi-zone-tag';tag.textContent=label;
    el.appendChild(tag);host.appendChild(el);
  }
  function qualitySummary(q, ratio) {
    const pct=v=>Number.isFinite(v)?`${Math.round(v*100)}%`:'—';
    const ratioText=Number.isFinite(ratio)&&ratio>0?ratio.toFixed(4):'—';
    return `OI ${pct(q.oiCoverage)} · IV ${pct(q.ivCoverage)} · Γ API ${pct(q.apiGammaCoverage)} · Δ API ${pct(q.apiDeltaCoverage)} · Mult ${pct(q.multiplierCoverage)} · Model ${pct(q.validModelCoverage)} · NAS/QQQ ${ratioText}`;
  }
  function render() {
    clearLines();
    const host=ensureZoneHost();
    if(host)host.replaceChildren();
    if(!state.enabled||!state.levels||!state.spot||!chartIsNas()||typeof cs==='undefined') {
      if(host)host.style.display='none'; return;
    }
    const nas=currentNasPrice(); if(!(nas>0)){if(host)host.style.display='none';return;}
    const ratio=nas/state.spot, L=state.levels, defs=levelDefs(L);
    if(host)host.style.display='block';
    for(const d of defs) {
      if(!state.groupEnabled[d.group])continue;
      const value=L[d.key];
      if(d.type==='line'&&value>0) addPriceLine(value*ratio,d.label,d.color,d.weight,d.weight===1);
      if(d.type==='zone'&&Array.isArray(value)) value.forEach((z,i)=>{
        addZone(host,z.low,z.high,d.color,`${d.label} ${i+1}`,ratio);
      });
    }
    if(state.groupEnabled.flow) (L.anomaly||[]).forEach((x,i)=>{
      if(x.strike>0) addPriceLine(x.strike*ratio,`VOL/OI ANOMALY ${i+1}`, '#7dd3fc',1,true);
    });
    const info=$('oi-overlay-status');
    if(info) {
      const q=L.quality||{};
      info.textContent=`LIVE · ${state.expiry} · ${q.contracts||0} contracts · ${qualitySummary(q,ratio)}`;
    }
  }
  function mount() {
    const host=$('chartCard'); if(!host||$('oi-overlay-control'))return;
    const panel=document.createElement('div');panel.id='oi-overlay-control';
    panel.innerHTML=`
      <div class="oi-control-head">
        <button type="button" id="oi-overlay-toggle" aria-pressed="true">OPTIONS STRUCTURE <b>ON</b></button>
        <button type="button" id="oi-overlay-menu" aria-expanded="false" title="Level groups">LEVELS ▾</button>
      </div>
      <span id="oi-overlay-status">Đang kết nối options gateway…</span>
      <div id="oi-overlay-groups" hidden>${Object.entries(GROUPS).map(([k,g])=>`<label><input type="checkbox" data-oi-group="${k}" checked><i style="--oi-group:${g.color}"></i>${g.label}</label>`).join('')}</div>`;
    host.appendChild(panel);state.panel=panel;
    $('oi-overlay-toggle').addEventListener('click',()=>{
      state.enabled=!state.enabled;
      $('oi-overlay-toggle').setAttribute('aria-pressed',String(state.enabled));
      $('oi-overlay-toggle').innerHTML=`OPTIONS STRUCTURE <b>${state.enabled?'ON':'OFF'}</b>`;
      render();
    });
    $('oi-overlay-menu').addEventListener('click',()=>{
      const el=$('oi-overlay-groups'),open=el.hidden;
      el.hidden=!open;$('oi-overlay-menu').setAttribute('aria-expanded',String(open));
    });
    panel.querySelectorAll('[data-oi-group]').forEach(input=>input.addEventListener('change',()=>{
      state.groupEnabled[input.dataset.oiGroup]=input.checked;render();
    }));
  }
  async function refresh(forceExpiry) {
    if(state.busy)return;state.busy=true;
    try {
      if(forceExpiry||state.nyDate!==nyDate()||!state.expiry)await loadExpiry(true);else await loadExpiry(false);
      const [chain,spot]=await Promise.all([
        api(`/api/options-cache/chain?symbol=${encodeURIComponent(CFG.symbol)}&expiry=${encodeURIComponent(state.expiry)}`),
        api(`/api/spot?symbol=${encodeURIComponent(CFG.symbol)}`)
      ]);
      if(chain.expiry&&chain.expiry!==state.expiry)throw new Error(`Chain expiry ${chain.expiry} không khớp expiry đã chọn ${state.expiry}.`);
      const price=num(spot.price);if(!(price>0))throw new Error('Spot QQQ không hợp lệ.');
      const rows=normalize(chain.contracts);
      if(!rows.length)throw new Error('Option chain không có contracts hợp lệ.');
      state.spot=price;state.chain=rows;state.levels=calculate(rows,price,state.expiry);
      state.quality=state.levels.quality;state.lastLoad=Date.now();state.error='';render();
      const info=$('oi-overlay-status');
      if(info)info.textContent=`LIVE · ${state.expiry} · ${rows.length} contracts · ${qualitySummary(state.quality, currentNasPrice()/price)}`;
    } catch(e) {
      state.error=e.message||String(e);
      const info=$('oi-overlay-status');if(info)info.textContent=`OPTIONS ERROR · ${state.error}`;
      console.warn('[Options Intelligence]',e);
    } finally {state.busy=false;}
  }
  function boot() {
    mount();refresh(true);
    setInterval(()=>{const changed=state.nyDate!==nyDate();refresh(changed);},CFG.refreshMs);
    setInterval(()=>{if(state.enabled)render();},1500);
    window.addEventListener('resize',()=>{if(state.enabled)render();});
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();
  window.OptionsIntelligenceMath=Object.freeze({makeClusters,calculate,normalize,currentNasPrice});
  window.OptionsIntelligence={
    refresh:()=>refresh(true),render,
    disable:()=>{state.enabled=false;render();},
    enable:()=>{state.enabled=true;render();},
    getState:()=>({...state,chain:undefined,lines:undefined,zoneHost:undefined,panel:undefined})
  };
})();
