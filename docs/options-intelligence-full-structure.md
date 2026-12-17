# Options Intelligence — Full Structure

This module is an independent QQQ-options overlay for the Quant Terminal cTrader application. It maps QQQ-derived prices to the active NAS100 chart using the live proportional ratio `NAS100 / QQQ`.

## Automatic expiry selection

- Reads `/api/options-cache/expiries?symbol=QQQ`.
- Selects the nearest expiry on or after the `America/New_York` calendar date.
- Re-checks the New York date on the refresh cycle and reloads the chain when that date changes.
- Reads `/api/options-cache/chain?symbol=QQQ&expiry=YYYY-MM-DD` and `/api/spot?symbol=QQQ`.
- Rejects an explicitly mismatched `chain.expiry` when the endpoint supplies that field.

## Overlay groups

- **Gamma Structure:** Call/Put OI-derived gamma walls, model Gamma Flip, Gamma Concentration, Positive/Negative GEX zones.
- **OI & Positioning:** Call/Put OI walls, Max Pain, OI concentration zones.
- **Volume & Flow:** Call/Put volume walls, volume clusters, high Volume/OI anomaly strikes.
- **Dealer Greeks:** model Delta Flip, Vanna concentration and Charm concentration.
- **Expected Move:** ATM-IV-derived ±1σ and ±2σ levels.

Each group can be hidden independently. The main switch disables the full overlay. The legacy ETF Options Liquidity Map may still provide its heatmap and volume bubbles, but its duplicate QQQ→NAS100 key-level lines are suppressed while Full Options Structure is enabled. The legacy GLD→XAUUSD behavior remains separate.

## Recent implementation corrections

- Zone boundaries are derived from the complete chain strike ladder and neighboring strike spacing. A one-strike cluster receives a real interval; a zone is not rendered as an artificial 2px strip.
- Missing OI and missing volume remain `null`; reported zero remains zero.
- Volume/OI anomalies are not calculated where OI is missing.
- Max Pain is suppressed when positive OI exists but required contract multipliers are unavailable.
- Missing contract multipliers are no longer silently replaced with 100. Contracts without a valid multiplier are excluded from modeled exposures.
- NAS100 price conversion prefers a fresh cTrader bid for the active symbol, then falls back to the latest aggregated candle close.
- The status line reports OI, IV, API Gamma, API Delta, multiplier and valid model-contract coverage.

## Data and model caveats

- Gamma sign uses the simplified Call-positive / Put-negative convention. Public OI does not disclose customer/dealer long-short positioning.
- When API gamma is zero or unavailable, GEX uses a Black–Scholes estimate only for contracts with valid OI, IV and multiplier.
- Delta, Vanna and Charm references are model-derived; they are not observed dealer inventory or guaranteed support/resistance.
- Vanna and Charm concentration are not directional walls.
- Expected Move is `QQQ spot × ATM IV × sqrt(time to expiry)` and assumes annualized decimal IV and the selected expiration as the horizon.
- NAS100 conversion is a proportional mapping approximation, not exact ETF/CFD parity.
- The actual live cache response schema, IV unit, API Greek units, quote freshness and browser rendering still require verification against the running gateway. The gateway could not be reached from the development environment during this revision, so no live API or real-browser success is claimed.

## Validation performed in this revision

- `node --check js/options-intelligence.js` passed.
- `node --check js/cross-asset-map.js` passed.
- Options Intelligence regression tests cover zone boundaries, missing OI/volume, zero-vs-missing OI, missing multiplier, Max Pain suppression and live NAS100 price selection.
- Cross-Asset mapping tests passed.
- Application asset-loading integrity tests passed.
- Full repository test suite: 39 test files passed, 0 failed, before the final multiplier/coverage adjustments; the affected Options Intelligence, Cross-Asset and application integrity suites were rerun successfully after those adjustments.
- Live API response inspection and real cTrader browser rendering remain pending because `api.gexadecimal.dev` was not resolvable from this environment.
