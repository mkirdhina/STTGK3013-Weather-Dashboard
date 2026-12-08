/*
 * weather-icons.js
 * Colour weather icons (inline SVG) chosen from the OpenWeatherMap condition
 * code, so each condition is recognisable by shape AND colour:
 *
 *   800 clear          warm yellow/orange sun (moon at night)
 *   801 few clouds     sun with a small light-blue cloud
 *   802 scattered      white cloud with a blue outline, sun peeking out
 *   803 broken         two grey-blue clouds (no sun)
 *   804 overcast       two darker slate clouds
 *   3xx drizzle        light-blue cloud with small light drops
 *   5xx rain/showers   blue cloud with blue raindrops
 *   2xx thunderstorm   dark grey cloud with yellow lightning
 *   6xx snow           pale blue/white cloud with snowflakes
 *   7xx mist/haze/fog  soft grey cloud with fog lines
 *
 * Condition codes: https://openweathermap.org/weather-conditions
 */

// Shared palette (kept small so the app stays cohesive)
const C = {
    sun: '#fbbf24', sunEdge: '#f59e0b', ray: '#fb923c',
    moon: '#e0e7ff', moonEdge: '#a5b4fc', star: '#fde68a',
    white: '#ffffff', paleBlue: '#e0f2fe', skyEdge: '#38bdf8',
    blueCloud: '#60a5fa', blueEdge: '#2563eb', drop: '#2563eb', lightDrop: '#38bdf8',
    grey1: '#cbd5e1', grey1Edge: '#94a3b8', grey2: '#94a3b8', grey2Edge: '#64748b',
    slate: '#64748b', slateEdge: '#475569', storm: '#475569', stormEdge: '#334155',
    bolt: '#facc15', boltEdge: '#ca8a04', snow: '#7dd3fc', fog: '#94a3b8'
};

/* ---------- building blocks (64 × 64 view box) ---------- */

function sun(cx, cy, r) {
    const rays = [];
    for (let i = 0; i < 8; i++) {
        const a = (Math.PI / 4) * i;
        const x1 = cx + Math.cos(a) * (r + 4);
        const y1 = cy + Math.sin(a) * (r + 4);
        const x2 = cx + Math.cos(a) * (r + 9);
        const y2 = cy + Math.sin(a) * (r + 9);
        rays.push(`<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"/>`);
    }
    return `<g stroke="${C.ray}" stroke-width="3" stroke-linecap="round">${rays.join('')}</g>` +
        `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${C.sun}" stroke="${C.sunEdge}" stroke-width="2"/>`;
}

function moon(cx, cy, r) {
    // Crescent: a circle with a second circle cut out using a mask
    const id = `m${Math.round(cx)}${Math.round(cy)}${r}`;
    return `<mask id="${id}"><rect width="64" height="64" fill="#fff"/><circle cx="${cx + r * 0.55}" cy="${cy - r * 0.4}" r="${r * 0.85}" fill="#000"/></mask>` +
        `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${C.moon}" stroke="${C.moonEdge}" stroke-width="2" mask="url(#${id})"/>`;
}

function stars() {
    return `<g fill="${C.star}"><circle cx="50" cy="12" r="2"/><circle cx="56" cy="24" r="1.4"/><circle cx="42" cy="6" r="1.2"/></g>`;
}

/** Cloud shape; (x, y) is the top-left of a 44 × 26 cloud, s scales it. */
function cloud(x, y, s, fill, edge) {
    return `<path transform="translate(${x} ${y}) scale(${s})" fill="${fill}" stroke="${edge}" stroke-width="${(2.2 / s).toFixed(2)}" stroke-linejoin="round"
        d="M10 26h25a9 9 0 0 0 .6-18 12.5 12.5 0 0 0-23.6-2.6A10.4 10.4 0 0 0 10 26z"/>`;
}

function drops(color, xs, y, len = 7) {
    return `<g stroke="${color}" stroke-width="3" stroke-linecap="round">` +
        xs.map((x, i) => `<line x1="${x}" y1="${y + (i % 2) * 3}" x2="${x - 3}" y2="${y + (i % 2) * 3 + len}"/>`).join('') + '</g>';
}

function flakes(xs, y) {
    return `<g fill="${C.snow}">` + xs.map((x, i) => `<circle cx="${x}" cy="${y + (i % 2) * 5}" r="2.6"/>`).join('') + '</g>';
}

