import { createApp } from './app.js';
import { config, assertProductionConfig } from './config.js';
import { pool } from './db/pool.js';

const problems = assertProductionConfig();
if (problems.length) {
  console.error('[boot] refusing to start in production with missing config:\n - ' + problems.join('\n - '));
  process.exit(1);
}

async function main() {
  try {
    await pool.query('SELECT 1');
    console.log('[boot] database connection OK');
  } catch (err) {
    console.error('[boot] could not reach the database:', err.message || err.code || err);
    if (config.env === 'production') process.exit(1);
    console.warn('[boot] continuing without a database — most endpoints will fail until DATABASE_URL is set and migrations are run.');
  }

  const app = createApp();
  const server = app.listen(config.port, () => {
    console.log(`[boot] Mohalla Connect listening on :${config.port} (${config.env})`);
  });

  const shutdown = (signal) => {
    console.log(`[boot] received ${signal}, shutting down...`);
    server.close(() => {
      pool.end().finally(() => process.exit(0));
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main();
