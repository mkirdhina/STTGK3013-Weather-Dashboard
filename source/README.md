# SkyCast Weather: editable source project

This folder holds the complete, editable Capacitor + Ionic project. It follows the course
starter layout: the web app lives in `www/` and there is no `npm run build` step.

```
source/
├── package.json            npm dependencies and scripts
├── capacitor.config.json   app id, app name, webDir = www
├── assets/                 icon and splash artwork (used for the Android launcher icon)
├── android/                native Android project created by "npx cap add android"
└── www/                    the mobile web app (edit these files)
    ├── index.html          Ionic layout: tabs Now / Forecast / Ask AI
    ├── css/style.css       custom theme and layout (loaded after Ionic)
    ├── js/
    │   ├── app.js            start-up, search form, tabs, loading/toast feedback, AI screen
    │   ├── weather-api.js    fetch() calls to OpenWeatherMap (current + 5 day / 3 hour)
    │   ├── current-view.js   renders the current weather tiles, sunrise/sunset, next 24 h
    │   ├── forecast-view.js  Chart.js chart, daily overview, every 3-hour record
    │   ├── ai-assistant.js   fetch() call to Gemini with the weather data as context
    │   ├── format.js         local-time, unit and icon helpers
    │   ├── config.example.js API key template (committed)
    │   └── config.js         your real keys (NOT committed; create from the template)
    └── vendor/
        ├── ionic/            Ionic 9 core, local copy (no CDN)
        └── chartjs/          Chart.js 4 UMD build, local copy (no CDN)
```

## 1. Add your API keys

```bash
cp www/js/config.example.js www/js/config.js
```

Open `www/js/config.js` and paste:

* `OPENWEATHER_API_KEY`: a free key from https://home.openweathermap.org/api_keys
* `GEMINI_API_KEY`: a key from https://aistudio.google.com/apikey

`config.js` is listed in `.gitignore`. Keys in browser JavaScript can still be read by
anyone who has the app, so use classroom keys and revoke them after the course.

## 2. Preview in a browser

```bash
npm install
npm run preview
```

Open http://localhost:8080 and use the browser's phone-size device toolbar.

## 3. Build and run on Android

Requires Node 22+, Android Studio (SDK Platform 36) and the JDK bundled with Android Studio.

```bash
npx cap sync android
npx cap open android
```

In Android Studio, select a phone or emulator and press **Run**, or use
**Build → Build App Bundle(s) / APK(s) → Build APK(s)**. The debug APK is written to
`android/app/build/outputs/apk/debug/app-debug.apk`.

Command-line alternative (macOS / Linux):

```bash
npx cap sync android
cd android
./gradlew assembleDebug
```

Run `npx cap sync android` again after every change in `www/`.
