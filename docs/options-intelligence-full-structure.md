# Options Intelligence — Full Structure

This module is an independent chart overlay for the Quant Terminal Quantower L1 project.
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
- Live API/browser rendering has not been verified in the user's Quantower L1 environment.

## Build OI-2026.12.18-r3 (Phase 1 fixes)

- Status line shows the build id; `OptionsIntelligence.debug()` in the console prints raw schema sample, NAS/QQQ ratio, coverage and levels converted to NAS100.
- Zones span to neighbouring strikes (min 8px), are clipped to the plot area and only rebuilt when coordinates change.
- Price lines are rebuilt only when levels, ratio, groups or the chart series change (no 1.5s flicker).
- API gamma is compared with the Black-Scholes model; if the median ratio is outside 0.5-2 it is rejected (source shown in status).
- Gamma/Delta/Vanna/Charm flips pick the crossing nearest spot; Vanna/Charm flips added (Call +, Put - convention, model assumption).
- Groups are hidden when coverage is below 50% / fewer than 10 model contracts; all levels hidden when data is stale (>5 min) or NAS/QQQ ratio is outside 25-70.
- Assets in index.html carry `?v=<build>` to defeat stale caches; a legacy "OPTIONS LEVELS" control is hidden if found.
- Tests: `tests/options-intelligence.test.js`.

## Build OI-2026.12.18-r3

- **Expiry cutoff:** from 16:00 New York time, today's (expired) chain is skipped and the next expiry is used; re-selected automatically when the session closes.
- **Level Strength (0-100):** 60% concentration (dominance vs next strikes, or steepness of the exposure crossing for flips, or Max Pain payout depth), 25% proximity to spot in expected-move units, 15% confluence with other levels (within 0.15% of price). Tiers: STRONG >= 70, MEDIUM 40-69, WEAK < 40. Shown as `·score` in each line label; STRONG lines are thicker, WEAK lines dashed. Full breakdown via `OptionsIntelligence.debug()`.
- Strength is a ranking of model-derived levels, not a probability of support/resistance.
- Risk-free rate (4%) and dividend yield (0.45%) remain approximate model inputs.

## Build OI-2026.12.18-r8

- **NAS/QQQ ratio lock:** QQQ trades 09:30-16:00 ET (Mon-Fri) while NAS100 trades ~24h. Modes: *Auto* (live in session, frozen at the last in-session ratio when closed), *Live*, *Locked* (button "Khoá tỷ lệ tại giá hiện tại"). The last in-session ratio is stored in `localStorage` (`oi-ratio-lock`, ignored if older than 6 days); if none exists the live ratio is used and the status line says so. US market holidays are not detected (treated as a normal weekday).
- **Multi-expiry aggregation:** *Gần nhất*, *Hết tuần này* (through Friday), 7/14/30 days (max 12 expiries). Each contract uses its own time-to-expiry; walls, GEX, flips, Vanna/Charm, clusters, Max Pain and Volume are aggregated per strike across expiries. Expected Move and ATM IV always use the nearest expiry. If a non-primary expiry fails to load the rest still render and the status line reports it; if the primary fails the overlay shows an error.
- Settings (expiry mode, ratio mode, box options) persist in `localStorage` (`oi-overlay-settings`).

## Build OI-2026.12.18-r8

- **Ratio anchoring (bug fix):** the NAS/QQQ ratio is fixed at each data refresh (NAS100 price at fetch time / QQQ spot). Previously it was recomputed on every NAS100 tick while QQQ spot only updates every 60s, so levels floated with price and could never be "crossed".
- **Gamma regime badge:** shows POSITIVE/NEGATIVE GAMMA from model net gamma at spot, plus distance to the Gamma Flip. Labelled MODEL.
- **Alerts:** toast (and optional beep) when price crosses the Gamma Flip or a level with Strength >= 70, or comes within 0.08% of one (cooldown 5 min near / 1 min cross). Detection is skipped on the tick where data refreshed (levels moved, not price).
- **Sign convention toggle:** Call +/Put - (default) or inverted. Inverts net GEX, zones and regime; the Gamma Flip level itself is unchanged. A model-assumption note is shown in the menu.

Note: the level history / touch-outcome tracking planned for r7 was dropped (not needed); any leftover `oi-history` entry in localStorage is deleted on load.

## Build OI-2026.12.18-r8

- **OI is a once-a-day figure** (published by the clearing house after the close, available before the NY open). Walls built from OI (Call/Put OI Wall, Max Pain, OI clusters) therefore do not move intraday. What does update live: Gamma/Delta/Vanna/Charm flips, the gamma-regime badge and NAS/QQQ ratio (re-read from QQQ spot), plus IV, volume walls, Vol/OI anomalies and Expected Move (from the chain).
- **Two-speed refresh** (menu "Tần suất cập nhật", default *Nhanh*): QQQ spot every 10s (flips/regime recomputed from the cached chain when spot moved >= 0.02%), full chain every 30s. Profiles: Chuẩn 20s/60s, Tiết kiệm 60s/120s. On API errors the interval doubles (max x4) and resets on success. The status line shows the age of the last spot read ("giá Ns").
- **Drawing fixes (pre-existing bugs):** `curAt()` (hover cursor) and `rdrag()` (resizing rectangle/ellipse handles 2-7) were called but never defined, throwing a ReferenceError on every pointer move / handle drag. Both are now defined in `js/drawings-interact.js`; tests in `tests/drawings-hover.test.js`.
