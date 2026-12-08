/*
 * ai-assistant.js
 * Sends the user's question, together with the most recently retrieved
 * weather data (raw OpenWeatherMap JSON, units and time zone), to the
 * Gemini generateContent REST API using fetch().
 *
 * Fallback policy (based on the course AI lessons): try the primary model; only
 * on HTTP 429, HTTP 503 or a timeout (a busy model sometimes hangs instead of
 * replying 503) try ONE backup model. Other errors are reported, not hidden.
 */
import { localDateTimeText, utcOffsetLabel, formatTime, formatDay } from './format.js';

/** "2026-12-08 15:00 (Tue 8 Dec, 3:00 PM)" - unambiguous local time for the model. */
function localStamp(unix, tz) {
    return `${localDateTimeText(unix, tz)} (${formatDay(unix, tz)}, ${formatTime(unix, tz)})`;
}

const API_ROOT = 'https://generativelanguage.googleapis.com/v1beta/models/';
// Per attempt. A busy primary model can hang instead of answering 503, so it
// gets a shorter limit before the single backup model is tried.
const PRIMARY_TIMEOUT_MS = 15000;
const LAST_TIMEOUT_MS = 30000;
const DEFAULT_MODELS = ['gemini-3.8-flash', 'gemini-3.5-flash-lite'];

export class AiError extends Error {
    constructor(userMessage, status = 0) {
        super(userMessage);
        this.name = 'AiError';
        this.status = status;
    }
}

const SYSTEM_INSTRUCTION = `You are the weather assistant inside the SkyCast mobile weather app.
Rules:
1. Answer ONLY from the JSON weather data supplied with the question. Do not use outside knowledge about the weather, climate or season. If the data does not contain the answer (for example a date beyond the forecast range), say so plainly.
2. Always make clear whether you are using the current observed conditions ("current_weather") or the forecast ("forecast", three-hour periods), in normal sentence case. Forecast values are predictions.
3. Give every time in the location's LOCAL time, taken exactly from the "local_time" (or "..._local_time") field of the record you use. Write it in the friendly form shown in brackets, e.g. "Tue 8 Dec, 3:00 PM" (or just "3:00 PM" when the day is clear). Never calculate times yourself from "dt" and never shift them.
4. Each forecast record is the forecast for the exact moment in its "local_time" (not the end of a period). When asked for the highest/lowest value, compare the records and report the "local_time" of the record with that value. Quote each value from its own record, rounded to one decimal place. Only list several times as joint highest/lowest if their rounded values are exactly equal; never give one value to records whose values differ.
5. "Today", "tomorrow" and weekday names are relative to "now_local" at the location.
6. Use the units stated in "units". Show temperatures in °C. Convert wind speed from m/s to km/h (multiply by 3.6) and round it.
7. "pop" is the probability of precipitation from 0 to 1; express it as a percentage. Treat a period as possibly rainy if pop is at least 0.3 or a rain amount is given.
8. Be concise and friendly: at most about 120 words. Use short "- " bullet points when listing several periods, with at most one bullet per day: group consecutive periods into a time range, e.g. "- **Tue 8 Dec**, 5:00 AM to 8:00 PM: 79-100% chance of rain". You may use **bold** for key values. Do not use tables or headings.
9. Mention the location name in the answer.`;

let weather = null; // the latest successful weather result from the app

/** Store the latest location's data. Called after every successful search. */
export function setWeatherContext(data) {
    weather = data;
}

export function hasWeatherContext() {
    return weather !== null;
}

/** Build the context object sent to the model: raw API data + units + time zone. */
export function buildContext(data) {
    const c = data.current;
    const tz = c.timezone;
    const f = data.forecast;

    return {
        location: {
            name: c.name,
            country: c.sys.country,
            latitude: c.coord.lat,
            longitude: c.coord.lon,
            timezone_offset_seconds: tz,
            utc_offset: utcOffsetLabel(tz)
        },
        now_local: localStamp(data.fetchedAt, tz),
        units: {
            temperature: 'degrees Celsius (°C)',
            feels_like: 'degrees Celsius (°C)',
            temp_min_temp_max: 'degrees Celsius (°C)',
            pressure: 'hPa',
            humidity: 'percent (%)',
            clouds_all: 'percent cloud cover (%)',
            wind_speed_and_gust: 'metres per second (m/s)',
            wind_deg: 'degrees, direction the wind blows FROM (0 = north)',
            visibility: 'metres (maximum reported is 10000)',
            rain_1h_or_3h: 'millimetres (mm) of rain in the last 1 hour / in the 3-hour forecast period',
            pop: 'probability of precipitation, 0 to 1',
            dt_sunrise_sunset: 'Unix time in seconds, UTC (local_time fields are already converted)'
        },
        current_weather: {
            observed_local_time: localStamp(c.dt, tz),
            sunrise_local_time: localStamp(c.sys.sunrise, tz),
            sunset_local_time: localStamp(c.sys.sunset, tz),
            raw_openweathermap_response: c
        },
        forecast: {
            description: 'OpenWeatherMap 5 Day / 3 Hour Forecast, one record every 3 hours in chronological order. Each record is the forecast for the moment in its local_time. The UTC "dt_txt" field was replaced by "local_time". rain["3h"] is the rain volume in mm for a 3-hour period and pop is the probability of precipitation.',
            record_count: f.list.length,
            first_record_local_time: localStamp(f.list[0].dt, tz),
            last_record_local_time: localStamp(f.list[f.list.length - 1].dt, tz),
            city: f.city,
            list: f.list.map((r) => {
                const { dt_txt, ...raw } = r; // drop the UTC text so it cannot be mistaken for local time
                return Object.assign({ local_time: localStamp(r.dt, tz) }, raw);
            })
        }
    };
}

