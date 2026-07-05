import Redis from 'ioredis';
import { config } from '../config.js';

let client = null;

export function getRedis() {
  if (client) return client;
  if (!config.redisUrl) {
    console.warn('[redis] REDIS_URL not set — using in-process fallback (single instance only, no persistence).');
    client = new MemoryRedisFallback();
    return client;
  }
  client = new Redis(config.redisUrl, { maxRetriesPerRequest: 3 });
  client.on('error', (err) => console.error('[redis] error', err.message));
  return client;
}

// Minimal in-memory stand-in for local/demo boots with no REDIS_URL. Implements
// only the handful of commands this codebase actually calls, so behavior stays
// obvious rather than emulating the full Redis command surface.
class MemoryRedisFallback {
  constructor() {
    this.store = new Map();
    this.hashes = new Map();
  }
  _expired(key) {
    const e = this.expiries?.get(key);
    if (e && e < Date.now()) {
      this.store.delete(key);
      return true;
    }
    return false;
  }
  async get(key) {
    if (this._expired(key)) return null;
    return this.store.has(key) ? this.store.get(key) : null;
  }
  async set(key, value, ...args) {
    this.store.set(key, value);
    const exIdx = args.indexOf('EX');
    if (exIdx !== -1) this._setExpiry(key, parseInt(args[exIdx + 1], 10));
    return 'OK';
  }
  async setex(key, ttlSec, value) {
    this.store.set(key, value);
    this._setExpiry(key, ttlSec);
    return 'OK';
  }
  _setExpiry(key, ttlSec) {
    this.expiries = this.expiries || new Map();
    this.expiries.set(key, Date.now() + ttlSec * 1000);
  }
  async del(key) {
    this.store.delete(key);
    return 1;
  }
  async incr(key) {
    const v = (parseInt(this.store.get(key), 10) || 0) + 1;
    this.store.set(key, String(v));
    return v;
  }
  async expire(key, ttlSec) {
    this._setExpiry(key, ttlSec);
    return 1;
  }
  async ttl(key) {
    const e = this.expiries?.get(key);
    return e ? Math.ceil((e - Date.now()) / 1000) : -1;
  }
  async zincrby(key, incr, member) {
    const h = this.hashes.get(key) || new Map();
    const v = (h.get(member) || 0) + Number(incr);
    h.set(member, v);
    this.hashes.set(key, h);
    return v;
  }
  async zrevrange(key, start, stop) {
    const h = this.hashes.get(key) || new Map();
    return [...h.entries()].sort((a, b) => b[1] - a[1]).slice(start, stop === -1 ? undefined : stop + 1).map(([m]) => m);
  }
  duplicate() {
    return this;
  }
}
