import { Router } from 'express';
import { validate } from '../middlewares/validate.middleware.js';
import {
  locationsQuerySchema,
  currentWeatherQuerySchema,
  coordinatesWeatherQuerySchema,
} from '../validators/weather.validator.js';
import { getLocations, getCurrentWeather, getCoordinatesWeather } from '../controllers/weather.controller.js';

const router = Router();

router.use((req, res, next) => {
  res.set('X-Cache', 'MISS');
  next();
});

router.get('/locations', validate({ query: locationsQuerySchema }), getLocations);
router.get('/weather/current', validate({ query: currentWeatherQuerySchema }), getCurrentWeather);
router.get('/weather/coordinates', validate({ query: coordinatesWeatherQuerySchema }), getCoordinatesWeather);

export default router;
