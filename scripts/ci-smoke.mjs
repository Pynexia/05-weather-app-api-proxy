import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

function createMockProvider() {
  return http.createServer((req, res) => {
    const url = new URL(req.url, `http://${req.headers.host ?? '127.0.0.1'}`);
    res.setHeader('Content-Type', 'application/json');

    if (url.pathname === '/v1/search') {
      const name = (url.searchParams.get('name') ?? '').toLowerCase();
      if (name === 'unknownville') {
        res.writeHead(200);
        res.end(JSON.stringify({ results: [] }));
        return;
      }
      res.writeHead(200);
      res.end(
        JSON.stringify({
          results: [
            {
              id: 2643743,
              name: 'London',
              country: 'United Kingdom',
              country_code: 'GB',
              admin1: 'England',
              latitude: 51.5085,
              longitude: -0.1257,
              timezone: 'Europe/London',
            },
            {
              id: 2643744,
              name: 'London',
              country: 'Canada',
              country_code: 'CA',
              admin1: 'Ontario',
              latitude: 42.9834,
              longitude: -81.2497,
              timezone: 'America/Toronto',
            },
          ],
        }),
      );
      return;
    }

    if (url.pathname === '/v1/forecast') {
      const imperial = url.searchParams.get('temperature_unit') === 'fahrenheit';
      const mph = url.searchParams.get('wind_speed_unit') === 'mph';
      res.writeHead(200);
      res.end(
        JSON.stringify({
          latitude: Number(url.searchParams.get('latitude')),
          longitude: Number(url.searchParams.get('longitude')),
          timezone: 'Europe/London',
          current_units: {
            temperature_2m: imperial ? '°F' : '°C',
            relative_humidity_2m: '%',
            apparent_temperature: imperial ? '°F' : '°C',
            precipitation: mph ? 'inch' : 'mm',
            wind_speed_10m: mph ? 'mph' : 'km/h',
            wind_direction_10m: '°',
          },
          current: {
            time: '2026-12-30T12:00',
            temperature_2m: imperial ? 54.1 : 12.3,
            relative_humidity_2m: 72,
            apparent_temperature: imperial ? 52.0 : 11.1,
            is_day: 1,
            precipitation: mph ? 0.02 : 0.4,
            weather_code: 63,
            wind_speed_10m: mph ? 9.0 : 14.5,
            wind_direction_10m: 220,
          },
        }),
      );
      return;
    }

    res.writeHead(404);
    res.end(JSON.stringify({ reason: 'Mock endpoint not found' }));
  });
}

function request(baseUrl, pathname, { method = 'GET', headers = {}, body } = {}) {
  const finalHeaders = { ...headers };
  if (body !== undefined) finalHeaders['Content-Type'] = 'application/json';
  return fetch(`${baseUrl}${pathname}`, {
    method,
    headers: finalHeaders,
    body: body === undefined ? undefined : JSON.stringify(body),
  }).then(async (res) => {
    const text = await res.text();
    let json;
    try {
      json = text ? JSON.parse(text) : undefined;
    } catch {
      json = text;
    }
    return { status: res.status, headers: res.headers, body: json };
  });
}

async function waitForHealth(baseUrl, child, logs) {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null || child.signalCode !== null) {
      throw new Error(`Server exited before becoming healthy. ${logs()}`);
    }
    try {
      const res = await request(baseUrl, '/health');
      if (res.status === 200) return;
    } catch {
      // Server is not listening yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Timed out waiting for /health. ${logs()}`);
}

function stopChild(child) {
  return new Promise((resolve) => {
    if (!child || child.exitCode !== null || child.signalCode !== null) return resolve();
    const forceTimer = setTimeout(() => {
      child.kill('SIGKILL');
    }, 3000);
    child.once('exit', () => {
      clearTimeout(forceTimer);
      resolve();
    });
    child.kill('SIGTERM');
  });
}