function bolt() {
    return `<path d="M33 38l-7 12h6l-3 10 10-14h-6l4-8z" fill="${C.bolt}" stroke="${C.boltEdge}" stroke-width="1.5" stroke-linejoin="round"/>`;
}

function fogLines() {
    return `<g stroke="${C.fog}" stroke-width="3" stroke-linecap="round">` +
        '<line x1="10" y1="47" x2="46" y2="47"/><line x1="16" y1="54" x2="54" y2="54"/><line x1="8" y1="61" x2="38" y2="61"/></g>';
}

/* ---------- condition -> artwork ---------- */

function artwork(code, isDay) {
    const light = isDay ? sun : moon;
    if (code >= 200 && code < 300) {          // thunderstorm
        return cloud(6, 10, 1.15, C.storm, C.stormEdge) + bolt() + drops(C.lightDrop, [18, 48], 44, 6);
    }
    if (code >= 300 && code < 400) {          // drizzle
        return cloud(8, 10, 1.1, C.paleBlue, C.skyEdge) + drops(C.lightDrop, [20, 30, 40, 50], 44, 5);
    }
    if (code >= 500 && code < 600) {          // rain and showers
        if (code === 511) {                   // freezing rain: rain + ice
            return cloud(8, 10, 1.1, C.blueCloud, C.blueEdge) + drops(C.drop, [22, 42], 44) + flakes([32, 52], 48);
        }
        return cloud(8, 10, 1.1, C.blueCloud, C.blueEdge) + drops(C.drop, [20, 30, 40, 50], 44);
    }
    if (code >= 600 && code < 700) {          // snow
        return cloud(8, 10, 1.1, C.white, C.snow) + flakes([20, 30, 40, 50], 48);
    }
    if (code >= 700 && code < 800) {          // mist, smoke, haze, dust, fog
        return cloud(10, 8, 1.0, C.grey1, C.grey1Edge) + fogLines();
    }
    if (code === 800) {                       // clear sky
        return isDay ? sun(32, 32, 13) : moon(30, 32, 16) + stars();
    }
    if (code === 801) {                       // few clouds: mostly sun
        return light(24, 24, 11) + cloud(22, 32, 0.85, C.paleBlue, C.skyEdge);
    }
    if (code === 802) {                       // scattered clouds: cloud in front, sun peeking
        return light(40, 20, 9) + cloud(4, 22, 1.15, C.white, C.blueCloud);
    }
    if (code === 803) {                       // broken clouds: grey-blue double cloud
        return cloud(18, 10, 0.95, C.grey2, C.grey2Edge) + cloud(4, 24, 1.1, C.grey1, C.grey1Edge);
    }
    // 804 overcast: darker slate double cloud
    return cloud(18, 10, 0.95, C.slateEdge, C.stormEdge) + cloud(4, 24, 1.1, C.slate, C.slateEdge);
}

/** Short text label for screen readers. */
function label(code, isDay) {
    if (code >= 200 && code < 300) return 'Thunderstorm';
    if (code >= 300 && code < 400) return 'Drizzle';
    if (code >= 500 && code < 600) return 'Rain';
    if (code >= 600 && code < 700) return 'Snow';
    if (code >= 700 && code < 800) return 'Mist or haze';
    if (code === 800) return isDay ? 'Clear sky' : 'Clear night';
    if (code === 801) return 'Few clouds';
    if (code === 802) return 'Scattered clouds';
    if (code === 803) return 'Broken clouds';
    return 'Overcast';
}

/**
 * @param {number} code   OpenWeatherMap weather[0].id
 * @param {boolean} isDay true for a "d" icon code, false for "n"
 * @param {string} cls    extra CSS class for sizing (e.g. "wx-hero")
 * @returns {string} HTML for an inline SVG icon
 */
export function weatherIcon(code, isDay = true, cls = '') {
    return `<span class="wx-icon ${cls}" role="img" aria-label="${label(code, isDay)}">` +
        `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${artwork(code, isDay)}</svg></span>`;
}

/** Small SkyCast logo (sun behind a cloud), used next to the app name. */
export const BRAND_MARK =
    `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${sun(40, 22, 10)}${cloud(4, 24, 1.15, C.white, C.blueEdge)}</svg>`;
