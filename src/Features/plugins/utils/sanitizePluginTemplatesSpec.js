// A plugin declares its annotation listings, their templates and the fields
// of their properties panel ("templates.ensure"). What it sends is
// third-party input: it is reduced here to plain, bounded data before
// anything is stored.
//
//   {
//     listing: { label },            // the plugin's MAIN listing
//     templates: [...],              // its templates
//     listings: [                    // optional: other listings (e.g. the
//       { key, label, templates },   //   one receiving the plugin's outputs)
//       { key, label, type: "VALUE_MAP",    // or a value-map listing: no
//         fields: [...], variants: [...] }  //   template, coloured meshes
//     ],                                    //   (Features/valueMaps)
//     procedures: [                  // optional: "Dessin auto" entries shown
//       { key, label, listing, group }  // in a listing (see procedure.run)
//     ]
//   }

import sanitizeValueMapDefinition, {
  VALUE_MAP_ENTITY_MODEL_TYPE,
} from "../../valueMaps/utils/sanitizeValueMapDefinition.js";

export const PLUGIN_TEMPLATE_TYPES = ["POLYGON", "POLYLINE", "POINT"];
export const PLUGIN_FIELD_TYPES = ["number", "text", "select", "boolean"];
export const PLUGIN_MAIN_LISTING_KEY = "main";

const MAX_TEMPLATES = 20;
const MAX_FIELDS = 60;
const MAX_OPTIONS = 100;
const MAX_LISTINGS = 6;
const MAX_BRUSH_HOSTS = 10;
const MAX_CALEPINAGE_LINES = 4;
export const PLUGIN_BRUSH_TOOL = "brush";
export const PLUGIN_CALEPINAGE_AXES = ["x", "y"];
// spacing unit of a calepinage line -> centimeters (Krto's layout lines)
export const PLUGIN_SPACING_UNIT_TO_CM = { mm: 0.1, cm: 1, m: 100 };
const MAX_PROCEDURES = 8;
const KEY_PATTERN = /^[A-Za-z0-9_-]{1,40}$/;

const text = (value, max) =>
  typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null;

const safeKey = (value) =>
  typeof value === "string" && KEY_PATTERN.test(value) ? value : null;

const scalar = (value) =>
  (typeof value === "number" && Number.isFinite(value)) ||
  typeof value === "boolean"
    ? value
    : text(value, 200);

const color = (value) =>
  typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value) ? value : null;

function sanitizeField(field) {
  const key = text(field?.key, 80);
  if (!key) return null;
  const type = PLUGIN_FIELD_TYPES.includes(field.type) ? field.type : "text";
  const options =
    type === "select" && Array.isArray(field.options)
      ? field.options
          .slice(0, MAX_OPTIONS)
          .map((o) => text(String(o), 120))
          .filter(Boolean)
      : null;
  return {
    key,
    label: text(field.label, 120) ?? key,
    type,
    unit: text(field.unit, 20),
    options,
    defaultValue: scalar(field.defaultValue),
    help: text(field.help, 400),
  };
}

// Coupling between the fields of a POLYGON template and Krto's "Calepinage":
// one line of bars per entry, laid along an axis of the local frame of the
// HOST annotation (the object the annotation is painted on), spaced by the
// value of one of the template's fields. Krto derives the layout lines
// itself (services/syncPluginCalepinageService).
function sanitizeCalepinage(calepinage, fields) {
  if (!Array.isArray(calepinage?.lines)) return null;
  const lines = [];
  for (const raw of calepinage.lines.slice(0, MAX_CALEPINAGE_LINES)) {
    const spacingField = text(raw?.spacingField, 80);
    if (!PLUGIN_CALEPINAGE_AXES.includes(raw?.axis)) continue;
    if (!fields.some((f) => f.key === spacingField && f.type === "number"))
      continue;
    lines.push({
      // direction of the BARS in the host's local frame
      axis: raw.axis,
      spacingField,
      spacingUnit: Object.hasOwn(PLUGIN_SPACING_UNIT_TO_CM, raw.spacingUnit)
        ? raw.spacingUnit
        : "cm",
      // "{field key}" is replaced by the value of that field
      label: text(raw.label, 120),
      color: color(raw.color),
    });
  }
  return lines.length ? { lines } : null;
}

