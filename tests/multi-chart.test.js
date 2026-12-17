'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

// Exercise the actual aggregation function embedded in the multi-chart module.
const multi = read('js/multi-chart.js');
const start = multi.indexOf('function aggregateBars(');
const end = multi.indexOf('\n  function buildPanelSecondBars', start);
assert.ok(start >= 0 && end > start, 'aggregateBars function is present');
const aggregateSource = multi.slice(start, end).trim();
const aggregateBars = vm.runInNewContext(`(${aggregateSource})`, {
  bucket: (time, tf) => Math.floor(time / tf) * tf,
  disp: time => time
});
const aggregated = aggregateBars([
  [0, 10, 12, 9, 11, 1],
  [60, 11, 14, 10, 13, 2],
  [120, 13, 15, 12, 14, 3],
  [300, 14, 16, 13, 15, 4]
], 300);
assert.equal(aggregated.length, 2, 'M1 data is grouped into two M5 candles');
assert.deepEqual(
  { open: aggregated[0].open, high: aggregated[0].high, low: aggregated[0].low, close: aggregated[0].close, value: aggregated[0].value },
  { open: 10, high: 15, low: 9, close: 14, value: 6 },
  'all M1 rows inside the same M5 bucket contribute to OHLCV'
);
assert.deepEqual(
  { open: aggregated[1].open, high: aggregated[1].high, low: aggregated[1].low, close: aggregated[1].close, value: aggregated[1].value },
  { open: 14, high: 16, low: 13, close: 15, value: 4 }
);

const html = read('index.html');
for (const id of ['qtLayoutBtn', 'qtLayoutPopover', 'qtPrimaryCell', 'indTitle', 'indSearch', 'indNav', 'indGrid']) {
  assert.match(html, new RegExp(`id=["']${id}["']`), `${id} is mounted in HTML`);
}
for (const layout of ['1', '2v', '2h', '3a', '3b', '4']) {
  assert.match(html, new RegExp(`data-layout=["']${layout}["']`), `layout ${layout} is selectable`);
}
assert.match(html, /data-sync="drawings"\s+disabled/, 'Drawings sync is visibly disabled until implemented');

