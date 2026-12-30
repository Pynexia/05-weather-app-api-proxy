import app from './app.js';
import { env } from './config/env.js';

let server;
let shuttingDown = false;

function start() {
  server = app.listen(env.PORT, () => {
    console.log(`Weather API Proxy listening on port ${env.PORT}`);
  });
}

async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`${signal} received, shutting down gracefully`);

  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

start();
