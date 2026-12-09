/*
 * app.js
 * Entry point: connects the search form, the three tabs, loading feedback,
 * toasts and the AI assistant. Rendering lives in the *-view.js modules.
 */
import { fetchWeather, WeatherError } from './weather-api.js';
import { renderCurrent } from './current-view.js';
import { renderForecast, onForecastShown, initForecastControls } from './forecast-view.js';
import { setWeatherContext, hasWeatherContext, askWeatherQuestion, answerToHtml } from './ai-assistant.js';
import { escapeHtml } from './format.js';
import { BRAND_MARK } from './weather-icons.js';

const $ = (id) => document.getElementById(id);
const RECENT_KEY = 'skycast.recent';
const MAX_RECENT = 5;

let latest = null;       // latest successful weather result
let activeTab = 'now';
let searching = false;

/* -------------------------------------------------------------------------
 * Feedback helpers
 * ---------------------------------------------------------------------- */

async function toast(message, color = 'dark', icon = undefined) {
    const t = $('toast');
    t.message = message;
    t.color = color;
    t.icon = icon;
    await t.present();
}

function setLoading(isLoading, bars = '.load-bar:not(.ai-bar)') {
    document.querySelectorAll(bars).forEach((bar) => { bar.hidden = !isLoading; });
}

function setButtonBusy(button, busy) {
    button.disabled = busy;
    button.querySelector('.btn-spinner').hidden = !busy;
    button.querySelector('.btn-text').hidden = busy;
}

function showSearchMessage(text, kind) {
    const box = $('search-message');
    if (!text) { box.hidden = true; return; }
    const icon = kind === 'error' ? 'alert-circle' : 'checkmark-circle';
    box.className = `status-card ${kind}`;
    box.innerHTML = `<ion-icon name="${icon}" aria-hidden="true"></ion-icon><span>${escapeHtml(text)}</span>`;
    box.hidden = false;
}

/* -------------------------------------------------------------------------
 * Recent searches (stored on the phone with localStorage)
 * ---------------------------------------------------------------------- */

function getRecent() {
    try { return JSON.parse(localStorage.getItem(RECENT_KEY)) || []; } catch (e) { return []; }
}

function saveRecent(label) {
    const list = [label, ...getRecent().filter((x) => x.toLowerCase() !== label.toLowerCase())].slice(0, MAX_RECENT);
    localStorage.setItem(RECENT_KEY, JSON.stringify(list));
    renderRecent();
}

function renderRecent() {
    const list = getRecent();
    $('recent-row').hidden = list.length === 0;
    $('recent-chips').innerHTML = list.map((p) =>
        `<ion-chip data-place="${escapeHtml(p)}"><ion-icon name="time-outline" aria-hidden="true"></ion-icon><ion-label>${escapeHtml(p)}</ion-label></ion-chip>`
    ).join('');
}

/* -------------------------------------------------------------------------
 * Location display shared by all tabs
 * ---------------------------------------------------------------------- */

function updateLocationLabels() {
    const c = latest.current;
    const label = `${c.name}, ${c.sys.country}`;
    $('now-subtitle').textContent = label;
    document.querySelectorAll('.location-sub').forEach((el) => { el.textContent = label; });

    document.querySelectorAll('.need-search').forEach((el) => { el.hidden = true; });
    $('forecast-view').hidden = false;

    $('ai-context').classList.add('ready');
    $('ai-context-title').textContent = `Answering about ${label}`;
    $('ai-context-text').textContent =
        `Using the current weather and ${latest.forecast.list.length} forecast periods loaded at ${new Date(latest.fetchedAt * 1000).toLocaleTimeString('en-MY', { hour: 'numeric', minute: '2-digit' }).toUpperCase()} (your phone's time).`;
    $('ai-go-search').hidden = true;
}

/* -------------------------------------------------------------------------
 * Search
 * ---------------------------------------------------------------------- */

