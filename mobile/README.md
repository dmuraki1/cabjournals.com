# CAB Limits Hunt: App Store and Google Play build

The app is the web app in `../limits`. This folder wraps it in a native shell (Capacitor) and adds what only a
store app can do:

- **Good-morning alerts.** `runner/main.js` runs in the background every few hours (iOS and Android pick the
  exact time), pulls the forecast for each saved spot and sets an alert for 7:30 PM the evening before a Good or
  better morning. Spots stay on the phone. `native/native.js` adds the settings panel and cancels alerts for
  mornings that turn bad.
- **Works with no signal.** Leaflet and fonts are packed into the app instead of loaded from CDNs.

Scoring stays in `../limits/core.js` (`forecastDays`, `morningAlerts`), weather pulls in `../limits/feeds.js`.
Both the web app and the background check use them, so they always agree.

## Build

    npm ci
    npm test          # alert planner + background check run the Android way (no Intl)
    npm run sync      # build www/ from ../limits and copy into ios/ and android/

`npm run web` alone rebuilds `www/`. Icons: `python3 scripts/make-icons.py && npx capacitor-assets generate`.
GitHub Actions (`.github/workflows/mobile.yml`) builds both apps on every push that touches `limits/` or `mobile/`.

App id `com.cabjournals.hunt` is permanent once uploaded to either store.
