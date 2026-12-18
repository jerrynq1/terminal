/* QUANT TERMINAL · Multi-chart workspace
   Split layouts use independent Lightweight Charts instances. Secondary panels
   request their own M1 history from the already-authenticated Quantower L1 session. */
(() => {
  "use strict";
  const STORE = "qt_multichart_v1";
  const $m = id => document.getElementById(id);
  const safeParse = (s, fallback) => { try { return JSON.parse(s) ?? fallback; } catch { return fallback; } };
  const saved = safeParse(localStorage.getItem(STORE) || "{}", {});
  const state = {
    layout: ["1", "2v", "2h", "3a", "3b", "4"].includes(saved.layout) ? saved.layout : "1",
    active: typeof saved.active === "string" ? saved.active : "main",
    sync: { symbol: false, interval: false, crosshair: false, time: false, drawings: false, ...(saved.sync || {}) }
  };
  const configs = Array.from({ length: 3 }, (_, i) => ({
    symbol: String(saved.panels?.[i]?.symbol || ""),
    tf: Number(saved.panels?.[i]?.tf) || 900
  }));
  const panels = new Map();
  let syncingTime = false, syncingCrosshair = false;
  let contextDepth = 0;
  const countFor = key => ({ "1": 1, "2v": 2, "2h": 2, "3a": 3, "3b": 3, "4": 4 }[key] || 1);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const persist = () => {
    try { localStorage.setItem(STORE, JSON.stringify({ layout: state.layout, active: state.active, sync: state.sync, panels: configs })); } catch {}
  };
  const chartOptions = () => ({
    layout: { background: { color: "#050a13" }, textColor: "#9bb5ca", fontFamily: "Space Grotesk" },
    rightPriceScale: { borderColor: "rgba(57,221,255,.18)", scaleMargins: { top: .12, bottom: .14 } },
    timeScale: { timeVisible: true, secondsVisible: false, borderColor: "rgba(57,221,255,.16)" },
    grid: { vertLines: { color: "rgba(57,221,255,.035)" }, horzLines: { color: "rgba(57,221,255,.035)" } },
    crosshair: { mode: 0, vertLine: { color: "rgba(57,221,255,.55)", width: 1, style: 2 }, horzLine: { color: "rgba(57,221,255,.42)", width: 1, style: 2 } },
    autoSize: true
  });
  function currentSymbolName(id) { return (CT.symbols || []).find(s => +s.symbolId === +id)?.symbolName || ""; }
  function formatStatus(p, message) { const node = p?.head?.querySelector(".qt-secondary-status"); if (node) node.textContent = message; }
  function panelControlsHtml(i) {
    const tf = configs[i].tf || 900;
    const tfs = typeof allTfs === "function" ? allTfs().slice() : [["M1",60],["M5",300],["M15",900],["M30",1800],["H1",3600],["H4",14400],["D1",86400],["W1",604800]];
    if (!tfs.some(x => +x[1] === +tf)) tfs.push([tfName(tf), tf]);
    tfs.sort((a,b) => +a[1] - +b[1]);
    return `<div class="qt-secondary-head">
      <span class="qt-secondary-tag">CHART ${i + 2}</span>
      <select class="qt-secondary-symbol" data-qt-symbol="${i}" aria-label="Symbol chart ${i + 2}"><option value="">Quantower L1 offline</option></select>
      <select class="qt-secondary-tf" data-qt-tf="${i}" aria-label="Timeframe chart ${i + 2}" title="Timeframe" style="flex:0 0 100px;width:100px;min-width:100px;max-width:100px;box-sizing:border-box">
        ${tfs.map(([n,v]) => `<option value="${v}"${+tf===+v?" selected":""}>${esc(n)}</option>`).join("")}
      </select><span class="qt-secondary-status">Waiting for Quantower L1</span>
    </div><div class="qt-secondary-chart is-loading" data-message="Connect Quantower L1 in Settings to load this chart"></div><div class="qt-secondary-panes"></div>`;
  }
  function populateSymbolSelect(p, preferred) {
    const select = p.head.querySelector("[data-qt-symbol]");
    if (!select) return;
    const list = Array.isArray(CT.symbols) ? CT.symbols : [];
    if (!CT.ready || !list.length) {
      select.innerHTML = `<option value="">Quantower L1 offline</option>`;
      select.disabled = true;
      return;
    }
    const options = list.filter(s => s.enabled !== false).slice().sort((a,b) => String(a.symbolName).localeCompare(String(b.symbolName)));
    const reserved = new Set([...panels.values()].filter(q => q !== p).map(q => q.cfg.symbol).filter(Boolean));
    const alternate = options.find(s => +s.symbolId !== +(CT.sym?.id || 0) && !reserved.has(String(s.symbolName))) || options.find(s => +s.symbolId !== +(CT.sym?.id || 0));
    const candidate = preferred || p.cfg.symbol || alternate?.symbolName || CT.sym?.name || C.sym;
    const has = options.some(s => s.symbolName === candidate);
    select.innerHTML = options.map(s => `<option value="${esc(s.symbolName)}">${esc(s.symbolName)}</option>`).join("");
    const chosen = has ? candidate : (options.find(s => +s.symbolId !== +(CT.sym?.id || 0))?.symbolName || CT.sym?.name || options[0]?.symbolName || "");
    select.value = chosen;
    select.disabled = false;
    p.cfg.symbol = chosen;
  }
  function symbolRecord(name) { return (CT.symbols || []).find(s => String(s.symbolName) === String(name)); }
  async function subscribeSymbol(symbolId) {
    if (+symbolId === +(CT.sym?.id || 0) || CT.subs.has(+symbolId)) return;
    await ctSend(2127, { ctidTraderAccountId: CT.acc, symbolId: [+symbolId], subscribeToSpotTimestamp: true }).catch(e => { if (!/ALREADY/i.test(e.message)) throw e; });
    await ctSend(2135, { ctidTraderAccountId: CT.acc, symbolId: +symbolId, period: 1 }).catch(() => {});
    CT.subs.add(+symbolId);
  }
  async function getBarsForSymbol(symbolId, lo, hi, depth = 0) {
    if (depth > 9) return [];
    const r = await ctHist(2137, {
      ctidTraderAccountId: CT.acc, symbolId: +symbolId, period: 1,
      fromTimestamp: lo * 1000, toTimestamp: hi * 1000
    }, "bar");
    const bars = (r.trendbar || []).map(tbToBar).filter(x => x.u >= lo && x.u < hi).sort((a,b) => a.u - b.u).map(x => x.b);
    if (r.hasMore && hi - lo > 120) {
      const mid = Math.floor(((lo + hi) / 2) / 60) * 60;
      const [left, right] = await Promise.all([
        getBarsForSymbol(symbolId, lo, mid, depth + 1),
        getBarsForSymbol(symbolId, mid, hi, depth + 1)
      ]);
      return left.concat(right);
    }
    return bars;
  }
  function aggregateBars(raw, tf) {
    // Build one output candle per target bucket. Do not compare every M1 row
    // against lastTime: rows in the same target bucket must keep updating it.
    const out = []; let cur = null, lastTime = -1;
    for (const x of raw) {
      const k = bucket(+x[0], tf), time = disp(k);
      if (time == null) continue;
      if (!cur || cur.st !== k) {
        if (time <= lastTime) continue;
        cur = { st:k, time, open:+x[1], high:+x[2], low:+x[3], close:+x[4], value:+x[5] || 0, v:+x[5] || 0 };
        out.push(cur); lastTime = time;
      } else {
        cur.high = Math.max(cur.high, +x[2]);
        cur.low = Math.min(cur.low, +x[3]);
        cur.close = +x[4];
        cur.value += +x[5] || 0; cur.v = cur.value;
      }
    }
    return out;
  }
  function buildPanelSecondBars(ticks) {
    const out=[]; let cur=null;
    for (const row of ticks || []) {
      const ts=+row[0], price=+row[1]/1e5;
      if (!Number.isFinite(ts) || !Number.isFinite(price) || price<=0) continue;
      const sec=u2s(Math.floor(ts/1000));
      if (!cur || cur[0]!==sec) { cur=[sec,price,price,price,price,1]; out.push(cur); }
      else { cur[2]=Math.max(cur[2],price); cur[3]=Math.min(cur[3],price); cur[4]=price; cur[5]++; }
    }
    return out;
  }
  function applyPanelData(p, fit = true) {
    const source = p.cfg.tf < 60 ? (p.secBars || []) : (p.m1 || []);
    p.agg = aggregateBars(source, p.cfg.tf);
    p.series.setData(p.agg.map(b => ({ time:b.time, open:b.open, high:b.high, low:b.low, close:b.close })));
    p.volume.setData(p.agg.map(b => ({ time:b.time, value:b.value, color:(b.close >= b.open ? "#35e7ff" : "#a879ff") + "66" })));
    if (fit && p.agg.length) p.chart.timeScale().fitContent();
  }
  async function loadPanel(p, reason = "") {
    if (!p || !p.chart) return;
    if (!CT.ready || !CT.acc) { p.chartEl.classList.add("is-loading"); p.chartEl.dataset.message = "Connect Quantower L1 in Settings to load this chart"; formatStatus(p, "Not connected"); return; }
    const name = p.cfg.symbol || currentSymbolName(p.symbolId) || CT.sym?.name || C.sym;
    const record = symbolRecord(name);
    if (!record) { p.chartEl.classList.add("is-loading"); p.chartEl.dataset.message = `Symbol ${name} is not available on this broker`; formatStatus(p, "Symbol unavailable"); return; }
    const token = (p.loadToken || 0) + 1; p.loadToken = token; p.loaded=false;
    p.symbolId = +record.symbolId; p.cfg.symbol = name;
    p.chartEl.classList.add("is-loading"); p.chartEl.dataset.message = `Loading ${name} · ${tfName(p.cfg.tf)}…`; formatStatus(p, "Loading history…");
    try {
      await subscribeSymbol(p.symbolId);
      let bars=[], tickCount=0;
      if (p.cfg.tf < 60) {
        // Sub-minute panels need tick history, not M1 bars. Load a recent
        // rolling window and aggregate bid ticks into 1-second base candles.
        const hiMs=Date.now(), loMs=hiMs-30*60*1000;
        const ticks=await ctTicks(1,loMs,hiMs,p.symbolId);
        if (p.loadToken !== token) return;
        p.secBars=buildPanelSecondBars(ticks); tickCount=ticks.length; p.m1=[];
      } else {
        const now = Math.floor(Date.now() / 1000) + 120, lo = now - 3 * 86400;
        bars = await getBarsForSymbol(p.symbolId, lo, now);
        if (p.loadToken !== token) return;
        p.m1=bars; p.secBars=[];
      }
      try {
        const meta = await ctSend(2116, { ctidTraderAccountId: CT.acc, symbolId: [p.symbolId] }, 12000);
        p.digits = +(meta.symbol?.[0]?.digits || record.digits || 5);
      } catch { p.digits = +(record.digits || 5); }
      p.series.applyOptions({ priceFormat: { type:"price", precision:p.digits, minMove:Math.pow(10,-p.digits) } });
      applyPanelData(p, true);
      if (state.active === p.key) window.dispatchEvent(new CustomEvent("qt:chartdatachange", { detail:{ key:p.key, refresh:true } }));
      p.chartEl.classList.toggle("is-loading", !p.agg.length);
      if (!p.agg.length) p.chartEl.dataset.message = p.cfg.tf<60 ? `No tick history returned for ${name}` : `No M1 history returned for ${name}`;
      p.loaded=true;
      formatStatus(p, p.cfg.tf<60 ? `${name} · ${tfName(p.cfg.tf)} · ${tickCount.toLocaleString()} ticks / 30m` : `${name} · ${tfName(p.cfg.tf)} · ${bars.length.toLocaleString()} M1`);
      persist();
    } catch (e) {
      if (p.loadToken !== token) return;
      p.chartEl.classList.add("is-loading"); p.chartEl.dataset.message = `Could not load ${name}: ${e.message || e}`;
      formatStatus(p, "Load failed");
    }
  }
  function createPanel(i) {
    const cell = document.createElement("section"); cell.className = "qt-chart-cell qt-secondary-cell"; cell.dataset.panel = String(i);
    cell.innerHTML = panelControlsHtml(i);
    $m("cw").append(cell);
    const head = cell.querySelector(".qt-secondary-head"), chartEl = cell.querySelector(".qt-secondary-chart"), panesEl = cell.querySelector(".qt-secondary-panes");
    const ch = LightweightCharts.createChart(chartEl, chartOptions());
    const digits = 5;
    const series = ch.addCandlestickSeries({ borderVisible:false, priceFormat:{ type:"price", precision:digits, minMove:Math.pow(10,-digits) } });
    const volume = ch.addHistogramSeries({ priceFormat:{ type:"volume" }, priceScaleId:"vol", lastValueVisible:false, priceLineVisible:false });
    ch.priceScale("vol").applyOptions({ scaleMargins:{ top:.86, bottom:0 } });
    const p = { index:i, key:`panel-${i}`, cell, head, chartEl, panesEl, chart:ch, series, volume, m1:[], secBars:[], agg:[], loaded:false, cfg:configs[i], symbolId:0, digits, bid:0, ask:0, PN:{}, chartSettings:null, bidAskLines:{bid:null,ask:null} };
    panels.set(i, p);
    window.dispatchEvent(new CustomEvent("qt:chartpanelcreated", { detail:{ key:p.key, element:chartEl, cell } }));
    populateSymbolSelect(p, p.cfg.symbol);
    refreshPanelTimeframes();
    const sym = head.querySelector("[data-qt-symbol]"), tf = head.querySelector("[data-qt-tf]");
    cell.addEventListener("pointerdown", () => setActiveChart(p.key));
    cell.addEventListener("click", () => setActiveChart(p.key));
    panesEl.addEventListener("pointerdown", () => setActiveChart(p.key));
    sym.addEventListener("change", () => { setActiveChart(p.key); p.cfg.symbol = sym.value; loadPanel(p, "symbol"); persist(); });
    tf.addEventListener("change", () => { setActiveChart(p.key); p.cfg.tf = +tf.value || 900; tf.title = `Timeframe: ${tfName(p.cfg.tf)} (${p.cfg.tf}s)`; tf.setAttribute("aria-label", `Timeframe chart ${i + 2}: ${tfName(p.cfg.tf)}`); loadPanel(p, "interval"); persist(); });
    ch.subscribeCrosshairMove(param => syncCrosshairFrom(p, param));
    ch.timeScale().subscribeVisibleTimeRangeChange(range => syncTimeFrom(p, range));
    return p;
  }
  function nearestClose(p, time) {
    if (!p.agg?.length) return null;
    let lo = 0, hi = p.agg.length - 1;
    while (lo <= hi) { const mid = (lo + hi) >> 1, t = p.agg[mid].time; if (t === time) return p.agg[mid].close; if (t < time) lo = mid + 1; else hi = mid - 1; }
    const b = p.agg[Math.max(0, Math.min(p.agg.length - 1, hi < 0 ? lo : hi))]; return b?.close ?? null;
  }
  function allCharts() { return [{ chart, series:cs, agg, main:true }, ...[...panels.values()].map(p => ({ chart:p.chart, series:p.series, agg:p.agg, panel:p }))]; }
  function syncCrosshairFrom(source, param) {
    if (!state.sync.crosshair || syncingCrosshair) return;
    syncingCrosshair = true;
    try {
      for (const target of allCharts()) {
        if (source?.chart === target.chart) continue;
        if (!param?.time) { target.chart.clearCrosshairPosition(); continue; }
        const close = target.main ? nearestClose({ agg }, param.time) : nearestClose(target.panel, param.time);
        if (close != null) target.chart.setCrosshairPosition(close, param.time, target.series);
        else target.chart.clearCrosshairPosition();
      }
    } catch {} finally { syncingCrosshair = false; }
  }
  function syncTimeFrom(source, range) {
    if (!state.sync.time || syncingTime || !range) return;
    syncingTime = true;
    try { allCharts().forEach(target => { if (target.chart !== source?.chart) target.chart.timeScale().setVisibleRange(range); }); }
    catch {} finally { syncingTime = false; }
  }
  function refreshPopover() {
    const pop = $m("qtLayoutPopover"), btn = $m("qtLayoutBtn");
    if (!pop || !btn) return;
    pop.querySelectorAll("[data-layout]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.layout === state.layout)));
    pop.querySelectorAll("[data-sync]").forEach(b => { b.checked = !!state.sync[b.dataset.sync]; });
    const note = $m("qtLayoutNote"); if (note) note.textContent = countFor(state.layout) === 1 ? "Chọn layout 2–4 chart để sử dụng Sync." : "Symbol / Interval / Crosshair / Time áp dụng trên các chart đang mở.";
    btn.setAttribute("aria-expanded", String(!pop.hidden));
  }
  function positionPopover() {
    const pop = $m("qtLayoutPopover"), btn = $m("qtLayoutBtn"); if (!pop || !btn) return;
    const r = btn.getBoundingClientRect(); pop.hidden = false;
    const width = 202, left = Math.max(8, Math.min(r.right - width, innerWidth - width - 8));
    pop.style.left = `${left}px`; pop.style.top = `${Math.min(innerHeight - pop.offsetHeight - 8, r.bottom + 7)}px`;
    refreshPopover();
  }
  function updateLayout() {
    const cw = $m("cw"), wanted = countFor(state.layout);
    cw.classList.remove("qt-layout-grid", "qt-layout-2v", "qt-layout-2h", "qt-layout-3a", "qt-layout-3b", "qt-layout-4");
    if (wanted > 1) cw.classList.add("qt-layout-grid", `qt-layout-${state.layout}`);
    [...panels.keys()].forEach(i => { if (i >= wanted - 1) { const p = panels.get(i); p.chart.remove(); p.cell.remove(); panels.delete(i); } });
    for (let i = 0; i < wanted - 1; i++) if (!panels.has(i)) createPanel(i);
    if (wanted > 1) {
      panels.forEach(p => { if (!p.loaded) loadPanel(p, "layout"); });
    }
    if (state.active !== "main" && !panels.has(Number(state.active.split("-")[1]))) setActiveChart("main");
    else refreshActiveChartUI();
    setTimeout(() => { try { window.dispatchEvent(new Event("resize")); chart.applyOptions({ width:$m("chart").clientWidth, height:$m("chart").clientHeight }); panels.forEach(p => p.chart.applyOptions({ width:p.chartEl.clientWidth, height:p.chartEl.clientHeight })); } catch {} }, 80);
    persist(); refreshPopover();
    window.dispatchEvent(new CustomEvent("qt:activechartchange", { detail:{ previous:state.active, key:state.active, context:getActiveContext() } }));
  }
  function selectLayout(key) {
    if (!countFor(key)) return;
    state.layout = key; updateLayout(); hidePopover();
  }
  function hidePopover() { const p=$m("qtLayoutPopover"); if(p)p.hidden=true; const b=$m("qtLayoutBtn"); if(b)b.setAttribute("aria-expanded","false"); }
  function syncPrimarySymbol(name) {
    if (!state.sync.symbol || countFor(state.layout) < 2) return;
    panels.forEach(p => { p.cfg.symbol = name; const s=p.head.querySelector("[data-qt-symbol]"); if(s && [...s.options].some(o=>o.value===name))s.value=name; loadPanel(p,"sync-symbol"); });
    persist();
  }
  function syncPrimaryInterval(tf) {
    if (!state.sync.interval || countFor(state.layout) < 2) return;
    panels.forEach(p => { p.cfg.tf=+tf; const s=p.head.querySelector("[data-qt-tf]"); if(s)s.value=String(tf); loadPanel(p,"sync-interval"); });
    persist();
  }
  function updatePanelLive(p, bar) {
    if (!bar || !p.chart || !Number.isFinite(+bar[4])) return;
    const t = +bar[0], k = bucket(t, p.cfg.tf), time = disp(k);
    if (time == null || !Number.isFinite(+time)) return;
    let last = p.agg[p.agg.length - 1];
    if (!last || last.st !== k) {
      last = { st:k, time, open:+bar[1], high:+bar[2], low:+bar[3], close:+bar[4], value:+bar[5]||0, v:+bar[5]||0 };
      if (p.agg.length && time <= p.agg[p.agg.length-1].time) return;
      p.agg.push(last);
    } else {
      last.high = Math.max(last.high, +bar[2]); last.low = Math.min(last.low, +bar[3]); last.close = +bar[4]; last.value = Math.max(last.value, +bar[5]||0); last.v = last.value;
    }
    try {
      p.series.update({ time:last.time, open:last.open, high:last.high, low:last.low, close:last.close });
      p.volume.update({ time:last.time, value:last.value, color:(last.close>=last.open?"#35e7ff":"#a879ff")+"66" });
      p.chartEl.classList.remove("is-loading");
    } catch { applyPanelData(p, false); }
  }
  function routeSpot(msg) {
    if (!msg || !msg.symbolId || !CT.sym) return false;
    const isPrimarySymbol = +msg.symbolId === +CT.sym.id;
    let used = false;
    for (const p of panels.values()) {
      if (+p.symbolId !== +msg.symbolId) continue;
      used = true;
      const ts = +msg.timestamp || Date.now();
      const minute = u2s(Math.floor(ts / 60000) * 60);
      let changed = false;
      if (p.cfg.tf >= 60 && Array.isArray(msg.trendbar)) {
        const tb = msg.trendbar.find(x => x.period == null || x.period === 1 || x.period === "M1");
        if (tb) {
          const q = tbToBar(tb).b, last = p.m1[p.m1.length-1];
          if (last && last[0] === q[0]) p.m1[p.m1.length-1] = q;
          else if (!last || +q[0] > +last[0]) p.m1.push(q);
          changed = true;
        }
      }
      if (msg.bid != null) {
        p.bid = +msg.bid / 1e5; if (msg.ask != null) p.ask = +msg.ask / 1e5;
        const price = +msg.bid / 1e5;
        if (Number.isFinite(price) && price > 0) {
          if (p.cfg.tf < 60) {
            const second = u2s(Math.floor(ts / 1000));
            const last = p.secBars[p.secBars.length-1];
            if (last && last[0] === second) { last[2]=Math.max(last[2],price);last[3]=Math.min(last[3],price);last[4]=price;last[5]=(last[5]||0)+1; }
            else if (!last || second > last[0]) p.secBars.push([second,price,price,price,price,1]);
            if (p.secBars.length > 14400) p.secBars.splice(0, p.secBars.length - 14400);
            changed = true;
          } else {
            const last = p.m1[p.m1.length-1];
            if (last && last[0] === minute) { last[2]=Math.max(last[2],price);last[3]=Math.min(last[3],price);last[4]=price;last[5]=(last[5]||0)+1; }
            else if (!last || +minute > +last[0]) p.m1.push([minute,price,price,price,price,1]);
            changed = true;
          }
        }
      }
      if (changed) {
        const source=p.cfg.tf<60?p.secBars:p.m1;
        if(source.length) updatePanelLive(p,source[source.length-1]);
        if (state.active === p.key) window.qtMultiChartIndicatorDataChanged?.();
      }
    }
    return used && !isPrimarySymbol;
  }
  function refreshPanelTimeframes() {
    const base = typeof allTfs === "function"
      ? allTfs().map(([label, seconds]) => [String(label), +seconds])
      : [["M1",60],["M5",300],["M15",900],["M30",1800],["H1",3600],["H4",14400],["D1",86400],["W1",604800]];
    panels.forEach(p => {
      const select = p.head.querySelector("[data-qt-tf]");
      if (!select) return;
      const current = +p.cfg.tf || 900;
      const choices = base.slice();
      if (!choices.some(([, seconds]) => +seconds === current)) choices.push([tfName(current), current]);
      choices.sort((a,b) => a[1]-b[1]);
      const before = select.value;
      select.innerHTML = choices.map(([label, seconds]) => `<option value="${seconds}">${esc(label)}</option>`).join("");
      select.value = String(choices.some(([, seconds]) => +seconds === +before) ? +before : current);
      select.title = `Timeframe: ${tfName(+select.value)} (${+select.value}s)`;
      select.setAttribute("aria-label", `Timeframe chart ${p.index + 2}: ${tfName(+select.value)}`);
    });
  }

  function populateAllSymbols() {
    if (!CT.ready) return;
    panels.forEach(p => {
      const old = p.cfg.symbol;
      populateSymbolSelect(p, old || undefined);
      const select = p.head.querySelector("[data-qt-symbol]");
      if (select && select.value !== old && old) p.cfg.symbol = select.value;
      const record = symbolRecord(p.cfg.symbol);
      const needsSubscription = !!record && !CT.subs.has(+record.symbolId);
      if (p.chart && (!p.loaded || old !== p.cfg.symbol || needsSubscription)) loadPanel(p, "symbols-list");
    });
  }

  // Active chart is the target for Indicator Library and Chart Settings.
  const mainCell = $m("qtPrimaryCell");
  function refreshActiveChartUI() {
    const all = [mainCell, ...[...panels.values()].map(p => p.cell)].filter(Boolean);
    all.forEach(el => {
      const key = el === mainCell ? "main" : `panel-${el.dataset.panel}`;
      el.classList.toggle("is-active", key === state.active);
      el.dataset.active = String(key === state.active);
    });
  }
  function setActiveChart(key) {
    if (key !== "main" && !panels.has(Number(String(key).split("-")[1]))) key = "main";
    if (state.active === key) { refreshActiveChartUI(); return; }
    const previous = state.active; state.active = key; persist(); refreshActiveChartUI();
    window.dispatchEvent(new CustomEvent("qt:activechartchange", { detail: { previous, key, context: getActiveContext() } }));
  }
  function getChartContext(key="main") {
    if (key === "main") return { key:"main", main:true, chart, series:cs, volume:vs, agg, m1, tf:C.tf, symbol:C.sym, panesEl:$m("panes"), PN, chartSettings:null, bid:CT.bid>0?CT.bid/1e5:0, ask:CT.ask>0?CT.ask/1e5:0 };
    const p = panels.get(Number(String(key).split("-")[1]));
    return p ? { ...p, main:false } : null;
  }
  function getActiveContext() { return getChartContext(state.active) || getChartContext("main"); }
  function withChartContext(key, fn) {
    key = String(key || "main");
    if (contextDepth) return fn(getChartContext(key) || getActiveContext());
    const p = key === "main" ? null : panels.get(Number(key.split("-")[1]));
    if (!p) return fn(getChartContext("main"));
    const old = { chart, cs, vs, agg, m1, tf:C.tf, sym:C.sym, PN, PNROOT, CSx:typeof CSx!=="undefined"?CSx:null, BA:typeof BA!=="undefined"?BA:null, BL:typeof BL!=="undefined"?BL:null };
    contextDepth++;
    try {
      chart = p.chart; cs = p.series; vs = p.volume; agg = p.agg; m1 = p.m1;
      C.tf = p.cfg.tf; C.sym = p.cfg.symbol;
      if (p.cfg.tf < 60) m1 = p.secBars || [];
      PN = p.PN || (p.PN = {}); PNROOT = p.panesEl;
      if (typeof CSx !== "undefined") CSx = p.chartSettings || (p.chartSettings = JSON.parse(localStorage.getItem(`tp_cs_${p.key}`) || "{}"));
      if (typeof BA !== "undefined") BA = { sym:p.cfg.symbol, bid:p.bid||0, ask:p.ask||0 };
      if (typeof BL !== "undefined") BL = p.bidAskLines || (p.bidAskLines = {bid:null,ask:null});
      const result = fn({ ...p, main:false });
      p.agg = agg; if (p.cfg.tf < 60) p.secBars = m1; else p.m1 = m1; p.cfg.tf = C.tf; p.cfg.symbol = C.sym;
      p.PN = PN; if (typeof CSx !== "undefined") { p.chartSettings = CSx; try{localStorage.setItem(`tp_cs_${p.key}`,JSON.stringify(CSx))}catch{} }
      if (typeof BA !== "undefined") { p.bid = BA.bid; p.ask = BA.ask; }
      if (typeof BL !== "undefined") p.bidAskLines = BL;
      return result;
    } finally {
      chart=old.chart; cs=old.cs; vs=old.vs; agg=old.agg; m1=old.m1; C.tf=old.tf; C.sym=old.sym; PN=old.PN; PNROOT=old.PNROOT;
      if (typeof CSx !== "undefined" && old.CSx) CSx=old.CSx;
      if (typeof BA !== "undefined" && old.BA) BA=old.BA;
      if (typeof BL !== "undefined" && old.BL) BL=old.BL;
      contextDepth--;
    }
  }
  function withActiveChartContext(fn) { return withChartContext(state.active, fn); }
  mainCell?.addEventListener("pointerdown", () => setActiveChart("main"));
  mainCell?.addEventListener("click", () => setActiveChart("main"));
  window.qtMultiChartGetActiveKey = () => state.active;
  window.qtMultiChartGetActiveContext = getActiveContext;
  window.qtMultiChartGetChartElement = key => key === "main" ? $m("chart") : panels.get(Number(String(key).split("-")[1]))?.chartEl || null;
  window.qtMultiChartGetChartKeys = () => ["main", ...[...panels.values()].map(p => p.key)];
  window.qtMultiChartRefreshTimeframes = refreshPanelTimeframes;
  window.qtMultiChartBuildSecondBars = buildPanelSecondBars;
  window.qtMultiChartGetChartContext = getChartContext;
  window.qtMultiChartHasChart = key => key === "main" || panels.has(Number(String(key).split("-")[1]));
  window.qtMultiChartWithChartContext = withChartContext;
  window.qtMultiChartWithActiveContext = withActiveChartContext;
  window.qtMultiChartSetActive = setActiveChart;
  window.qtMultiChartIndicatorDataChanged = () => window.dispatchEvent(new CustomEvent("qt:chartdatachange", {detail:{key:state.active}}));
  refreshActiveChartUI();

  // Toolbar popup interactions.
  $m("qtLayoutBtn")?.addEventListener("click", e => {
    e.stopPropagation(); const pop = $m("qtLayoutPopover"); if (!pop) return;
    if (!pop.hidden) hidePopover(); else positionPopover();
  });
  $m("qtLayoutPopover")?.addEventListener("click", e => {
    const b=e.target.closest("[data-layout]"); if(b){selectLayout(b.dataset.layout);return;}
  });
  $m("qtLayoutPopover")?.addEventListener("change", e => {
    const t=e.target.closest("[data-sync]"); if(!t)return;
    state.sync[t.dataset.sync]=t.checked; persist(); refreshPopover();
    if(t.dataset.sync==="symbol"&&t.checked)syncPrimarySymbol(C.sym);
    if(t.dataset.sync==="interval"&&t.checked)syncPrimaryInterval(C.tf);
  });
  document.addEventListener("pointerdown", e => { const p=$m("qtLayoutPopover"),b=$m("qtLayoutBtn"); if(p&&!p.hidden&&!p.contains(e.target)&&!b?.contains(e.target))hidePopover(); }, true);
  document.addEventListener("keydown", e => { if(e.key==="Escape")hidePopover(); });
  window.addEventListener("resize", () => { const p=$m("qtLayoutPopover"); if(p&&!p.hidden)positionPopover(); });
  window.addEventListener("Quantower L1:symbols", populateAllSymbols);
  window.addEventListener("qt:timeframeschange", refreshPanelTimeframes);
  // Main chart events call these hooks when symbol or timeframe changes.
  window.qtMultiChartPrimarySymbolChange = syncPrimarySymbol;
  window.qtMultiChartPrimaryIntervalChange = syncPrimaryInterval;
  window.qtMultiChartSpot = routeSpot;
  window.qtMultiChartRefresh = () => { panels.forEach(p => loadPanel(p, "refresh")); };
  window.qtMultiChartActiveCount = () => countFor(state.layout);

  // The main chart also participates in crosshair/time sync.
  chart.subscribeCrosshairMove(param => syncCrosshairFrom({ chart }, param));
  chart.timeScale().subscribeVisibleTimeRangeChange(range => syncTimeFrom({ chart }, range));

  // Initialize the saved layout (default = one chart). Wait one frame so the
  // existing chart engine has finished mounting its container.
  requestAnimationFrame(() => updateLayout());
})();
