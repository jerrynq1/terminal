# Quantower L1 migration (NQ only)

## Data path
Rithmic -> Quantower Indicator `Quantower L1 -> Localhost` -> Local Bridge TCP 127.0.0.1:8789 -> WebSocket `ws://127.0.0.1:8788/ws` -> Trading Terminal.

## What changed
- Removed the browser-side cTrader Open API client and cTrader credential form.
- Fixed the terminal symbol to `NQ`.
- Quotes update Best Bid/Ask. Trade prints build live OHLCV bars from exchange prints.
- Footprint volume is aggregated from individual trades only when the Quantower aggressor flag is Buy or Sell. Unknown aggressor prints are excluded from buy/sell delta and counted in the feed diagnostics.
- Big-trade/print data is sourced from individual Quantower trade prints.
- The app no longer requests Quantower L1 trendbars or tick history.

## Important limitations
- Quantower L1 bridge protocol currently streams live trades and top-of-book quotes; it does not provide historical backfill. A fresh browser session starts building candles when the first live NQ trade arrives. The Local Bridge records NDJSON, but this terminal build does not yet replay those files as chart history.
- L1 does not contain full DOM/MBO depth or queue position. The DOM/L2 panel is not supported by this feed.
- Cross-symbol Market Statistics and paired-symbol indicators cannot obtain other symbols from the NQ-only feed.
- Historical Footprint/Big Trade data before the collector starts is unavailable.
- Existing chart, drawing, indicators and orderflow UI are preserved where their inputs can be derived from NQ live trades.

## Run
1. Start the Quantower Local Bridge (TCP 8789 / WebSocket 8788).
2. In Quantower, add `Quantower L1 -> Localhost` to the NQ chart.
3. Open this terminal locally and go to Settings -> Connect Quantower.
4. Confirm the status is CONNECTED · NQ and wait for incoming trade prints.
