/**
 * Address validation — checks each field is recognized and that the
 * province/district/local-unit hierarchy is consistent.
 */

import { getDistrict, getLocalUnit, getProvince } from "./lookup.js";
import type { AddressParts, AddressValidationResult } from "./types.js";

/** Nepal Post codes are always 5 ASCII digits. */
const POSTAL_CODE_PATTERN = /^\d{5}$/;

/**
 * Validate a structured address.
 *
 * Checks performed:
 *  - every supplied province / district / local unit resolves to a known record;
 *  - the district belongs to the supplied province;
 *  - the local unit belongs to the supplied district;
 *  - the local unit's province matches the supplied province;
 *  - the ward is a positive integer and (when the local unit is known) within
 *    that unit's ward count;
 *  - the postal code is 5 ASCII digits.
 *
 * @param parts - The address parts to validate.
 * @returns A result carrying `ok`, the list of errors, and the resolved records.
 * @throws TypeError if `parts` is not an object.
 */
export function validateAddress(parts: AddressParts): AddressValidationResult {
  if (typeof parts !== "object" || parts === null || Array.isArray(parts)) {
    throw new TypeError(
      `validateAddress: parts must be an object, received ${parts === null ? "null" : typeof parts}`,
    );
  }

  const errors: AddressValidationResult["errors"] = [];
  const resolved: AddressValidationResult["resolved"] = {};

  if (parts.province) {
    const p = getProvince(parts.province);
    if (!p) {
      (errors as Array<typeof errors[number]>).push({
        field: "province",
        code: "unknown",
        message: `Unknown province: "${parts.province}"`,
      });
    } else {
      (resolved as { -readonly [K in keyof typeof resolved]: typeof resolved[K] }).province = p;
    }
  }

  if (parts.district) {
    const d = getDistrict(parts.district);
    if (!d) {
      (errors as Array<typeof errors[number]>).push({
        field: "district",
        code: "unknown",
        message: `Unknown district: "${parts.district}"`,
      });
    } else {
      (resolved as { -readonly [K in keyof typeof resolved]: typeof resolved[K] }).district = d;
      if (resolved.province && d.provinceId !== resolved.province.id) {
        (errors as Array<typeof errors[number]>).push({
          field: "district",
          code: "mismatch",
          message: `District "${d.nameEn}" is not in province "${resolved.province.nameEn}"`,
        });
      }
    }
  }

  if (parts.localUnit) {
    const u = getLocalUnit(parts.localUnit);
    if (!u) {
      (errors as Array<typeof errors[number]>).push({
        field: "localUnit",
        code: "unknown",
        message: `Unknown local unit: "${parts.localUnit}"`,
      });
    } else {
      (resolved as { -readonly [K in keyof typeof resolved]: typeof resolved[K] }).localUnit = u;
      if (resolved.district && u.districtId !== resolved.district.id) {
        (errors as Array<typeof errors[number]>).push({
          field: "localUnit",
          code: "mismatch",
          message: `Local unit "${u.nameEn}" is not in district "${resolved.district.nameEn}"`,
        });
      } else if (resolved.province) {
        // The district may be absent — compare against the local unit's own
        // district instead so a wrong province is still reported.
        const owner = getDistrict(u.districtId);
        if (owner && owner.provinceId !== resolved.province.id) {
          (errors as Array<typeof errors[number]>).push({
            field: "localUnit",
            code: "mismatch",
            message: `Local unit "${u.nameEn}" is not in province "${resolved.province.nameEn}"`,
          });
        }
      }
    }
  }

  if (parts.ward !== undefined) {
    if (typeof parts.ward !== "number" || !Number.isInteger(parts.ward) || parts.ward < 1) {
      (errors as Array<typeof errors[number]>).push({
        field: "ward",
        code: "unknown",
        message: `Ward must be a positive integer — got ${String(parts.ward)}`,
      });
    } else if (resolved.localUnit && parts.ward > resolved.localUnit.wards) {
      (errors as Array<typeof errors[number]>).push({
        field: "ward",
        code: "unknown",
        message: `Ward ${parts.ward} out of range — "${resolved.localUnit.nameEn}" has wards 1..${resolved.localUnit.wards}`,
      });
    }
  }

  if (parts.postalCode && !POSTAL_CODE_PATTERN.test(parts.postalCode)) {
    (errors as Array<typeof errors[number]>).push({
      field: "postalCode",
      code: "unknown",
      message: `Invalid postal code: "${parts.postalCode}" — expected 5 digits`,
    });
  }

  return {
    ok: errors.length === 0,
    errors,
    resolved,
  };
}
