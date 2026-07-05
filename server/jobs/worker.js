import { Worker } from 'bullmq';
import { config } from '../config.js';
import { processOcrJob } from '../modules/society/service.js';
import { processPushFanout } from '../modules/notifications/service.js';
import { runPrewarmCycle } from './prewarm.js';

// Separate process (`npm run worker`) that processes BullMQ queues backed by
// real Redis. Only meaningful when REDIS_URL is set — without it, jobs run
// inline in the API process instead (see server/jobs/queue.js) and this
// process has nothing to do.
if (!config.redisUrl) {
  console.warn('[worker] REDIS_URL is not set — nothing to do (jobs run inline in the API process). Exiting.');
  process.exit(0);
}

const connection = { url: config.redisUrl };

new Worker('ocrProcess', (job) => processOcrJob(job.name, job.data), { connection });
new Worker('pushFanout', (job) => processPushFanout(job.name, job.data), { connection });

console.log('[worker] listening on queues: ocrProcess, pushFanout');

// Feed cache pre-warming (spec §4.1) — runs on a fixed interval rather than a
// queued job since it's a recurring sweep, not a one-off task triggered by an event.
const PREWARM_INTERVAL_MS = 30_000;
setInterval(() => {
  runPrewarmCycle()
    .then(({ warmed, cellsConsidered }) => {
      if (cellsConsidered) console.log(`[worker] pre-warm: refreshed ${warmed} cache entries across ${cellsConsidered} hot cells`);
    })
    .catch((err) => console.error('[worker] pre-warm cycle failed', err));
}, PREWARM_INTERVAL_MS);
