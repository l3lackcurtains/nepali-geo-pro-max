/**
 * Hierarchy lookups: provinces → districts → local-units.
 *
 * All lookups are O(n) over the small in-memory tables. Indexed by `id`,
 * `nameEn` (case-insensitive), `nameNe`, slug, and aliases.
 *
 * Matching rules (identical for every level):
 *  - `id` — exact, case-sensitive (`"P3.D05"`).
 *  - `slug` — exact, case-insensitive (`"kathmandu"`).
 *  - `nameEn` / `nameNe` — case-insensitive and accent/Devanagari-normalised
 *    (see `fold`), so `"KATHMANDU"` and `"काठमाडौं"` both resolve.
 *  - `aliases` — case-insensitive, same normalisation.
 *
 * Ambiguity: several names legitimately repeat across districts (there are 20
 * duplicated palika names, e.g. `"Triveni Municipality"`). Lookups are
 * deterministic — the first record in canonical order (province → district →
 * local unit, then ascending id) wins. Use `getLocalUnitsByDistrict()` /
 * `getLocalUnitsByProvince()` to enumerate the candidates instead of relying
 * on the winner.
 */

import { DISTRICTS } from "./data/districts.js";
import { LOCAL_UNITS } from "./data/local-units.js";
import { PROVINCES } from "./data/provinces.js";
import type {
  District,
  DistrictId,
  LocalUnit,
  LocalUnitId,
  Province,
  ProvinceId,
} from "./types.js";
import { containsFolded, fold, requireString } from "./util.js";

// ---------- Provinces ----------

/** All provinces. */
export function getProvinces(): readonly Province[] {
  return PROVINCES;
}

/**
 * Lookup a province by canonical id, number, slug, English/Nepali name, or alias.
 *
 * @param query - Province id (`"P3"`), number (`3`), slug, name, or alias.
 * @returns The matching province, or `undefined` when there is no match.
 */
export function getProvince(query: string | number | ProvinceId): Province | undefined {
  if (typeof query === "number") {
    if (!Number.isFinite(query)) return undefined;
    return PROVINCES.find((p) => p.number === query);
  }
  requireString(query, "getProvince");
  const q = fold(query);
  return PROVINCES.find(
    (p) =>
      p.id === query ||
      p.slug === q ||
      fold(p.nameEn) === q ||
      fold(p.nameNe) === q ||
      p.aliases.some((a) => fold(a) === q),
  );
}

// ---------- Districts ----------

/** All districts. */
export function getDistricts(): readonly District[] {
  return DISTRICTS;
}

/**
 * Districts belonging to a given province.
 *
 * @param province - Province id, number, slug, name, or alias.
 * @returns The districts of that province (empty when the province is unknown).
 */
export function getDistrictsByProvince(
  province: string | number | ProvinceId,
): readonly District[] {
  const p = getProvince(province);
  if (!p) return [];
  return DISTRICTS.filter((d) => d.provinceId === p.id);
}

/**
 * Lookup a district by id, English/Nepali name, slug, or alias.
 *
 * @param query - District id (`"P3.D05"`), slug, name, or alias.
 * @returns The matching district, or `undefined` when there is no match.
 */
export function getDistrict(query: string | DistrictId): District | undefined {
  requireString(query, "getDistrict");
  const q = fold(query);
  return DISTRICTS.find(
    (d) =>
      d.id === query ||
      d.slug === q ||
      fold(d.nameEn) === q ||
      fold(d.nameNe) === q ||
      d.aliases.some((a) => fold(a) === q),
  );
}

// ---------- Local Units ----------

/**
 * All local-level units (palikas) shipped with this package — 753 in total.
 */
export function getLocalUnits(): readonly LocalUnit[] {
  return LOCAL_UNITS;
}

/**
 * Local units inside a given district.
 *
 * @param district - District id, slug, name, or alias.
 * @returns The local units of that district (empty when the district is unknown).
 */
export function getLocalUnitsByDistrict(
  district: string | DistrictId,
): readonly LocalUnit[] {
  const d = getDistrict(district);
  if (!d) return [];
  return LOCAL_UNITS.filter((u) => u.districtId === d.id);
}

/**
 * Local units inside a given province (across all its districts).
 *
 * @param province - Province id, number, slug, name, or alias.
 * @returns The local units of that province (empty when the province is unknown).
 */
export function getLocalUnitsByProvince(
  province: string | number | ProvinceId,
): readonly LocalUnit[] {
  const p = getProvince(province);
  if (!p) return [];
  const districtIds = new Set(
    DISTRICTS.filter((d) => d.provinceId === p.id).map((d) => d.id),
  );
  return LOCAL_UNITS.filter((u) => districtIds.has(u.districtId));
}

