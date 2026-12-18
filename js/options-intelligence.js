/* OPTIONS INTELLIGENCE — FULL STRUCTURE
 * QQQ options -> NAS100 chart overlay. Independent from chart/core calculations.
 * Exposure conventions are model assumptions; listed options data does not disclose dealer inventory.
 */
(function () {
  'use strict';

  const API = 'https://api.gexadecimal.dev';
  const BUILD = 'OI-2026.12.18-r8';
  const CFG = {
    symbol: 'QQQ', expiriesRefreshMs: 300_000,
    riskFreeRate: 0.04, dividendYield: 0.0045,
    zonePercentile: 0.90, maxClusters: 2, maxZoneSteps: 5, zoneReach: 2.5, mergePct: 0.0006, weakBelow: 40,
    // Modelling assumption (NOT observed dealer inventory): sign applied to Call / Put exposure.
    sign: { call: 1, put: -1 },
    minCoverage: 0.5, minModelContracts: 10, staleAfterMs: 5 * 60_000,
    ratioMin: 25, ratioMax: 70, minZonePx: 8,
    // spot = how often QQQ spot is re-read (flips / regime / ratio are recomputed from the cached chain);
    // chain = how often the full option chain (IV, volume, quotes) is re-downloaded. OI itself only changes once per day.
    profiles: { fast: { spot: 10e3, chain: 30e3 }, normal: { spot: 20e3, chain: 60e3 }, slow: { spot: 60e3, chain: 120e3 } },
    spotRecalcPct: 0.0002,
    alert: { nearPct: 0.0008, strongScore: 70, nearCooldown: 5 * 60e3, crossCooldown: 60e3 }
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
    zoneHost: null, panel: null, closedFlag: false, detail: false, zonesOn: true, zonePx: 24, zoneOpacity: 1, expiryMode: 'nearest', expiries: [], ratioMode: 'auto', lockedRatio: null, lockedTs: 0, ratioSource: 'live', lockSavedAt: 0, pending: false, expWarn: '', refreshProfile: 'fast', backoff: 1, timer: null, lastSpot: 0, lastChain: 0, anchorRatio: null, signMode: 'std', alertsOn: true, alertSound: false, prevNas: null, prevItems: null, prevVersion: -1, alertMemo: {}, alertLog: [], audio: null, series: null, lineSig: '', zoneSig: '', version: 0, meta: null, nasPrice: null, ratio: null, warn: ''
  };
  const $ = id => document.getElementById(id);
  const SKEY = 'oi-overlay-settings';
  const loadSettings = () => { try { const j = JSON.parse(localStorage.getItem(SKEY) || '{}'); if (typeof j.zonesOn === 'boolean') state.zonesOn = j.zonesOn; if (Number.isFinite(j.zonePx)) state.zonePx = clamp(j.zonePx, 0, 160); if (Number.isFinite(j.zoneOpacity)) state.zoneOpacity = clamp(j.zoneOpacity, .2, 1); if (typeof j.detail === 'boolean') state.detail = j.detail; if (['nearest','week','d7','d14','d30'].includes(j.expiryMode)) state.expiryMode = j.expiryMode; if (['auto','live','locked'].includes(j.ratioMode)) state.ratioMode = j.ratioMode; if (CFG.profiles[j.refreshProfile]) state.refreshProfile = j.refreshProfile; if (typeof j.alertsOn === 'boolean') state.alertsOn = j.alertsOn; if (typeof j.alertSound === 'boolean') state.alertSound = j.alertSound; if (j.signMode === 'inv') { state.signMode = 'inv'; CFG.sign = { call: -1, put: 1 }; } localStorage.removeItem('oi-history'); const r = JSON.parse(localStorage.getItem('oi-ratio-lock') || 'null'); if (r && r.ratio > 0 && r.ts) { state.lockedRatio = r.ratio; state.lockedTs = r.ts; } } catch (_) {} };
  const saveSettings = () => { try { localStorage.setItem(SKEY, JSON.stringify({ zonesOn: state.zonesOn, zonePx: state.zonePx, zoneOpacity: state.zoneOpacity, detail: state.detail, expiryMode: state.expiryMode, ratioMode: state.ratioMode, refreshProfile: state.refreshProfile, alertsOn: state.alertsOn, alertSound: state.alertSound, signMode: state.signMode })); } catch (_) {} };
  const num = v => { if (v === null || v === undefined || v === '') return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
  const fmt = v => Number.isFinite(v) ? v.toLocaleString('en-US', { maximumFractionDigits: 2 }) : '—';
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const nyDate = (now = new Date()) => new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(now);
  const nyMinutes = (now = new Date()) => {
    const p = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now);
    return Number(p.find(x => x.type === 'hour').value) * 60 + Number(p.find(x => x.type === 'minute').value);
  };
  const api = async path => {
    const r = await fetch(API + path, { cache: 'no-store', headers: { Accept: 'application/json' } });
    if (!r.ok) throw new Error(`API ${r.status}: ${path}`);
    const j = await r.json();
    if (j && j.ok === false) throw new Error(j.error || 'API returned ok=false');
    return j;
  };
  // Valid expiries: on/after today's New York date; once the 16:00 ET close has passed today's contracts are expired.
  function validExpiries(rows, now = new Date()) {
    const today = nyDate(now), closed = nyMinutes(now) >= 16 * 60;
    return (rows || []).map(x => typeof x === 'string' ? x : x && x.expiry)
      .filter(x => /^\d{4}-\d{2}-\d{2}$/.test(x || '') && (closed ? x > today : x >= today)).sort();
  }
  function chooseExpiry(rows, now = new Date()) { return validExpiries(rows, now)[0] || null; }
  const dayNum = d => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 86400000;
  // Which expiries feed the aggregate: nearest | rest of this week (through Friday) | next N calendar days. Capped at 12.
  function selectExpiries(rows, mode, now = new Date()) {
    const valid = validExpiries(rows, now); if (!valid.length) return [];
    const first = valid[0];
    if (mode === 'nearest' || !mode) return [first];
    let limit;
    if (mode === 'week') { const dow = new Date(dayNum(first) * 86400000).getUTCDay(); limit = dayNum(first) + ((5 - dow + 7) % 7); }
    else limit = dayNum(nyDate(now)) + ({ d7: 7, d14: 14, d30: 30 }[mode] || 0);
    return valid.filter(e => e === first || dayNum(e) <= limit).slice(0, 12);
  }
  // NAS/QQQ conversion. QQQ stops trading at 16:00 ET while NAS100 keeps moving, so outside the session the
  // ratio is frozen at its last in-session value; otherwise every level would drift with the futures-like CFD.
  function nySession(now = new Date()) {
    const wd = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short' }).format(now), m = nyMinutes(now);
    return { weekday: !['Sat', 'Sun'].includes(wd), minutes: m, open: !['Sat', 'Sun'].includes(wd) && m >= 570 && m < 960 };
  }
  function resolveRatio({ mode, live, open, locked, lockedTs, now = Date.now() }) {
    const lockOk = locked > 0 && lockedTs && now - lockedTs < 6 * 86400000;
    if (mode === 'live') return { ratio: live, source: 'live' };
    if (mode === 'locked') return lockOk ? { ratio: locked, source: 'locked' } : { ratio: live, source: 'live (chưa có giá khoá)' };
    if (open || !lockOk) return { ratio: live, source: open ? 'live' : 'live (chưa có giá khoá)' };
    return { ratio: locked, source: 'locked-close' };
  }
  async function loadExpiry(force) {
    if (!force && Date.now() - state.lastExpiryLoad < CFG.expiriesRefreshMs && state.nyDate === nyDate()) return state.expiry;
    const j = await api(`/api/options-cache/expiries?symbol=${encodeURIComponent(CFG.symbol)}`);
    state.expiryList = Array.isArray(j.expiries) ? j.expiries : [];
    state.expiry = chooseExpiry(state.expiryList);
    state.nyDate = nyDate(); state.closedFlag = nyMinutes() >= 960;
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
  const pick = (o, ...keys) => { for (const k of keys) { if (o && o[k] !== undefined && o[k] !== null && o[k] !== '') return o[k]; } return null; };
  const median = arr => { const a = arr.filter(Number.isFinite).sort((x, y) => x - y); return a.length ? a[Math.floor((a.length - 1) / 2)] : null; };
  // Schema is NOT guaranteed: accept the known aliases, keep missing values as null (never 0).
  function normalize(rows) {
    const out = (rows || []).map(x => {
      const sideRaw = String(pick(x, 'side', 'type', 'contractType', 'right', 't') || '').toUpperCase();
      const side = sideRaw.startsWith('C') ? 'C' : sideRaw.startsWith('P') ? 'P' : '';
      return {
        side, strike: num(pick(x, 'strike', 'strikePrice', 'sp')),
        oi: num(pick(x, 'openInterest', 'oi')), volume: num(pick(x, 'volume', 'v')),
        gamma: num(pick(x, 'gamma', 'ga')), delta: num(pick(x, 'delta', 'de')),
        theta: num(pick(x, 'theta', 'th')), vega: num(pick(x, 'vega', 've')),
        iv: num(pick(x, 'iv', 'impliedVolatility')), multiplier: num(pick(x, 'multiplier', 'm')) || 100,
        bid: num(pick(x, 'bid', 'bp')), ask: num(pick(x, 'ask', 'ap')),
        quoteUpdatedAt: num(pick(x, 'quoteUpdatedAt', 'updatedAt'))
      };
    }).filter(x => x.side && x.strike > 0);
    // IV unit check: 0.25 (decimal) vs 25 (percent). Median above 3.0 (=300%) is certainly percent.
    const ivMed = median(out.map(x => x.iv).filter(v => v > 0));
    out.meta = { ivUnit: 'decimal', ivMedian: ivMed };
    if (ivMed !== null && ivMed > 3) { out.forEach(x => { if (x.iv > 0) x.iv /= 100; }); out.meta.ivUnit = 'percent→decimal'; }
    return out;
  }
  const sumBy = (rows, key, valueFn) => {
    const m = new Map();
    for (const x of rows) { const v = valueFn(x); if (Number.isFinite(v)) m.set(x.strike, (m.get(x.strike) || 0) + v); }
    return m;
  };
  const topKey = map => [...map.entries()].filter(e => e[1] > 0).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  const percentile = (arr, p) => {
    const a = arr.filter(Number.isFinite).sort((x, y) => x - y);
    return a.length ? a[Math.min(a.length - 1, Math.floor((a.length - 1) * p))] : 0;
  };
  // Zones now span from the midpoint to the neighbouring strike on each side, so a one-strike
  // cluster is a real range (≈ one strike step wide) instead of a 2px line.
  function makeClusters(entries, threshold, max = CFG.maxClusters, allStrikes = null) {
    if (!(threshold > 0)) return [];
    const strikes = (allStrikes || [...new Set(entries.map(x => x.strike))]).slice().sort((a, b) => a - b);
    const sorted = entries.filter(x => x.value > 0 && x.value >= threshold).sort((a, b) => a.strike - b.strike);
    if (!sorted.length) return [];
    const diffs = strikes.slice(1).map((v, i) => v - strikes[i]).filter(d => d > 0);
    const step = diffs.length ? percentile(diffs, .5) : 1;
    const idx = new Map(strikes.map((k, i) => [k, i]));
    const edge = (k, dir) => {
      const j = idx.get(k), n = strikes[j + dir];
      return n === undefined ? k + dir * step / 2 : k + dir * Math.min(Math.abs(n - k), step * 2) / 2;
    };
    const groups = []; let cur = null;
    for (const x of sorted) {
      if (!cur || x.strike - cur.last > step * 1.6 || x.strike - cur.first > step * (CFG.maxZoneSteps - 1)) {
        cur = { first: x.strike, last: x.strike, total: 0, peak: x.value, peakStrike: x.strike, n: 0 };
        groups.push(cur);
      }
      cur.last = x.strike; cur.total += x.value; cur.n++;
      if (x.value > cur.peak) { cur.peak = x.value; cur.peakStrike = x.strike; }
    }
    return groups.sort((a, b) => b.total - a.total).slice(0, max).map(g => ({
      low: edge(g.first, -1), high: edge(g.last, 1), total: g.total, peak: g.peak, peakStrike: g.peakStrike, strikes: g.n
    }));
  }
  const sgn = x => x.side === 'C' ? CFG.sign.call : CFG.sign.put;
  // Per-contract model Greeks (Black-Scholes). Vanna = d(delta)/d(IV); charm = delta change over one day.
  function modelGreeks(x, S, T) {
    T = x.T || T;
    const g = bs(x.side, S, x.strike, T, x.iv), dVol = 0.0005, dTime = Math.max(1 / (365 * 24), T - 1 / 365);
    const up = bs(x.side, S, x.strike, T, x.iv + dVol).delta, dn = bs(x.side, S, x.strike, T, Math.max(.0001, x.iv - dVol)).delta;
    g.vanna = (up - dn) / (2 * dVol) * .01;           // delta change per 1 vol point
    g.charm = bs(x.side, S, x.strike, dTime, x.iv).delta - g.delta; // delta change per ~1 day
    return g;
  }
  function exposureAt(rows, S, T, kind, abs = false) {
    let total = 0;
    for (const x of rows) {
      if (!(x.oi > 0 && x.iv > 0)) continue;
      const w = x.oi * x.multiplier, Tx = x.T || T;
      let term = 0;
      if (kind === 'gamma') term = sgn(x) * bs(x.side, S, x.strike, Tx, x.iv).gamma * w * S * S * .01;
      else if (kind === 'delta') term = bs(x.side, S, x.strike, Tx, x.iv).delta * w * S;
      else if (kind === 'vanna') term = sgn(x) * modelGreeks(x, S, T).vanna * w * S;
      else if (kind === 'charm') term = sgn(x) * modelGreeks(x, S, T).charm * w * S;
      total += abs ? Math.abs(term) : term;
    }
    return total;
  }
  // Flip = sign change of net exposure while sweeping the underlying; returns the crossing NEAREST to spot.
  function rootFor(rows, spot, T, kind) {
    const maxW = Math.max(0, ...rows.map(x => x.oi * x.multiplier)); rows = rows.filter(x => x.oi * x.multiplier >= maxW * .02);
    const lo = spot * .85, hi = spot * 1.15, N = kind === 'gamma' || kind === 'delta' ? 160 : 70, roots = [];
    let prevS = lo, prev = exposureAt(rows, lo, T, kind);
    for (let i = 1; i <= N; i++) {
      const s = lo + (hi - lo) * i / N, v = exposureAt(rows, s, T, kind);
      if (Number.isFinite(prev) && Number.isFinite(v) && prev * v < 0) {
        let a = prevS, b = s, fa = prev;
        for (let k = 0; k < 30; k++) {
          const mid = (a + b) / 2, fm = exposureAt(rows, mid, T, kind);
          if (fm * fa <= 0) b = mid; else { a = mid; fa = fm; }
        }
        roots.push((a + b) / 2);
      }
      prevS = s; prev = v;
    }
    return roots.sort((a, b) => Math.abs(a - spot) - Math.abs(b - spot))[0] ?? null;
  }
  // Level Strength (0-100): 60% concentration (how dominant the level is vs. the next strikes / how steep the
  // exposure crossing is), 25% proximity to spot in expected-move units, 15% confluence with other levels.
  const dominance = map => {
    const v = [...map.values()].filter(x => x > 0).sort((a, b) => b - a);
    if (!v.length) return 0; if (v.length === 1) return 1;
    const rest = v.slice(1, 5), avg = rest.reduce((a, b) => a + b, 0) / rest.length;
    return clamp((v[0] / (v[0] + avg) - .5) * 2, 0, 1);
  };
  const shareAt = (map, k) => { const mx = Math.max(0, ...map.values()); return mx > 0 ? (map.get(k) || 0) / mx : 0; };
  function flipSlope(rows, r, T, kind) {
    if (r === null) return 0;
    const h = r * .004, net = (exposureAt(rows, r + h, T, kind) - exposureAt(rows, r - h, T, kind)) / 2, gross = exposureAt(rows, r, T, kind, true);
    return gross > 0 ? clamp(Math.abs(net) / gross * 6, 0, 1) : 0;
  }
  function tierOf(score) { return score >= 70 ? 'STRONG' : score >= 40 ? 'MEDIUM' : 'WEAK'; }
  function calculate(rows, spot, expiry) {
    const oiRows = rows.filter(x => x.oi !== null && x.oi >= 0);
    const modelRows = oiRows.filter(x => x.oi > 0 && x.iv !== null && x.iv > 0);
    const oiCoverage = rows.length ? oiRows.length / rows.length : 0;
    const ivCoverage = rows.length ? rows.filter(x => x.iv > 0).length / rows.length : 0;
    const volCoverage = rows.length ? rows.filter(x => x.volume !== null).length / rows.length : 0;
    const validGamma = rows.filter(x => x.gamma !== null && x.gamma > 0).length;
    const validDelta = rows.filter(x => x.delta !== null && Math.abs(x.delta) > 0).length;
    const T = yearsToExpiry(expiry);
    // Validate API gamma against the model (units: per-share vs per-contract). Never mix silently.
    const ratios = [];
    for (const x of modelRows) if (x.gamma > 0) { const m = bs(x.side, spot, x.strike, x.T || T, x.iv).gamma; if (m > 1e-9) ratios.push(x.gamma / m); }
    const gammaRatio = median(ratios);
    const useApiGamma = gammaRatio !== null && ratios.length >= 5 && gammaRatio > .5 && gammaRatio < 2;
    const gammaSource = ratios.length < 5 ? 'model (no usable API gamma)'
      : useApiGamma ? `API (model ratio ${gammaRatio.toFixed(2)})` : `model (API gamma rejected, ratio ${gammaRatio.toFixed(2)})`;

    const oiCall = sumBy(oiRows.filter(x => x.side === 'C'), 'strike', x => x.oi);
    const oiPut = sumBy(oiRows.filter(x => x.side === 'P'), 'strike', x => x.oi);
    const volCall = sumBy(rows.filter(x => x.side === 'C' && x.volume !== null), 'strike', x => x.volume);
    const volPut = sumBy(rows.filter(x => x.side === 'P' && x.volume !== null), 'strike', x => x.volume);
    const gexCall = new Map(), gexPut = new Map(), vannaGross = new Map(), charmGross = new Map();
    const strikeSet = [...new Set(rows.map(x => x.strike))].sort((a, b) => a - b);
    const perStrike = [];
    for (const strike of strikeSet) {
      let gc = 0, gp = 0, vn = 0, vg = 0, cn = 0, cg = 0, oi = 0, vol = 0, hasOi = false, hasVol = false;
      for (const x of rows.filter(r => r.strike === strike)) {
        if (x.oi !== null && x.oi >= 0) {
          oi += x.oi; hasOi = true;
          if (x.oi > 0 && x.iv > 0) {
            const m = modelGreeks(x, spot, T), w = x.oi * x.multiplier;
            const gamma = useApiGamma && x.gamma > 0 ? x.gamma : m.gamma;
            const g = gamma * w * spot * spot * .01;
            if (x.side === 'C') gc += g; else gp += g;
            const ve = m.vanna * w * spot, ce = m.charm * w * spot;
            vn += sgn(x) * ve; vg += Math.abs(ve); cn += sgn(x) * ce; cg += Math.abs(ce);
          }
        }
        if (x.volume !== null && x.volume >= 0) { vol += x.volume; hasVol = true; }
      }
      gexCall.set(strike, gc); gexPut.set(strike, gp); vannaGross.set(strike, vg); charmGross.set(strike, cg);
      perStrike.push({ strike, callGex: gc, putGex: gp, netGex: CFG.sign.call * gc + CFG.sign.put * gp, netVanna: vn, netCharm: cn, oi: hasOi ? oi : null, volume: hasVol ? vol : null });
    }
    const callWall = topKey(oiCall), putWall = topKey(oiPut), callGammaWall = topKey(gexCall), putGammaWall = topKey(gexPut);
    const callVolumeWall = topKey(volCall), putVolumeWall = topKey(volPut);
    const maxPain = oiRows.length ? strikeSet.map(settle => {
      let payout = 0;
      for (const x of oiRows) payout += (x.side === 'C' ? Math.max(0, settle - x.strike) : Math.max(0, x.strike - settle)) * x.oi * x.multiplier;
      return { strike: settle, payout };
    }).sort((a, b) => a.payout - b.payout)[0]?.strike ?? null : null;
    const enough = modelRows.length >= CFG.minModelContracts;
    const gammaFlip = enough ? rootFor(modelRows, spot, T, 'gamma') : null;
    const deltaFlip = enough ? rootFor(modelRows, spot, T, 'delta') : null;
    const netGexAtSpot = enough ? exposureAt(modelRows, spot, T, 'gamma') : null;
    const vannaFlip = enough ? rootFor(modelRows, spot, T, 'vanna') : null;
    const charmFlip = enough ? rootFor(modelRows, spot, T, 'charm') : null;
    const strongestGamma = perStrike.slice().sort((a, b) => Math.abs(b.netGex) - Math.abs(a.netGex))[0];
    const gammaConcentration = strongestGamma && Math.abs(strongestGamma.netGex) > 0 ? strongestGamma.strike : null;
    const vannaWall = topKey(vannaGross), charmWall = topKey(charmGross);
    // ATM IV: average of valid call/put IV at the strike nearest spot.
    const ivRows = rows.filter(x => x.iv > 0 && (!x.exp || x.exp === expiry));
    const nearK = ivRows.slice().sort((a, b) => Math.abs(a.strike - spot) - Math.abs(b.strike - spot))[0]?.strike;
    const atmIVs = ivRows.filter(x => x.strike === nearK).map(x => x.iv);
    const atmIV = atmIVs.length ? atmIVs.reduce((a, b) => a + b, 0) / atmIVs.length : null;
    const move = atmIV && T > 0 ? spot * atmIV * Math.sqrt(T) : null;
    const gexThreshold = percentile(perStrike.map(x => Math.abs(x.netGex)), CFG.zonePercentile);
    const posZones = makeClusters(perStrike.filter(x => x.netGex > 0).map(x => ({ strike: x.strike, value: x.netGex })), gexThreshold, CFG.maxClusters, strikeSet);
    const negZones = makeClusters(perStrike.filter(x => x.netGex < 0).map(x => ({ strike: x.strike, value: Math.abs(x.netGex) })), gexThreshold, CFG.maxClusters, strikeSet);
    const oiEntries = perStrike.filter(x => x.oi !== null).map(x => ({ strike: x.strike, value: x.oi }));
    const oiZones = makeClusters(oiEntries, percentile(oiEntries.map(x => x.value), .92), CFG.maxClusters, strikeSet);
    const volEntries = perStrike.filter(x => x.volume !== null).map(x => ({ strike: x.strike, value: x.volume }));
    const volZones = makeClusters(volEntries, percentile(volEntries.map(x => x.value), .96), CFG.maxClusters, strikeSet);
    const anomaly = perStrike.filter(x => x.volume !== null && x.oi !== null)
      .map(x => ({ strike: x.strike, ratio: x.oi > 0 ? x.volume / x.oi : (x.volume > 0 ? Infinity : 0), volume: x.volume, oi: x.oi }))
      .filter(x => x.volume > 0 && x.ratio >= 3).sort((a, b) => b.ratio - a.ratio).slice(0, 5);
    const gexAbs = new Map(perStrike.map(x => [x.strike, Math.abs(x.netGex)]));
    const volTotal = new Map(strikeSet.map(k => [k, (volCall.get(k) || 0) + (volPut.get(k) || 0)]));
    const painPay = oiRows.length ? strikeSet.map(k => { let p = 0; for (const x of oiRows) p += (x.side === 'C' ? Math.max(0, k - x.strike) : Math.max(0, x.strike - k)) * x.oi * x.multiplier; return p; }) : [];
    const painMed = median(painPay), painMin = painPay.length ? Math.min(...painPay) : 0;
    const conc = {
      callWall: dominance(oiCall), putWall: dominance(oiPut), callGammaWall: dominance(gexCall), putGammaWall: dominance(gexPut),
      gammaConcentration: dominance(gexAbs), vannaWall: dominance(vannaGross), charmWall: dominance(charmGross),
      callVolumeWall: dominance(volCall), putVolumeWall: dominance(volPut),
      maxPain: painMed > 0 ? clamp((1 - painMin / painMed) * 4, 0, 1) : 0,
      gammaFlip: flipSlope(modelRows, gammaFlip, T, 'gamma'), deltaFlip: flipSlope(modelRows, deltaFlip, T, 'delta'),
      vannaFlip: flipSlope(modelRows, vannaFlip, T, 'vanna'), charmFlip: flipSlope(modelRows, charmFlip, T, 'charm')
    };
    const lv = { callWall, putWall, callGammaWall, putGammaWall, gammaFlip, deltaFlip, vannaFlip, charmFlip, maxPain, callVolumeWall, putVolumeWall, gammaConcentration, vannaWall, charmWall };
    const scale = move || spot * .01, tol = spot * .0015, strength = {};
    for (const [key, price] of Object.entries(lv)) {
      if (!(price > 0)) continue;
      const prox = Math.exp(-Math.abs(price - spot) / scale);
      const near = Object.entries(lv).filter(([k2, p2]) => k2 !== key && p2 > 0 && Math.abs(p2 - price) <= tol).length;
      const score = Math.round(100 * (.6 * (conc[key] || 0) + .25 * prox + .15 * Math.min(1, near / 3)));
      strength[key] = { score, tier: tierOf(score), concentration: +(conc[key] || 0).toFixed(2), proximity: +prox.toFixed(2), confluence: near };
    }
    const quality = {
      contracts: rows.length, oiCoverage, ivCoverage, volCoverage,
      apiGammaCoverage: rows.length ? validGamma / rows.length : 0,
      apiDeltaCoverage: rows.length ? validDelta / rows.length : 0,
      modelContracts: modelRows.length, gammaSource, deltaSource: 'model (Black-Scholes)',
      okModel: enough && oiCoverage >= CFG.minCoverage && ivCoverage >= CFG.minCoverage,
      okOi: oiCoverage >= CFG.minCoverage, okVolume: volCoverage >= CFG.minCoverage,
      okVol: atmIV !== null
    };
    return {
      callWall, putWall, callGammaWall, putGammaWall, gammaFlip, deltaFlip, vannaFlip, charmFlip, maxPain,
      callVolumeWall, putVolumeWall, gammaConcentration, vannaWall, charmWall,
      atmIV, expectedMove: move, expectedHigh: move ? spot + move : null, expectedLow: move ? spot - move : null,
      expectedHigh2: move ? spot + 2 * move : null, expectedLow2: move ? spot - 2 * move : null,
      positiveGexZones: posZones, negativeGexZones: negZones, oiZones, volumeZones: volZones, anomaly,
      perStrike, quality, strength, netGexAtSpot, T
    };
  }


  // ---------- Dealer sign convention (model assumption) ----------
  function setSign(mode) {
    state.signMode = mode === 'inv' ? 'inv' : 'std';
    CFG.sign = state.signMode === 'inv' ? { call: -1, put: 1 } : { call: 1, put: -1 };
    if (state.chain.length && state.spot) { state.levels = calculate(state.chain, state.spot, state.expiry); state.quality = state.levels.quality; state.version++; state.lineSig = ''; state.zoneSig = ''; }
  }

  // ---------- Gamma regime ----------
  function regimeInfo(L, ratio, nas) {
    if (!L || L.netGexAtSpot === null || L.netGexAtSpot === undefined || !L.quality || !L.quality.okModel) return null;
    const pos = L.netGexAtSpot > 0, flip = L.gammaFlip > 0 && ratio ? L.gammaFlip * ratio : null;
    return { pos, flip, distPct: flip && nas ? (nas - flip) / nas * 100 : null };
  }
  function updateRegime() {
    const el = $('oi-regime'); if (!el) return;
    const r = state.levels && state.ratio && !state.warn.match(/ngoài vùng|đã cũ/) ? regimeInfo(state.levels, state.ratio, state.nasPrice) : null;
    if (!r || !state.enabled) { el.hidden = true; return; }
    el.hidden = false; el.className = 'oi-regime ' + (r.pos ? 'pos' : 'neg');
    const where = r.distPct === null ? '' : ` · ${r.distPct >= 0 ? 'trên' : 'dưới'} Flip ${r.distPct >= 0 ? '+' : ''}${r.distPct.toFixed(2)}%`;
    el.textContent = `${r.pos ? 'GAMMA DƯƠNG' : 'GAMMA ÂM'}${where} · MÔ HÌNH${state.signMode === 'inv' ? ' (đảo dấu)' : ''}`;
    el.title = (r.pos ? 'Net gamma theo mô hình > 0: thường giá hồi về (mean-reverting).' : 'Net gamma theo mô hình < 0: biến động có xu hướng khuếch đại.')
      + ' Quy ước: ' + (state.signMode === 'inv' ? 'Call âm / Put dương' : 'Call dương / Put âm') + '. Đây là mô hình từ OI công khai, không phải vị thế dealer thực.';
  }

  // ---------- Alerts (pure detection; delivery is separate) ----------
  function alertItems(L, ratio) {
    const out = [];
    for (const d of levelDefs()) {
      if (d.type !== 'line' || /σ/.test(d.label) || !(L[d.key] > 0)) continue;
      const st = L.strength && L.strength[d.key], score = st ? st.score : 0;
      out.push({ key: d.key, label: d.label, price: L[d.key] * ratio, score, tier: st ? st.tier : 'WEAK', eligible: d.key === 'gammaFlip' || score >= CFG.alert.strongScore });
    }
    return out;
  }
  const side = (price, level) => price > level ? 1 : price < level ? -1 : 0;
  function detectAlerts(prevPrice, now, items, prevLevels, memo, ts) {
    const a = CFG.alert, out = [];
    for (const it of items) {
      if (!it.eligible) continue;
      const pl = prevLevels && prevLevels[it.key];
      const crossed = prevPrice !== null && pl !== undefined && side(prevPrice, pl) !== 0 && side(now, it.price) !== 0 && side(prevPrice, pl) !== side(now, it.price);
      const kx = it.key + ':x', kn = it.key + ':n';
      if (crossed) {
        if (!(memo[kx] > ts - a.crossCooldown)) { memo[kx] = ts; memo[kn] = ts; out.push({ type: 'cross', dir: now > it.price ? 'up' : 'down', ...it }); }
      } else if (Math.abs(now - it.price) <= it.price * a.nearPct && !(memo[kn] > ts - a.nearCooldown)) {
        memo[kn] = ts; out.push({ type: 'near', ...it });
      }
    }
    return out;
  }
  function toast(text, cls) {
    const box = $('oi-toasts'); if (!box) return;
    const el = document.createElement('div'); el.className = 'oi-toast ' + (cls || ''); el.textContent = text; box.appendChild(el);
    while (box.children.length > 4) box.firstChild.remove();
    setTimeout(() => el.remove(), 9000);
  }
  function beep() {
    try { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; const ctx = state.audio || (state.audio = new AC());
      const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = 880; g.gain.value = .05; o.connect(g); g.connect(ctx.destination); o.start(); o.stop(ctx.currentTime + .18); } catch (_) {}
  }
  function deliver(alerts) {
    for (const a of alerts) {
      const txt = a.type === 'cross'
        ? `${a.dir === 'up' ? '▲' : '▼'} Giá cắt ${a.label} ${fmt(a.price)}${a.key === 'gammaFlip' ? ' · đổi vùng gamma (mô hình)' : ''} · điểm ${a.score}`
        : `● Giá sát ${a.label} ${fmt(a.price)} · điểm ${a.score}`;
      state.alertLog.push({ ts: Date.now(), type: a.type, key: a.key, price: a.price, text: txt }); if (state.alertLog.length > 50) state.alertLog.shift();
      toast(txt, a.type === 'cross' ? 'cross' : 'near');
    }
    if (alerts.length && state.alertSound) beep();
  }

  // One alert pass per render tick; skipped when the data version changed (levels jumped, not price).
  function tick(L, ratio) {
    const now = state.nasPrice, ts = Date.now(), items = alertItems(L, ratio), levels = Object.fromEntries(items.map(i => [i.key, i.price]));
    const sameVersion = state.prevVersion === state.version, prev = sameVersion ? state.prevNas : null, prevLv = sameVersion ? state.prevItems : null;
    if (state.alertsOn) deliver(detectAlerts(prev, now, items, prevLv, state.alertMemo, ts));
    state.prevNas = now; state.prevItems = levels; state.prevVersion = state.version;
  }

  function chartIsNas() {
    const s = String((typeof C !== 'undefined' && C.sym) || '').toUpperCase();
    return /NAS100|US100|USTEC|NAS\s*100|NASDAQ|NDX/.test(s);
  }
  // `agg` is an array of bar OBJECTS {st,time,open,high,low,close,v} (verified in js/chart.js).
  function currentNasPrice() {
    if (typeof agg === 'undefined' || !Array.isArray(agg) || !agg.length) return null;
    const bar = agg[agg.length - 1];
    return num(Array.isArray(bar) ? bar[4] : bar && bar.close);
  }
  function chartRoot() { return $('chart'); }
  // An older overlay (label "OPTIONS LEVELS") may still be cached in the browser. Hide its control so only one overlay is visible.
  function hideLegacy() {
    const root = $('chartCard'); if (!root) return false;
    let found = false;
    root.querySelectorAll('button,div,span').forEach(el => {
      if (el.closest('#oi-overlay-control') || el.dataset.oiLegacy) return;
      if (el.children.length <= 1 && /^\s*OPTIONS LEVELS\b/i.test(el.textContent || '')) {
        const box = el.closest('div') || el; box.dataset.oiLegacy = '1'; box.style.display = 'none'; found = true;
      }
    });
    if (found) { state.warn = 'Đã ẩn overlay cũ (OPTIONS LEVELS) — hãy bấm "Xoá cache & tải lại" để bỏ hẳn bản cũ.'; console.warn('[Options Intelligence] legacy overlay hidden; running build', BUILD); }
    return found;
  }
  function clearLines() {
    if (typeof cs !== 'undefined' && state.series === cs) state.lines.forEach(line => { try { cs.removePriceLine(line); } catch (_) {} });
    state.lines = []; state.lineSig = '';
  }
  function clearZones() { if (state.zoneHost) state.zoneHost.replaceChildren(); state.zoneSig = ''; }
  function ensureZoneHost() {
    const host = chartRoot(); if (!host) return null;
    if (!state.zoneHost) { state.zoneHost = document.createElement('div'); state.zoneHost.id = 'oi-zone-layer'; }
    if (state.zoneHost.parentNode !== host) { host.appendChild(state.zoneHost); state.zoneSig = ''; }
    try { const w = chart.priceScale('right').width(); state.zoneHost.style.right = (Number.isFinite(w) ? w : 0) + 'px'; } catch (_) {}
    return state.zoneHost;
  }
  function levelDefs() {
    const line = (label, key, group, color, weight = 1) => ({ label, key, group, color, weight, type: 'line' });
    const zone = (label, key, group, color) => ({ label, key, group, color, type: 'zone' });
    return [
      line('CALL OI WALL', 'callWall', 'positioning', '#b18cff', 2),
      line('PUT OI WALL', 'putWall', 'positioning', '#9b8cff', 2),
      line('CALL GEX WALL', 'callGammaWall', 'gamma', '#ff687d', 2),
      line('PUT GEX WALL', 'putGammaWall', 'gamma', '#42d6a4', 2),
      line('MODEL GAMMA FLIP', 'gammaFlip', 'gamma', '#f5c451', 3),
      line('GAMMA HVL', 'gammaConcentration', 'gamma', '#f3a9ff', 2),
      line('MODEL DELTA FLIP', 'deltaFlip', 'dealer', '#ff9d66', 2),
      line('MODEL VANNA FLIP', 'vannaFlip', 'dealer', '#ffc48a', 1),
      line('MODEL CHARM FLIP', 'charmFlip', 'dealer', '#e8805a', 1),
      line('VANNA CONC.', 'vannaWall', 'dealer', '#ffb36b', 1),
      line('CHARM CONC.', 'charmWall', 'dealer', '#f28f5b', 1),
      line('MAX PAIN', 'maxPain', 'positioning', '#a78bfa', 1),
      line('CALL VOL WALL', 'callVolumeWall', 'flow', '#5bb8ff', 1),
      line('PUT VOL WALL', 'putVolumeWall', 'flow', '#4a91ff', 1),
      line('EXPECTED +1σ', 'expectedHigh', 'volatility', '#4bd6b0', 1),
      line('EXPECTED -1σ', 'expectedLow', 'volatility', '#4bd6b0', 1),
      line('EXPECTED +2σ', 'expectedHigh2', 'volatility', '#80c9b4', 1),
      line('EXPECTED -2σ', 'expectedLow2', 'volatility', '#80c9b4', 1),
      zone('POSITIVE GEX', 'positiveGexZones', 'gamma', 'rgba(66,214,164,.10)'),
      zone('NEGATIVE GEX', 'negativeGexZones', 'gamma', 'rgba(255,104,125,.10)'),
      zone('OI CLUSTER', 'oiZones', 'positioning', 'rgba(177,140,255,.10)'),
      zone('VOLUME CLUSTER', 'volumeZones', 'flow', 'rgba(91,184,255,.09)')
    ];
  }
  const groupOk = (g, q) => !q ? false : g === 'gamma' || g === 'dealer' ? q.okModel : g === 'positioning' ? q.okOi : g === 'flow' ? q.okVolume : g === 'volatility' ? q.okVol : true;
  function addPriceLine(price, title, color, width, dashed) {
    if (!(price > 0) || typeof cs === 'undefined') return;
    try {
      state.lines.push(cs.createPriceLine({ price, color, lineWidth: width, lineStyle: dashed ? 2 : 0, axisLabelVisible: true, title: `${title} ${fmt(price)}` }));
    } catch (e) { console.warn('[Options Intelligence] line', title, e); }
  }
  // Returns '' when it is safe to draw, otherwise the reason (drawing nothing is better than drawing wrong levels).
  function blockReason(ratio) {
    if (!state.levels || !state.spot) return 'chưa có dữ liệu';
    if (!chartIsNas()) return 'symbol hiện tại không phải NAS100';
    if (typeof cs === 'undefined') return 'chưa có chart series';
    if (!(state.nasPrice > 0)) return 'chưa có giá NAS100 hợp lệ';
    if (!(ratio >= CFG.ratioMin && ratio <= CFG.ratioMax)) return `tỷ lệ NAS/QQQ ${ratio.toFixed(3)} ngoài vùng hợp lệ`;
    if (Date.now() - state.lastLoad > CFG.staleAfterMs) return 'dữ liệu options đã cũ (API không cập nhật)';
    return '';
  }
  function computeZones(L, ratio) {
    const out = [];
    if (!state.zonesOn) return out;
    for (const d of levelDefs()) {
      if (d.type !== 'zone' || !state.groupEnabled[d.group] || !groupOk(d.group, L.quality)) continue;
      if (!state.detail && (d.key === 'oiZones' || d.key === 'volumeZones')) continue;
      const reach = CFG.zoneReach * (L.expectedMove || state.spot * .01);
      (L[d.key] || []).forEach((z, i) => {
        if (Math.abs((z.low + z.high) / 2 - state.spot) > reach) return;
        const a = cs.priceToCoordinate(z.low * ratio), b = cs.priceToCoordinate(z.high * ratio);
        if (a === null || b === null || !Number.isFinite(a) || !Number.isFinite(b)) return;
        let h = Math.abs(a - b), mid = (a + b) / 2;
        if (state.zonePx > 0) { // fixed-height box centred on the strongest strike of the cluster
          const c = cs.priceToCoordinate(z.peakStrike * ratio);
          if (c !== null && Number.isFinite(c)) mid = c;
          h = state.zonePx;
        }
        const height = Math.max(state.zonePx > 0 ? 2 : CFG.minZonePx, h);
        out.push({ top: Math.round(mid - height / 2), height: Math.round(height), color: d.color, label: `${d.label} ${i + 1}` });
      });
    }
    return out;
  }
  function render() {
    const host = ensureZoneHost();
    if (typeof cs !== 'undefined' && state.series !== cs) { state.lines = []; state.lineSig = ''; state.series = cs; } // series replaced -> old lines are gone
    state.nasPrice = currentNasPrice();
    if (!(state.anchorRatio > 0) && state.nasPrice && state.spot) state.anchorRatio = state.nasPrice / state.spot;
    const live = state.anchorRatio > 0 ? state.anchorRatio : null, sess = nySession();
    if (live && sess.open && state.ratioMode !== 'locked' && Date.now() - state.lockSavedAt > 20000) { // remember the last in-session ratio
      state.lockedRatio = live; state.lockedTs = Date.now(); state.lockSavedAt = Date.now();
      try { localStorage.setItem('oi-ratio-lock', JSON.stringify({ ratio: live, ts: state.lockedTs })); } catch (_) {}
    }
    const rr = resolveRatio({ mode: state.ratioMode, live, open: sess.open, locked: state.lockedRatio, lockedTs: state.lockedTs });
    state.ratio = rr.ratio; state.ratioSource = rr.source;
    if (!state.enabled) { clearLines(); clearZones(); state.prevNas = null; if (host) host.style.display = 'none'; updateRegime(); updateStatus(); return; }
    const reason = blockReason(state.ratio);
    state.warn = reason ? reason : state.warn && /overlay cũ/.test(state.warn) ? state.warn : '';
    if (reason) { clearLines(); clearZones(); state.prevNas = null; if (host) host.style.display = 'none'; updateRegime(); updateStatus(); return; }
    const L = state.levels, ratio = state.ratio;
    if (host) host.style.display = 'block';
    const lineSig = [state.version, ratio.toFixed(4), Object.values(state.groupEnabled).map(Number).join(''), state.enabled, state.detail].join('|');
    if (lineSig !== state.lineSig) {
      clearLines(); state.lineSig = lineSig;
      const items = [];
      for (const d of levelDefs()) {
        if (d.type !== 'line' || !state.groupEnabled[d.group] || !groupOk(d.group, L.quality)) continue;
        const v = L[d.key]; if (!(v > 0)) continue;
        const st = L.strength && L.strength[d.key], score = st ? st.score : 50;
        if (!state.detail) {
          if (/2σ/.test(d.label)) continue;
          if (st && score < CFG.weakBelow && !['gammaFlip', 'maxPain'].includes(d.key)) continue;
        }
        items.push({ price: v * ratio, label: d.label, color: d.color, weight: d.weight, score, tier: st && st.tier, scored: !!st });
      }
      if (state.detail && state.groupEnabled.flow && groupOk('flow', L.quality))
        (L.anomaly || []).slice(0, 2).forEach((x, i) => items.push({ price: x.strike * ratio, label: `VOL/OI ANOMALY ${i + 1}`, color: '#7dd3fc', weight: 1, score: 0, scored: false }));
      // Coincident levels share ONE line + label instead of stacking labels on the same price.
      items.sort((a, b) => a.price - b.price);
      const merged = []; const tol = ratio * state.spot * CFG.mergePct;
      for (const it of items) {
        const g = merged[merged.length - 1];
        if (g && it.price - g.items[g.items.length - 1].price <= tol) g.items.push(it); else merged.push({ items: [it] });
      }
      for (const g of merged) {
        const best = g.items.slice().sort((a, b) => b.score - a.score)[0];
        const names = g.items.map(i => i.label.replace(' WALL', '')), shown = names.slice(0, 3).join(' + ') + (names.length > 3 ? ` +${names.length - 3}` : '');
        const strong = best.tier === 'STRONG' || g.items.length >= 3;
        addPriceLine(best.price, shown + (best.scored ? ` ·${best.score}` : ''), best.color, Math.min(4, best.weight + (strong ? 1 : 0)), best.scored ? best.tier === 'WEAK' : best.weight === 1);
      }
    }
    if (host) {
      const zones = computeZones(L, ratio), sig = JSON.stringify(zones) + '|' + host.style.right + '|' + state.zoneOpacity;
      if (sig !== state.zoneSig) {
        state.zoneSig = sig; host.replaceChildren();
        for (const z of zones) {
          const el = document.createElement('div'); el.className = 'oi-zone';
          el.style.top = z.top + 'px'; el.style.height = z.height + 'px'; el.style.background = z.color; el.style.opacity = String(state.zoneOpacity);
          const tag = document.createElement('span'); tag.className = 'oi-zone-tag'; tag.textContent = z.label;
          el.appendChild(tag); host.appendChild(el);
        }
      }
    }
    tick(L, ratio); updateRegime(); updateStatus();
  }
  function updateStatus() {
    const info = $('oi-overlay-status'); if (!info) return;
    if (state.error && !state.levels) { info.textContent = `OPTIONS ERROR · ${state.error}`; return; }
    const q = (state.levels && state.levels.quality) || {};
    const age = state.meta && state.meta.quoteTs ? Math.max(0, Math.round((Date.now() - state.meta.quoteTs) / 60000)) : null;
    const parts = [BUILD, state.expiry || '—', `${q.contracts || 0} contracts`, `OI ${Math.round((q.oiCoverage || 0) * 100)}%`, `IV ${Math.round((q.ivCoverage || 0) * 100)}%`];
    if (state.ratio) parts.push(`NAS/QQQ ${state.ratio.toFixed(4)}${/^locked/.test(state.ratioSource) ? ' 🔒' : ''}`);
    if (state.expiries.length > 1) parts.push(`${state.expiries.length} expiry`);
    if (q.gammaSource) parts.push(`γ ${q.gammaSource}`);
    if (age !== null) parts.push(`quote ${age}m`);
    if (state.lastSpot) parts.push(`giá ${Math.max(0, Math.round((Date.now() - state.lastSpot) / 1000))}s`);
    if (state.error) parts.push(`⚠ ${state.error}`);
    if (state.warn) parts.push(`⚠ ${state.warn}`);
    info.textContent = parts.join(' · ');
    info.title = info.textContent;
  }
  function mount() {
    const host = $('chartCard'); if (!host || $('oi-overlay-control')) return;
    const panel = document.createElement('div'); panel.id = 'oi-overlay-control'; panel.dataset.build = BUILD;
    panel.innerHTML = `
      <div class="oi-control-head">
        <button type="button" id="oi-overlay-toggle" aria-pressed="true">OPTIONS STRUCTURE <b>ON</b></button>
        <button type="button" id="oi-overlay-menu" aria-expanded="false" title="Level groups">LEVELS ▾</button>
      </div>
      <div id="oi-regime" class="oi-regime" hidden></div>
      <span id="oi-overlay-status">Đang kết nối options gateway…</span>
      <div id="oi-overlay-groups" hidden>${Object.entries(GROUPS).map(([k, g]) => `<label><input type="checkbox" data-oi-group="${k}" checked><i style="--oi-group:${g.color}"></i>${g.label}</label>`).join('')}<label class="oi-detail"><input type="checkbox" id="oi-detail"><i style="--oi-group:#8aa4ba"></i>Chi tiết (level yếu, ±2σ, anomaly, cluster OI/Vol)</label>
        <label class="oi-detail"><input type="checkbox" id="oi-zones-on" checked><i style="--oi-group:#42d6a4"></i>Hiện box (zone)</label>
        <label class="oi-range"><span>Expiry gộp</span><select id="oi-expiry-mode"><option value="nearest">Gần nhất (0DTE)</option><option value="week">Hết tuần này</option><option value="d7">7 ngày</option><option value="d14">14 ngày</option><option value="d30">30 ngày</option></select></label>
        <label class="oi-range"><span>Tần suất cập nhật</span><select id="oi-refresh-profile"><option value="fast">Nhanh (giá 10s · chain 30s)</option><option value="normal">Chuẩn (giá 20s · chain 60s)</option><option value="slow">Tiết kiệm (giá 60s · chain 120s)</option></select></label>
        <label class="oi-range"><span>Tỷ lệ NAS/QQQ</span><select id="oi-ratio-mode"><option value="auto">Auto (khoá khi QQQ đóng cửa)</option><option value="live">Live</option><option value="locked">Đã khoá</option></select></label>
        <button type="button" id="oi-lock-now" class="oi-wide">Khoá tỷ lệ tại giá hiện tại</button>
        <label class="oi-detail"><input type="checkbox" id="oi-alerts-on" checked><i style="--oi-group:#f5c451"></i>Cảnh báo khi giá cắt Gamma Flip / sát level mạnh</label>
        <label class="oi-detail"><input type="checkbox" id="oi-alert-sound"><i style="--oi-group:#f5c451"></i>Phát âm báo</label>
        <label class="oi-range"><span>Quy ước dấu gamma (mô hình)</span><select id="oi-sign-mode"><option value="std">Call dương / Put âm (chuẩn)</option><option value="inv">Call âm / Put dương (đảo)</option></select></label>
        <small class="oi-note oi-wide">Level là mô hình từ OI công khai, không phải vị thế dealer thực và không đảm bảo hỗ trợ/kháng cự.</small>
        <label class="oi-range"><span>Độ cao box <b id="oi-px-val"></b></span><input type="range" id="oi-zone-px" min="0" max="120" step="2"></label>
        <label class="oi-range"><span>Độ đậm box <b id="oi-op-val"></b></span><input type="range" id="oi-zone-op" min="20" max="100" step="5"></label>
      </div>`;
    host.appendChild(panel); state.panel = panel;
    const tb = document.createElement('div'); tb.id = 'oi-toasts'; host.appendChild(tb);
    $('oi-overlay-toggle').addEventListener('click', () => {
      state.enabled = !state.enabled;
      $('oi-overlay-toggle').setAttribute('aria-pressed', String(state.enabled));
      $('oi-overlay-toggle').innerHTML = `OPTIONS STRUCTURE <b>${state.enabled ? 'ON' : 'OFF'}</b>`;
      state.lineSig = ''; render();
    });
    $('oi-overlay-menu').addEventListener('click', () => {
      const el = $('oi-overlay-groups'), open = el.hidden;
      el.hidden = !open; $('oi-overlay-menu').setAttribute('aria-expanded', String(open));
    });
    const syncUi = () => {
      $('oi-detail').checked = state.detail; $('oi-zones-on').checked = state.zonesOn;
      $('oi-zone-px').value = state.zonePx; $('oi-zone-op').value = Math.round(state.zoneOpacity * 100);
      $('oi-px-val').textContent = state.zonePx > 0 ? state.zonePx + 'px' : 'Auto';
      $('oi-op-val').textContent = Math.round(state.zoneOpacity * 100) + '%';
      $('oi-zone-px').disabled = $('oi-zone-op').disabled = !state.zonesOn;
      $('oi-alerts-on').checked = state.alertsOn; $('oi-alert-sound').checked = state.alertSound; $('oi-sign-mode').value = state.signMode;
      $('oi-refresh-profile').value = state.refreshProfile;
      $('oi-expiry-mode').value = state.expiryMode; $('oi-ratio-mode').value = state.ratioMode;
    };
    loadSettings(); syncUi();
    const apply = () => { state.lineSig = ''; state.zoneSig = ''; syncUi(); saveSettings(); render(); };
    $('oi-detail').addEventListener('change', e => { state.detail = e.target.checked; apply(); });
    $('oi-expiry-mode').addEventListener('change', e => { state.expiryMode = e.target.value; apply(); refresh(false); });
    $('oi-refresh-profile').addEventListener('change', e => { state.refreshProfile = e.target.value; state.backoff = 1; apply(); schedule(); });
    $('oi-ratio-mode').addEventListener('change', e => { state.ratioMode = e.target.value; apply(); });
    $('oi-lock-now').addEventListener('click', () => {
      const live = state.anchorRatio > 0 ? state.anchorRatio : null;
      if (live) { state.lockedRatio = live; state.lockedTs = Date.now(); state.ratioMode = 'locked'; try { localStorage.setItem('oi-ratio-lock', JSON.stringify({ ratio: live, ts: state.lockedTs })); } catch (_) {} apply(); }
    });
    $('oi-alerts-on').addEventListener('change', e => { state.alertsOn = e.target.checked; apply(); });
    $('oi-alert-sound').addEventListener('change', e => { state.alertSound = e.target.checked; apply(); if (state.alertSound) beep(); });
    $('oi-sign-mode').addEventListener('change', e => { setSign(e.target.value); apply(); });
    $('oi-zones-on').addEventListener('change', e => { state.zonesOn = e.target.checked; apply(); });
    $('oi-zone-px').addEventListener('input', e => { state.zonePx = Number(e.target.value); apply(); });
    $('oi-zone-op').addEventListener('input', e => { state.zoneOpacity = Number(e.target.value) / 100; apply(); });
    panel.querySelectorAll('[data-oi-group]').forEach(input => input.addEventListener('change', () => {
      state.groupEnabled[input.dataset.oiGroup] = input.checked; state.lineSig = ''; render();
    }));
  }
  const rowsOf = j => Array.isArray(j) ? j : Array.isArray(j && j.contracts) ? j.contracts : Array.isArray(j && j.chain) ? j.chain : Array.isArray(j && j.rows) ? j.rows : Array.isArray(j && j.data) ? j.data : Array.isArray(j && j.data && j.data.contracts) ? j.data.contracts : [];
  async function refresh(forceExpiry) {
    if (state.busy) { state.pending = true; return; }
    state.busy = true;
    try {
      if (forceExpiry || state.nyDate !== nyDate() || state.closedFlag !== (nyMinutes() >= 960) || !state.expiry) await loadExpiry(true); else await loadExpiry(false);
      const list = selectExpiries(state.expiryList, state.expiryMode); state.expiries = list;
      const [spot, ...chains] = await Promise.all([
        api(`/api/spot?symbol=${encodeURIComponent(CFG.symbol)}`),
        ...list.map(e => api(`/api/options-cache/chain?symbol=${encodeURIComponent(CFG.symbol)}&expiry=${encodeURIComponent(e)}`).then(v => ({ e, v }), err => ({ e, err })))
      ]);
      const price = num(pick(spot, 'price', 'spot', 'last')) ?? num(pick(spot && spot.data, 'price', 'spot', 'last'));
      if (!(price > 0)) throw new Error('Spot QQQ không hợp lệ.');
      const rows = []; const failed = []; let meta = null, sample = null;
      for (const c of chains) {
        if (c.err) { if (c.e === state.expiry) throw c.err; failed.push(c.e); continue; }
        const ce = pick(c.v, 'expiry', 'expiration') || pick(c.v && c.v.meta, 'expiry');
        if (ce && ce !== c.e) throw new Error(`Chain expiry ${ce} không khớp expiry đã chọn ${c.e}.`);
        const raw = rowsOf(c.v), part = normalize(raw);
        if (c.e === state.expiry) { meta = part.meta; sample = raw[0] || null; if (!part.length) throw new Error(`Option chain không có contracts hợp lệ (nhận ${raw.length} dòng thô; kiểm tra tên field).`); }
        if (!part.length) { failed.push(c.e); continue; }
        const T = yearsToExpiry(c.e); part.forEach(x => { x.exp = c.e; x.T = T; }); rows.push(...part);
      }
      state.expWarn = failed.length ? `${failed.length}/${list.length} expiry lỗi: ${failed.join(', ')}` : '';
      let quoteTs = Math.max(0, ...rows.map(x => x.quoteUpdatedAt || 0)); if (quoteTs && quoteTs < 1e12) quoteTs *= 1000;
      const nasAtFetch = currentNasPrice(); if (nasAtFetch > 0) state.anchorRatio = nasAtFetch / price; // ratio is anchored per data refresh, NOT recomputed every tick
      state.spot = price; state.chain = rows; state.levels = calculate(rows, price, state.expiry);
      state.meta = { ...meta, quoteTs: quoteTs || null, sample, spotRaw: spot, expiries: list };
      state.quality = state.levels.quality; state.lastLoad = state.lastChain = state.lastSpot = Date.now(); state.backoff = 1; state.error = state.expWarn; state.version++;
      hideLegacy(); render();
    } catch (e) {
      state.error = e.message || String(e); state.backoff = Math.min(4, state.backoff * 2); updateStatus();
      console.warn('[Options Intelligence]', e);
    } finally { state.busy = false; if (state.pending) { state.pending = false; refresh(false); } }
  }
  // Fast path: re-read only QQQ spot, re-anchor the NAS/QQQ ratio and recompute flips/regime from the cached chain.
  async function refreshSpot() {
    if (state.busy || !state.levels || !state.chain.length) return;
    state.busy = true;
    try {
      const spot = await api(`/api/spot?symbol=${encodeURIComponent(CFG.symbol)}`);
      const price = num(pick(spot, 'price', 'spot', 'last')) ?? num(pick(spot && spot.data, 'price', 'spot', 'last'));
      if (!(price > 0)) throw new Error('Spot QQQ không hợp lệ.');
      const prev = state.spot, nas = currentNasPrice();
      state.lastSpot = Date.now(); state.backoff = 1; if (state.error === 'spot') state.error = '';
      if (nas > 0) state.anchorRatio = nas / price;
      state.spot = price;
      if (!(prev > 0) || Math.abs(price - prev) / prev >= CFG.spotRecalcPct) { state.levels = calculate(state.chain, price, state.expiry); state.quality = state.levels.quality; }
      state.version++; render();
    } catch (e) {
      state.backoff = Math.min(4, state.backoff * 2); console.warn('[Options Intelligence] spot', e);
    } finally { state.busy = false; if (state.pending) { state.pending = false; refresh(false); } }
  }
  // Self-scheduling loop: full chain refresh when due, otherwise a cheap spot refresh. Backs off (x2, max x4) on errors.
  function schedule() {
    clearTimeout(state.timer);
    const p = CFG.profiles[state.refreshProfile] || CFG.profiles.normal, k = state.backoff;
    state.timer = setTimeout(async () => {
      const due = Date.now() - state.lastChain >= p.chain * k || state.nyDate !== nyDate();
      try { if (due) await refresh(state.nyDate !== nyDate()); else await refreshSpot(); } finally { schedule(); }
    }, p.spot * k);
  }
  function boot() {
    console.info('[Options Intelligence] build', BUILD);
    mount(); hideLegacy(); refresh(true);
    schedule();
    setInterval(() => { if (state.enabled || state.lines.length) render(); }, 400); // cheap: only rebuilds on signature change
    window.addEventListener('resize', () => { state.zoneSig = ''; render(); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
  window.OptionsIntelligence = {
    build: BUILD, refresh: () => refresh(true), render,
    disable: () => { state.enabled = false; render(); },
    enable: () => { state.enabled = true; state.lineSig = ''; render(); },
    // Console helper: OptionsIntelligence.debug() -> raw schema sample, ratio, quality, levels converted to NAS100.
    debug: () => {
      const L = state.levels || {}, r = state.ratio, out = {};
      for (const d of levelDefs()) if (d.type === 'line' && L[d.key] > 0) out[d.label] = { qqq: L[d.key], nas100: r ? L[d.key] * r : null, strength: L.strength && L.strength[d.key] };
      return { build: BUILD, refreshProfile: state.refreshProfile, backoff: state.backoff, lastSpotAgeSec: state.lastSpot ? Math.round((Date.now() - state.lastSpot) / 1000) : null, expiry: state.expiry, expiries: state.expiries, expiryMode: state.expiryMode, ratioMode: state.ratioMode, ratioSource: state.ratioSource, lockedRatio: state.lockedRatio, expiryList: state.expiryList, nyDate: state.nyDate, qqqSpot: state.spot, nasPrice: state.nasPrice, ratio: r, quality: L.quality, meta: state.meta, levels: out, warn: state.warn, error: state.error, regime: regimeInfo(L, r, state.nasPrice), signMode: state.signMode, alertLog: state.alertLog.slice(-10) };
    },
    getState: () => ({ ...state, chain: undefined, lines: undefined, zoneHost: undefined, panel: undefined, series: undefined }),
    _test: { setSign, regimeInfo, alertItems, detectAlerts, state, validExpiries, selectExpiries, resolveRatio, nySession, nyMinutes, normalize, calculate, makeClusters, chooseExpiry, rootFor, exposureAt, bs, CFG, yearsToExpiry }
  };
})();
