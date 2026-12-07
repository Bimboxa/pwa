// Definition of a value-map listing: the FIELDS its maps carry (one value per
// mesh node each) and, optionally, the VARIANTS every field comes in (load
// cases, dates…). Stored on the listing (`listing.valueMap`), shared by all
// the maps of the listing so the legend reads the same on every base map.
//
//   {
//     fields: [{ key, label, unit, palette: "DIVERGING" | "SEQUENTIAL",
//                decimals }],
//     variants: [{ key, label }]
//   }
//
// May come from a third party (plugin manifest): reduced here to plain,
// bounded data. Pure, no app import (also run by the node tests).

export const VALUE_MAP_ENTITY_MODEL_TYPE = "VALUE_MAP";
export const VALUE_MAP_PALETTES = ["DIVERGING", "SEQUENTIAL"];
// variant key of the values of a listing without variants
export const VALUE_MAP_NO_VARIANT = "_";

const MAX_FIELDS = 16;
const MAX_VARIANTS = 6;
const KEY_PATTERN = /^[A-Za-z0-9_-]{1,40}$/;

const text = (value, max) =>
  typeof value === "string" && value.trim()
    ? value.trim().slice(0, max)
    : null;

const safeKey = (value) =>
  typeof value === "string" && KEY_PATTERN.test(value) ? value : null;

function uniqueByKey(raw, max, build) {
  const out = [];
  for (const item of Array.isArray(raw) ? raw : []) {
    if (out.length >= max) break;
    const key = safeKey(item?.key);
    if (!key || key === VALUE_MAP_NO_VARIANT) continue;
    if (out.some((o) => o.key === key)) continue;
    out.push(build(item, key));
  }
  return out;
}

export default function sanitizeValueMapDefinition(raw) {
  const fields = uniqueByKey(raw?.fields, MAX_FIELDS, (field, key) => {
    const decimals = Number(field.decimals);
    return {
      key,
      label: text(field.label, 60) ?? key,
      unit: text(field.unit, 20),
      // DIVERGING: two colours around zero (signed values: moments…);
      // SEQUENTIAL: one ramp from the lowest to the highest value
      palette: VALUE_MAP_PALETTES.includes(field.palette)
        ? field.palette
        : "DIVERGING",
      decimals:
        Number.isInteger(decimals) && decimals >= 0 && decimals <= 6
          ? decimals
          : 2,
    };
  });
  const variants = uniqueByKey(raw?.variants, MAX_VARIANTS, (variant, key) => ({
    key,
    label: text(variant.label, 40) ?? key,
  }));
  return { fields, variants };
}

export const isValueMapListing = (listing) =>
  listing?.entityModel?.type === VALUE_MAP_ENTITY_MODEL_TYPE;