/**
 * Lookup a local unit by id, English/Nepali name, slug, or alias.
 *
 * A partial name (e.g. `"Kathmandu Metropolitan"`) also resolves, but only
 * when it identifies exactly one local unit — ambiguous fragments such as
 * `"City"` or `"Municipality"` deliberately resolve to `undefined`.
 *
 * @param query - Local unit id (`"P3.D05.L01"`), slug, name, or alias.
 * @returns The matching local unit, or `undefined` when there is no match.
 */
export function getLocalUnit(
  query: string | LocalUnitId,
): LocalUnit | undefined {
  requireString(query, "getLocalUnit");
  const q = fold(query);
  const exact = LOCAL_UNITS.find(
    (u) =>
      u.id === query ||
      u.slug === q ||
      fold(u.nameEn) === q ||
      fold(u.nameNe) === q ||
      u.aliases.some((a) => fold(a) === q),
  );
  if (exact) return exact;
  // Partial-name fallback: only accept it when it is unambiguous.
  const partial = LOCAL_UNITS.filter((u) => containsFolded(u.nameEn, query));
  return partial.length === 1 ? partial[0] : undefined;
}

/**
 * Lookup a local unit by postal code.
 *
 * @param code - 5-digit postal code (e.g. `"44600"`).
 * @returns The first local unit carrying that postal code, or `undefined`.
 */
export function findByPostalCode(code: string): LocalUnit | undefined {
  requireString(code, "findByPostalCode");
  return LOCAL_UNITS.find((u) => u.postalCode === code);
}

// ---------- Reverse / hierarchy walk ----------

/**
 * Get the parent chain `(province, district, localUnit)` from a leaf id.
 *
 * @param id - A district id (`"P3.D05"`) or local unit id (`"P3.D05.L01"`).
 * @returns The resolved ancestors (empty when the id is unknown).
 */
export function getParents(id: DistrictId | LocalUnitId): {
  province?: Province;
  district?: District;
  localUnit?: LocalUnit;
} {
  requireString(id, "getParents");
  const dotCount = (id.match(/\./g) ?? []).length;
  if (dotCount === 1) {
    // District id
    const d = getDistrict(id as DistrictId);
    if (!d) return {};
    return { province: getProvince(d.provinceId), district: d };
  }
  if (dotCount === 2) {
    // Local unit id
    const u = getLocalUnit(id as LocalUnitId);
    if (!u) return {};
    const d = getDistrict(u.districtId);
    if (!d) return { localUnit: u };
    return {
      province: getProvince(d.provinceId),
      district: d,
      localUnit: u,
    };
  }
  return {};
}

// ---------- Iterators ----------

/** Iterate every province. */
export function* eachProvince(): IterableIterator<Province> {
  for (const p of PROVINCES) yield p;
}

/** Iterate every district. */
export function* eachDistrict(): IterableIterator<District> {
  for (const d of DISTRICTS) yield d;
}

/** Iterate every local unit currently in the registry. */
export function* eachLocalUnit(): IterableIterator<LocalUnit> {
  for (const u of LOCAL_UNITS) yield u;
}

// ---------- Validation predicates ----------

/**
 * Is `query` a known province?
 *
 * @param query - Province id, number, slug, name, or alias.
 * @returns `true` when the province resolves.
 */
export function isValidProvince(query: string | number): boolean {
  return getProvince(query) !== undefined;
}

/**
 * Is `query` a known district?
 *
 * @param query - District id, slug, name, or alias.
 * @returns `true` when the district resolves.
 */
export function isValidDistrict(query: string): boolean {
  return getDistrict(query) !== undefined;
}

/**
 * Is `query` a known local unit?
 *
 * @param query - Local unit id, slug, name, or alias.
 * @returns `true` when the local unit resolves.
 */
export function isValidLocalUnit(query: string): boolean {
  return getLocalUnit(query) !== undefined;
}

/**
 * Does a ward number exist inside a local unit?
 *
 * @param localUnit - Local unit id, slug, name, or alias.
 * @param ward - Ward number (1-based).
 * @returns `true` when `ward` is an integer within `1..localUnit.wards`.
 */
export function isValidWard(localUnit: string | LocalUnitId, ward: number): boolean {
  const u = getLocalUnit(localUnit);
  if (!u) return false;
  return Number.isInteger(ward) && ward >= 1 && ward <= u.wards;
}

// Re-export raw arrays for convenience.
export { DISTRICTS, LOCAL_UNITS, PROVINCES };
