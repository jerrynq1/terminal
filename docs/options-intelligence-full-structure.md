# Options Intelligence — Full Structure

This module is an independent chart overlay for the Quant Terminal cTrader project.
It reads QQQ data from `https://api.gexadecimal.dev` and maps QQQ option strikes onto
the active NAS100 chart using the live ratio `NAS100 / QQQ`.

## Automatic expiry selection

- Reads `/api/options-cache/expiries?symbol=QQQ`.
- Uses the nearest expiry on or after the current `America/New_York` calendar date.
- Re-checks expiry on every refresh cycle and immediately when the New York date changes.
- Reads `/api/options-cache/chain?symbol=QQQ&expiry=YYYY-MM-DD` and `/api/spot?symbol=QQQ`.

## Overlay groups

- **Gamma Structure:** Call/Put GEX walls, model gamma flip, gamma concentration, positive/negative GEX zones.
- **OI & Positioning:** Call/Put OI walls, Max Pain, OI concentration zones.
- **Volume & Flow:** Call/Put volume walls, volume clusters, high Volume/OI anomaly strikes.
- **Dealer Greeks:** model delta flip, vanna concentration, charm concentration.
- **Expected Move:** ATM-IV-derived ±1σ and ±2σ levels.

Every group can be independently hidden from the `LEVELS` menu. The main switch disables all overlays.
Zones are translucent chart overlays; price levels are Lightweight Charts price lines.

## Data and model caveats

- `null` OI remains missing; it is not coerced to zero. A reported OI value of `0` remains a valid zero.
- Gamma/Delta/IV coverage is shown as a quality indicator. If API gamma is zero or unavailable,
  gamma exposure uses a Black–Scholes estimate from IV, spot, expiry, rate and dividend-yield assumptions.
- Gamma sign uses a simplified convention (Call positive, Put negative). Public OI does not reveal
  whether customers or dealers are long or short. Therefore GEX zones, Gamma Flip, Delta Flip,
  Vanna and Charm are modelled exposure references, not observed dealer inventory or guaranteed support/resistance.
- Vanna and Charm concentrations are model-derived from Black–Scholes Delta sensitivities.
- Expected Move is `QQQ spot × ATM IV × sqrt(time to expiry)` and is an approximation.
- NAS100 conversion is a live proportional mapping, not a perfect ETF/CFD parity relationship.
- No core chart, candle, indicator, footprint, or existing stock-options calculations are modified.

## Validation performed

- JavaScript syntax check (`node --check`) passed.
- ZIP archive integrity check passed.
- Live API/browser rendering has not been verified in the user's cTrader environment.
