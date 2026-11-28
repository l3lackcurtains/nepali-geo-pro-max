/**
 * Point-in-polygon — ray-casting algorithm. No external deps.
 *
 * Used by `getProvinceByCoords` / `getDistrictByCoords` to resolve
 * which admin unit a `(lat, lng)` falls inside.
 *
 * Boundary convention: a point that lies exactly on a polygon edge or vertex
 * is reported as **inside** the polygon ("covers" semantics, as in
 * PostGIS `ST_Covers`). Without this, shared border coordinates would
 * randomly resolve to "not found" depending on the local winding of the ring.
 * A point on the boundary of a hole still counts as inside the polygon.
 */

import type {
  AdminFeature,
  DistrictGeoFeatureCollection,
  LocalUnitGeoFeatureCollection,
  PolygonGeometry,
  Position,
  ProvinceGeoFeatureCollection,
} from "./types.js";

/** Tolerance (in degrees) used when testing whether a point sits on an edge. */
const ON_EDGE_EPSILON = 1e-12;

/**
 * True if point `[lng, lat]` is inside any polygon in `geom`.
 *
 * Points on the boundary count as inside.
 *
 * @param point - `[lng, lat]` position.
 * @param geom - Polygon or MultiPolygon geometry.
 * @returns `true` when the point is covered by the geometry.
 */
export function pointInGeometry(point: Position, geom: PolygonGeometry): boolean {
  if (geom.type === "Polygon") {
    return pointInPolygon(point, geom.coordinates);
  }
  for (const poly of geom.coordinates) {
    if (pointInPolygon(point, poly)) return true;
  }
  return false;
}

/**
 * Standard ray-casting in lng/lat space — fine at country scale.
 *
 * @param point - `[lng, lat]` position.
 * @param polygon - Rings of a single polygon; the first is the exterior ring,
 *   any further rings are holes.
 * @returns `true` when the point is inside the polygon (boundary included).
 */
function pointInPolygon(
  point: Position,
  polygon: readonly (readonly Position[])[],
): boolean {
  // First ring = exterior; subsequent = holes.
  const exterior = polygon[0];
  if (!exterior) return false;
  const location = pointInRing(point, exterior);
  if (location === "outside") return false;
  for (let i = 1; i < polygon.length; i++) {
    // A hole only excludes points that are strictly inside it — its own
    // boundary still belongs to the polygon.
    if (pointInRing(point, polygon[i]!) === "inside") return false;
  }
  return true;
}

/**
 * Classify a point against a ring.
 *
 * @param point - `[lng, lat]` position.
 * @param ring - Ring positions (closed).
 * @returns `"inside"`, `"outside"`, or `"boundary"`.
 */
function pointInRing(
  point: Position,
  ring: readonly Position[],
): "inside" | "outside" | "boundary" {
  const [x, y] = point;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]!;
    const [xj, yj] = ring[j]!;
    if (onSegment(x, y, xi, yi, xj, yj)) return "boundary";
    const intersects =
      yi > y !== yj > y &&
      x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (intersects) inside = !inside;
  }
  return inside ? "inside" : "outside";
}

/**
 * Is `(x, y)` on the segment `p1 → p2`?
 *
 * @param x - Longitude of the point.
 * @param y - Latitude of the point.
 * @param x1 - Longitude of the segment start.
 * @param y1 - Latitude of the segment start.
 * @param x2 - Longitude of the segment end.
 * @param y2 - Latitude of the segment end.
 * @returns `true` when the point lies on the (closed) segment.
 */
function onSegment(
  x: number,
  y: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): boolean {
  const cross = (x - x1) * (y2 - y1) - (y - y1) * (x2 - x1);
  if (Math.abs(cross) > ON_EDGE_EPSILON) return false;
  // Collinear — check that the point lies between the two endpoints.
  const dot = (x - x1) * (x - x2) + (y - y1) * (y - y2);
  return dot <= ON_EDGE_EPSILON;
}

/**
 * Find the first feature in `fc` whose geometry contains `(lat, lng)`.
 *
 * Points on a feature boundary are considered contained.
 *
 * @param fc - A GeoJSON FeatureCollection.
 * @param lat - Latitude in decimal degrees.
 * @param lng - Longitude in decimal degrees.
 * @returns The first matching feature, or `undefined` if no match (e.g. the
 *   point is outside Nepal, or the coordinates are not finite).
 */
export function findFeatureByCoords<F extends AdminFeature>(
  fc: { readonly features: readonly F[] },
  lat: number,
  lng: number,
): F | undefined {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return undefined;
  const point: Position = [lng, lat];
  for (const f of fc.features) {
    if (pointInGeometry(point, f.geometry)) return f;
  }
  return undefined;
}

/**
 * Convenience wrappers — these accept the bundled FeatureCollections from
 * the `nepali-geo-pro-max/geo/*` subpath imports.
 *
 * @param provinces - Province FeatureCollection.
 * @param lat - Latitude in decimal degrees.
 * @param lng - Longitude in decimal degrees.
 * @returns The matching province feature, or `undefined`.
 */
export function findProvinceFeatureByCoords(
  provinces: ProvinceGeoFeatureCollection,
  lat: number,
  lng: number,
) {
  return findFeatureByCoords(provinces, lat, lng);
}

/**
 * Find the district containing `(lat, lng)`.
 *
 * @param districts - District FeatureCollection.
 * @param lat - Latitude in decimal degrees.
 * @param lng - Longitude in decimal degrees.
 * @returns The matching district feature, or `undefined`.
 */
export function findDistrictFeatureByCoords(
  districts: DistrictGeoFeatureCollection,
  lat: number,
  lng: number,
) {
  return findFeatureByCoords(districts, lat, lng);
}

/**
 * Find the local unit containing `(lat, lng)`.
 *
 * @param localUnits - Local-unit FeatureCollection.
 * @param lat - Latitude in decimal degrees.
 * @param lng - Longitude in decimal degrees.
 * @returns The matching local-unit feature, or `undefined`.
 */
export function findLocalUnitFeatureByCoords(
  localUnits: LocalUnitGeoFeatureCollection,
  lat: number,
  lng: number,
) {
  return findFeatureByCoords(localUnits, lat, lng);
}
