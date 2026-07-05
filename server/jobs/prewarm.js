import { getRedis } from '../lib/redis.js';
import { cellToLatLng, cellBigIntToHex } from '../lib/h3.js';
import { refreshCellCache } from '../modules/feed/service.js';
import { config } from '../config.js';

const redis = getRedis();
const TOP_N_CELLS = 25;
const LANGS_TO_WARM = ['en', 'hi'];

// Identifies high-traffic H3 cells (by request volume tracked in the
// `feed:hot_cells` Redis sorted set) and refreshes their feed cache before
// TTL expiry (spec §4.1 pre-warming). Safe to call repeatedly / concurrently.
export async function runPrewarmCycle() {
  if (typeof redis.zrevrange !== 'function') return { warmed: 0 };

  const hotCells = await redis.zrevrange('feed:hot_cells', 0, TOP_N_CELLS - 1);
  let warmed = 0;
  for (const cellDecimal of hotCells) {
    const hex = cellBigIntToHex(cellDecimal);
    const [lat, lng] = cellToLatLng(hex);
    for (const lang of LANGS_TO_WARM) {
      try {
        await refreshCellCache(cellDecimal, lat, lng, config.geo.defaultRadiusM, lang);
        warmed++;
      } catch (err) {
        console.error(`[prewarm] failed for cell ${cellDecimal}/${lang}`, err.message);
      }
    }
  }
  return { warmed, cellsConsidered: hotCells.length };
}
