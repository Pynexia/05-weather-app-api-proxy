export const DEFAULTS = Object.freeze({
  PORT: 3004,
  GEOCODING_BASE_URL: 'https://geocoding-api.open-meteo.com',
  FORECAST_BASE_URL: 'https://api.open-meteo.com',
  UPSTREAM_TIMEOUT_MS: 8000,
  CACHE_TTL_SECONDS: 300,
  CACHE_MAX_ENTRIES: 200,
  CORS_ORIGINS: 'http://localhost:3000',
  TRUST_PROXY: false,
  RATE_LIMIT_WINDOW_MINUTES: 15,
  RATE_LIMIT_MAX: 120,
});
