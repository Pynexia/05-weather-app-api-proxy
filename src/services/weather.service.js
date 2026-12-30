import { DEFAULTS } from '../config/defaults.js';
import { ApiError } from '../utils/ApiError.js';
import { describeWeatherCode } from '../utils/wmo.js';
import { TtlCache } from './cache.js';

const CURRENT_FIELDS = 'temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,wind_speed_10m,wind_direction_10m';

const UNIT_PRESETS = Object.freeze({
  metric: {
    temperatureUnit: 'celsius',
    windSpeedUnit: 'kmh',
    temperature: '°C',
    windSpeed: 'km/h',
    precipitation: 'mm',
  },
  imperial: {
    temperatureUnit: 'fahrenheit',
    windSpeedUnit: 'mph',
    temperature: '°F',
    windSpeed: 'mph',
    precipitation: 'inch',
  },
});

function normalizeBaseUrl(value) {
  return String(value).replace(/\/+$/, '');
}

function buildUrl(baseUrl, path, params) {
  const url = new URL(path, `${normalizeBaseUrl(baseUrl)}/`);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, String(value));
  }
  return url;
}

function isTimeoutError(error) {
  if (!error) return false;
  if (error.name === 'TimeoutError' || error.name === 'AbortError') return true;
  const message = String(error.message ?? '').toLowerCase();
  return message.includes('timeout') || message.includes('timed out') || message.includes('aborted');
}

function normalizeCountryCode(value) {
  if (typeof value !== 'string') return null;
  const code = value.trim().toUpperCase();
  return /^[A-Z]{2}$/.test(code) ? code : null;
}

