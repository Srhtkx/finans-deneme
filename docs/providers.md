# Provider API notes (verified August 2026)

Sources are official vendor docs only. TradingView is **not** used as a market-data API.

## Binance (Spot + USD-M Futures)

Official docs:

- Spot REST / WebSocket: https://github.com/binance/binance-spot-api-docs
- Developer portal: https://developers.binance.com/docs/binance-spot-api-docs
- USD-M Futures: https://developers.binance.com/docs/derivatives/usds-margined-futures

### Free / public market data

Public market-data endpoints require **no API key**.

| Item | Value |
| --- | --- |
| REST | `https://api.binance.com` |
| Spot market WS | `wss://stream.binance.com:9443/stream` |
| USD-M futures REST | `https://fapi.binance.com` |
| USD-M futures WS | `wss://fstream.binance.com/stream` |

Used public endpoints:

- `GET /api/v3/ticker/24hr` — last, bid, ask, 24h change/high/low/volume
- `GET /api/v3/klines` — OHLCV for Lightweight Charts
- Combined ticker stream `symbol@ticker`

### Account (READ ONLY)

Signed `USER_DATA` routes use HMAC-SHA256 (`timestamp` + `signature`) and `X-MBX-APIKEY`.

- `GET /api/v3/account` — spot balances
- `GET /api/v3/myTrades` — fills
- `GET /sapi/v1/capital/deposit/hisrec` — deposits
- `GET /sapi/v1/capital/withdraw/history` — withdrawals
- `GET /fapi/v3/positionRisk` — futures positions (fallback documented as v2/v3)

### API key permissions

Create a key with **Enable Reading** only.

- Do **not** enable withdrawals
- Leave spot/futures trading disabled
- Secrets never leave the server; stored with AES-256-GCM

### Rate limits (Spot)

From official Spot docs / changelog:

- Request weight: typically **6,000 / minute / IP**
- HTTP **429** = back off (`Retry-After`)
- Repeated 429 can become **418** IP ban
- Headers: `X-MBX-USED-WEIGHT-*`
- WebSocket connection attempts are also IP-limited (hundreds / 5 min)

This app uses a dedicated `ProviderRateLimiter` (6000 weight/min), exponential backoff, and WebSocket in preference to REST polling.

---

## OKX (v5)

Official docs: https://www.okx.com/docs-v5/en/

| Item | Value |
| --- | --- |
| REST | `https://openapi.okx.com` (www.okx.com still works, openapi is the documented production host) |
| Public WS | `wss://ws.okx.com:8443/ws/v5/public` |
| Private WS | `wss://ws.okx.com:8443/ws/v5/private` |
| Business WS | `wss://ws.okx.com:8443/ws/v5/business` |

### Public market data (no key)

- `GET /api/v5/market/ticker?instId=BTC-USDT`
- `GET /api/v5/market/candles?instId=BTC-USDT&bar=1H`
- WS channel `tickers` (send `ping` ~20s, expect `pong`)

### Account (READ ONLY)

Private REST HMAC: `timestamp + method + requestPath + body`, Base64, headers:

- `OK-ACCESS-KEY`
- `OK-ACCESS-SIGN`
- `OK-ACCESS-TIMESTAMP`
- `OK-ACCESS-PASSPHRASE`

Used:

- `GET /api/v5/account/balance`
- `GET /api/v5/account/positions`
- `GET /api/v5/trade/fills-history`
- `GET /api/v5/asset/deposit-history`
- `GET /api/v5/asset/withdrawal-history`

Create an API key with **Read** only. No trade / no withdraw.

### Rate limits

Official v5 guide:

- Error `50011` = rate limited
- Public REST is IP-based; private REST is User ID-based
- Typical account/position GETs: on the order of **10–20 requests / 2 seconds** per endpoint family
- WS connect: **3 / second / IP**; **30 connections / channel / sub-account**

Limiter here: 20 tokens / 2s + backoff.

---

## CoinGecko

Official:

- Demo auth: https://docs.coingecko.com/demo/reference/authentication
- Endpoint overview: https://docs.coingecko.com/reference/endpoint-overview
- Pricing / limits: https://www.coingecko.com/en/api/pricing
- Changelog (May 17, 2026 RPM increase): https://docs.coingecko.com/changelog

