import test from 'node:test';
import assert from 'node:assert/strict';
import { createWeatherService } from '../src/services/weather.service.js';
import { ApiError } from '../src/utils/ApiError.js';

const GEO_URL = 'https://geo.test';
const FORECAST_URL = 'https://forecast.test';

const LONDON_GB = {
  id: 2643743,
  name: 'London',
  country: 'United Kingdom',
  country_code: 'GB',
  admin1: 'England',
  latitude: 51.5085,
  longitude: -0.1257,
  timezone: 'Europe/London',
};

const LONDON_CA = {
  id: 2643744,
  name: 'London',
  country: 'Canada',
  country_code: 'ca',
  admin1: 'Ontario',
  latitude: 42.9834,
  longitude: -81.2497,
  timezone: 'America/Toronto',
};

function forecastFixture(overrides = {}) {
  return {
    latitude: 51.5,
    longitude: -0.12,
    timezone: 'Europe/London',
    current_units: {
      temperature_2m: '°C',
      relative_humidity_2m: '%',
      apparent_temperature: '°C',
      precipitation: 'mm',
      wind_speed_10m: 'km/h',
      wind_direction_10m: '°',
    },
    current: {
      time: '2026-12-30T12:00',
      temperature_2m: 12.3,
      relative_humidity_2m: 72,
      apparent_temperature: 11.1,
      is_day: 1,
      precipitation: 0.4,
      weather_code: 63,
      wind_speed_10m: 14.5,
      wind_direction_10m: 220,
      ...overrides,
    },
  };
}

function jsonResponse(body, { ok = true, status = 200 } = {}) {
  return { ok, status, json: async () => body };
}

function createHarness(handler) {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url: new URL(url), options });
    return handler(url, calls.length);
  };
  const service = createWeatherService({
    fetchImpl,
    geocodingBaseUrl: GEO_URL,
    forecastBaseUrl: FORECAST_URL,
    timeoutMs: 5000,
    cacheTtlMs: 60000,
    cacheMaxEntries: 50,
  });
  return { calls, service };
}

function defaultHandler(url) {
  if (url.pathname === '/v1/search') return jsonResponse({ results: [LONDON_GB, LONDON_CA] });
  if (url.pathname === '/v1/forecast') return jsonResponse(forecastFixture());
  throw new Error(`Unexpected path ${url.pathname}`);
}

test('searchLocations normalizes results and builds expected geocoding URL', async () => {
  const { calls, service } = createHarness((url) =>
    jsonResponse({
      results: [LONDON_GB, { ...LONDON_CA, country_code: '', timezone: undefined }, { name: 'Broken' }],
    }),
  );

  const result = await service.searchLocations({ q: 'London', limit: 5 });
  assert.equal(result.cacheStatus, 'MISS');
  assert.deepEqual(result.data, [
    {
      id: 2643743,
      name: 'London',
      country: 'United Kingdom',
      countryCode: 'GB',
      admin1: 'England',
      latitude: 51.5085,
      longitude: -0.1257,
      timezone: 'Europe/London',
    },
    {
      id: 2643744,
      name: 'London',
      country: 'Canada',
      countryCode: null,
      admin1: 'Ontario',
      latitude: 42.9834,
      longitude: -81.2497,
      timezone: null,
    },
  ]);

  assert.equal(calls.length, 1);
  assert.equal(calls[0].url.origin, GEO_URL);
  assert.equal(calls[0].url.pathname, '/v1/search');
  assert.equal(calls[0].url.searchParams.get('name'), 'London');
  assert.equal(calls[0].url.searchParams.get('count'), '5');
  assert.equal(calls[0].url.searchParams.get('language'), 'en');
  assert.equal(calls[0].url.searchParams.get('format'), 'json');
  assert.ok(calls[0].options.signal instanceof AbortSignal);

  const cached = await service.searchLocations({ q: 'London', limit: 5 });
  assert.equal(cached.cacheStatus, 'HIT');
  assert.equal(calls.length, 1);
});

test('searchLocations returns empty array when provider returns no results', async () => {
  const { service } = createHarness(() => jsonResponse({}));
  const result = await service.searchLocations({ q: 'Nowhere', limit: 5 });
  assert.deepEqual(result.data, []);
  assert.equal(result.cacheStatus, 'MISS');
});