function createRequestBody(question, data) {
    const context = buildContext(data);
    const text =
        `Weather data for ${context.location.name}, ${context.location.country} (JSON):\n` +
        `${JSON.stringify(context)}\n\n` +
        `Question from the app user: ${question}`;

    return {
        systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
        contents: [{ role: 'user', parts: [{ text }] }],
        generationConfig: { temperature: 0.2 }
    };
}

function extractAnswer(json) {
    const candidate = json && json.candidates && json.candidates[0];
    const parts = candidate && candidate.content && candidate.content.parts;
    const text = parts ? parts.filter((p) => typeof p.text === 'string' && !p.thought).map((p) => p.text).join('').trim() : '';
    if (!text) {
        const reason = (candidate && candidate.finishReason) || (json.promptFeedback && json.promptFeedback.blockReason) || 'no text';
        throw new AiError(`The assistant did not return an answer (${reason}). Please rephrase your question and try again.`);
    }
    return text;
}

function messageForStatus(status) {
    if (status === 400) return 'The AI request was not accepted (HTTP 400). Check the model name in config.js.';
    if (status === 401 || status === 403) return 'The Gemini API key was rejected (HTTP ' + status + '). Check GEMINI_API_KEY in config.js.';
    if (status === 404) return 'The Gemini model was not found (HTTP 404). Check GEMINI_MODELS in config.js.';
    if (status === 429) return 'The AI service is busy or the free quota has been reached (HTTP 429). Please wait a minute and try again.';
    if (status === 503) return 'The AI service is temporarily unavailable (HTTP 503). Please try again shortly.';
    return `The AI service returned an error (HTTP ${status}). Please try again.`;
}

async function postWithTimeout(url, apiKey, body, timeoutMs) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        return await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
            body: JSON.stringify(body),
            signal: controller.signal
        });
    } catch (err) {
        if (err.name === 'AbortError') throw new AiError('The AI assistant took too long to answer. Please try again.', 'timeout');
        throw new AiError('No connection to the AI service. Check your internet connection and try again.');
    } finally {
        clearTimeout(timer);
    }
}

/**
 * Ask a question about the current location's weather.
 * @returns {Promise<{answer: string, modelUsed: string, location: string, dataTime: string}>}
 */
export async function askWeatherQuestion(question, onProgress = () => {}) {
    if (!weather) {
        throw new AiError('Please search for a town or city first. The assistant answers only from weather data loaded in the app.');
    }
    const cfg = window.APP_CONFIG || {};
    const apiKey = cfg.GEMINI_API_KEY;
    if (!apiKey || apiKey.startsWith('PASTE_')) {
        throw new AiError('The Gemini API key is missing. Add it to www/js/config.js (see config.example.js).');
    }
    const models = Array.isArray(cfg.GEMINI_MODELS) && cfg.GEMINI_MODELS.length ? cfg.GEMINI_MODELS : DEFAULT_MODELS;

    const snapshot = weather; // the data this answer is based on
    const body = createRequestBody(question, snapshot);

    for (const [index, model] of models.entries()) {
        const isLast = index === models.length - 1;
        let response;
        try {
            response = await postWithTimeout(API_ROOT + encodeURIComponent(model) + ':generateContent', apiKey, body,
                isLast ? LAST_TIMEOUT_MS : PRIMARY_TIMEOUT_MS);
        } catch (err) {
            if (err.status === 'timeout' && !isLast) {
                onProgress('The main AI model is busy, trying the backup model…');
                continue; // timeout on this model: use the single backup model
            }
            throw err;
        }
        if (response.ok) {
            const answer = extractAnswer(await response.json());
            return {
                answer,
                modelUsed: model,
                location: `${snapshot.current.name}, ${snapshot.current.sys.country}`,
                dataTime: formatTime(snapshot.fetchedAt, snapshot.current.timezone)
            };
        }
        const retryable = [429, 503].includes(response.status);
        if (!retryable || isLast) {
            throw new AiError(messageForStatus(response.status), response.status);
        }
        // 429/503 on this model: fall through to the single backup model.
        onProgress('The main AI model is busy, trying the backup model…');
    }
    throw new AiError('The AI assistant could not answer. Please try again.');
}

/**
 * Convert the model's plain text into safe HTML: escape everything first,
 * then allow only **bold**, *italic*, "- " bullet lists and paragraphs.
 */
export function answerToHtml(text, escapeHtml) {
    const lines = escapeHtml(text).split(/\r?\n/);
    let html = '';
    let inList = false;
    lines.forEach((raw) => {
        const line = raw.trim();
        const bullet = /^([-*•])\s+/.test(line);
        if (bullet) {
            if (!inList) { html += '<ul>'; inList = true; }
            html += `<li>${line.replace(/^([-*•])\s+/, '')}</li>`;
        } else {
            if (inList) { html += '</ul>'; inList = false; }
            if (line) html += `<p>${line}</p>`;
        }
    });
    if (inList) html += '</ul>';
    return html
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
        .replace(/(^|[^*])\*([^*\s][^*]*?)\*(?!\*)/g, '$1<em>$2</em>');
}
