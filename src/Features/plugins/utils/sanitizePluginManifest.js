// A plugin's manifest is written by a third party and fetched at runtime:
// it is reduced here to the few plain values Krto uses. It only DESCRIBES
// the plugin's surfaces — it can never widen the trust decision of the org
// appConfig (origin, granted permissions): a surface whose page is not on
// the plugin's declared origin is dropped.
//
//   {
//     "version": "1.4.0",
//     "surfaces": {
//       "panel":      { "url": "../index.html#surface=panel", "width": 420 },
//       "main":       { "url": "../index.html#surface=main" },
//       "background": { "url": "../index.html#surface=background" },
//       "tools": [
//         { "key": "verifications", "label": "Vérifications",
//           "iconKey": "engineering", "viewers": ["MAP", "THREED"],
//           "url": "../index.html#surface=tool:verifications" }
//       ]
//     },
//     "contributes": {
//       "listing": { "label": "Notes de calcul" },
//       "templates": [
//         { "key": "zone-calcul", "label": "Zone de calcul", "type": "POLYGON", "color": "#1565c0" }
//       ],
//       "listings": [
//         { "key": "renforts", "label": "Renforts", "templates": [...] }
//       ],
//       "procedures": [
//         { "key": "renforts", "label": "Calcul des renforts",
//           "listing": "renforts", "group": "renforts" }
//       ]
//     }
//   }
//
// `contributes` is the catalogue Krto can show BEFORE the plugin runs (Krto
// creation recap). The plugin still declares the same templates, with their
// fields, through "templates.ensure" when it starts.

import sanitizePluginTemplatesSpec from "./sanitizePluginTemplatesSpec.js";

const MAX_TOOLS = 8;
const KEY_PATTERN = /^[A-Za-z0-9_-]{1,40}$/;

const text = (value, max = 80) =>
  typeof value === "string" && value.trim()
    ? value.trim().slice(0, max)
    : null;

function resolveUrl(raw, manifestUrl, origin) {
  if (typeof raw !== "string" || !raw) return null;
  try {
    const url = new URL(raw, manifestUrl);
    return url.origin === origin ? url.href : null;
  } catch {
    return null;
  }
}

export default function sanitizePluginManifest(raw, { manifestUrl, origin }) {
  const surfaces = raw?.surfaces ?? {};
  const surface = (entry) => {
    const url = resolveUrl(entry?.url, manifestUrl, origin);
    return url ? { url } : null;
  };
  const panel = surface(surfaces.panel);
  if (panel) {
    const width = Number(surfaces.panel.width);
    panel.width = Number.isFinite(width)
      ? Math.min(Math.max(Math.round(width), 280), 640)
      : 400;
  }

  const tools = [];
  for (const entry of Array.isArray(surfaces.tools) ? surfaces.tools : []) {
    if (tools.length >= MAX_TOOLS) break;
    const key = typeof entry?.key === "string" ? entry.key : "";
    const url = resolveUrl(entry?.url, manifestUrl, origin);
    if (!KEY_PATTERN.test(key) || !url) continue;
    if (tools.some((t) => t.key === key)) continue;
    const viewers = (Array.isArray(entry.viewers) ? entry.viewers : [])
      .filter((v) => typeof v === "string")
      .slice(0, 12);
    tools.push({
      key,
      url,
      label: text(entry.label) ?? key,
      iconKey: text(entry.iconKey, 40),
      viewers: viewers.length ? viewers : null,
    });
  }

  const contributes = sanitizePluginTemplatesSpec(raw?.contributes);

  return {
    version: text(raw?.version, 20),
    listingLabel: contributes.listingLabel,
    templates: contributes.templates,
    // every listing the plugin brings ([{ key, label, templates }]) and the
    // procedures shown in their "Dessin auto" band
    listings: contributes.listings,
    procedures: contributes.procedures,
    panel,
    main: surface(surfaces.main),
    background: surface(surfaces.background),
    tools,
  };
}
