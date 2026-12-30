import test from 'node:test';
import assert from 'node:assert/strict';
import {
  locationsQuerySchema,
  currentWeatherQuerySchema,
  coordinatesWeatherQuerySchema,
} from '../src/validators/weather.validator.js';

test('locations query trims q and defaults limit to 5', () => {
  assert.deepEqual(locationsQuerySchema.parse({ q: '  London  ' }), { q: 'London', limit: 5 });
  assert.equal(locationsQuerySchema.parse({ q: 'London', limit: '10' }).limit, 10);
});

test('locations query rejects short/long q, bad limit, and unknown params', () => {
  assert.throws(() => locationsQuerySchema.parse({ q: 'A' }));
  assert.throws(() => locationsQuerySchema.parse({ q: 'a'.repeat(101) }));
  assert.throws(() => locationsQuerySchema.parse({ q: 'London', limit: '0' }));
  assert.throws(() => locationsQuerySchema.parse({ q: 'London', limit: '11' }));
  assert.throws(() => locationsQuerySchema.parse({ q: 'London', foo: 'bar' }));
});

test('current weather query trims city and uppercases countryCode', () => {
  assert.deepEqual(currentWeatherQuerySchema.parse({ city: '  Paris  ', countryCode: 'fr' }), {
    city: 'Paris',
    countryCode: 'FR',
    units: 'metric',
  });
  assert.equal(currentWeatherQuerySchema.parse({ city: 'Paris', units: 'imperial' }).units, 'imperial');
});

test('current weather query rejects invalid city, countryCode, units, and unknown params', () => {
  assert.throws(() => currentWeatherQuerySchema.parse({ city: 'A' }));
  assert.throws(() => currentWeatherQuerySchema.parse({ city: 'a'.repeat(101) }));
  assert.throws(() => currentWeatherQuerySchema.parse({ city: 'Paris', countryCode: 'FRA' }));
  assert.throws(() => currentWeatherQuerySchema.parse({ city: 'Paris', countryCode: 'F1' }));
  assert.throws(() => currentWeatherQuerySchema.parse({ city: 'Paris', units: 'kelvin' }));
  assert.throws(() => currentWeatherQuerySchema.parse({ city: 'Paris', foo: 'bar' }));
});

test('coordinates query parses valid numeric strings and bounds', () => {
  assert.deepEqual(coordinatesWeatherQuerySchema.parse({ lat: '51.5', lon: '-0.12' }), {
    lat: 51.5,
    lon: -0.12,
    units: 'metric',
  });
  assert.deepEqual(coordinatesWeatherQuerySchema.parse({ lat: '-90', lon: '180', units: 'imperial' }), {
    lat: -90,
    lon: 180,
    units: 'imperial',
  });
});

test('coordinates query rejects out-of-range, non-numeric, and unknown params', () => {
  assert.throws(() => coordinatesWeatherQuerySchema.parse({ lat: '-90.1', lon: '0' }));
  assert.throws(() => coordinatesWeatherQuerySchema.parse({ lat: '90.1', lon: '0' }));
  assert.throws(() => coordinatesWeatherQuerySchema.parse({ lat: '0', lon: '-180.1' }));
  assert.throws(() => coordinatesWeatherQuerySchema.parse({ lat: '0', lon: '180.1' }));
  assert.throws(() => coordinatesWeatherQuerySchema.parse({ lat: 'abc', lon: '0' }));
  assert.throws(() => coordinatesWeatherQuerySchema.parse({ lat: '', lon: '0' }));
  assert.throws(() => coordinatesWeatherQuerySchema.parse({ lat: 'NaN', lon: '0' }));
  assert.throws(() => coordinatesWeatherQuerySchema.parse({ lat: '0', lon: '0', foo: 'bar' }));
});
