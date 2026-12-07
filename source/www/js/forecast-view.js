/*
 * forecast-view.js
 * Five-day forecast: daily overview, a Chart.js chart of EVERY three-hour
 * record (normally 40) and an accordion listing every record by day.
 */
import {
    formatHour, formatTime, formatDay, formatWeekday, localDateKey, utcOffsetLabel,
    msToKmh, capitalise, escapeHtml, conditionIcon, isDayIcon
} from './format.js';

const $ = (id) => document.getElementById(id);
const POINT_WIDTH = 56;   // horizontal pixels per 3-hour record, keeps labels readable on phones
const CHART_HEIGHT = 250;

let chart = null;
let data = null;
let metric = 'temp';
let zoom = 'detail';      // 'detail' = scroll sideways, 'all' = whole period fits the screen
let dayStartIndex = {};   // dateKey -> index of first record of that day

/* -------------------------------------------------------------------------
 * Chart.js plugins (small and local)
 * ---------------------------------------------------------------------- */

/** Writes the value above each point/bar of the first dataset, so no y-axis is needed while scrolling. */
const valueLabelPlugin = {
    id: 'valueLabels',
    afterDatasetsDraw(c, args, opts) {
        const meta = c.getDatasetMeta(0);
        if (opts.display === false || !meta || meta.hidden) return;
        const ctx = c.ctx;
        ctx.save();
        ctx.font = '600 11px system-ui, -apple-system, Roboto, sans-serif';
        ctx.fillStyle = '#1e293b';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        meta.data.forEach((el, i) => {
            const v = c.data.datasets[0].data[i];
            if (v === null || v === undefined) return;
            ctx.fillText(`${v}${opts.suffix || ''}`, el.x, el.y - 6);
        });
        ctx.restore();
    }
};

/** Light vertical line and day name where a new local day starts. */
const dayDividerPlugin = {
    id: 'dayDividers',
    beforeDatasetsDraw(c, args, opts) {
        const starts = opts.starts || [];
        const { ctx, chartArea } = c;
        const x = c.scales.x;
        ctx.save();
        ctx.font = '700 12px system-ui, -apple-system, Roboto, sans-serif';
        const xs = starts.map(({ index }) =>
            index === 0 ? chartArea.left : (x.getPixelForValue(index) + x.getPixelForValue(index - 1)) / 2);
        starts.forEach(({ index, label }, i) => {
            const px = xs[i];
            if (index !== 0) {
                ctx.strokeStyle = 'rgba(29, 78, 216, 0.25)';
                ctx.setLineDash([4, 4]);
                ctx.beginPath();
                ctx.moveTo(px, chartArea.top - 18);
                ctx.lineTo(px, chartArea.bottom);
                ctx.stroke();
            }
            // Skip a label that would run into the next day's label (e.g. a day with one record).
            const room = (i + 1 < xs.length ? xs[i + 1] : c.width) - px;
            if (ctx.measureText(label).width + 10 > room) return;
            ctx.setLineDash([]);
            ctx.fillStyle = '#1d4ed8';
            ctx.textAlign = 'left';
            ctx.textBaseline = 'top';
            ctx.fillText(label, px + 6, chartArea.top - 22);
        });
        ctx.restore();
    }
};

/* -------------------------------------------------------------------------
 * Chart configuration for each measurement
 * ---------------------------------------------------------------------- */