async function runSearch(where, { fromRefresh = false } = {}) {
    if (searching) return;
    searching = true;

    const button = $('search-btn');
    setButtonBusy(button, true);
    setLoading(true);
    showSearchMessage('');

    // First load: show skeleton placeholders instead of an empty page.
    if (!latest) {
        $('now-empty').hidden = true;
        $('now-skeleton').hidden = false;
    }

    try {
        const result = await fetchWeather(where);
        const previous = latest;
        latest = result;

        renderCurrent(result);
        renderForecast(result, activeTab === 'forecast');
        setWeatherContext(result);
        updateLocationLabels();

        $('now-skeleton').hidden = true;
        $('now-view').hidden = false;

        const label = `${result.current.name}, ${result.current.sys.country}`;
        saveRecent(label);

        // A new location means earlier AI answers no longer apply.
        const changedPlace = !previous || previous.current.id !== result.current.id;
        if (changedPlace) resetThread(label);

        toast(fromRefresh ? `Updated weather for ${label}` : `Showing live weather for ${label}`, 'success', 'checkmark-circle');
        $('place-input').value = '';
        document.activeElement && document.activeElement.blur && document.activeElement.blur();
        $('now-content').scrollToTop(300);
    } catch (err) {
        const message = err instanceof WeatherError ? err.message : 'Something went wrong while loading the weather. Please try again.';
        console.error(err);
        $('now-skeleton').hidden = true;
        if (!latest) $('now-empty').hidden = false;
        showSearchMessage(latest
            ? `${message} Still showing ${latest.current.name}.`
            : message, 'error');
        $('now-content').scrollToTop(300);
        toast('Weather request failed', 'danger', 'alert-circle');
    } finally {
        searching = false;
        setButtonBusy(button, false);
        setLoading(false);
    }
}

function searchFromInput() {
    const value = ($('place-input').value || '').trim();
    if (!value) {
        showSearchMessage('Please type the name of a town or city first.', 'error');
        $('place-input').setFocus();
        return;
    }
    if (value.length < 2) {
        showSearchMessage('Please type at least two letters.', 'error');
        return;
    }
    runSearch({ q: value });
}

/* -------------------------------------------------------------------------
 * AI assistant
 * ---------------------------------------------------------------------- */

function resetThread(label) {
    $('ai-thread').innerHTML = `
        <p class="thread-empty" id="ai-thread-empty">Ask anything about the weather in ${escapeHtml(label)}.
        Answers use only the data loaded in the app.</p>`;
    $('ai-chip-row').classList.remove('compact');
}

const SUGGESTED_QUESTIONS = new Set(
    [...document.querySelectorAll('#ai-suggestions ion-chip')].map((c) => c.dataset.q));

// Bring the start of a question/answer pair into view above the composer.
async function scrollThreadTo(pair) {
    const content = $('ask-content');
    const scroller = await content.getScrollElement();
    requestAnimationFrame(() => {
        const top = pair.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
        content.scrollToPoint(0, Math.max(0, top - 12), 300);
    });
}