assert.match(multi, /ctHist\(2137/, 'secondary charts request cTrader M1 history');
assert.match(multi, /ctTicks\(1,loMs,hiMs,p\.symbolId\)/, 'sub-minute secondary charts request broker tick history for their own symbol');
assert.match(read('js/ctrader.js'), /async function ctTicks\(type,lo,hi,symbolId=CT\.sym\.id\)[\s\S]*?symbolId:\+symbolId/, 'cTrader tick-history helper accepts a non-primary symbol ID');
assert.match(multi, /function buildPanelSecondBars\(ticks\)/, 'tick history is normalized into one-second OHLCV bars');
assert.match(multi, /p\.cfg\.tf < 60 \? \(p\.secBars \|\| \[\]\)/, 'sub-minute charts aggregate their tick-derived bars rather than M1 bars');
assert.match(multi, /const second = u2s\(Math\.floor\(ts \/ 1000\)\)/, 'live bid updates feed the active secondary second candle');
assert.match(multi, /ctrader:symbols/, 'secondary symbol pickers refresh from broker SymbolsList');
assert.match(multi, /window\.qtMultiChartSpot/, 'secondary symbols receive routed live cTrader events');

const engine = read('js/indicators-engine.js');
assert.match(engine, /id="indSearch"|indSearch/, 'indicator catalogue search is wired');
assert.match(engine, /data-lib-fav/, 'indicator favourite action is wired');
assert.match(engine, /data-lib-settings/, 'indicator settings action is wired');
assert.match(engine, /data-lib-toggle/, 'indicator ON/OFF action is wired');
assert.match(engine, /category:"structure"/, 'DTT remains inside the Price structure indicator category');

console.log('PASS: multi-chart layout, broker-linked panel data, M1 aggregation and Indicator Library checks');


// Regression guard: Indicator Library must parse, use isolated storage per chart and route
// chart refreshes to that chart rather than whichever chart was clicked most recently.
const engineSource = read('js/indicators-engine.js');
assert.doesNotThrow(() => new vm.Script(engineSource), 'indicator engine parses as a complete script');
assert.match(engineSource, /`tp_ind_\$\{key\}`/, 'indicator preferences are stored under a chart-specific key');
assert.match(engineSource, /function withIndicatorPanel\(key,fn\)/, 'indicator state can be temporarily routed to a specific chart');
assert.match(engineSource, /qtRenderIndicatorsForChart=\(key="main",full=false\)/, 'primary chart refreshes its own indicators regardless of selected panel');
assert.match(engineSource, /APPLIES TO \$\{n\} ONLY/, 'indicator library identifies the chart that will receive changes');
const uiSource = read('js/connection-ui.js');
assert.match(uiSource, /addEventListener\("click",e=>\{[\s\S]*?\[data-go\][\s\S]*?\},true\)/, 'toolbar overlays use capture-phase click handling');
const csSource = read('js/candle-style.js');
assert.match(csSource, /tp_cs_\$\{window\.qtMultiChartGetActiveKey\(\)\}/, 'chart appearance preferences are stored per selected chart');
console.log('PASS: UI click routing, indicator engine parse and active-chart isolation regression checks');

assert.match(html, /Last-resort click fallback[\s\S]*?querySelectorAll\("\.qt-overlay"\)/, 'overlay buttons retain a fallback if an optional module fails to initialize');
const multiContext = read('js/multi-chart.js');
assert.match(multiContext, /function withChartContext\(key, fn\)/, 'indicator events can target their owning chart, not just the currently selected one');
assert.match(multiContext, /qtMultiChartWithChartContext = withChartContext/, 'chart context router is exposed to the indicator engine');
assert.match(multiContext, /detail:\{ key:p.key, refresh:true \}/, 'secondary history completion triggers a full indicator refresh for its own chart');
console.log('PASS: main/secondary chart indicator refresh routing and overlay fail-safe checks');

// Regression: each secondary chart must show a legible timeframe selector and refresh
// its options whenever the primary chart broadcasts a custom-timeframe change.
assert.match(multi, /class="qt-secondary-tf"[^>]*style="flex:0 0 100px;width:100px;min-width:100px;max-width:100px/, 'secondary timeframe selector has a fixed readable width');
assert.match(multi, /function refreshPanelTimeframes\(\)/, 'secondary timeframe options can be refreshed');
assert.match(multi, /allTfs\(\)\.map\(\(\[label, seconds\]\)/, 'secondary timeframe options use the shared custom timeframe list');
assert.match(multi, /addEventListener\("qt:timeframeschange", refreshPanelTimeframes\)/, 'custom timeframe updates are broadcast to every open chart');
assert.match(multi, /qt:chartpanelcreated/, 'new secondary chart panels announce themselves for tool attachment');
console.log('PASS: legible secondary timeframe control and shared custom timeframe options');

// Regression: chart drawing tools attach to every panel and use a chart-specific
// context/storage key rather than hard-coding the primary canvas.
const drawingCore = read('js/drawings-core.js');
const drawingUi = read('js/drawings-interact.js');
assert.match(drawingCore, /function withDrawingContext\(keyName,fn\)/, 'drawing context router exists');
assert.match(drawingCore, /`tp_dw_\$\{DW_CHART_KEY\}_\$\{C\.sym\}`/, 'secondary drawings are persisted separately per panel and symbol');
assert.match(drawingUi, /function attachDrawingSurface\(keyName,host\)/, 'drawing pointer handlers attach to a chart surface');
assert.match(drawingUi, /addEventListener\("qt:chartpanelcreated"/, 'drawing tools attach to future secondary panels');
assert.match(drawingUi, /\(window\.qtMultiChartGetChartKeys\?\.\(\)\|\|\[\]\)\.forEach\(keyName=>/, 'drawing tools attach to chart panels already restored before the interaction module loads');
assert.match(drawingUi, /window\.qtMultiChartGetChartKeys/, 'drawing render loop visits every open chart');
console.log('PASS: drawing tools attach and render independently on primary and secondary charts');

// Execute the actual panel-timeframe refresh logic with a fake secondary select.
const refreshStart = multi.indexOf('function refreshPanelTimeframes()');
const refreshEnd = multi.indexOf('\n  function populateAllSymbols()', refreshStart);
assert.ok(refreshStart >= 0 && refreshEnd > refreshStart, 'refreshPanelTimeframes function is present');
const refreshSource = multi.slice(refreshStart, refreshEnd);
const fakeSelect = { value:'900', title:'', html:'', attrs:{}, set innerHTML(v){this.html=v}, get innerHTML(){return this.html}, setAttribute(k,v){this.attrs[k]=v} };
const refreshResult = vm.runInNewContext(`(() => {
  const panels = new Map([[0,{index:0,cfg:{tf:900},head:{querySelector:()=>select}}]]);
  const allTfs = () => [['M1',60],['M15',900],['M7',420]];
  const tfName = s => ({420:'M7',900:'M15'}[s] || String(s));
  const esc = s => String(s);
  ${refreshSource}
  refreshPanelTimeframes();
  return { html:select.innerHTML, value:select.value, title:select.title, aria:select.attrs['aria-label'] };
})()`, { select:fakeSelect });
assert.match(refreshResult.html, /value="420">M7<\/option>/, 'a timeframe added on the primary chart appears in the secondary dropdown');
assert.equal(refreshResult.value, '900', 'refreshing timeframe choices preserves the secondary chart current timeframe');
assert.equal(refreshResult.title, 'Timeframe: M15 (900s)');
console.log('PASS: custom timeframe added on primary chart is selectable in secondary charts without changing their current interval');

// Exercise the actual tick-to-second candle builder used by sub-minute secondary charts.
const secondStart = multi.indexOf('function buildPanelSecondBars(ticks)');
const secondEnd = multi.indexOf('\n  function applyPanelData', secondStart);
assert.ok(secondStart >= 0 && secondEnd > secondStart, 'buildPanelSecondBars function is present');
const secondSource = multi.slice(secondStart, secondEnd);
const buildSeconds = vm.runInNewContext(`(${secondSource})`, { u2s: seconds => seconds });
const seconds = buildSeconds([[1000, 100000], [1200, 102000], [1999, 99000], [2100, 101000]]);
assert.equal(seconds.length, 2, 'ticks form one-second candles');
assert.deepEqual(Array.from(seconds[0]), [1, 1, 1.02, .99, .99, 3], 'same-second ticks produce correct OHLC and tick count');
assert.deepEqual(Array.from(seconds[1]), [2, 1.01, 1.01, 1.01, 1.01, 1], 'next-second tick starts a new candle');
console.log('PASS: second-based timeframe history is built from symbol-specific cTrader bid ticks');