function cleanString(value) {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function normalizeLocation(result) {
  if (!result || typeof result !== 'object') return null;
  const latitude = Number(result.latitude);
  const longitude = Number(result.longitude);
  if (typeof result.name !== 'string' || !Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return null;
  }

  return {
    id: result.id ?? null,
    name: result.name.trim(),
    country: cleanString(result.country),
    countryCode: normalizeCountryCode(result.country_code),
    admin1: cleanString(result.admin1),
    latitude,
    longitude,
    timezone: cleanString(result.timezone),
  };
}

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function parseIsDay(value) {
  if (typeof value === 'boolean') return value;
  if (value === 0 || value === 1) return value === 1;
  return null;
}

function malformedWeather() {
  return new ApiError(502, 'Invalid weather data from provider');
}

function normalizeForecast(payload, { location, fallbackLatitude, fallbackLongitude, units }) {
  const current = payload?.current;
  if (!current || typeof current !== 'object') throw malformedWeather();

  const numericFields = [
    'temperature_2m',
    'relative_humidity_2m',
    'apparent_temperature',
    'precipitation',
    'weather_code',
    'wind_speed_10m',
    'wind_direction_10m',
  ];
  for (const field of numericFields) {
    if (!isFiniteNumber(current[field])) throw malformedWeather();
  }

  const isDay = parseIsDay(current.is_day);
  if (isDay === null) throw malformedWeather();

  const preset = UNIT_PRESETS[units];
  const timezone = cleanString(payload.timezone) ?? location?.timezone ?? null;
  const latitude = location?.latitude
    ?? (isFiniteNumber(payload.latitude) ? payload.latitude : fallbackLatitude);
  const longitude = location?.longitude
    ?? (isFiniteNumber(payload.longitude) ? payload.longitude : fallbackLongitude);
  const { condition, conditionGroup } = describeWeatherCode(current.weather_code);

  return {
    location: {
      name: location?.name ?? null,
      country: location?.country ?? null,
      countryCode: location?.countryCode ?? null,
      admin1: location?.admin1 ?? null,
      latitude,
      longitude,
      timezone,
    },
    current: {
      temperature: current.temperature_2m,
      feelsLike: current.apparent_temperature,
      humidity: current.relative_humidity_2m,
      precipitation: current.precipitation,
      windSpeed: current.wind_speed_10m,
      windDirection: current.wind_direction_10m,
      isDay,
      weatherCode: current.weather_code,
      condition,
      conditionGroup,
      observedAt: cleanString(current.time),
      timezone,
    },
    units: {
      temperature: preset.temperature,
      windSpeed: preset.windSpeed,
      precipitation: preset.precipitation,
    },
  };
}

export function createWeatherService({
  fetchImpl = globalThis.fetch,
  geocodingBaseUrl = DEFAULTS.GEOCODING_BASE_URL,
  forecastBaseUrl = DEFAULTS.FORECAST_BASE_URL,
  timeoutMs = DEFAULTS.UPSTREAM_TIMEOUT_MS,
  cacheTtlMs = DEFAULTS.CACHE_TTL_SECONDS * 1000,
  cacheMaxEntries = DEFAULTS.CACHE_MAX_ENTRIES,
} = {}) {
  const cache = new TtlCache({ ttlMs: cacheTtlMs, maxEntries: cacheMaxEntries });

  async function fetchJson(url) {
    let response;
    try {
      response = await fetchImpl(url, {
        signal: AbortSignal.timeout(timeoutMs),
        headers: { accept: 'application/json' },
      });
    } catch (error) {
      if (isTimeoutError(error)) throw new ApiError(504, 'Weather provider timed out');
      throw new ApiError(502, 'Weather provider unavailable');
    }

    if (!response || !response.ok) {
      throw new ApiError(502, 'Weather provider returned an error');
    }

    try {
      return await response.json();
    } catch (error) {
      if (isTimeoutError(error)) throw new ApiError(504, 'Weather provider timed out');
      throw malformedWeather();
    }
  }

  async function geocode(name, count) {
    const url = buildUrl(geocodingBaseUrl, 'v1/search', {
      name,
      count,
      language: 'en',
      format: 'json',
    });
    const payload = await fetchJson(url);
    const results = Array.isArray(payload?.results) ? payload.results : [];
    return results.map(normalizeLocation).filter(Boolean);
  }

  async function fetchForecast(latitude, longitude, units) {
    const preset = UNIT_PRESETS[units];
    const url = buildUrl(forecastBaseUrl, 'v1/forecast', {
      latitude,
      longitude,
      current: CURRENT_FIELDS,
      temperature_unit: preset.temperatureUnit,
      wind_speed_unit: preset.windSpeedUnit,
      timezone: 'auto',
    });
    return fetchJson(url);
  }

  async function cached(key, producer) {
    const hit = cache.get(key);
    if (hit !== undefined) return { data: hit, cacheStatus: 'HIT' };
    const data = await producer();
    cache.set(key, data);
    return { data, cacheStatus: 'MISS' };
  }

  return {
    async searchLocations({ q, limit }) {
      const key = `locations:${q.toLowerCase()}:${limit}`;
      return cached(key, () => geocode(q, limit));
    },

    async getCurrentWeatherByCity({ city, countryCode, units }) {
      const normalizedCountryCode = normalizeCountryCode(countryCode);
      const key = `weather:city:${city.toLowerCase()}:${normalizedCountryCode ?? ''}:${units}`;
      return cached(key, async () => {
        const results = await geocode(city, normalizedCountryCode ? 5 : 1);
        const location = normalizedCountryCode
          ? results.find((item) => item.countryCode === normalizedCountryCode)
          : results[0];

        if (!location) throw new ApiError(404, 'Location not found');

        const payload = await fetchForecast(location.latitude, location.longitude, units);
        return normalizeForecast(payload, {
          location,
          fallbackLatitude: location.latitude,
          fallbackLongitude: location.longitude,
          units,
        });
      });
    },

    async getCurrentWeatherByCoordinates({ lat, lon, units }) {
      const key = `weather:coords:${lat}:${lon}:${units}`;
      return cached(key, async () => {
        const payload = await fetchForecast(lat, lon, units);
        return normalizeForecast(payload, {
          location: null,
          fallbackLatitude: lat,
          fallbackLongitude: lon,
          units,
        });
      });
    },

    clearCache() {
      cache.clear();
    },
  };
}

let defaultService = null;

export function setDefaultWeatherService(service) {
  defaultService = service;
}

export function getWeatherService() {
  if (!defaultService) {
    defaultService = createWeatherService();
  }
  return defaultService;
}
