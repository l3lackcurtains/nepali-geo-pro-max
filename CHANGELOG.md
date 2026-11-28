# Changelog

## [2.1.0](https://github.com/l3lackcurtains/nepali-geo-pro-max/compare/v2.0.0...v2.1.0) (2026-11-28)


### Features

* add postal code mapping and related functionality for local units ([d9f308b](https://github.com/l3lackcurtains/nepali-geo-pro-max/commit/d9f308bc8a091fe06203377319905d3b8b54e504))
* add SVG rendering for Nepal admin boundaries ([4d7b15c](https://github.com/l3lackcurtains/nepali-geo-pro-max/commit/4d7b15cec82f3e07801e4cbdf7454e1bae00f6e3))
* modernize toolchain and fix correctness issues for 2026-2027 ([bec8040](https://github.com/l3lackcurtains/nepali-geo-pro-max/commit/bec804089f9f55588430952254686963dfbd3029))

## [2.0.0] - 2026-11-28

> **Major release.** Point-in-polygon now resolves boundary points, search ranking changed, and address validation is stricter. Read the *Changed (BREAKING)* list below before upgrading.

### Fixed
- **Point-in-polygon had no on-edge test**, so a coordinate exactly on a district or palika
  border was reported as *outside*. **3 703 of 7 213 district vertices and 9 548 of 16 860
  palika vertices** were misclassified — shared border coordinates resolved to "not found".
  Ring classification is now tri-state (`inside` / `outside` / `boundary`) and a boundary point
  counts as inside (PostGIS `ST_Covers` semantics). A point on a *hole's* boundary still
  belongs to the polygon.
- **`getLocalUnit()` matched partial names**, so `getLocalUnit("City")` returned
  *"Biratnagar Metropolitan City"*, `isValidLocalUnit("City")` returned `true`, and
  `validateAddress({ localUnit: "City" })` validated against a bogus unit. Exact match is tried
  first; a partial match is accepted only when it identifies exactly one unit.
- **Devanagari names were compared with raw `===`** while Latin names were folded, so
  `"काठमाडौं"` and `" काठमाडौँ "` never resolved. Devanagari names now go through `fold()`
  (nukta + virama dropped, candrabindu → anusvara, `ि` → `ी`).
- **Prefix and substring matches were scored identically**, so a name that merely *contains* the
  query sometimes outranked the name that *starts* with it — 155 queries over the shipped data
  (e.g. `"arju"` ranked *"Barju Rural Municipality"* above *"Arjundhara Municipality"*).
  Scoring is now tiered: exact `1`, prefix `0.85 + 0.15·ratio`, substring `0.70 + 0.15·ratio`,
  otherwise Levenshtein. A prefix now always outranks a substring.
- **`search(..., { limit: -1 })` returned all but the last hit** (`slice(0, -1)`).
- **`search(123)` threw** `query.trim is not a function` and `search(null)` silently returned
  `[]`. Both now throw a clear `TypeError`.
- **`validateAddress` only checked the ward when the local unit was known** — `{ ward: 0 }`,
  `{ ward: 5.5 }` and `{ ward: NaN }` all returned `ok: true`. A ward must now be a positive
  integer, always.
- **Postal codes were never validated** — `{ postalCode: "abc" }` returned `ok: true`. A postal
  code must be 5 ASCII digits.
- **`validateAddress` missed a province mismatch** when no district was supplied
  (`{ province: "Koshi", localUnit: "KMC" }` validated OK). The local unit's own district is
  now used to detect the mismatch.
- **The address parser did not recognise `"Ward No. 5"` or `"वडा नं. ५"`**, although the code
  claimed ward-number support. It now also accepts `ward-5`, `W5` and `ward5`.
- **Devanagari-numeral postal codes** (`"४४६००"`) fell into `unmatched`. They are now asciified
  before the 5-digit test.
- **`toSvg(fc, { width: 0 })`** produced `viewBox="0 0 0 8"` with negative coordinates, negative
  widths/heights produced invalid SVG, and `padding ≥ width/2` collapsed the map to a point.
  All now throw a `RangeError`.
- **`computeBBox` on an empty collection** returned `[Infinity, Infinity, -Infinity, -Infinity]`.
  It now throws a `RangeError`.
- **"Mahakali Municipality" (Kanchanpur)** had the Devanagari typo `"माहाकाली नगरपालिका"` →
  `"महाकाली नगरपालिका"`.
- **16 metro/sub-metro units had no Devanagari alias**, so `"जनकपुर"`, `"पोखरा"` and `"धनगढी"`
  were unresolvable. Added.
- **The Saptakoshi feature** was typed `rural-municipality` in the geo dataset while the
  registry has it as `municipality` — the only geo/registry type disagreement. Corrected.
- `getLocalUnit(null)` / `getProvince(null)` threw `Cannot read properties of null`; they now
  throw a clear `TypeError`.
- `formatAddress` rendered `ward: NaN` as `"Ward NaN"`; NaN/Infinity wards are now skipped.
- Removed dead code: the unreachable `raw.includes(query) && !best` branch in `scoreName`, and
  the unreachable `export { fold }` in `src/parse.ts`.
- Stale documentation corrected: the `formatAddress` style-preset examples, the postal-code
  header in `postal-codes-2025.ts` (digits 2–3/4–5 are GPO's own numbering, not this
  package's ordinals), the `POSTAL_CODE_BRANCHES` key format, the geo↔registry join key
  (`districtId` + `nameNe` — the documented `districtId` + `nameEn` join matches **0 of 753**
  features), and the "17 metro/sub-metro" claims (753 palikas ship).

### Changed (BREAKING)
- Boundary points now resolve to a district/palika instead of returning no match.
- `getLocalUnit()` returns `undefined` for a partial query that matches more than one unit.
- `getUnitsForCategory`-style strictness: `search(null)` now throws instead of returning `[]`.
- `toSvg()` throws a `RangeError` for non-positive/non-finite width or height, negative padding,
  and padding that leaves no room.
- `computeBBox()` throws a `RangeError` on an empty collection.
- Invalid wards and malformed postal codes now fail validation.
- More addresses fail validation (province mismatches detected without a district).
- Search scores and result orderings changed (prefix now always outranks substring).

### Post-release review
- CI, release and `prepublishOnly` now run `npm run build` **before** `npm run lint`. `dist/` is gitignored, so publint on a fresh checkout previously failed with seven missing-file errors.

### Tooling
- Toolchain upgraded to the 2026 stack: **tsup 9**, **TypeScript 6**, **Vitest 5**, Node **≥ 22**,
  ES2022 target.
- `exports` map restructured to per-condition types (`import` → `.d.ts`, `require` → `.d.cts`) —
  CommonJS consumers on `moduleResolution: node16` no longer receive ESM type declarations.
- `tsconfig.json`: ES2022 target/lib, `moduleDetection: force`, `verbatimModuleSyntax: true`.
- Added a GitHub Actions CI workflow: typecheck → test → **publint** → build, on Node 22 and 24.
- Added `publint` as a devDependency and a `npm run lint` script — it catches packaging mistakes
  (bad `exports` maps, missing files, wrong `main`/`types`) before they reach a registry.

## [1.0.0]

- Initial release.
