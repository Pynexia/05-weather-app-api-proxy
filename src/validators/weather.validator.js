import { z } from 'zod';

const numericString = (min, max) =>
  z
    .string()
    .trim()
    .regex(/^[+-]?(\d+(\.\d*)?|\.\d+)$/, 'Must be a numeric string')
    .transform(Number)
    .pipe(z.number().finite().min(min).max(max));

export const locationsQuerySchema = z.strictObject({
  q: z.string().trim().min(2).max(100),
  limit: z.coerce.number().int().min(1).max(10).default(5),
});

export const currentWeatherQuerySchema = z.strictObject({
  city: z.string().trim().min(2).max(100),
  countryCode: z
    .string()
    .trim()
    .regex(/^[A-Za-z]{2}$/, 'Must be a 2-letter country code')
    .transform((value) => value.toUpperCase())
    .optional(),
  units: z.enum(['metric', 'imperial']).default('metric'),
});

export const coordinatesWeatherQuerySchema = z.strictObject({
  lat: numericString(-90, 90),
  lon: numericString(-180, 180),
  units: z.enum(['metric', 'imperial']).default('metric'),
});