function metricConfig(list) {
    const pct = (v) => Math.round((v || 0) * 100);
    switch (metric) {
        case 'rain':
            return {
                title: 'Chance of rain (%) and rain amount (mm)',
                suffix: '%',
                axisUnit: '%',
                legend: [['#2563eb', 'Chance of precipitation (%)', 'bar'], ['#0f766e', 'Rain in 3 hours (mm)', 'line']],
                datasets: [
                    {
                        type: 'bar', label: 'Chance of precipitation', data: list.map((r) => pct(r.pop)),
                        backgroundColor: 'rgba(37, 99, 235, 0.55)', borderRadius: 6, yAxisID: 'y', maxBarThickness: 26
                    },
                    {
                        type: 'line', label: 'Rain', data: list.map((r) => (r.rain && r.rain['3h']) ? r.rain['3h'] : 0),
                        borderColor: '#0f766e', backgroundColor: '#0f766e', pointRadius: 2, borderWidth: 2,
                        tension: 0.3, yAxisID: 'y2'
                    }
                ],
                y: { min: 0, max: 115 },
                y2: { min: 0, suggestedMax: 5 },
                tooltip: (i) => [`Chance of rain: ${pct(list[i].pop)}%`,
                    `Rain: ${(list[i].rain && list[i].rain['3h']) ? list[i].rain['3h'] : 0} mm in 3 h`,
                    capitalise(list[i].weather[0].description)]
            };
        case 'humidity':
            return {
                title: 'Relative humidity (%)',
                suffix: '%',
                axisUnit: '%',
                legend: [['#7c3aed', 'Humidity (%)', 'line']],
                datasets: [{
                    type: 'line', label: 'Humidity', data: list.map((r) => r.main.humidity),
                    borderColor: '#7c3aed', backgroundColor: 'rgba(124, 58, 237, 0.12)', fill: true,
                    pointRadius: 3, borderWidth: 2.5, tension: 0.35, yAxisID: 'y'
                }],
                y: { min: 0, max: 112 },
                tooltip: (i) => [`Humidity: ${list[i].main.humidity}%`, `Cloud cover: ${list[i].clouds.all}%`]
            };
        case 'wind':
            return {
                title: 'Wind speed and gusts (km/h)',
                suffix: '',
                axisUnit: '',
                legend: [['#0891b2', 'Wind speed (km/h)', 'line'], ['#94a3b8', 'Gusts (km/h)', 'dash']],
                datasets: [
                    {
                        type: 'line', label: 'Wind', data: list.map((r) => msToKmh(r.wind.speed)),
                        borderColor: '#0891b2', backgroundColor: 'rgba(8, 145, 178, 0.12)', fill: true,
                        pointRadius: 3, borderWidth: 2.5, tension: 0.35, yAxisID: 'y'
                    },
                    {
                        type: 'line', label: 'Gusts', data: list.map((r) => msToKmh(r.wind.gust || r.wind.speed)),
                        borderColor: '#94a3b8', borderDash: [5, 4], pointRadius: 0, borderWidth: 2,
                        tension: 0.35, yAxisID: 'y'
                    }
                ],
                y: { min: 0, grace: '25%' },
                tooltip: (i) => [`Wind: ${msToKmh(list[i].wind.speed)} km/h`,
                    `Gusts: ${msToKmh(list[i].wind.gust || list[i].wind.speed)} km/h`]
            };
        default:
            return {
                title: 'Temperature (°C)',
                suffix: '°',
                axisUnit: '°',
                legend: [['#ea580c', 'Temperature (°C)', 'line'], ['#f59e0b', 'Feels like (°C)', 'dash']],
                datasets: [
                    {
                        type: 'line', label: 'Temperature', data: list.map((r) => Math.round(r.main.temp)),
                        borderColor: '#ea580c', backgroundColor: 'rgba(234, 88, 12, 0.12)', fill: true,
                        pointRadius: 3, pointBackgroundColor: '#ea580c', borderWidth: 2.5, tension: 0.35, yAxisID: 'y'
                    },
                    {
                        type: 'line', label: 'Feels like', data: list.map((r) => Math.round(r.main.feels_like)),
                        borderColor: '#f59e0b', borderDash: [5, 4], pointRadius: 0, borderWidth: 2,
                        tension: 0.35, yAxisID: 'y'
                    }
                ],
                y: { grace: '22%' },
                tooltip: (i) => [`Temperature: ${list[i].main.temp.toFixed(1)}°C`,
                    `Feels like: ${list[i].main.feels_like.toFixed(1)}°C`,
                    capitalise(list[i].weather[0].description)]
            };
    }
}

