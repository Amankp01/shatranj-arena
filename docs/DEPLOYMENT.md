# Shatranj Arena — Setup & Production Deployment Guide

Complete step-by-step guide to run locally, connect your Telegram bot via `@BotFather`, deploy over HTTPS, and enable Telegram Stars monetization.

---

## 1. Local Development Quickstart

### Prerequisites
- Node.js **20+** (`node -v`)
- Optional: Docker (for local PostgreSQL 16) — if omitted, the server automatically runs with an **in-memory repository** in development mode so you can play immediately!

### Steps
```bash
# 1. Install dependencies for all workspaces (shared, server, web)
npm install

# 2. Copy environment template
cp .env.example .env

# 3. (Optional) Start PostgreSQL 16 via Docker
docker compose up -d postgres
# Then set DATABASE_URL in .env:
# DATABASE_URL=postgres://shatranj:shatranj_dev_password@localhost:5432/shatranj_arena

# 4. Run dev servers (builds @shatranj/shared, copies Stockfish WASM, starts API + Vite)
npm run dev
```
- Frontend Mini App: `http://localhost:5173`
- Backend API & Socket.IO: `http://localhost:3001/api/health`

### Run Tests & Production Build
```bash
npm test
npm run typecheck
npm run build
```

---

## 2. Create Your Telegram Bot (@BotFather)

1. Open Telegram and message **@BotFather**.
2. Send `/newbot`:
   - Display name: `Shatranj Arena`
   - Username: e.g. `ShatranjArenaBot` (must end in `bot`)
3. Copy the **HTTP API Bot Token** into `TELEGRAM_BOT_TOKEN` in your server `.env`.
4. Set bot commands (the server also auto-registers these on startup):
   - `/setcommands` → select your bot → paste:
     ```
     start - Open Shatranj Arena
     play - Start a chess match
     leaderboard - View top players
     ```
5. Create the Mini App short link (enables `startapp=room_XXXXXX` friend invites!):
   - Send `/newapp` → select your bot → set:
     - Title: `Shatranj Arena`
     - Short name: `arena` (put this in `TELEGRAM_MINI_APP_SHORT_NAME` and `VITE_MINI_APP_SHORT_NAME`)
     - Web App URL: your **HTTPS** production URL (e.g. `https://shatranj-arena.up.railway.app`)
     - Upload a crisp `640×360` cover image.
6. Set the chat menu button:
   - `/mybots` → select bot → **Bot Settings** → **Menu Button** → **Configure menu button** → enter your HTTPS URL and title `Play Shatranj`.

---

## 3. Production HTTPS Hosting (Single-Container Recommended)

The included [Dockerfile](../Dockerfile) builds the React SPA + Stockfish WASM + Node.js/Socket.IO/grammY server into **one HTTPS-ready container** listening on `PORT` (default `3001`).

### Option A: Railway (Fastest — ~3 minutes)
1. Push this repo to GitHub.
2. In [Railway](https://railway.app), click **New Project → Deploy from GitHub repo**.
3. Add a **PostgreSQL** plugin in the same project (`DATABASE_URL` is auto-injected).
4. Set environment variables on your app service:
   ```env
   NODE_ENV=production
   ALLOW_DEV_AUTH=false
   PORT=3001
   WEB_APP_URL=https://<your-service>.up.railway.app
   CORS_ORIGINS=https://<your-service>.up.railway.app
   TELEGRAM_BOT_TOKEN=<from BotFather>
   TELEGRAM_BOT_USERNAME=<your_bot_username>
   TELEGRAM_MINI_APP_SHORT_NAME=arena
   TELEGRAM_WEBHOOK_URL=https://<your-service>.up.railway.app
   TELEGRAM_WEBHOOK_SECRET=<random-32-plus-char-string>
   VITE_BOT_USERNAME=<your_bot_username>
   VITE_MINI_APP_SHORT_NAME=arena
   ```
5. Railway automatically detects `Dockerfile`, builds, provisions **HTTPS**, runs database migrations on boot, and registers the Telegram webhook!

### Option B: Render / Fly.io / VPS + Caddy
- Any platform that runs a `Dockerfile` and terminates TLS/HTTPS works identically.
- On a VPS with Docker:
  ```bash
  docker build -t shatranj-arena .
  docker run -d --name shatranj -p 3001:3001 --env-file .env shatranj-arena
  ```
  Put **Caddy** or **Nginx + Certbot** in front for automatic HTTPS with WebSocket upgrade headers (`Upgrade` / `Connection: upgrade` for `/socket.io`).

---

## 4. Telegram Stars Monetization (No Extra Provider Setup!)

Shatranj Arena uses **Telegram Stars (`XTR`)** strictly for cosmetic board themes and piece sets (zero pay-to-win):
- Digital goods inside Telegram Mini Apps use currency `"XTR"` with an **empty `provider_token` (`""`)**.
- Once `TELEGRAM_BOT_TOKEN` is configured, the Shop automatically enables real Star checkout via `bot.api.createInvoiceLink()` and `window.Telegram.WebApp.openInvoice()`.
- Payments are verified in `pre_checkout_query` (strict server-side price match) and fulfilled idempotently in `successful_payment` using `telegram_payment_charge_id` (`UNIQUE` in `star_purchases`).
- **Note**: You can test Stars in Telegram's test environment or with a small live purchase; Star revenue appears in **@BotFather → My Bots → Payments / Balance**.

---

## 5. Security Checklist Before Going Live
- [x] `NODE_ENV=production` and `ALLOW_DEV_AUTH=false`
- [x] Never commit `.env` or expose `TELEGRAM_BOT_TOKEN` in `VITE_*` variables
- [x] Server verifies `initData` HMAC-SHA256 using `WebAppData` secret key and rejects expired `auth_date`
- [x] Never trusts `initDataUnsafe` for identity on REST or Socket.IO
- [x] Authoritative server validates every chess move (`chess.js`) and owns all clocks
- [x] Rate limiting enabled on both `/api` HTTP endpoints and Socket.IO events
- [x] Telegram webhook verified via `TELEGRAM_WEBHOOK_SECRET`
- [x] Stars checkout validates item price server-side and fulfills idempotently
