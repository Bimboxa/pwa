import { nanoid } from "@reduxjs/toolkit";
import { generateKeyBetween } from "fractional-indexing";

import db from "App/db/db";

import sortAnnotationGroups from "../utils/sortAnnotationGroups";

// Groups of a scope looked up by NAME, the missing ones created at the end
// of the list (in `names` order) — one transaction. Used by the writers that
// only know a group by its name (procedure runs: « Fosse 1m x 1m x ht. 2m »).
// A deleted group is never revived: a new row is created.
// => Map<name, groupId>
export default async function ensureAnnotationGroupsByNameService({
  projectId,
  scopeId,
  names,
}) {
  const idByName = new Map();
  const wanted = [
    ...new Set((names ?? []).map((n) => String(n ?? "").trim())),
  ].filter(Boolean);
  if (!scopeId || wanted.length === 0) return idByName;

  await db.transaction("rw", db.annotationGroups, async () => {
    const existing = sortAnnotationGroups(
      (
        await db.annotationGroups.where("scopeId").equals(scopeId).toArray()
      ).filter((group) => !group.deletedAt)
    );
    existing.forEach((group) => {
      if (!idByName.has(group.name)) idByName.set(group.name, group.id);
    });

    let lastIndex =
      existing.filter((group) => group.orderIndex != null).pop()?.orderIndex ??
      null;
    const created = [];
    wanted.forEach((name) => {
      if (idByName.has(name)) return;
      lastIndex = generateKeyBetween(lastIndex, null);
      const group = {
        id: nanoid(),
        projectId,
        scopeId,
        name,
        orderIndex: lastIndex,
      };
      created.push(group);
      idByName.set(name, group.id);
    });
    if (created.length > 0) await db.annotationGroups.bulkAdd(created);
  });

  return idByName;
}
