const WMO_DESCRIPTIONS = new Map([
  [0, { condition: 'Clear sky', conditionGroup: 'clear' }],
  [1, { condition: 'Mainly clear', conditionGroup: 'clear' }],
  [2, { condition: 'Partly cloudy', conditionGroup: 'partly_cloudy' }],
  [3, { condition: 'Overcast', conditionGroup: 'cloudy' }],
  [45, { condition: 'Fog', conditionGroup: 'fog' }],
  [48, { condition: 'Depositing rime fog', conditionGroup: 'fog' }],
  [51, { condition: 'Light drizzle', conditionGroup: 'drizzle' }],
  [53, { condition: 'Moderate drizzle', conditionGroup: 'drizzle' }],
  [55, { condition: 'Dense drizzle', conditionGroup: 'drizzle' }],
  [56, { condition: 'Light freezing drizzle', conditionGroup: 'drizzle' }],
  [57, { condition: 'Dense freezing drizzle', conditionGroup: 'drizzle' }],
  [61, { condition: 'Slight rain', conditionGroup: 'rain' }],
  [63, { condition: 'Moderate rain', conditionGroup: 'rain' }],
  [65, { condition: 'Heavy rain', conditionGroup: 'rain' }],
  [66, { condition: 'Light freezing rain', conditionGroup: 'rain' }],
  [67, { condition: 'Heavy freezing rain', conditionGroup: 'rain' }],
  [71, { condition: 'Slight snow fall', conditionGroup: 'snow' }],
  [73, { condition: 'Moderate snow fall', conditionGroup: 'snow' }],
  [75, { condition: 'Heavy snow fall', conditionGroup: 'snow' }],
  [77, { condition: 'Snow grains', conditionGroup: 'snow' }],
  [80, { condition: 'Slight rain showers', conditionGroup: 'showers' }],
  [81, { condition: 'Moderate rain showers', conditionGroup: 'showers' }],
  [82, { condition: 'Violent rain showers', conditionGroup: 'showers' }],
  [85, { condition: 'Slight snow showers', conditionGroup: 'showers' }],
  [86, { condition: 'Heavy snow showers', conditionGroup: 'showers' }],
  [95, { condition: 'Thunderstorm', conditionGroup: 'thunderstorm' }],
  [96, { condition: 'Thunderstorm with slight hail', conditionGroup: 'thunderstorm' }],
  [99, { condition: 'Thunderstorm with heavy hail', conditionGroup: 'thunderstorm' }],
]);

export const UNKNOWN_WEATHER = Object.freeze({
  condition: 'Unknown',
  conditionGroup: 'unknown',
});

export function describeWeatherCode(code) {
  if (!Number.isFinite(code)) return UNKNOWN_WEATHER;
  return WMO_DESCRIPTIONS.get(code) ?? UNKNOWN_WEATHER;
}
