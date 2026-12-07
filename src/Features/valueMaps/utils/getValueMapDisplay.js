import { VALUE_MAP_NO_VARIANT } from "./sanitizeValueMapDefinition.js";
import { getValueMapRange } from "./valueMapPalettes.js";

export const DEFAULT_VALUE_MAP_OPACITY = 0.7;

// What a value-map listing currently shows: the stored display state
// (valueMapsSlice) resolved against the listing's definition — a field or a
// variant that no longer exists falls back on the first one. Hidden or not
// is the listing's own eye, shared with the annotation listings
// (listings.hiddenListingsIds).
export default function getValueMapDisplay(listing, stored, hiddenListingsIds) {
  const fields = listing?.valueMap?.fields ?? [];
  const variants = listing?.valueMap?.variants ?? [];
  const field = fields.find((f) => f.key === stored?.fieldKey) ?? fields[0];
  const variant =
    variants.find((v) => v.key === stored?.variantKey) ?? variants[0] ?? null;
  const opacity = Number(stored?.opacity);
  return {
    field: field ?? null,
    variant,
    variantKey: variant?.key ?? VALUE_MAP_NO_VARIANT,
    hidden: Boolean(hiddenListingsIds?.includes(listing?.id)),
    opacity:
      Number.isFinite(opacity) && opacity > 0 && opacity <= 1
        ? opacity
        : DEFAULT_VALUE_MAP_OPACITY,
  };
}

export const getShownValues = (map, display) =>
  map?.values?.[display.field?.key]?.[display.variantKey] ?? null;

// Colour scale of the shown field: over ALL the maps of the listing, so a
// colour means the same value on every base map.
export function getShownRange(maps, display) {
  if (!display.field) return null;
  return getValueMapRange(
    (maps ?? []).map((map) => getShownValues(map, display)),
    display.field.palette
  );
}

export function formatValueMapValue(value, field) {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  const text = value.toLocaleString("fr-FR", {
    minimumFractionDigits: 0,
    maximumFractionDigits: field?.decimals ?? 2,
  });
  return field?.unit ? `${text} ${field.unit}` : text;
}