async function askQuestion() {
    const askBtn = $('ai-ask');
    const textarea = $('ai-question');
    const question = (textarea.value || '').trim();

    if (!hasWeatherContext()) {
        toast('Search for a location first', 'warning', 'search');
        $('ai-context').classList.add('pulse');
        setTimeout(() => $('ai-context').classList.remove('pulse'), 900);
        return;
    }
    if (!question) {
        toast('Type a question or tap a suggestion', 'medium');
        textarea.setFocus();
        return;
    }

    setButtonBusy(askBtn, true);
    setLoading(true, '.ai-bar');

    // A typed question (not one of the suggestions) folds the suggestions into
    // one row that scrolls sideways, so the answers get more room.
    if (!SUGGESTED_QUESTIONS.has(question)) $('ai-chip-row').classList.add('compact');

    // Group the question and its answer together, newest at the bottom like a chat.
    const pair = document.createElement('div');
    pair.className = 'qa-pair';
    pair.innerHTML = `
        <div class="bubble question"><ion-icon name="person-circle" aria-hidden="true"></ion-icon><p>${escapeHtml(question)}</p></div>
        <div class="bubble answer loading">
            <div class="answer-head"><ion-icon name="sparkles" aria-hidden="true"></ion-icon>Weather assistant</div>
            <div class="typing"><span></span><span></span><span></span></div>
            <p class="loading-text">Reading the weather data for ${escapeHtml(latest.current.name)}…</p>
        </div>`;
    const empty = $('ai-thread-empty');
    if (empty) empty.remove();
    $('ai-thread').append(pair);
    scrollThreadTo(pair);
    const answerEl = pair.querySelector('.answer');
    textarea.value = '';

    try {
        const result = await askWeatherQuestion(question, (text) => {
            const note = answerEl.querySelector('.loading-text');
            if (note) note.textContent = text;
        });
        answerEl.classList.remove('loading');
        answerEl.innerHTML = `
            <div class="answer-head"><ion-icon name="sparkles" aria-hidden="true"></ion-icon>Weather assistant</div>
            <div class="answer-body">${answerToHtml(result.answer, escapeHtml)}</div>
            <div class="answer-meta">
                <ion-icon name="location" aria-hidden="true"></ion-icon>${escapeHtml(result.location)}
                · data loaded ${escapeHtml(result.dataTime)} local · ${escapeHtml(result.modelUsed)}
            </div>`;
        scrollThreadTo(pair);
    } catch (err) {
        console.error(err);
        answerEl.classList.remove('loading');
        answerEl.classList.add('error');
        answerEl.innerHTML = `
            <div class="answer-head"><ion-icon name="alert-circle" aria-hidden="true"></ion-icon>Could not get an answer</div>
            <p>${escapeHtml(err.message || 'Please try again.')}</p>
            <ion-button size="small" fill="outline" color="danger" class="retry-btn">
                <ion-icon slot="start" name="refresh" aria-hidden="true"></ion-icon>Try again
            </ion-button>`;
        answerEl.querySelector('.retry-btn').addEventListener('click', () => {
            pair.remove();
            textarea.value = question;
            askQuestion();
        });
        toast('AI request failed', 'danger', 'alert-circle');
    } finally {
        setButtonBusy(askBtn, false);
        setLoading(false, '.ai-bar');
    }
}

/* -------------------------------------------------------------------------
 * Start-up
 * ---------------------------------------------------------------------- */

function goToSearch() {
    $('tabs').select('now').then(() => setTimeout(() => $('place-input').setFocus(), 350));
}

function init() {
    // SkyCast logo next to the app name in every tab header and in the empty state
    document.querySelectorAll('.brand-mark, .brand-illustration').forEach((el) => { el.innerHTML = BRAND_MARK; });
    renderRecent();
    initForecastControls();

    $('search-form').addEventListener('submit', (e) => { e.preventDefault(); searchFromInput(); });
    $('place-input').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); searchFromInput(); }
    });

    const chipSearch = (e) => {
        const chip = e.target.closest('ion-chip');
        if (chip && chip.dataset.place) runSearch({ q: chip.dataset.place });
    };
    $('recent-chips').addEventListener('click', chipSearch);
    $('suggest-chips').addEventListener('click', chipSearch);

    $('refresher').addEventListener('ionRefresh', async (e) => {
        if (latest) await runSearch({ lat: latest.current.coord.lat, lon: latest.current.coord.lon }, { fromRefresh: true });
        else toast('Search for a location first', 'medium');
        e.target.complete();
    });

    $('see-forecast-btn').addEventListener('click', () => $('tabs').select('forecast'));
    document.querySelectorAll('.go-search-btn').forEach((b) => b.addEventListener('click', goToSearch));

    $('tabs').addEventListener('ionTabsDidChange', (e) => {
        activeTab = e.detail.tab;
        if (activeTab === 'forecast') onForecastShown();
    });

    $('ai-form').addEventListener('submit', (e) => { e.preventDefault(); askQuestion(); });
    $('ai-clear').addEventListener('click', () => { $('ai-question').value = ''; });
    $('ai-suggestions').addEventListener('click', (e) => {
        const chip = e.target.closest('ion-chip');
        if (!chip) return;
        $('ai-question').value = chip.dataset.q;
        askQuestion();
    });

    if (!window.APP_CONFIG) {
        showSearchMessage('js/config.js was not found. Copy config.example.js to config.js and add your API keys.', 'error');
    }
}

// Ionic components are custom elements; wait until the ones we call are defined.
Promise.all(['ion-tabs', 'ion-input', 'ion-toast'].map((t) => customElements.whenDefined(t))).then(init);
