import { describe, expect, it } from "vitest";
import {
  DISTRICTS,
  LOCAL_UNITS,
  LOCAL_UNIT_TYPE_COUNTS,
  POSTAL_CODES,
  POSTAL_CODES_2025,
  TOTAL_LOCAL_UNITS,
  computeBBox,
  findDistrictFeatureByCoords,
  findLocalUnitFeatureByCoords,
  formatAddress,
  getDistrict,
  getLegacyDistrict,
  getLocalUnit,
  isValidLocalUnit,
  getProvince,
  getRegion,
  getZone,
  crossWalk,
  getCurrentDistrictsForLegacyDistrict,
  getLegacyDistrictForCurrentDistrict,
  parseAddress,
  pointInGeometry,
  search,
  toSvg,
  toSvgPaths,
  validateAddress,
} from "../src/index.js";
import { NEPAL_DISTRICTS_GEO } from "../src/geo/districts.geo.js";
import { NEPAL_LOCAL_UNITS_GEO } from "../src/geo/local-units.geo.js";

/**
 * Regression suite for the correctness fixes in this release, plus guard tests
 * for behaviour that was already correct. Most tests failed before the fix;
 * the exact-lookup and unchanged-arithmetic guards did not.
 */

/** Minimal ASCII fold used by the assertions below. */
function foldName(s: string): string {
  return s.toLowerCase().trim();
}

