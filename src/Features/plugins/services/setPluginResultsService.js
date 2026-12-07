import db from "App/db/db";
import { withoutUndo } from "App/db/undoManager";

import sanitizePluginResults from "../utils/sanitizePluginResults";

// Colour given to an annotation by the status its plugin computed for it.
// "pending" / "none" give the template colour back.
const STATUS_COLORS = {
  ok: "#2e7d32",
  warn: "#ed6c02",
  ko: "#d32f2f",
};

// Stores what a plugin computed for the annotations of ITS templates:
//   annotation.pluginResults[pluginKey] = { status, label, values }
// and colours the annotation after the status, so the result reads on the
// plan. Annotations of any other template are ignored.
//
// - Nothing is written when a result did not change: the plugin recomputes
//   on every "annotations.changed" event, and an unconditional write would
//   make that a loop.
// - Not undoable: a result is derived from the hypotheses, Ctrl+Z must undo
//   the hypothesis the user changed, not the recomputation that followed.
export default async function setPluginResultsService({ pluginKey, params }) {
  const results = sanitizePluginResults(params);
  if (!pluginKey || !results.length) return { updated: 0 };

  const rows = (await db.annotations.bulkGet(results.map((r) => r.id))).filter(
    (row) => row && !row.deletedAt
  );
  const templateIds = [
    ...new Set(rows.map((row) => row.annotationTemplateId).filter(Boolean)),
  ];
  const templateById = new Map(
    (await db.annotationTemplates.bulkGet(templateIds))
      .filter(Boolean)
      .map((template) => [template.id, template])
  );
  const resultById = new Map(results.map((r) => [r.id, r.result]));

  const updates = [];
  for (const row of rows) {
    const template = templateById.get(row.annotationTemplateId);
    if (template?.pluginKey !== pluginKey) continue;

    const next = resultById.get(row.id);
    const prev = row.pluginResults?.[pluginKey] ?? null;
    if (JSON.stringify(prev) === JSON.stringify(next)) continue;

    const pluginResults = { ...(row.pluginResults ?? {}) };
    if (next) pluginResults[pluginKey] = next;
    else delete pluginResults[pluginKey];

    const color = STATUS_COLORS[next?.status] ?? template.fillColor;
    const changes = { pluginResults };
    if (color && row.fillColor !== color) changes.fillColor = color;
    if (color && row.strokeColor !== color) changes.strokeColor = color;
    updates.push({ id: row.id, changes });
  }

  if (updates.length) {
    await withoutUndo(() =>
      db.transaction("rw", db.annotations, async () => {
        for (const { id, changes } of updates) {
          await db.annotations.update(id, changes);
        }
      })
    );
  }
  return { updated: updates.length };
}
