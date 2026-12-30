# 05 - Weather App API Proxy

A production-grade Node.js/Express backend that proxies and normalizes weather data from [Open-Meteo](https://open-meteo.com/) into a clean, frontend-friendly JSON API. No database and no API key required.

Repository: `https://github.com/Pynexia/05-weather-app-api-proxy`

## Skills Demonstrated

- REST API design with Express 5 and ES modules (Node.js `>=20`, tested on Node 22)
- Strict schema validation with Zod v4 (`req.validated`, 422 detailed errors)
- Upstream HTTP proxying with native `fetch`, `AbortSignal.timeout`, and injectable `fetchImpl`
- TTL + LRU-ish in-memory caching with `X-Cache: HIT|MISS` headers
- WMO weather code mapping and provider payload normalization
- Security hardening: Helmet CSP, CORS allowlist, origin enforcement, rate limiting, JSON body limits
- Typed error handling (`ApiError`, `asyncHandler`, centralized `errorHandler`) with no upstream body/stack leakage
- Offline unit tests (`node --test`) and an offline end-to-end smoke harness with a local mock provider
- Docker multi-stage non-root image, hardened Compose stack, CI/CD with GHCR publishing, Render deployment

## Provider Attribution

Weather data and geocoding are provided by [Open-Meteo](https://open-meteo.com/), which is free for non-commercial use and requires **no API key**. Please review their [attribution and licensing terms](https://open-meteo.com/en/terms) before production/commercial deployment.

## Architecture

```
src/
├── app.js                         Express app, security middleware, routes, error handling
├── server.js                      HTTP server + graceful SIGINT/SIGTERM shutdown
├── config/
│   ├── defaults.js                Environment defaults
│   └── env.js                     Zod-validated environment configuration
├── controllers/weather.controller.js
├── middlewares/
│   ├── error.middleware.js        Centralized safe error responses
│   ├── notFound.middleware.js     Route not found (404)
│   ├── origin.middleware.js       Non-GET origin enforcement (403)
│   ├── requireJson.middleware.js  Reject non-JSON bodies (415)
│   └── validate.middleware.js     Zod validation -> req.validated
├── routes/index.js                /api/v1 routes + default X-Cache header
├── services/
│   ├── cache.js                   TtlCache (TTL expiry, LRU-ish eviction, disableable)
│   └── weather.service.js         createWeatherService(...) factory + env-configured default
├── utils/
│   ├── ApiError.js                Operational HTTP error
│   ├── asyncHandler.js            Async route wrapper
│   └── wmo.js                     WMO code -> condition/conditionGroup mapping
└── validators/weather.validator.js Strict query schemas

tests/                             Offline unit tests (node --test)
scripts/ci-smoke.mjs               Offline integration smoke test with local mock provider
```

Upstream URLs are built with `new URL(path, base)` and `.searchParams.set` (never string concatenation of user input). Every upstream request uses `AbortSignal.timeout(UPSTREAM_TIMEOUT_MS)`.

## Environment Variables

Copy `.env.example` to `.env` and adjust as needed.

| Variable | Default | Description |
| --- | --- | --- |
| `NODE_ENV` | `development` | `development`, `test`, or `production` |
| `PORT` | `3004` | HTTP listen port (Render sets this automatically) |
| `WEATHER_PORT` | `3004` | Host port mapped by `docker-compose.yml` |
| `GEOCODING_BASE_URL` | `https://geocoding-api.open-meteo.com` | Geocoding provider base URL (`http(s)` only, trailing slash stripped) |
| `FORECAST_BASE_URL` | `https://api.open-meteo.com` | Forecast provider base URL (`http(s)` only, trailing slash stripped) |
| `UPSTREAM_TIMEOUT_MS` | `8000` | Upstream request timeout, `1000..30000` |
| `CACHE_TTL_SECONDS` | `300` | Cache TTL, `0..3600`; `0` disables caching |
| `CACHE_MAX_ENTRIES` | `200` | Max cached responses, `10..2000` |
| `CORS_ORIGINS` | `http://localhost:3000` | Comma-separated explicit allowlist; no `*` in production |
| `TRUST_PROXY` | `false` | Trust one reverse proxy hop for rate limiting/client IP |
| `RATE_LIMIT_WINDOW_MINUTES` | `15` | Rate limit window in minutes |
| `RATE_LIMIT_MAX` | `120` | Max requests per IP per window (`10..10000`) |

## Endpoints

All API responses include `success: true|false`. Successful weather/location responses include `X-Cache: HIT` or `X-Cache: MISS`.

### `GET /health`

Does not call the upstream provider.

```json
{ "status": "ok" }
```

### `GET /api/v1/locations`

Query: `q` (required, trimmed string `2..100`), `limit` (optional integer `1..10`, default `5`). Unknown query params are rejected with 422.

```bash
curl "http://localhost:3004/api/v1/locations?q=London&limit=5"
```

```json
{
  "success": true,
  "data": [
    {
      "id": 2643743,
      "name": "London",
      "country": "United Kingdom",
      "countryCode": "GB",
      "admin1": "England",
      "latitude": 51.5085,
      "longitude": -0.1257,
      "timezone": "Europe/London"
    }
  ]
}
```

No matching cities returns `200` with `"data": []`.

### `GET /api/v1/weather/current`

Query: `city` (required, trimmed string `2..100`), `countryCode` (optional 2-letter code, case-insensitive), `units` (`metric` | `imperial`, default `metric`). Unknown query params are rejected with 422.

```bash
curl "http://localhost:3004/api/v1/weather/current?city=London&countryCode=GB&units=metric"
```

```json
{
  "success": true,
  "data": {
    "location": {
      "name": "London",
      "country": "United Kingdom",
      "countryCode": "GB",
      "admin1": "England",
      "latitude": 51.5085,
      "longitude": -0.1257,
      "timezone": "Europe/London"
    },
    "current": {
      "temperature": 12.3,
      "feelsLike": 11.1,
      "humidity": 72,
      "precipitation": 0.4,
      "windSpeed": 14.5,
      "windDirection": 220,
      "isDay": true,
      "weatherCode": 63,
      "condition": "Moderate rain",
      "conditionGroup": "rain",
      "observedAt": "2026-12-30T12:00",
      "timezone": "Europe/London"
    },
    "units": {
      "temperature": "°C",
      "windSpeed": "km/h",
      "precipitation": "mm"
    }
  }
}
```

With `units=imperial`, `units` becomes `{ "temperature": "°F", "windSpeed": "mph", "precipitation": "inch" }`.

### `GET /api/v1/weather/coordinates`

Calls the forecast endpoint directly (no geocoding). Query: `lat` (numeric string `-90..90`), `lon` (numeric string `-180..180`), `units` (`metric` | `imperial`, default `metric`). Unknown query params are rejected with 422. Unknown `location` fields are `null`; `timezone` comes from the forecast response.

```bash
curl "http://localhost:3004/api/v1/weather/coordinates?lat=51.5&lon=-0.12&units=metric"
```

`conditionGroup` is one of: `clear`, `partly_cloudy`, `cloudy`, `fog`, `drizzle`, `rain`, `snow`, `showers`, `thunderstorm`, `unknown`.

## Caching Behavior

- In-memory TTL cache with LRU-ish eviction (`CACHE_TTL_SECONDS`, `CACHE_MAX_ENTRIES`).
- Keys include normalized inputs (query, limit, city, countryCode, units, coordinates), so `metric` and `imperial` responses never collide.
- Cache hits skip all upstream calls and return `X-Cache: HIT`; cache misses return `X-Cache: MISS`.
- Set `CACHE_TTL_SECONDS=0` to disable caching (all responses report `X-Cache: MISS`).
- Errors are never cached.
- Cache is per process instance; no Redis or database is required.

## Error Codes

| Status | Message | Cause |
| --- | --- | --- |
| 400 | `Malformed JSON body` | Invalid JSON body |
| 403 | `Origin not allowed` | Disallowed `Origin` on non-GET or CORS rejection |
| 404 | `Location not found` | Geocoding found no matching city/country |
| 404 | `Route not found` | Unknown endpoint |
| 413 | `Request body too large` | Body exceeds 16kb |
| 415 | `Content-Type must be application/json` | Non-JSON body present |
| 422 | `Validation failed` | Zod query validation failure (includes `errors` details) |
| 429 | `Too many requests, please try again later` | Rate limit exceeded |
| 500 | `Internal server error` | Unexpected server error |
| 502 | `Weather provider unavailable` | Network/fetch failure |
| 502 | `Weather provider returned an error` | Upstream non-2xx response |
| 502 | `Invalid weather data from provider` | Malformed upstream payload |
| 504 | `Weather provider timed out` | Upstream request timed out |

Raw upstream response bodies, secrets, and stack traces are never exposed to clients.

## Local Development

```powershell
npm install
Copy-Item .env.example .env
npm run dev
npm test
```

Endpoints are available at `http://localhost:3004`.

## Docker

```powershell
docker compose up --build
```

The container runs as non-root `app`, listens on port `3000`, has a read-only root filesystem, drops all capabilities, and exposes `${WEATHER_PORT:-3004}:3000`. Healthcheck uses `fetch('http://127.0.0.1:3000/health')`.

## Tests & CI

```powershell
npm test                      # offline unit tests
npm audit --omit=dev --audit-level=high
node scripts/ci-smoke.mjs     # offline end-to-end smoke test (local mock provider)
```

`scripts/ci-smoke.mjs` starts a local mock Open-Meteo server and spawns the real API process to verify health/security headers, location/weather/coordinates endpoints, cache headers, units, 404/422/403 handling, and clean shutdown — with no external network dependencies.

GitHub Actions (`.github/workflows/ci-cd.yml`) runs `test` (install, production audit, unit tests), `integration` (offline smoke test), and `docker` (build and publish GHCR image on pushes to `main`).

## Render Deployment

1. Create a new **Web Service** from `https://github.com/Pynexia/05-weather-app-api-proxy` and select the **Docker** runtime.
2. Render injects `PORT` automatically; the app binds to whatever port Render provides (`EXPOSE 3000` in the Dockerfile is documentation only).
3. Set **Health Check Path** to `/health`.
4. Set `CORS_ORIGINS` to your frontend origin(s), e.g. `https://your-frontend.onrender.com` (never `*` in production).
5. Optionally tune `CACHE_TTL_SECONDS`, `CACHE_MAX_ENTRIES`, `UPSTREAM_TIMEOUT_MS`, and rate limit variables in Render's Environment tab.
6. No database or API key is required.
