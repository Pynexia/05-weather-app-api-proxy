import { asyncHandler } from '../utils/asyncHandler.js';
import { getWeatherService } from '../services/weather.service.js';

export const getLocations = asyncHandler(async (req, res) => {
  const { data, cacheStatus } = await getWeatherService().searchLocations(req.validated.query);
  res.set('X-Cache', cacheStatus);
  res.status(200).json({ success: true, data });
});

export const getCurrentWeather = asyncHandler(async (req, res) => {
  const { data, cacheStatus } = await getWeatherService().getCurrentWeatherByCity(req.validated.query);
  res.set('X-Cache', cacheStatus);
  res.status(200).json({ success: true, data });
});

export const getCoordinatesWeather = asyncHandler(async (req, res) => {
  const { data, cacheStatus } = await getWeatherService().getCurrentWeatherByCoordinates(req.validated.query);
  res.set('X-Cache', cacheStatus);
  res.status(200).json({ success: true, data });
});