test('city weather metric calls geocode and forecast with expected params and normalizes payload', async () => {
  const { calls, service } = createHarness(defaultHandler);
  const result = await service.getCurrentWeatherByCity({ city: 'London', units: 'metric' });

  assert.equal(calls.length, 2);
  assert.equal(calls[0].url.href, `${GEO_URL}/v1/search?name=London&count=1&language=en&format=json`);
  assert.equal(calls[1].url.origin, FORECAST_URL);
  assert.equal(calls[1].url.pathname, '/v1/forecast');
  assert.equal(calls[1].url.searchParams.get('latitude'), '51.5085');
  assert.equal(calls[1].url.searchParams.get('longitude'), '-0.1257');
  assert.equal(
    calls[1].url.searchParams.get('current'),
    'temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,wind_speed_10m,wind_direction_10m',
  );
  assert.equal(calls[1].url.searchParams.get('temperature_unit'), 'celsius');
  assert.equal(calls[1].url.searchParams.get('wind_speed_unit'), 'kmh');
  assert.equal(calls[1].url.searchParams.get('timezone'), 'auto');

  assert.equal(result.cacheStatus, 'MISS');
  assert.deepEqual(result.data.location, {
    name: 'London',
    country: 'United Kingdom',
    countryCode: 'GB',
    admin1: 'England',
    latitude: 51.5085,
    longitude: -0.1257,
    timezone: 'Europe/London',
  });
  assert.deepEqual(result.data.current, {
    temperature: 12.3,
    feelsLike: 11.1,
    humidity: 72,
    precipitation: 0.4,
    windSpeed: 14.5,
    windDirection: 220,
    isDay: true,
    weatherCode: 63,
    condition: 'Moderate rain',
    conditionGroup: 'rain',
    observedAt: '2026-12-30T12:00',
    timezone: 'Europe/London',
  });
  assert.deepEqual(result.data.units, {
    temperature: '°C',
    windSpeed: 'km/h',
    precipitation: 'mm',
  });
});

test('city weather with countryCode filters geocoding results and applies imperial units', async () => {
  const { calls, service } = createHarness((url) =>
    url.pathname === '/v1/search'
      ? jsonResponse({ results: [LONDON_GB, LONDON_CA] })
      : jsonResponse({ ...forecastFixture(), timezone: 'America/Toronto' }),
  );

  const result = await service.getCurrentWeatherByCity({ city: 'London', countryCode: 'ca', units: 'imperial' });
  assert.equal(calls[0].url.searchParams.get('count'), '5');
  assert.equal(calls[1].url.searchParams.get('latitude'), '42.9834');
  assert.equal(calls[1].url.searchParams.get('temperature_unit'), 'fahrenheit');
  assert.equal(calls[1].url.searchParams.get('wind_speed_unit'), 'mph');
  assert.equal(result.data.location.countryCode, 'CA');
  assert.equal(result.data.current.timezone, 'America/Toronto');
  assert.deepEqual(result.data.units, {
    temperature: '°F',
    windSpeed: 'mph',
    precipitation: 'inch',
  });
});

test('city weather throws 404 when no location matches', async () => {
  const { calls, service } = createHarness(() => jsonResponse({ results: [] }));
  await assert.rejects(
    () => service.getCurrentWeatherByCity({ city: 'Unknownville', units: 'metric' }),
    (error) => error instanceof ApiError && error.statusCode === 404 && error.message === 'Location not found',
  );
  assert.equal(calls.length, 1);
});

test('city weather throws 404 when countryCode does not match any geocoding result', async () => {
  const { calls, service } = createHarness((url) =>
    url.pathname === '/v1/search' ? jsonResponse({ results: [LONDON_GB] }) : jsonResponse(forecastFixture()),
  );
  await assert.rejects(
    () => service.getCurrentWeatherByCity({ city: 'London', countryCode: 'FR', units: 'metric' }),
    (error) => error instanceof ApiError && error.statusCode === 404 && error.message === 'Location not found',
  );
  assert.equal(calls.length, 1);
});

