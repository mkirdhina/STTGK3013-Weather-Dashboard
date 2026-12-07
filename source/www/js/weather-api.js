/*
 * weather-api.js
 * Retrieves live data from OpenWeatherMap with fetch():
 *   - Current Weather Data API      /data/2.5/weather
 *   - 5 Day / 3 Hour Forecast API   /data/2.5/forecast
 *
 * The place name is sent to the Current Weather API first. The forecast is
 * then requested with the coordinates returned by that response, so both
 * results are guaranteed to describe the same location.
 */

const BASE_URL = 'https://api.openweathermap.org/data/2.5';
const TIMEOUT_MS = 15000;

/** Error with a message that is safe and helpful to show to the user. */
export class WeatherError extends Error {
    constructor(userMessage, status = 0) {
        super(userMessage);
        this.name = 'WeatherError';
        this.status = status;
    }
}

function getApiKey() {
    const key = window.APP_CONFIG && window.APP_CONFIG.OPENWEATHER_API_KEY;
    if (!key || key.startsWith('PASTE_')) {
        throw new WeatherError('The OpenWeatherMap API key is missing. Add it to www/js/config.js (see config.example.js).');
    }
    return key;
}

/** fetch() + JSON parsing with a timeout and readable error messages. */
async function fetchJson(url, placeLabel) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    let response;

    try {
        response = await fetch(url, { signal: controller.signal });
    } catch (err) {
        if (err.name === 'AbortError') {
            throw new WeatherError('The weather service took too long to respond. Please try again.');
        }
        throw new WeatherError('No connection to the weather service. Check your internet connection and try again.');
    } finally {
        clearTimeout(timer);
    }

    if (!response.ok) {
        let detail = '';
        try {
            const body = await response.json();
            detail = body && body.message ? String(body.message) : '';
        } catch (e) { /* the error body is optional */ }

        if (response.status === 404) {
            throw new WeatherError(`We couldn't find "${placeLabel}". Check the spelling or add a country code, for example "Perth, AU".`, 404);
        }
        if (response.status === 401) {
            throw new WeatherError('The OpenWeatherMap API key was rejected. Check the key in config.js (new keys can take up to 2 hours to activate).', 401);
        }
        if (response.status === 429) {
            throw new WeatherError('Too many weather requests in a short time. Please wait a minute and try again.', 429);
        }
        throw new WeatherError(`The weather service returned an error (HTTP ${response.status}${detail ? ': ' + detail : ''}). Please try again.`, response.status);
    }

    return response.json();
}

/**
 * Get current weather and the five-day / three-hour forecast.
 * @param {{q?: string, lat?: number, lon?: number}} where  a place name OR coordinates
 * @returns {Promise<{current: object, forecast: object, fetchedAt: number}>}
 */
export async function fetchWeather(where) {
    const key = getApiKey();
    const common = `units=metric&appid=${encodeURIComponent(key)}`;

    const locationQuery = where.q !== undefined
        ? `q=${encodeURIComponent(where.q)}`
        : `lat=${where.lat}&lon=${where.lon}`;
    const label = where.q !== undefined ? where.q : 'this location';

    // 1. Current weather for the searched place
    const current = await fetchJson(`${BASE_URL}/weather?${locationQuery}&${common}`, label);

    // 2. Forecast for exactly the same coordinates (all records: cnt is not limited)
    const { lat, lon } = current.coord;
    const forecast = await fetchJson(`${BASE_URL}/forecast?lat=${lat}&lon=${lon}&${common}`, label);

    if (!forecast.list || forecast.list.length === 0) {
        throw new WeatherError('The forecast service returned no forecast records for this location.');
    }

    // Make sure the 3-hour records are in chronological order.
    forecast.list.sort((a, b) => a.dt - b.dt);

    return { current, forecast, fetchedAt: Math.floor(Date.now() / 1000) };
}