describe("point-in-polygon: boundary points count as inside", () => {
  it("a polygon vertex is inside its own polygon", () => {
    const ktm = NEPAL_DISTRICTS_GEO.features.find(
      (f) => f.properties.nameEn === "Kathmandu",
    )!;
    const ring =
      ktm.geometry.type === "Polygon"
        ? ktm.geometry.coordinates[0]
        : ktm.geometry.coordinates[0]![0]!;
    expect(pointInGeometry(ring[0]!, ktm.geometry)).toBe(true);
  });

  it("a point on an edge is inside its own polygon", () => {
    const ktm = NEPAL_DISTRICTS_GEO.features.find(
      (f) => f.properties.nameEn === "Kathmandu",
    )!;
    const ring =
      ktm.geometry.type === "Polygon"
        ? ktm.geometry.coordinates[0]
        : ktm.geometry.coordinates[0]![0]!;
    const a = ring[0]!;
    const b = ring[1]!;
    const mid: [number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    expect(pointInGeometry(mid, ktm.geometry)).toBe(true);
  });

  it("every district vertex is inside its own district polygon", () => {
    let outside = 0;
    let total = 0;
    for (const f of NEPAL_DISTRICTS_GEO.features) {
      const rings =
        f.geometry.type === "Polygon"
          ? f.geometry.coordinates
          : f.geometry.coordinates.flat();
      for (const ring of rings) {
        for (const p of ring) {
          total++;
          if (!pointInGeometry(p, f.geometry)) outside++;
        }
      }
    }
    expect(total).toBeGreaterThan(1000);
    expect(outside).toBe(0);
  });

  it("every local-unit vertex is inside its own local-unit polygon", () => {
    let outside = 0;
    let total = 0;
    for (const f of NEPAL_LOCAL_UNITS_GEO.features) {
      const rings =
        f.geometry.type === "Polygon"
          ? f.geometry.coordinates
          : f.geometry.coordinates.flat();
      for (const ring of rings) {
        for (const p of ring) {
          total++;
          if (!pointInGeometry(p, f.geometry)) outside++;
        }
      }
    }
    expect(total).toBeGreaterThan(1000);
    expect(outside).toBe(0);
  });

  it("a point on a hole boundary still belongs to the polygon", () => {
    // The local-unit dataset ships two polygons with holes.
    const withHole = NEPAL_LOCAL_UNITS_GEO.features.find((f) => {
      const polys =
        f.geometry.type === "Polygon"
          ? [f.geometry.coordinates]
          : f.geometry.coordinates;
      return polys.some((p) => p.length > 1);
    })!;
    const polys =
      withHole.geometry.type === "Polygon"
        ? [withHole.geometry.coordinates]
        : withHole.geometry.coordinates;
    const hole = polys.find((p) => p.length > 1)![1]!;
    const v = hole[0]!;
    expect(pointInGeometry(v, withHole.geometry)).toBe(true);
  });
});

describe("geo/svg: degenerate input is rejected", () => {
  it("toSvg rejects a non-positive width", () => {
    expect(() => toSvg(NEPAL_DISTRICTS_GEO, { width: 0 })).toThrow(RangeError);
    expect(() => toSvg(NEPAL_DISTRICTS_GEO, { width: -10 })).toThrow(RangeError);
  });

  it("toSvg rejects a non-positive height", () => {
    expect(() => toSvg(NEPAL_DISTRICTS_GEO, { width: 300, height: 0 })).toThrow(
      RangeError,
    );
  });

  it("toSvg rejects a negative padding", () => {
    expect(() => toSvg(NEPAL_DISTRICTS_GEO, { width: 300, padding: -1 })).toThrow(
      RangeError,
    );
  });

  it("toSvgPaths rejects padding that leaves no room", () => {
    expect(() =>
      toSvgPaths(NEPAL_DISTRICTS_GEO, { width: 16, padding: 8 }),
    ).toThrow(RangeError);
  });

  it("computeBBox throws for an empty FeatureCollection instead of ±Infinity", () => {
    expect(() =>
      computeBBox({ type: "FeatureCollection", features: [] } as never),
    ).toThrow(RangeError);
  });
});

describe("lookup: ambiguous fragments never resolve", () => {
  it("getLocalUnit(\"City\") is undefined (733 candidates)", () => {
    expect(getLocalUnit("City")).toBeUndefined();
    expect(getLocalUnit("Municipality")).toBeUndefined();
    expect(getLocalUnit("Rural")).toBeUndefined();
  });

  it("isValidLocalUnit(\"City\") is false", () => {
    expect(isValidLocalUnit("City")).toBe(false);
    expect(getLocalUnit("City")).toBeUndefined();
  });

  it("a unique partial name still resolves", () => {
    expect(getLocalUnit("Kathmandu Metropolitan")?.nameEn).toBe(
      "Kathmandu Metropolitan City",
    );
  });

  it("exact lookups are unaffected", () => {
    expect(getLocalUnit("Kathmandu Metropolitan City")?.id).toBe("P3.D05.L01");
    expect(getLocalUnit("KMC")?.nameEn).toBe("Kathmandu Metropolitan City");
    expect(getLocalUnit("Patan")?.nameEn).toBe("Lalitpur Metropolitan City");
  });

  it("non-string input throws a TypeError", () => {
    expect(() => getLocalUnit(null as never)).toThrow(TypeError);
    expect(() => getLocalUnit(123 as never)).toThrow(TypeError);
    expect(() => getDistrict(undefined as never)).toThrow(TypeError);
    expect(() => getProvince({} as never)).toThrow(TypeError);
  });
});

describe("lookup: Devanagari names are normalised", () => {
  it("candrabindu and anusvara spellings both resolve", () => {
    expect(getDistrict("काठमाडौँ")?.nameEn).toBe("Kathmandu");
    expect(getDistrict("काठमाडौं")?.nameEn).toBe("Kathmandu");
  });

  it("surrounding whitespace is ignored", () => {
    expect(getDistrict("  Kathmandu  ")?.nameEn).toBe("Kathmandu");
    expect(getDistrict(" काठमाडौँ ")?.nameEn).toBe("Kathmandu");
  });

  it("Devanagari local-unit names resolve", () => {
    expect(getLocalUnit("काठमाडौं महानगरपालिका")?.nameEn).toBe(
      "Kathmandu Metropolitan City",
    );
    expect(getLocalUnit("जनकपुर")?.nameEn).toBe(
      "Janakpurdham Sub-Metropolitan City",
    );
    expect(getLocalUnit("पोखरा")?.nameEn).toBe("Pokhara Metropolitan City");
  });
});

describe("validate: ward and postal code are checked", () => {
  it("rejects a non-positive ward", () => {
    const r = validateAddress({ ward: 0 });
    expect(r.ok).toBe(false);
    expect(r.errors.some((e) => e.field === "ward")).toBe(true);
  });

  it("rejects a fractional ward", () => {
    const r = validateAddress({ ward: 5.5 });
    expect(r.ok).toBe(false);
    expect(r.errors.some((e) => e.field === "ward")).toBe(true);
  });

  it("rejects a NaN ward", () => {
    const r = validateAddress({ ward: NaN });
    expect(r.ok).toBe(false);
    expect(r.errors.some((e) => e.field === "ward")).toBe(true);
  });

  it("still rejects an out-of-range ward", () => {
    const r = validateAddress({
      localUnit: "Kathmandu Metropolitan City",
      ward: 99,
    });
    expect(r.ok).toBe(false);
    expect(r.errors.some((e) => e.field === "ward")).toBe(true);
  });

  it("rejects a malformed postal code", () => {
    for (const code of ["abc", "4460", "446000", "44 00"]) {
      const r = validateAddress({ postalCode: code });
      expect(r.ok).toBe(false);
      expect(r.errors.some((e) => e.field === "postalCode")).toBe(true);
    }
  });

  it("accepts a well-formed postal code", () => {
    expect(validateAddress({ postalCode: "44600" }).ok).toBe(true);
  });

  it("rejects an unknown local unit", () => {
    const r = validateAddress({ localUnit: "City", ward: 1 });
    expect(r.ok).toBe(false);
    expect(r.errors[0]?.field).toBe("localUnit");
    expect(r.errors[0]?.code).toBe("unknown");
  });

  it("flags a local unit that belongs to another province", () => {
    const r = validateAddress({
      province: "Koshi",
      localUnit: "Kathmandu Metropolitan City",
    });
    expect(r.ok).toBe(false);
    expect(r.errors.some((e) => e.code === "mismatch")).toBe(true);
  });

  it("throws a TypeError for non-object input", () => {
    expect(() => validateAddress(null as never)).toThrow(TypeError);
  });
});

describe("parse: documented ward and postal-code forms", () => {
  it("parses \"Ward No. 5\"", () => {
    expect(parseAddress("Ward No. 5, Kathmandu").parts.ward).toBe(5);
  });

  it("parses \"वडा नं. ५\"", () => {
    expect(parseAddress("वडा नं. ५, काठमाडौँ").parts.ward).toBe(5);
  });

  it("parses \"ward-5\" and \"W5\"", () => {
    expect(parseAddress("ward-5").parts.ward).toBe(5);
    expect(parseAddress("W5").parts.ward).toBe(5);
  });

  it("parses a Devanagari-numeral postal code", () => {
    const r = parseAddress("४४६००, काठमाडौँ");
    expect(r.parts.postalCode).toBe("44600");
    expect(r.unmatched).not.toContain("४४६००");
  });

  it("still parses the plain forms", () => {
    expect(parseAddress("44600, Kathmandu").parts.postalCode).toBe("44600");
    expect(parseAddress("वडा १०, काठमाडौँ").parts.ward).toBe(10);
  });
});

describe("search: score tiers are sane and input is validated", () => {
  const hits = (q: string) => search(q, { limit: 100 });

  it("a name that starts with the query outranks one that only contains it", () => {
    // "Barju Rural Municipality" used to outrank "Arjundhara Municipality"
    // for the query "arju" because both fell into the same scoring band.
    const top = hits("arju")[0]!;
    expect((top.record as { nameEn: string }).nameEn).toBe(
      "Arjundhara Municipality",
    );
    const barju = hits("arju").find(
      (h) => (h.record as { nameEn: string }).nameEn === "Barju Rural Municipality",
    )!;
    expect(top.score).toBeGreaterThan(barju.score);
  });

  it("a prefix query scores at least 0.85 for the matching record", () => {
    for (const q of ["kath", "pokh", "bhoj", "triv"]) {
      const hit = hits(q).find((h) =>
        foldName((h.record as { nameEn: string }).nameEn).startsWith(q),
      );
      if (!hit) continue;
      expect(hit.score).toBeGreaterThanOrEqual(0.85);
    }
  });

  it("an exact match scores 1", () => {
    expect(search("Bagmati")[0]!.score).toBe(1);
    expect(search("ललितपुर")[0]!.score).toBe(1);
  });

  it("refining a query never lowers the score of the record it refers to", () => {
    // "Jhapa" has no short alias, so only its own name fields can match.
    let previous = 0;
    for (const q of ["J", "Jh", "Jha", "Jhap", "Jhapa"]) {
      const hit = hits(q).find(
        (h) => (h.record as { nameEn: string }).nameEn === "Jhapa",
      )!;
      expect(hit.score).toBeGreaterThanOrEqual(previous - 1e-12);
      previous = hit.score;
    }
  });

  it("an exact match still outranks everything else", () => {
    const top = search("Bagmati")[0]!;
    expect(top.level).toBe("province");
    expect(top.score).toBe(1);
  });

  it("throws a TypeError for a non-string query", () => {
    expect(() => search(null as never)).toThrow(TypeError);
    expect(() => search(123 as never)).toThrow(TypeError);
  });

  it("a negative or zero limit returns no hits", () => {
    expect(search("a", { limit: 0 })).toEqual([]);
    expect(search("a", { limit: -1 })).toEqual([]);
    expect(search("a", { limit: -100 })).toEqual([]);
  });
});

describe("format: invalid input is rejected", () => {
  it("throws a TypeError for non-object parts", () => {
    expect(() => formatAddress(null as never)).toThrow(TypeError);
  });

  it("keeps the documented output", () => {
    expect(
      formatAddress({
        province: "Bagmati",
        district: "Kathmandu",
        localUnit: "Kathmandu Metropolitan City",
        ward: 5,
      }),
    ).toBe("Ward 5, Kathmandu Metropolitan City, Kathmandu, Bagmati Province");
  });
});

describe("data: geo local-unit metadata matches the registry", () => {
  it("Saptakoshi is a municipality in both datasets", () => {
    const registry = LOCAL_UNITS.find((u) => u.nameNe === "सप्तकोशी नगरपालिका")!;
    expect(registry.type).toBe("municipality");
    const geo = NEPAL_LOCAL_UNITS_GEO.features.find(
      (f) => f.properties.nameNe === "सप्तकोशी नगरपालिका",
    )!;
    expect(geo.properties.type).toBe("municipality");
  });

  it("no geo feature disagrees with the registry on the palika type", () => {
    const byDistrict = new Map<string, typeof LOCAL_UNITS>();
    for (const u of LOCAL_UNITS) {
      const list = byDistrict.get(u.districtId) ?? [];
      list.push(u);
      byDistrict.set(u.districtId, list);
    }
    let mismatches = 0;
    for (const f of NEPAL_LOCAL_UNITS_GEO.features) {
      const list = byDistrict.get(f.properties.districtId) ?? [];
      const owner = list.find((u) => u.nameNe === f.properties.nameNe);
      if (owner && owner.type !== f.properties.type) mismatches++;
    }
    expect(mismatches).toBe(0);
  });

  it("Kanchanpur's Mahakali uses the canonical Devanagari spelling", () => {
    const mahakali = LOCAL_UNITS.filter(
      (u) => u.nameEn === "Mahakali Municipality",
    );
    expect(mahakali).toHaveLength(2);
    for (const u of mahakali) {
      expect(u.nameNe).toBe("महाकाली नगरपालिका");
    }
  });
});

describe("data: postal-code tables line up with the registry", () => {
  const resolvePalika = (key: string) => {
    const direct = LOCAL_UNITS.filter((u) => u.nameEn.toLowerCase() === key);
    if (direct.length) return direct;
    const m = key.match(/^(.*) \((.*)\)$/);
    if (!m) return [];
    const cands = LOCAL_UNITS.filter((u) => u.nameEn.toLowerCase() === m[1]);
    const scoped = cands.filter((u) => {
      const d = DISTRICTS.find((x) => x.id === u.districtId);
      return d && d.nameEn.toLowerCase() === m[2];
    });
    return scoped.length ? scoped : cands.length === 1 ? cands : [];
  };

  it("every POSTAL_CODES key resolves to exactly one palika", () => {
    for (const key of Object.keys(POSTAL_CODES)) {
      expect(resolvePalika(key), `orphan postal-code key: ${key}`).toHaveLength(1);
    }
  });

  it("every palika postalCode matches the POSTAL_CODES table", () => {
    const byPalika = new Map<string, string>();
    for (const [key, code] of Object.entries(POSTAL_CODES)) {
      const hit = resolvePalika(key)[0];
      if (hit) byPalika.set(hit.id, code);
    }
    for (const u of LOCAL_UNITS) {
      if (u.postalCode) expect(byPalika.get(u.id)).toBe(u.postalCode);
    }
  });

  it("POSTAL_CODES_2025 codes carry the right province digit", () => {
    for (const [key, code] of Object.entries(POSTAL_CODES_2025)) {
      const hit = resolvePalika(key)[0];
      if (!hit) continue;
      const district = DISTRICTS.find((d) => d.id === hit.districtId)!;
      expect(code[0], `wrong province digit for ${key}`).toBe(
        district.provinceId.slice(1),
      );
    }
  });

  it("POSTAL_CODES_2025 district digits are unique inside a province", () => {
    const seen = new Map<string, Set<string>>();
    for (const [key, code] of Object.entries(POSTAL_CODES_2025)) {
      const hit = resolvePalika(key)[0];
      if (!hit) continue;
      const district = DISTRICTS.find((d) => d.id === hit.districtId)!;
      const bucket = seen.get(district.provinceId) ?? new Set<string>();
      bucket.add(`${code.slice(1, 3)}=${district.id}`);
      seen.set(district.provinceId, bucket);
    }
    for (const [provinceId, bucket] of seen) {
      const codes = new Set([...bucket].map((b) => b.split("=")[0]));
      expect(codes.size, `district code collision in ${provinceId}`).toBe(
        bucket.size,
      );
    }
  });

  it("the exported counts match the shipped data", () => {
    expect(TOTAL_LOCAL_UNITS).toBe(LOCAL_UNITS.length);
    for (const [type, count] of Object.entries(LOCAL_UNIT_TYPE_COUNTS)) {
      expect(
        LOCAL_UNITS.filter((u) => u.type === type).length,
        `type count mismatch for ${type}`,
      ).toBe(count);
    }
  });

  it("the geo local-unit dataset has one feature per registry palika", () => {
    const perDistrict = new Map<string, number>();
    for (const u of LOCAL_UNITS) {
      perDistrict.set(u.districtId, (perDistrict.get(u.districtId) ?? 0) + 1);
    }
    for (const f of NEPAL_LOCAL_UNITS_GEO.features) {
      expect(
        perDistrict.get(f.properties.districtId) ?? 0,
        `district ${f.properties.districtId}`,
      ).toBeGreaterThan(0);
    }
    expect(NEPAL_LOCAL_UNITS_GEO.features).toHaveLength(LOCAL_UNITS.length);
  });
});

describe("JSDoc examples stay truthful", () => {
  it("legacy.ts examples", () => {
    expect(getRegion("Western")?.id).toBe("R3");
    expect(getZone("Bagmati")?.id).toBe("Z05");
    expect(getLegacyDistrict("Kathmandu")?.id).toBe("LD23");
    expect(
      getCurrentDistrictsForLegacyDistrict("Nawalparasi").map((d) => d.nameEn),
    ).toEqual(["Nawalpur", "Parasi"]);
    expect(getLegacyDistrictForCurrentDistrict("Nawalpur")?.nameEn).toBe(
      "Nawalparasi",
    );
    expect(Object.keys(crossWalk("Kathmandu"))).toEqual([
      "legacy",
      "current",
      "zone",
      "region",
    ]);
  });

  it("index.ts examples", () => {
    expect(DISTRICTS).toHaveLength(77);
    const first = search("ललितपुर")[0]!;
    expect(first.level).toBe("district");
    expect(first.score).toBe(1);
  });

  it("search.ts examples", () => {
    const names = search("Lalitpur").map(
      (h) => (h.record as { nameEn: string }).nameEn,
    );
    expect(names).toContain("Lalitpur");
    expect(names).toContain("Lalitpur Metropolitan City");
    expect(
      search("Janakpur", { levels: ["local-unit"] })[0]?.record,
    ).toBeDefined();
  });

  it("format.ts style presets", () => {
    const parts = {
      province: "Bagmati",
      district: "Kathmandu",
      localUnit: "Kathmandu Metropolitan City",
      ward: 5,
      postalCode: "44600",
    };
    expect(formatAddress(parts, { style: "long" })).toBe(
      "Ward 5, Kathmandu Metropolitan City, Kathmandu, Bagmati Province",
    );
    expect(formatAddress(parts, { style: "postal" })).toBe(
      "Ward 5, Kathmandu Metropolitan City, Kathmandu, 44600, Bagmati",
    );
    expect(formatAddress(parts, { style: "short" })).toBe(
      "Ward 5, Kathmandu, Kathmandu, Bagmati",
    );
  });
});

describe("geo lookups still resolve after the boundary change", () => {
  it("Kathmandu resolves to its district", () => {
    const f = findDistrictFeatureByCoords(NEPAL_DISTRICTS_GEO, 27.7172, 85.324);
    expect(f?.properties.nameEn).toBe("Kathmandu");
  });

  it("Kathmandu Metropolitan resolves to its local unit", () => {
    const f = findLocalUnitFeatureByCoords(
      NEPAL_LOCAL_UNITS_GEO,
      27.7172,
      85.324,
    );
    expect(f?.properties.type).toBe("metropolitan");
  });
});