function drawChart() {
    if (!data) return;
    const list = data.forecast.list;
    const tz = data.forecast.city.timezone;
    const cfg = metricConfig(list);

    const all = zoom === 'all';

    // Detailed view: width grows with the number of records and the wrapper scrolls sideways.
    // Whole-period view: every record is squeezed into the visible width.
    const scroller = $('fc-chart-scroll');
    const width = all ? scroller.clientWidth : Math.max(scroller.clientWidth, list.length * POINT_WIDTH);
    const box = $('fc-chart-box');
    box.style.width = `${width}px`;
    box.style.height = `${CHART_HEIGHT}px`;

    const labels = list.map((r) => formatHour(r.dt, tz));
    const starts = [];
    let lastKey = null;
    list.forEach((r, i) => {
        const key = localDateKey(r.dt, tz);
        if (key !== lastKey) {
            const day = formatDay(r.dt, tz);
            starts.push({ index: i, label: all ? day.split(' ').slice(0, 2).join(' ') : day });
            lastKey = key;
        }
    });

    const datasets = all
        ? cfg.datasets.map((d) => Object.assign({}, d, d.type === 'line' ? { pointRadius: 0, borderWidth: 2 } : { maxBarThickness: 5, borderRadius: 2 }))
        : cfg.datasets;

    $('fc-chart-title').textContent = cfg.title;
    $('fc-help').innerHTML = all
        ? `All <strong>${list.length}</strong> three-hour periods in time order. Switch to <em>Detailed</em> to read each value.`
        : `Swipe the chart sideways to see all <strong>${list.length}</strong> three-hour periods. Tap a point for details.`;
    $('fc-legend').innerHTML = cfg.legend.map(([color, text, kind]) =>
        `<span class="legend-item"><i class="swatch ${kind}" style="--c:${color}"></i>${escapeHtml(text)}</span>`).join('');

    if (chart) chart.destroy();
    chart = new Chart($('fc-chart'), {
        type: 'line',
        data: { labels, datasets },
        plugins: [valueLabelPlugin, dayDividerPlugin],
        options: {
            responsive: true,
            maintainAspectRatio: false,
            animation: { duration: 450 },
            layout: { padding: { top: 30, left: 4, right: all ? 6 : 12 } },
            interaction: { mode: 'index', intersect: false },
            scales: {
                x: {
                    offset: true,
                    grid: { display: false },
                    ticks: { display: !all, color: '#334155', font: { size: 11, weight: '600' }, maxRotation: 0, autoSkip: false }
                },
                y: Object.assign({
                    display: true,
                    grid: { color: 'rgba(148, 163, 184, 0.18)' },
                    border: { display: false },
                    ticks: {
                        display: all,
                        color: '#475569',
                        font: { size: 10 },
                        maxTicksLimit: 6,
                        callback: (v) => (cfg.suffix === '%' && v > 100) ? '' : `${v}${cfg.axisUnit}`
                    }
                }, cfg.y),
                y2: Object.assign({
                    // Rain amount gets its own right-hand axis in the whole-period view.
                    display: all && metric === 'rain',
                    position: 'right',
                    grid: { display: false },
                    border: { display: false },
                    ticks: { color: '#0f766e', font: { size: 10 }, maxTicksLimit: 5, callback: (v) => `${v} mm` }
                }, cfg.y2 || {})
            },
            plugins: {
                legend: { display: false },
                valueLabels: { suffix: cfg.suffix, display: !all },
                dayDividers: { starts },
                tooltip: {
                    backgroundColor: 'rgba(15, 23, 42, 0.92)',
                    padding: 10,
                    titleFont: { size: 13, weight: '700' },
                    bodyFont: { size: 12 },
                    displayColors: false,
                    callbacks: {
                        title: (items) => {
                            const r = list[items[0].dataIndex];
                            return `${formatDay(r.dt, tz)}, ${formatTime(r.dt, tz)}`;
                        },
                        label: () => '',
                        afterBody: (items) => cfg.tooltip(items[0].dataIndex)
                    }
                }
            }
        }
    });
}

/* -------------------------------------------------------------------------
 * Daily overview and the 3-hour record list
 * ---------------------------------------------------------------------- */

function groupByDay(list, tz) {
    const days = [];
    const map = {};
    list.forEach((r, index) => {
        const key = localDateKey(r.dt, tz);
        if (!map[key]) {
            map[key] = { key, records: [], firstIndex: index };
            days.push(map[key]);
        }
        map[key].records.push(r);
    });
    return days;
}

/** Pick the record nearest local midday to represent the day's condition. */
function representative(records, tz) {
    let best = records[0];
    let bestGap = 99;
    records.forEach((r) => {
        const hour = new Date((r.dt + tz) * 1000).getUTCHours();
        const gap = Math.abs(hour - 13);
        if (gap < bestGap) { best = r; bestGap = gap; }
    });
    return best;
}

function renderDays(days, tz, todayKey) {
    $('fc-days').innerHTML = days.map((d) => {
        const temps = d.records.map((r) => r.main.temp);
        const max = Math.round(Math.max(...temps));
        const min = Math.round(Math.min(...temps));
        const pop = Math.round(Math.max(...d.records.map((r) => r.pop || 0)) * 100);
        const rep = representative(d.records, tz);
        const name = d.key === todayKey ? 'Today' : formatWeekday(d.records[0].dt, tz);
        const date = formatDay(d.records[0].dt, tz).split(' ').slice(1).join(' ');
        return `
            <button class="day-card" type="button" data-key="${d.key}" aria-label="Show ${name} in the chart">
                <span class="day-name">${escapeHtml(name)}</span>
                <span class="day-date">${escapeHtml(date)}</span>
                <ion-icon name="${conditionIcon(rep.weather[0].id, true)}" aria-hidden="true"></ion-icon>
                <span class="day-temps"><strong>${max}°</strong> ${min}°</span>
                <span class="day-pop${pop >= 50 ? ' high' : ''}"><ion-icon name="water" aria-hidden="true"></ion-icon>${pop}%</span>
                <span class="day-count">${d.records.length} × 3 h</span>
            </button>`;
    }).join('');
}

