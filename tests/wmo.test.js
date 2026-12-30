import test from 'node:test';
import assert from 'node:assert/strict';
import { describeWeatherCode, UNKNOWN_WEATHER } from '../src/utils/wmo.js';

test('maps clear sky codes to clear group', () => {
  assert.deepEqual(describeWeatherCode(0), { condition: 'Clear sky', conditionGroup: 'clear' });
  assert.equal(describeWeatherCode(1).conditionGroup, 'clear');
});

test('codes 2 and 3 map to partly_cloudy and cloudy', () => {
  assert.equal(describeWeatherCode(2).conditionGroup, 'partly_cloudy');
  assert.equal(describeWeatherCode(3).conditionGroup, 'cloudy');
});

test('fog codes 45 and 48 map to fog', () => {
  assert.equal(describeWeatherCode(45).conditionGroup, 'fog');
  assert.equal(describeWeatherCode(48).conditionGroup, 'fog');
});

test('drizzle codes 51-57 map to drizzle', () => {
  for (const code of [51, 53, 55, 56, 57]) {
    assert.equal(describeWeatherCode(code).conditionGroup, 'drizzle');
  }
});

test('rain codes 61-67 map to rain', () => {
  for (const code of [61, 63, 65, 66, 67]) {
    assert.equal(describeWeatherCode(code).conditionGroup, 'rain');
  }
});

test('snow codes 71-77 map to snow', () => {
  for (const code of [71, 73, 75, 77]) {
    assert.equal(describeWeatherCode(code).conditionGroup, 'snow');
  }
});

test('showers codes 80-86 map to showers', () => {
  for (const code of [80, 81, 82, 85, 86]) {
    assert.equal(describeWeatherCode(code).conditionGroup, 'showers');
  }
});

test('thunderstorm codes 95-99 map to thunderstorm', () => {
  for (const code of [95, 96, 99]) {
    assert.equal(describeWeatherCode(code).conditionGroup, 'thunderstorm');
  }
});

test('unknown and non-finite codes map to unknown', () => {
  assert.deepEqual(describeWeatherCode(999), UNKNOWN_WEATHER);
  assert.deepEqual(describeWeatherCode(undefined), UNKNOWN_WEATHER);
  assert.deepEqual(describeWeatherCode(Number.NaN), UNKNOWN_WEATHER);
  assert.equal(describeWeatherCode(999).condition, 'Unknown');
});