| Plan | Root | Auth | RPM (as of May 2026) |
| --- | --- | --- | --- |
| Demo (free) | `https://api.coingecko.com/api/v3` | header `x-cg-demo-api-key` | **100 / min** |
| Pro | `https://pro-api.coingecko.com/api/v3` | header `x-cg-pro-api-key` | plan-based (Basic 300 / min) |

Demo also has a monthly credit cap (10,000 on the published Demo plan).

Used:

- `/coins/markets` — price, market cap, 24h range, volume
- `/coins/{id}` — metadata
- `/coins/{id}/market_chart` — historical fallback OHLCV-like series
- `/simple/price` — FX (`tether` vs `usd,try,eur,gbp`)

No account/positions API. Used for metadata, FX, and **price fallback only** — never blended with an exchange’s own book for a live position on that exchange.

---

## Borsa İstanbul (BIST)

Borsa İstanbul’s official live feed is **VERDA / DataStore** (paid, licensed). This app does **not** pretend to have that feed, and does not scrape KAP or broker HTML.

Public quotes used here:

1. **Sabah “canlı borsa” JSON** (primary last price) — delayed bulk quote for the whole BIST in one request. More stable than Yahoo; not VERDA, typically ~minutes delayed.
2. **İş Yatırım** JSON — session closes and daily OHLC (`HisseTekil`). Cached ~5 minutes. Used when Sabah is missing a ticker, and for charts.
3. **Yahoo Finance** 1-minute chart — last-resort ticker if both Sabah and İş miss the name; also optional chart data. Often 429, never required.

Last successful ticker is kept in memory so a source blip does not wipe the quote.

| Item | Value |
| --- | --- |
| Last | `https://www.sabah.com.tr/json/canli-borsa-verileri` |
| OHLC | `https://www.isyatirim.com.tr/_layouts/15/Isyatirim.Website/Common/Data.aspx/HisseTekil?hisse={TICKER}&startdate=dd-MM-yyyy&enddate=dd-MM-yyyy` |
| Auth | none |
| Delay | delayed last (Sabah) + last completed session (İş Yatırım) |
| Transport | REST poll ~20s |

Mapped internally as `THYAO/TRY`. Prices are in **TRY** and converted to the portfolio base via FX (`quoteToUsd` ÷ TRY).

Watchlist on Piyasalar: THYAO, GARAN, AKBNK, EREGL, ASELS, TUPRS, BIMAS, KCHOL, PGSUS, SASA. Any other BIST ticker can be added as a position (`THYAO` + quote `TRY`, source `bist`).

Do not use this as a trading feed.

---

## TEFAS (yatırım fonları)

Official public JSON on `https://www.tefas.gov.tr` (Takasbank). No API key. Daily **NAV / pay fiyatı**, not a live order book.

| Item | Value |
| --- | --- |
| Price history | `POST /api/funds/fonFiyatBilgiGetir` `{ fonKodu, dil: "TR", periyod: 1\|3\|6\|12\|36\|60 }` |
| Fund directory | `POST /api/funds/fonGetiriBazliBilgiGetir` |
| Example | `YAC`, `TTE`, `AFT`, `AU1` |
| Delay | last published NAV (today’s `fiyat: 0` is skipped) |
| Transport | REST poll ~60s |

Mapped internally as `YAC/TRY`. Add any 3-letter TEFAS code from **Pozisyon ekle → Fon** (search by code or name).

The 2026 site rewrite retired `fundturkey.com.tr/api/DB/BindHistory*`. This app uses the current `tefas.gov.tr/api/funds/...` endpoints.

---

## TradingView

There is no public general-purpose TradingView market-data API used here.

Charts use **TradingView Lightweight Charts**. Candle payloads (`time, open, high, low, close, volume`) come from Binance / OKX / CoinGecko / BIST / TEFAS via the backend.

---

## Fallback policy

For a position on Binance, price order is:

1. Binance
2. OKX
3. CoinGecko
4. Mock (only if `MOCK_MODE=true` and others fail)

Prices from different venues are **not averaged**.

For a BIST position, İş Yatırım session close is used first; Yahoo 1m overlay only if it is newer. Binance/OKX/mock are skipped so a stock is never priced as if it were crypto.

For a TEFAS fund, only the TEFAS NAV series is used.

---

## Adding a future venue (Bybit, Kraken, …)

Implement `IMarketDataProvider` and/or `IAccountProvider`, then `registry.registerMarket` / `registry.registerAccount`. Do not add mock venues that have no official API.
