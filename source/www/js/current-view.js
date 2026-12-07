/*
 * current-view.js
 * Renders the "Now" tab from the live Current Weather API response.
 */
import {
    formatTime, formatHour, formatLongDay, formatDuration, utcOffsetLabel, msToKmh,
    compass, capitalise, escapeHtml, conditionIcon, conditionTheme, isDayIcon
} from './format.js';

const $ = (id) => document.getElementById(id);

/** Build one weather tile. All values come from the live response. */
function tile({ icon, label, value, unit, note = '', meter = null, arrowDeg = null }) {
    const meterHtml = meter === null ? '' : `
        <div class="meter" aria-hidden="true"><div class="meter-fill" style="width:${Math.max(0, Math.min(100, meter))}%"></div></div>`;
    const arrowHtml = arrowDeg === null ? '' : `
        <ion-icon class="wind-arrow" name="arrow-down" style="transform: rotate(${arrowDeg}deg)" aria-hidden="true"></ion-icon>`;
    return `
        <div class="tile">
            <div class="tile-head">
                <ion-icon name="${icon}" aria-hidden="true"></ion-icon>
                <span>${escapeHtml(label)}</span>
            </div>
            <div class="tile-value">${escapeHtml(value)}<span class="tile-unit">${escapeHtml(unit)}</span>${arrowHtml}</div>
            ${meterHtml}
            <div class="tile-note">${escapeHtml(note)}</div>
        </div>`;
}

function humidityNote(h) {
    if (h >= 80) return 'Very humid';
    if (h >= 60) return 'Humid';
    if (h >= 30) return 'Comfortable';
    return 'Dry';
}

function feelsNote(temp, feels) {
    const diff = Math.round(feels - temp);
    if (diff >= 2) return `Warmer than actual by ${diff}°`;
    if (diff <= -2) return `Cooler than actual by ${Math.abs(diff)}°`;
    return 'Similar to actual';
}

function pressureNote(p) {
    if (p < 1000) return 'Low pressure';
    if (p > 1022) return 'High pressure';
    return 'Normal range';
}

function cloudNote(c) {
    if (c <= 10) return 'Clear sky';
    if (c <= 50) return 'Partly cloudy';
    if (c <= 84) return 'Mostly cloudy';
    return 'Overcast';
}

export function renderCurrent(data) {
    const c = data.current;
    const tz = c.timezone;
    const w = c.weather[0];
    const day = isDayIcon(w.icon);
    const nowUnix = data.fetchedAt;

    // ---- Hero summary -------------------------------------------------
    const country = c.sys && c.sys.country ? `, ${c.sys.country}` : '';
    $('cw-place').textContent = `${c.name}${country}`;
    $('cw-localtime').textContent = `${formatLongDay(nowUnix, tz)} · ${formatTime(nowUnix, tz)} local time (${utcOffsetLabel(tz)})`;
    $('cw-temp').textContent = Math.round(c.main.temp);
    $('cw-condition').textContent = capitalise(w.description);
    $('cw-range').textContent = `Feels like ${Math.round(c.main.feels_like)}°C · Min ${Math.round(c.main.temp_min)}° / Max ${Math.round(c.main.temp_max)}°`;
    $('cw-icon').setAttribute('name', conditionIcon(w.id, day));

    const hero = $('hero');
    hero.className = `hero ${conditionTheme(w.id, day)}`;

    // ---- Tiles ----------------------------------------------------------
    const tiles = [
        tile({
            icon: 'thermometer-outline', label: 'Feels like',
            value: Math.round(c.main.feels_like), unit: '°C',
            note: feelsNote(c.main.temp, c.main.feels_like)
        }),
        tile({
            icon: 'water-outline', label: 'Humidity',
            value: c.main.humidity, unit: '%', meter: c.main.humidity,
            note: humidityNote(c.main.humidity)
        }),
        tile({
            icon: 'navigate-outline', label: 'Wind',
            value: msToKmh(c.wind.speed), unit: ' km/h',
            // Arrow points the way the wind is blowing TO (meteorological degrees give where it comes FROM)
            arrowDeg: c.wind.deg,
            note: `From ${compass(c.wind.deg)} (${c.wind.deg}°)` + (c.wind.gust ? ` · gusts ${msToKmh(c.wind.gust)} km/h` : '')
        }),
        tile({
            icon: 'speedometer-outline', label: 'Pressure',
            value: c.main.pressure, unit: ' hPa',
            note: pressureNote(c.main.pressure)
        }),
        tile({
            icon: 'cloud-outline', label: 'Cloud cover',
            value: c.clouds.all, unit: '%', meter: c.clouds.all,
            note: cloudNote(c.clouds.all)
        }),
        tile({
            icon: 'eye-outline', label: 'Visibility',
            value: c.visibility !== undefined ? (c.visibility / 1000).toFixed(c.visibility >= 10000 ? 0 : 1) : '-',
            unit: ' km',
            note: c.visibility >= 10000 ? 'Clear view (10 km is the maximum reported)' : 'Reduced visibility'
        })
    ];

    if (c.rain && (c.rain['1h'] !== undefined)) {
        tiles.push(tile({
            icon: 'rainy-outline', label: 'Rain (last hour)',
            value: c.rain['1h'], unit: ' mm', note: 'Measured precipitation'
        }));
    }
    $('cw-tiles').innerHTML = tiles.join('');

    // ---- Sunrise / sunset in the location's local time ----------------
    const rise = c.sys.sunrise;
    const set = c.sys.sunset;
    $('cw-sunrise').textContent = formatTime(rise, tz);
    $('cw-sunset').textContent = formatTime(set, tz);

    let progress;
    let daylightText;
    if (nowUnix < rise) {
        progress = 0;
        daylightText = `Day length ${formatDuration(set - rise)} · sunrise in ${formatDuration(rise - nowUnix)}`;
    } else if (nowUnix > set) {
        progress = 100;
        daylightText = `Day length ${formatDuration(set - rise)} · the sun has set`;
    } else {
        progress = ((nowUnix - rise) / (set - rise)) * 100;
        daylightText = `Day length ${formatDuration(set - rise)} · ${formatDuration(set - nowUnix)} of daylight left`;
    }
    $('cw-daylight-fill').style.width = `${progress}%`;
    $('cw-daylight').textContent = daylightText;

    // ---- Next 24 hours (first 8 forecast records) ----------------------
    const ftz = data.forecast.city.timezone;
    $('cw-hours').innerHTML = data.forecast.list.slice(0, 8).map((r) => {
        const pop = Math.round((r.pop || 0) * 100);
        return `
            <div class="hour-card">
                <span class="hour-time">${formatHour(r.dt, ftz)}</span>
                <ion-icon name="${conditionIcon(r.weather[0].id, isDayIcon(r.weather[0].icon))}" aria-hidden="true"></ion-icon>
                <span class="hour-temp">${Math.round(r.main.temp)}°</span>
                <span class="hour-pop${pop >= 50 ? ' high' : ''}" title="Chance of precipitation">
                    <ion-icon name="water" aria-hidden="true"></ion-icon>${pop}%
                </span>
            </div>`;
    }).join('');

    $('cw-source').textContent =
        `Live data from OpenWeatherMap · observed ${formatTime(c.dt, tz)} local time · lat ${c.coord.lat}, lon ${c.coord.lon}`;
}
