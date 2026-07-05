import { Queue } from 'bullmq';
import { config } from '../config.js';

// BullMQ requires a real Redis (blocking commands, etc.) — it cannot run
// against the in-process fallback used when REDIS_URL is unset. In that
// case jobs run inline synchronously instead of going through a queue, so
// the app is fully functional without any infra for local development.
const hasRealRedis = Boolean(config.redisUrl);

function makeConnection() {
  return { url: config.redisUrl };
}

const queues = new Map();
const inlineHandlers = new Map();

export function defineQueue(name) {
  if (hasRealRedis) {
    if (!queues.has(name)) {
      queues.set(name, new Queue(name, { connection: makeConnection() }));
    }
    return {
      real: true,
      async add(jobName, data) {
        return queues.get(name).add(jobName, data, {
          attempts: 3,
          backoff: { type: 'exponential', delay: 2000 }
        });
      }
    };
  }
  return {
    real: false,
    async add(jobName, data) {
      const handler = inlineHandlers.get(name);
      if (!handler) {
        console.warn(`[queue:${name}] no inline handler registered — dropping job "${jobName}"`);
        return null;
      }
      // Fire-and-forget, matching async queue semantics; errors are logged, not thrown,
      // so a caller's HTTP response never blocks on job processing.
      Promise.resolve(handler(jobName, data)).catch((err) =>
        console.error(`[queue:${name}] inline job "${jobName}" failed`, err)
      );
      return null;
    }
  };
}

// Registers the fallback processor used when there is no real Redis/BullMQ worker.
export function registerInlineHandler(name, handler) {
  inlineHandlers.set(name, handler);
}

export function hasRealQueue() {
  return hasRealRedis;
}
