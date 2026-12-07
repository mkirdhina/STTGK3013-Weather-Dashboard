/*
 * format.js
 * Small helpers for formatting OpenWeatherMap values for display.
 *
 * Time zones: OpenWeatherMap gives times as Unix seconds (UTC) plus the
 * location's offset from UTC in seconds ("timezone"). Adding the offset and
 * then formatting in UTC gives the wall-clock time AT THE SEARCHED LOCATION,
 * not the time zone of the phone.
 */

/** Unix seconds + offset -> Date whose UTC fields hold the location's local time. */
export function toLocalDate(unixSeconds, offsetSeconds) {
    return new Date((unixSeconds + offsetSeconds) * 1000);
}

/** "7:05 AM" */
export function formatTime(unixSeconds, offsetSeconds) {
    return toLocalDate(unixSeconds, offsetSeconds).toLocaleTimeString('en-MY', {
        hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'UTC'
    }).toUpperCase();
}

/** "3 PM" (compact, for chart axes and the hourly strip) */
export function formatHour(unixSeconds, offsetSeconds) {
    return toLocalDate(unixSeconds, offsetSeconds).toLocaleTimeString('en-MY', {
        hour: 'numeric', hour12: true, timeZone: 'UTC'
    }).toUpperCase();
}

/** "Mon 8 Dec" */
export function formatDay(unixSeconds, offsetSeconds) {
    return toLocalDate(unixSeconds, offsetSeconds).toLocaleDateString('en-GB', {
        weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC'
    });
}

/** "Monday, 8 December" */
export function formatLongDay(unixSeconds, offsetSeconds) {
    return toLocalDate(unixSeconds, offsetSeconds).toLocaleDateString('en-GB', {
        weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC'
    });
}

/** "Mon" */
export function formatWeekday(unixSeconds, offsetSeconds) {
    return toLocalDate(unixSeconds, offsetSeconds).toLocaleDateString('en-GB', {
        weekday: 'short', timeZone: 'UTC'
    });
}

/** "2026-12-08" (local calendar date at the location; used to group forecast records by day) */
export function localDateKey(unixSeconds, offsetSeconds) {
    return toLocalDate(unixSeconds, offsetSeconds).toISOString().slice(0, 10);
}

/** "2026-12-08 15:00" (local time, used in the AI context) */
export function localDateTimeText(unixSeconds, offsetSeconds) {
    return toLocalDate(unixSeconds, offsetSeconds).toISOString().slice(0, 16).replace('T', ' ');
}

/** 28800 -> "UTC+08:00" */
export function utcOffsetLabel(offsetSeconds) {
    const sign = offsetSeconds >= 0 ? '+' : '-';
    const abs = Math.abs(offsetSeconds);
    const h = String(Math.floor(abs / 3600)).padStart(2, '0');
    const m = String(Math.floor((abs % 3600) / 60)).padStart(2, '0');
    return `UTC${sign}${h}:${m}`;
}

/** 12h 5m */
export function formatDuration(seconds) {
    const h = Math.floor(seconds / 3600);
    const m = Math.round((seconds % 3600) / 60);
    return `${h} h ${m} min`;
}

/** metres per second -> kilometres per hour (rounded) */
export function msToKmh(ms) {
    return Math.round(ms * 3.6);
}

/** 0-360 degrees -> 16-point compass label */
export function compass(deg) {
    const points = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE',
        'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
    return points[Math.round(((deg % 360) / 22.5)) % 16];
}

/** "light rain" -> "Light rain" */
export function capitalise(text) {
    return text ? text.charAt(0).toUpperCase() + text.slice(1) : '';
}

/** Escape text before putting it into innerHTML. */
export function escapeHtml(value) {
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

/**
 * Map an OpenWeatherMap condition code to a local Ionicons name.
 * Codes: https://openweathermap.org/weather-conditions
 */
export function conditionIcon(code, isDay = true) {
    if (code >= 200 && code < 300) return 'thunderstorm';
    if (code >= 300 && code < 400) return 'rainy';
    if (code >= 500 && code < 600) return 'rainy';
    if (code >= 600 && code < 700) return 'snow';
    if (code >= 700 && code < 800) return 'water'; // mist, haze, fog, dust
    if (code === 800) return isDay ? 'sunny' : 'moon';
    if (code === 801 || code === 802) return isDay ? 'partly-sunny' : 'cloudy-night';
    return 'cloudy'; // 803, 804
}

/** Theme class for the hero card background, chosen from the condition and day/night. */
export function conditionTheme(code, isDay = true) {
    if (!isDay) return 'theme-night';
    if (code >= 200 && code < 600) return 'theme-rain';
    if (code >= 600 && code < 700) return 'theme-snow';
    if (code >= 700 && code < 800) return 'theme-mist';
    if (code === 800 || code === 801) return 'theme-clear';
    return 'theme-cloud';
}

/** OpenWeatherMap icon codes end in "d" (day) or "n" (night). */
export function isDayIcon(iconCode) {
    return !iconCode || iconCode.endsWith('d');
}