function sanitizeTemplate(template) {
  const key = text(template?.key, 60);
  const label = text(template?.label, 80);
  if (!key || !label) return null;
  if (!PLUGIN_TEMPLATE_TYPES.includes(template.type)) return null;

  const seen = new Set();
  const fields = (Array.isArray(template.fields) ? template.fields : [])
    .slice(0, MAX_FIELDS)
    .map(sanitizeField)
    .filter((f) => f && !seen.has(f.key) && seen.add(f.key));

  const canBrush = template.type !== "POINT";
  const calepinageRule =
    template.type === "POLYGON"
      ? sanitizeCalepinage(template.calepinage, fields)
      : null;

  return {
    key,
    label,
    // Group of the template inside its listing ("Appuis", "Charges"...).
    group: text(template.group, 60),
    // POLYGON / POLYLINE: the template is drawn with Krto's brush (painted
    // on a part of a host polygon) unless the user picks another tool...
    defaultTool:
      canBrush && template.defaultTool === PLUGIN_BRUSH_TOOL
        ? PLUGIN_BRUSH_TOOL
        : null,
    // ...on the annotations of these templates of the plugin only (keys).
    brushHosts: canBrush
      ? [
          ...new Set(
            (Array.isArray(template.brushHosts) ? template.brushHosts : [])
              .slice(0, MAX_BRUSH_HOSTS)
              .map((k) => text(k, 60))
              .filter(Boolean)
          ),
        ]
      : [],
    // One annotation of this group at most on a given part of a host:
    // painting another template of the group takes the place of the first.
    exclusiveGroup: canBrush ? safeKey(template.exclusiveGroup) : null,
    // Name of the object in the properties panel (its tab). Optional: the
    // template's label stands in.
    objectLabel: text(template.objectLabel, 40),
    type: template.type,
    color: color(template.color),
    // POLYGON only: Krto's "Calepinage" option (bars laid out along lines
    // inside the polygon) — reinforcement, battens...
    // `true`, or a coupling rule { lines } (see sanitizeCalepinage).
    calepinage:
      template.type === "POLYGON" &&
      (template.calepinage === true || Boolean(calepinageRule)),
    calepinageRule,
    // POLYGON only: the object has a direction of its own. Krto adds a
    // "Repère local" section (show / hide, angle, drag on the plan) and
    // gives the frame back in annotations.query (`frame`).
    localFrame: template.type === "POLYGON" && template.localFrame === true,
    // The template of an annotation of this template may only be changed
    // for a template of the same listing (Krto's advanced template option).
    changeInSameListing: template.changeInSameListing === true,
    fields,
  };
}

export default function sanitizePluginTemplatesSpec(spec) {
  // template keys are unique across the plugin's listings
  const seenTemplates = new Set();
  const templatesOf = (raw) =>
    (Array.isArray(raw) ? raw : [])
      .slice(0, MAX_TEMPLATES)
      .map(sanitizeTemplate)
      .filter(
        (t) => t && !seenTemplates.has(t.key) && seenTemplates.add(t.key)
      );

  const listingLabel = text(spec?.listing?.label, 80);
  const templates = templatesOf(spec?.templates);

  const listings = [
    { key: PLUGIN_MAIN_LISTING_KEY, label: listingLabel, templates },
  ];
  for (const raw of Array.isArray(spec?.listings) ? spec.listings : []) {
    if (listings.length >= MAX_LISTINGS) break;
    const listingKey = safeKey(raw?.key);
    if (!listingKey || listings.some((l) => l.key === listingKey)) continue;
    // A value-map listing holds no annotation template: its maps are sent
    // with "valueMaps.set". Without any field it is not a listing at all.
    if (raw.type === VALUE_MAP_ENTITY_MODEL_TYPE) {
      const valueMap = sanitizeValueMapDefinition(raw);
      if (!valueMap.fields.length) continue;
      listings.push({
        key: listingKey,
        label: text(raw.label, 80),
        type: VALUE_MAP_ENTITY_MODEL_TYPE,
        templates: [],
        valueMap,
      });
      continue;
    }
    listings.push({
      key: listingKey,
      label: text(raw.label, 80),
      templates: templatesOf(raw.templates),
    });
  }

  const procedures = [];
  for (const raw of Array.isArray(spec?.procedures) ? spec.procedures : []) {
    if (procedures.length >= MAX_PROCEDURES) break;
    const procedureKey = safeKey(raw?.key);
    const label = text(raw?.label, 80);
    if (!procedureKey || !label) continue;
    if (procedures.some((p) => p.key === procedureKey)) continue;
    const listing = safeKey(raw.listing) ?? PLUGIN_MAIN_LISTING_KEY;
    if (!listings.some((l) => l.key === listing)) continue;
    procedures.push({
      key: procedureKey,
      label,
      // listing whose band shows the procedure
      listing,
      // group of outputs it writes (annotations.setOutputs): lets Krto show
      // "update" / "delete" once it ran. Not used by a value-map listing:
      // its maps are the outputs.
      group: safeKey(raw.group),
    });
  }

  return {
    // main listing, as before the `listings` option
    listingLabel,
    templates,
    listings,
    procedures,
  };
}

// Value typed in the properties panel -> stored value (null clears it).
export function coercePluginFieldValue(field, raw) {
  if (raw === null || raw === undefined || raw === "") return null;
  if (field.type === "boolean") return Boolean(raw);
  if (field.type === "number") {
    const n = Number(String(raw).trim().replace(/\s/g, "").replace(",", "."));
    return Number.isFinite(n) ? n : null;
  }
  if (field.type === "select") return field.options?.includes(raw) ? raw : null;
  return String(raw).slice(0, 2000);
}
