/*
 * API key configuration (template).
 *
 * 1. Copy this file to "config.js" in the same folder.
 * 2. Paste your own keys between the quotes.
 * 3. Run "npx cap sync android" again before building the APK.
 *
 * config.js is listed in .gitignore so real keys are never pushed to GitHub.
 * Keys placed in browser JavaScript can still be read by anyone who has the
 * app, so use free classroom keys and delete them after the course.
 */
window.APP_CONFIG = {
    // https://home.openweathermap.org/api_keys (free plan works; new keys can take up to 2 hours to activate)
    OPENWEATHER_API_KEY: 'PASTE_OPENWEATHERMAP_KEY_HERE',

    // https://aistudio.google.com/apikey
    GEMINI_API_KEY: 'PASTE_GEMINI_KEY_HERE',

    // Primary model first, then one backup used only after HTTP 429 or 503
    // (the bounded fallback policy from the course AI lessons).
    GEMINI_MODELS: ['gemini-3.8-flash', 'gemini-3.5-flash-lite']
};