test('provider HTTP 500 maps to 502 without leaking response body', async () => {
  const secret = 'SUPER_SECRET_UPSTREAM_BODY_12345';
  const { service } = createHarness(() => jsonResponse({ error: secret }, { ok: false, status: 500 }));
  await assert.rejects(
    () => service.getCurrentWeatherByCity({ city: 'London', units: 'metric' }),
    (error) => {
      assert.ok(error instanceof ApiError);
      assert.equal(error.statusCode, 502);
      assert.equal(error.message, 'Weather provider returned an error');
      assert.ok(!JSON.stringify(error).includes(secret));
      return true;
    },
  );
});

test('network failure maps to 502 Weather provider unavailable', async () => {
  const { service } = createHarness(() => Promise.reject(new Error('ECONNREFUSED')));
  await assert.rejects(
    () => service.getCurrentWeatherByCity({ city: 'London', units: 'metric' }),
    (error) => error instanceof ApiError && error.statusCode === 502 && error.message === 'Weather provider unavailable',
  );
});

test('timeout and AbortError map to 504 Weather provider timed out', async () => {
  const abortError = new Error('The operation was aborted');
  abortError.name = 'AbortError';
  const { service } = createHarness(() => Promise.reject(abortError));
  await assert.rejects(
    () => service.getCurrentWeatherByCity({ city: 'London', units: 'metric' }),
    (error) => error instanceof ApiError && error.statusCode === 504 && error.message === 'Weather provider timed out',
  );

  const timeoutError = new Error('The operation timed out');
  timeoutError.name = 'TimeoutError';
  const { service: service2 } = createHarness(() => Promise.reject(timeoutError));
  await assert.rejects(
    () => service2.searchLocations({ q: 'London', limit: 5 }),
    (error) => error instanceof ApiError && error.statusCode === 504 && error.message === 'Weather provider timed out',
  );
});

test('cache hit on identical city weather avoids any second fetch', async () => {
  const { calls, service } = createHarness(defaultHandler);
  const first = await service.getCurrentWeatherByCity({ city: 'London', units: 'metric' });
  const second = await service.getCurrentWeatherByCity({ city: 'London', units: 'metric' });

  assert.equal(first.cacheStatus, 'MISS');
  assert.equal(second.cacheStatus, 'HIT');
  assert.deepEqual(second.data, first.data);
  assert.equal(calls.length, 2);
});

test('malformed forecast current data maps to 502 Invalid weather data from provider', async () => {
  const { service } = createHarness((url) =>
    url.pathname === '/v1/search' ? jsonResponse({ results: [LONDON_GB] }) : jsonResponse(forecastFixture({ temperature_2m: null })),
  );
  await assert.rejects(
    () => service.getCurrentWeatherByCity({ city: 'London', units: 'metric' }),
    (error) => error instanceof ApiError && error.statusCode === 502 && error.message === 'Invalid weather data from provider',
  );

  const { service: service2 } = createHarness((url) =>
    url.pathname === '/v1/search' ? jsonResponse({ results: [LONDON_GB] }) : jsonResponse(forecastFixture({ is_day: 'yes' })),
  );
  await assert.rejects(
    () => service2.getCurrentWeatherByCity({ city: 'London', units: 'metric' }),
    (error) => error instanceof ApiError && error.statusCode === 502 && error.message === 'Invalid weather data from provider',
  );
});

test('coordinates weather calls forecast directly and normalizes location with nullable fields', async () => {
  const { calls, service } = createHarness(() => jsonResponse(forecastFixture()));
  const result = await service.getCurrentWeatherByCoordinates({ lat: 51.5, lon: -0.12, units: 'metric' });

  assert.equal(calls.length, 1);
  assert.equal(calls[0].url.pathname, '/v1/forecast');
  assert.equal(calls[0].url.searchParams.get('latitude'), '51.5');
  assert.equal(calls[0].url.searchParams.get('longitude'), '-0.12');
  assert.deepEqual(result.data.location, {
    name: null,
    country: null,
    countryCode: null,
    admin1: null,
    latitude: 51.5,
    longitude: -0.12,
    timezone: 'Europe/London',
  });
  assert.equal(result.data.current.isDay, true);
  assert.equal(result.data.current.conditionGroup, 'rain');
});
