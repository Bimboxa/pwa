import db from "App/db/db";

import { coercePluginFieldValue } from "../utils/sanitizePluginTemplatesSpec";

const MAX_PROPS = 60;

// "annotations.setProps": a plugin sets the values of ITS fields on an
// annotation of one of ITS templates — the same values the user types in
// the properties panel:
//   annotation.pluginProps[pluginKey] = { [field.key]: value }
// Only the fields the template declares are written, each value coerced like
// a typed one (null clears it); the other fields are left as they are.
//
// - Nothing is written when no value changes: the plugin pushes what the
//   user edits in ITS screens, and gets it back with "annotations.changed".
// - Undoable, like the same edit made in the properties panel.
export default async function setPluginPropsService({ pluginKey, params }) {
  const annotationId =
    typeof params?.annotationId === "string" ? params.annotationId : null;
  const props =
    params?.props && typeof params.props === "object" ? params.props : null;
  if (!pluginKey || !annotationId || !props) return { updated: false };

  const row = await db.annotations.get(annotationId);
  if (!row || row.deletedAt) return { updated: false };
  const template = row.annotationTemplateId
    ? await db.annotationTemplates.get(row.annotationTemplateId)
    : null;
  if (template?.pluginKey !== pluginKey) return { updated: false };

  const next = { ...(row.pluginProps?.[pluginKey] ?? {}) };
  let changed = false;
  for (const field of (template.pluginFields ?? []).slice(0, MAX_PROPS)) {
    if (!Object.hasOwn(props, field.key)) continue;
    const value = coercePluginFieldValue(field, props[field.key]);
    if ((next[field.key] ?? null) === value) continue;
    if (value === null) delete next[field.key];
    else next[field.key] = value;
    changed = true;
  }
  if (!changed) return { updated: false };

  await db.annotations.update(annotationId, {
    pluginProps: { ...(row.pluginProps ?? {}), [pluginKey]: next },
  });
  return { updated: true };
}
