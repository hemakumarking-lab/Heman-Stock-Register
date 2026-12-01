# Stock IN / OUT Register App — Project Files

## Project Structure
- `index.html` — Complete standalone Stock IN / OUT Register application.
- `www/index.html` — Web bundle mirror for Capacitor Android/iOS packaging.
- `capacitor.config.json` — Capacitor mobile wrapper configuration (`com.example.stockregister`).
- `package.json` — Node/Capacitor helper scripts.
- `cloud-backend/server.js` — Lightweight Node.js REST JSON sync endpoint (`GET /register` & `PUT /register`) for multi-device internet access.

## Run Locally or on Mobile
1. **Browser / Web:** Open `index.html` directly or run `npm run serve`.
2. **Android APK via Capacitor:** Install Android Studio, then run `npm install` and `npm run cap:android`.
3. **Internet Multi-Login Sync:** Host `cloud-backend/server.js` on a server/VPS (or connect any REST JSON endpoint), then enter the URL under **Cloud Sync Endpoint** on login or **Settings**.
