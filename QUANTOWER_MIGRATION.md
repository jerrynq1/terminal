# Quantower L1 migration — NQ only

## Data path
Rithmic → Quantower Indicator `Quantower L1 → Localhost` → Local Bridge TCP `127.0.0.1:8789` → WebSocket `ws://127.0.0.1:8788/ws` → Trading Terminal.

## Frontend data
- Fixed instrument: `NQ` (`NQ@CME` in the bridge payload). Symbol picker is read-only.
- Last trade prints build live M1 OHLCV; selected chart timeframes aggregate those M1 bars.
- Best Bid/Ask updates from quote messages.
- Footprint Buy/Sell delta uses only an explicit aggressor flag. Unknown side is counted separately, not guessed.
- Big Trades are derived from individual trade prints and the configured threshold.
- Multi-chart panes are NQ-only and share the same live tape.

## Removed / unsupported
- No cTrader Open API, OAuth, Client ID/Secret, Access Token, Account ID or broker symbol discovery.
- No historical trendbar/tick requests. The live WebSocket does not backfill history; a fresh browser session begins chart history from the first received trade.
- Local Bridge NDJSON recording is not automatically replayed by this frontend build.
- No L2/MBO depth or queue position; DOM depth cannot be populated from this L1 feed.
- No second symbol for SSMT/pair calculations.
- Market Statistics can ingest only NQ M1 bars collected in the current browser chart/session or existing local cache; it cannot download missing historical bars from Quantower L1.

## Connection diagnostics
Open Settings → Connect Quantower. The settings panel also reads `http://127.0.0.1:8788/health` to show TCP/WS client counts. If Bridge reports `wsClients: 0`, the browser has not connected to `/ws`; run the Terminal locally on the same PC as the Bridge and allow local-network access when the browser prompts.