function renderAccordion(days, tz, todayKey) {
    $('fc-accordion').innerHTML = days.map((d) => {
        const temps = d.records.map((r) => r.main.temp);
        const name = d.key === todayKey ? `Today, ${formatDay(d.records[0].dt, tz)}` : formatDay(d.records[0].dt, tz);
        const rows = d.records.map((r) => {
            const pop = Math.round((r.pop || 0) * 100);
            const rain = r.rain && r.rain['3h'] ? ` · ${r.rain['3h']} mm` : '';
            return `
                <div class="rec-row">
                    <span class="rec-time">${formatTime(r.dt, tz)}</span>
                    <span class="rec-cond">
                        <ion-icon name="${conditionIcon(r.weather[0].id, isDayIcon(r.weather[0].icon))}" aria-hidden="true"></ion-icon>
                        ${escapeHtml(capitalise(r.weather[0].description))}
                    </span>
                    <span class="rec-temp">${Math.round(r.main.temp)}°C</span>
                    <span class="rec-extra">
                        <span class="${pop >= 50 ? 'high' : ''}">Rain ${pop}%${rain}</span>
                        <span>Wind ${msToKmh(r.wind.speed)} km/h · Hum. ${r.main.humidity}%</span>
                    </span>
                </div>`;
        }).join('');
        return `
            <ion-accordion value="${d.key}">
                <ion-item slot="header" lines="none">
                    <ion-label>
                        <h3>${escapeHtml(name)}</h3>
                        <p>${Math.round(Math.min(...temps))}° to ${Math.round(Math.max(...temps))}°C · ${d.records.length} ${d.records.length === 1 ? 'period' : 'periods'}</p>
                    </ion-label>
                </ion-item>
                <div class="rec-list" slot="content">${rows}</div>
            </ion-accordion>`;
    }).join('');
}

/* -------------------------------------------------------------------------
 * Public API
 * ---------------------------------------------------------------------- */

export function renderForecast(newData, isVisible) {
    data = newData;
    const list = data.forecast.list;
    const tz = data.forecast.city.timezone;
    const todayKey = localDateKey(data.fetchedAt, tz);
    const days = groupByDay(list, tz);

    dayStartIndex = {};
    days.forEach((d) => { dayStartIndex[d.key] = d.firstIndex; });

    const first = list[0];
    const last = list[list.length - 1];
    $('fc-range').textContent =
        `${list.length} three-hour periods · ${formatDay(first.dt, tz)} ${formatTime(first.dt, tz)} to ${formatDay(last.dt, tz)} ${formatTime(last.dt, tz)} (${utcOffsetLabel(tz)})`;

    renderDays(days, tz, todayKey);
    renderAccordion(days, tz, todayKey);

    const city = data.forecast.city;
    $('fc-source').textContent =
        `Live 5 Day / 3 Hour Forecast from OpenWeatherMap for ${city.name}${city.country ? ', ' + city.country : ''}. Times are local to the location.`;

    $('fc-chart-scroll').scrollLeft = 0;
    if (isVisible) drawChart();
}

/** Called when the Forecast tab becomes visible (Chart.js needs a visible canvas to size itself). */
export function onForecastShown() {
    // Redraw every time the tab appears: while the tab is hidden its canvas has no size, and
    // on Android WebView a simple chart.resize() can leave the canvas blank.
    if (data) requestAnimationFrame(() => drawChart());
}

export function initForecastControls() {
    $('fc-metric').addEventListener('ionChange', (e) => {
        metric = e.detail.value;
        drawChart();
    });

    $('fc-zoom').addEventListener('ionChange', (e) => {
        zoom = e.detail.value;
        $('fc-chart-scroll').scrollLeft = 0;
        drawChart();
    });

    // Tap a day card to scroll the chart to that day and open its record list.
    $('fc-days').addEventListener('click', (e) => {
        const card = e.target.closest('.day-card');
        if (!card || !data) return;
        const index = dayStartIndex[card.dataset.key] || 0;
        if (zoom === 'all') {           // jump back to the detailed, scrollable view
            zoom = 'detail';
            $('fc-zoom').value = 'detail';
            drawChart();
        }
        $('fc-chart-scroll').scrollTo({ left: Math.max(0, index * POINT_WIDTH - 8), behavior: 'smooth' });
        document.querySelectorAll('.day-card').forEach((el) => el.classList.toggle('active', el === card));
        $('fc-accordion').value = card.dataset.key;
    });

    window.addEventListener('resize', () => { if (chart && data) drawChart(); });
}
