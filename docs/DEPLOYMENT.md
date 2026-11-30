# StockSense — Production Deployment Guide

> Deploy the Flask API to **Render** (free tier) and connect the Flutter mobile app.

---

## Architecture Overview

```
Flutter App (Android / iOS / Web)
        │  HTTPS
        ▼
Render Web Service  ←─── GitHub auto-deploy
   Flask + Gunicorn
   yfinance / NSE
        │
        ├── SQLite (ephemeral on free tier)
        └── Supabase Postgres (optional, persistent)
```

---

## 1 · Prerequisites

| What | Where |
|------|-------|
| Render account | https://render.com (free tier is fine) |
| Repo pushed to GitHub | `github.com/<you>/Stock-sense` |
| (Optional) Supabase project | https://supabase.com – for persistent portfolio data |

---

## 2 · Push the Repo

```bash
cd D:\stock-sense

# Stage everything (mobile app, coffee-profile, CI workflow)
git add .
git commit -m "feat: flutter mobile app + render deployment setup"
git push origin main
```

---

## 3 · Create the Render Web Service

1. Go to https://render.com → **New** → **Web Service**
2. Connect your GitHub account and select the **Stock-sense** repo
3. Configure:

| Setting | Value |
|---------|-------|
| **Name** | `stock-sense-api` (or any name you like) |
| **Region** | Singapore (closest to India) |
| **Branch** | `main` |
| **Runtime** | **Docker** |
| **Dockerfile path** | `./Dockerfile` (auto-detected) |
| **Instance type** | Free |

4. Click **Create Web Service** — Render will start building immediately.

> Your service URL will be: `https://stock-sense-api.onrender.com`  
> (replace `stock-sense-api` with whatever name you chose)

---

## 4 · Environment Variables on Render

Go to your service → **Environment** tab → add each of these:

### Required

| Key | Value |
|-----|-------|
| `APP_ENV` | `production` |
| `FLASK_SECRET_KEY` | Generate with: `python -c "import secrets; print(secrets.token_hex(32))"` |
| `FLASK_HOST` | `0.0.0.0` |
| `OPEN_BROWSER` | `False` |
| `CORS_ALLOWED_ORIGINS` | `*` |
| `SOCKETIO_CORS_ALLOWED_ORIGINS` | `*` |
| `DISABLE_STARTUP_NETWORK` | `False` |
| `REQUIRE_AUTH` | `False` |
| `TRUST_PROXY_HEADERS` | `True` |
| `TRUSTED_PROXY_COUNT` | `1` |

### SQLite paths (Render ephemeral disk — data lost on redeploy)

| Key | Value |
|-----|-------|
| `STOCKSENSE_DB_PATH` | `data/stocksense.db` |
| `STOCKSENSE_MARKET_DB_PATH` | `data/market_intelligence.db` |
| `STOCKSENSE_ADAPTIVE_DB_PATH` | `data/adaptive_thresholds.db` |
| `STOCKSENSE_AUDIT_LOG_PATH` | `data/prediction_audit.jsonl` |

> ⚠️ **Free tier has ephemeral disk.** Portfolio data saved to SQLite will be wiped on every redeploy.  
> Upgrade to a Render paid tier with a persistent disk, or use Supabase Postgres.

### Optional — Market Data APIs

| Key | Where to get |
|-----|-------------|
| `ALPHA_VANTAGE_API_KEY` | https://www.alphavantage.co/support/#api-key (free) |
| `FINNHUB_API_KEY` | https://finnhub.io (free) |
| `GNEWS_API_KEY` | https://gnews.io (free, 100 req/day) |
| `FRED_API_KEY` | https://fred.stlouisfed.org/docs/api/api_key.html (free). Powers the US Fed, ECB, BoE and BoJ policy rates on the Dashboard. |

> yfinance (the primary source) needs **no API key** at all.

### Optional — Supabase (for persistent portfolio)

