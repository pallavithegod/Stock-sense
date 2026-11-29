# StockSense Flutter app

Native Android and iOS client for the StockSense Flask API. It reuses the same `/api/v1` contracts as the React website: dashboard, stocks, search, portfolio lots/trades, predictions, news, alerts, and research. The UI follows a Groww-style light trading desk (green/red PnL, watchlist rows, buy/sell sheets, bottom navigation).

## Prerequisites

- Flutter 3.50+ (`flutter doctor`)
- Android Studio / Android SDK for Android
- Xcode 15+ for iOS (macOS only)
- Running StockSense backend from the repo root (`python app.py`, port 5000)

## Run

From the repo root, start the API:

```bash
py -3.13 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e ".[dev]"
.\.venv\Scripts\python.exe app.py
```

Then in another terminal:

```bash
cd mobile
flutter pub get
flutter run
```

API defaults:

- Android emulator: `http://10.0.2.2:5000/api/v1`
- iOS simulator / desktop: `http://127.0.0.1:5000/api/v1`

Override at build time:

```bash
flutter run --dart-define=API_BASE_URL=https://your-api.example.com/api/v1
```

Or change it in the app: **You → API & tokens**. Optional Supabase access token or demo write token is sent as `Authorization: Bearer` / `X-Demo-Token`, matching the website client.

Physical devices cannot use `localhost`. Set the API URL to your machine LAN address, for example `http://192.168.1.20:5000/api/v1`, and keep Flask bound to `0.0.0.0`.

## Features mapped from the website

| App surface | Backend |
| --- | --- |
| Home | `/dashboard/live`, indices, top stocks, portfolio totals, news preview |
| Stocks + detail | `/stocks`, `/search/comprehensive`, `/predictions/live/{symbol}`, symbol news/research |
| Portfolio | `/portfolio`, lots, realized gains, tax summary, buy `POST /portfolio`, sell simulate + FIFO `POST /portfolio/sell` |
| Predict | `/predictions/intelligence` with `/predictions` fallback |
| You → News | `/news/market`, `/alerts` |
| You → Research | `/research` |
| You → API & tokens | connection settings only |

## Checks

```bash
cd mobile
flutter analyze
flutter test
```
