# STTGK3013 Mobile Web Programming: Assignment 2

## SkyCast Weather: Weather Dashboard and AI Assistant

An Ionic + Capacitor Android app. Search a town or city to see live current weather
(OpenWeatherMap), a five-day / three-hour forecast drawn with Chart.js, and ask a Gemini AI
assistant questions about that data.

| Now | Forecast | Ask AI |
|---|---|---|
| ![Now](screenshots/02-current-weather-1-summary.png) | ![Forecast](screenshots/06-forecast-2-all-40-periods-temperature.png) | ![Ask AI](screenshots/11-ai-3-rainy-periods-forecast.png) |

## Repository layout

| Folder | Contents |
|---|---|
| `source/` | Complete editable project (HTML, CSS, JS, local Ionic and Chart.js, Capacitor config, Android project). Build steps: [`source/README.md`](source/README.md) |
| `screenshots/` | Screenshots taken from the APK on an Android emulator |
| `documentation/` | The full AI conversation used to build the app. Included in the course submission only, not in this repository. |
| `apk/` | Holds the built APK locally. The APK is not committed because it contains API keys. |

## Feature summary

| Requirement | Where |
|---|---|
| Place input + Search button, `fetch()` to Current Weather and 5 Day / 3 Hour Forecast APIs | `www/index.html` (Now tab), `www/js/weather-api.js` |
| Same location for both calls | Forecast is requested with the coordinates returned by the current-weather call |
| Loading and error feedback | Button spinner, progress bar, skeleton, toasts, inline error card; previous data stays on failure |
| 5+ current values with units | Temperature, feels like, humidity, wind (+ direction, gusts), pressure, cloud cover, visibility, condition, sunrise/sunset (location's local time) |
| Forecast chart (Chart.js) of every 3-hour record | `www/js/forecast-view.js`: temperature, rain, humidity, wind; detailed scrolling view and all-5-days view; daily overview; full 3-hour list |
| AI assistant (Gemini via `fetch()`) | `www/js/ai-assistant.js`: question + latest location + raw weather JSON + units + time zone; answers only from data; asks user to search first when no data |
| Weather icons | `www/js/weather-icons.js`: coloured SVG icons chosen from the OpenWeatherMap condition code and day/night (sun, moon, few/scattered/broken/overcast clouds, drizzle, rain, thunderstorm, snow, sleet, mist) |
| Mobile navigation | Bottom tabs: Now / Forecast / Ask AI, each with its own accent colour (teal, violet, pink) |
| Android APK | Capacitor 8, built with Gradle (`assembleDebug`) |

## API keys

Real keys go in `source/www/js/config.js`, which Git ignores. Copy
`source/www/js/config.example.js` to create it.