async function main() {
  const mockPort = await getFreePort();
  const apiPort = await getFreePort();
  const mockUrl = `http://127.0.0.1:${mockPort}`;
  const baseUrl = `http://127.0.0.1:${apiPort}`;

  const mockServer = createMockProvider();
  await new Promise((resolve) => mockServer.listen(mockPort, '127.0.0.1', resolve));

  let stdout = '';
  let stderr = '';
  let child;
  const logs = () => `\n--- stdout ---\n${stdout}\n--- stderr ---\n${stderr}`;

  try {
    child = spawn(process.execPath, ['src/server.js'], {
      cwd: rootDir,
      env: {
        ...process.env,
        NODE_ENV: 'development',
        PORT: String(apiPort),
        GEOCODING_BASE_URL: mockUrl,
        FORECAST_BASE_URL: mockUrl,
        UPSTREAM_TIMEOUT_MS: '5000',
        CACHE_TTL_SECONDS: '60',
        CACHE_MAX_ENTRIES: '200',
        CORS_ORIGINS: 'http://localhost:3000',
        TRUST_PROXY: 'false',
        RATE_LIMIT_WINDOW_MINUTES: '15',
        RATE_LIMIT_MAX: '120',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });

    await waitForHealth(baseUrl, child, logs);

    const health = await request(baseUrl, '/health');
    assert.equal(health.status, 200);
    assert.deepEqual(health.body, { status: 'ok' });
    assert.equal(health.headers.get('x-powered-by'), null);
    assert.ok(health.headers.get('content-security-policy'));
    assert.equal(health.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(health.headers.get('cross-origin-resource-policy'), 'cross-origin');

    const locations = await request(baseUrl, '/api/v1/locations?q=London');
    assert.equal(locations.status, 200);
    assert.equal(locations.body.success, true);
    assert.ok(locations.body.data.some((item) => item.name === 'London' && item.countryCode === 'GB'));
    assert.equal(locations.headers.get('x-cache'), 'MISS');

    const locationsCached = await request(baseUrl, '/api/v1/locations?q=London');
    assert.equal(locationsCached.status, 200);
    assert.equal(locationsCached.headers.get('x-cache'), 'HIT');

    const metric = await request(baseUrl, '/api/v1/weather/current?city=London&units=metric');
    assert.equal(metric.status, 200);
    assert.equal(metric.body.success, true);
    assert.equal(metric.body.data.location.name, 'London');
    assert.equal(metric.body.data.current.conditionGroup, 'rain');
    assert.equal(typeof metric.body.data.current.condition, 'string');
    assert.equal(metric.body.data.current.isDay, true);
    assert.deepEqual(metric.body.data.units, {
      temperature: '°C',
      windSpeed: 'km/h',
      precipitation: 'mm',
    });
    assert.equal(metric.headers.get('x-cache'), 'MISS');

    const metricCached = await request(baseUrl, '/api/v1/weather/current?city=London&units=metric');
    assert.equal(metricCached.status, 200);
    assert.equal(metricCached.headers.get('x-cache'), 'HIT');

    const imperial = await request(baseUrl, '/api/v1/weather/current?city=London&units=imperial');
    assert.equal(imperial.status, 200);
    assert.deepEqual(imperial.body.data.units, {
      temperature: '°F',
      windSpeed: 'mph',
      precipitation: 'inch',
    });

    const coordinates = await request(baseUrl, '/api/v1/weather/coordinates?lat=51.5&lon=-0.12');
    assert.equal(coordinates.status, 200);
    assert.equal(coordinates.body.data.location.latitude, 51.5);
    assert.equal(coordinates.body.data.location.longitude, -0.12);
    assert.equal(coordinates.body.data.location.timezone, 'Europe/London');
    assert.equal(coordinates.body.data.current.conditionGroup, 'rain');
    assert.equal(coordinates.headers.get('x-cache'), 'MISS');

    const unknown = await request(baseUrl, '/api/v1/weather/current?city=Unknownville');
    assert.equal(unknown.status, 404);
    assert.equal(unknown.body.message, 'Location not found');

    const shortCity = await request(baseUrl, '/api/v1/weather/current?city=A');
    assert.equal(shortCity.status, 422);
    assert.equal(shortCity.body.message, 'Validation failed');

    const unknownParam = await request(baseUrl, '/api/v1/locations?q=London&foo=bar');
    assert.equal(unknownParam.status, 422);

    const blockedOrigin = await request(baseUrl, '/api/v1/locations', {
      method: 'POST',
      headers: { Origin: 'https://evil.example' },
      body: { ping: true },
    });
    assert.equal(blockedOrigin.status, 403);

    const allowedOrigin = await request(baseUrl, '/api/v1/locations?q=Paris', {
      headers: { Origin: 'http://localhost:3000' },
    });
    assert.equal(allowedOrigin.status, 200);
    assert.equal(allowedOrigin.headers.get('access-control-allow-origin'), 'http://localhost:3000');

    console.log('Weather API Proxy offline smoke test passed');
  } catch (error) {
    console.error('Smoke test failed:', error);
    console.error(logs());
    process.exitCode = 1;
  } finally {
    await stopChild(child);
    await new Promise((resolve) => {
      mockServer.close(resolve);
      mockServer.closeAllConnections?.();
    });
  }
}

await main();