| Key | Where to find |
|-----|--------------|
| `SUPABASE_URL` | Supabase project → Settings → API → Project URL |
| `SUPABASE_PUBLISHABLE_KEY` | Settings → API → `anon` public key |
| `SUPABASE_SECRET_KEY` | Settings → API → `service_role` secret key |

### Optional — Demo Write Protection

| Key | Value |
|-----|-------|
| `REQUIRE_MUTATION_TOKEN` | `True` |
| `DEMO_WRITE_TOKEN` | Any random string — required by app to make trades/changes |

---

## 5 · Verify the Deployment

Once Render shows **"Live"**, hit these endpoints in a browser:

```
https://your-service.onrender.com/health/live
https://your-service.onrender.com/api/v1/system/status
https://your-service.onrender.com/api/v1/dashboard/live
```

Expected: `{"status": "OPERATIONAL"}` with live NIFTY / SENSEX data.

> **Cold start note:** Render free tier sleeps after 15 min of inactivity. First request takes ~30s to wake up.

---

## 6 · Connect the Flutter App

Once you have your Render URL, update `mobile/lib/api/api_client.dart`:

```dart
String defaultApiBase() {
  const fromDefine = String.fromEnvironment('API_BASE_URL');
  if (fromDefine.isNotEmpty) return fromDefine.replaceAll(RegExp(r'/$'), '');
  // ✅ Point everything to production Render URL
  return 'https://YOUR-SERVICE-NAME.onrender.com/api/v1';
}
```

Then rebuild and reinstall the APK:

```powershell
$env:JAVA_HOME = "C:\Users\workw\scoop\apps\openjdk17\current"
$env:Path = "C:\Users\workw\scoop\apps\openjdk17\current\bin;" + $env:Path
cd D:\stock-sense\mobile
& "C:\Users\workw\flutter\bin\flutter.bat" build apk --release
Copy-Item "build\app\outputs\flutter-apk\app-release.apk" "build\web\StockSense.apk" -Force
```

---

## 7 · Supabase Setup (Optional but Recommended)

1. Go to https://supabase.com → **New project**
2. Region: **Southeast Asia (Singapore)**
3. After creation go to **Settings → API** and copy:
   - **Project URL** → `SUPABASE_URL`
   - **anon public** → `SUPABASE_PUBLISHABLE_KEY`
   - **service_role** → `SUPABASE_SECRET_KEY` *(keep secret — server only)*
4. Add all three to Render's Environment tab
5. If `supabase/` migrations exist in the repo, run them:
   ```bash
   supabase db push
   ```

---

## 8 · Auto-Deploy on Git Push

Render auto-deploys when you push to `main`. Every `git push` triggers a fresh Docker build and rolling restart with zero downtime.

---

## 9 · Credentials Summary

| Credential | Required? | Never commit? |
|-----------|-----------|---------------|
| `FLASK_SECRET_KEY` | ✅ Yes | ✅ Always |
| `SUPABASE_SECRET_KEY` | Only if using Supabase | ✅ Always |
| `ALPHA_VANTAGE_API_KEY` | Optional | ✅ Always |
| `GNEWS_API_KEY` | Optional | ✅ Always |
| `FRED_API_KEY` | Optional | ✅ Always |
| `FINNHUB_API_KEY` | Optional | ✅ Always |
| `DEMO_WRITE_TOKEN` | Optional | ✅ Always |

All credentials go in Render **Environment Variables** only — never in `.env.example` or committed files.

---

## Troubleshooting

| Problem | Fix |
|---------|-----|
| Build fails: `python:3.13-slim not found` | Dockerfile uses latest slim — should always work |
| `yfinance` rate limited | Add `ALPHA_VANTAGE_API_KEY` as fallback |
| Portfolio data disappears on redeploy | Expected on free tier — use Supabase |
| App can't reach API | Check CORS_ALLOWED_ORIGINS is `*` |
| Cold start timeout in app | Increase `connectTimeout` in `api_client.dart` to 30s |
| `/health/live` 404 | Check `backend/wsgi.py` imports `create_app` correctly |
