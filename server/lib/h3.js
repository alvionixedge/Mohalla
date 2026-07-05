import { latLngToCell, gridDisk, cellToLatLng, greatCircleDistance, UNITS } from 'h3-js';
import { config } from '../config.js';

// H3 index columns are stored as BIGINT (see migrations/0001_init.sql). h3-js
// returns hex strings by default; we keep BigInt for storage/index efficiency
// and hex strings for the wire format (matches the spec's example payloads).
export function cellHexToBigInt(hex) {
  return BigInt('0x' + hex).toString();
}

export function cellBigIntToHex(value) {
  return BigInt(value).toString(16);
}

export function resolveCells(lat, lng) {
  return {
    h3_res7: cellHexToBigInt(latLngToCell(lat, lng, config.geo.resDistrict)),
    h3_res8: cellHexToBigInt(latLngToCell(lat, lng, config.geo.resNeighborhood)),
    h3_res9: cellHexToBigInt(latLngToCell(lat, lng, config.geo.resPrecise))
  };
}

// Maps a requested radius to a gridDisk k value at resolution 8 (~0.46km edge).
// k=1 ~ 1km, k=3 ~ 3-5km, per Tech Spec §1.4.
export function kForRadius(radiusM) {
  if (radiusM <= 1200) return 1;
  if (radiusM <= 2500) return 2;
  if (radiusM <= 5000) return 3;
  if (radiusM <= 8000) return 4;
  return Math.min(8, Math.ceil(radiusM / 1500));
}

export function candidateCellsHex(lat, lng, radiusM) {
  const centerHex = latLngToCell(lat, lng, config.geo.resNeighborhood);
  const k = kForRadius(radiusM);
  return { cell: centerHex, k, cells: gridDisk(centerHex, k) };
}

export function candidateCellsBigInt(lat, lng, radiusM) {
  const { cell, k, cells } = candidateCellsHex(lat, lng, radiusM);
  return { cell, k, cells: cells.map(cellHexToBigInt) };
}

export function distanceMeters(lat1, lng1, lat2, lng2) {
  return greatCircleDistance([lat1, lng1], [lat2, lng2], UNITS.m);
}

export { cellToLatLng };
