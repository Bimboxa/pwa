import { nanoid } from "nanoid";
import { generateNKeysBetween } from "fractional-indexing";

import db from "App/db/db";
import { withoutUndo } from "App/db/undoManager";

import { DEFAULT_BUSINESS_OBJECT_COLOR } from "Features/businessObjects/constants/businessObjectEntityModel";
import createBusinessObjectListingService from "Features/businessObjects/services/createBusinessObjectListingService";
import { PHASING_TYPE_KEY } from "Features/phasing/constants";
import setAnnotationsPhasesService from "Features/phasing/services/setAnnotationsPhasesService";
import sortPhases from "Features/phasing/utils/sortPhases";

import { getPluginOutputs } from "./setPluginOutputsService";
import sanitizePluginPhasing from "../utils/sanitizePluginPhasing";

// The scope's PHASING listing a plugin declared under `key`. The link is
// kept apart from `listing.pluginKey` (the plugin's annotation listings):
// a phasing listing holds phases, no template.
async function getPluginPhasingListing({ projectId, scopeId, pluginKey, key }) {
  const listings = await db.listings
    .where("projectId")
    .equals(projectId)
    .toArray();
  return (
    listings.find(
      (l) =>
        !l.deletedAt &&
        l.scopeId === scopeId &&
        l.businessObjectType === PHASING_TYPE_KEY &&
        l.pluginPhasing?.pluginKey === pluginKey &&
        l.pluginPhasing?.key === key
    ) ?? null
  );
}

// "phasing.set": the phasing of what a plugin drew — e.g. the erection
// phases of a scaffold. Each call carries the WHOLE phasing:
//  - the PHASING listing is created at the first call (its module is then
//    enabled for the scope) and renamed when its label changes;
//  - its phases follow the declared ones: created, renamed, reordered, and
//    deleted when no longer declared. A phase the user added by hand in the
//    listing is kept, after the plugin's ones;
//  - each listed output (annotations.setOutputs, found by group + key) is
//    set present in its phases. Outputs left out are untouched.
//
// Not undoable, like the outputs: the phasing is derived data, the plugin's
// procedure is what the user relaunches.
export default async function setPluginPhasingService({
  projectId,
  scopeId,
  pluginKey,
  appConfig,
  params,
}) {
  const spec = sanitizePluginPhasing(params);
  if (!projectId || !scopeId || !pluginKey || !spec.key)
    throw new Error("No scope or no phasing key");
  if (!spec.phases.length) throw new Error("No phase");

  let listing = await getPluginPhasingListing({
    projectId,
    scopeId,
    pluginKey,
    key: spec.key,
  });
  let created = false;
  if (!listing) {
    listing = await createBusinessObjectListingService({
      projectId,
      scopeId,
      name: spec.label ?? pluginKey,
      typeKey: PHASING_TYPE_KEY,
      appConfig,
    });
    const pluginPhasing = { pluginKey, key: spec.key };
    await db.listings.update(listing.id, { pluginPhasing });
    listing = { ...listing, pluginPhasing };
    created = true;
  } else if (spec.label && listing.name !== spec.label) {
    await db.listings.update(listing.id, { name: spec.label });
  }

  // --- phases ---------------------------------------------------------------
  const existing = sortPhases(
    await db.businessObjects.where("listingId").equals(listing.id).toArray()
  );
  const existingByKey = new Map(
    existing.filter((o) => o.pluginPhaseKey).map((o) => [o.pluginPhaseKey, o])
  );
  const wantedKeys = new Set(spec.phases.map((phase) => phase.key));
  const byHand = existing.filter((o) => !o.pluginPhaseKey);
  const removedIds = existing
    .filter((o) => o.pluginPhaseKey && !wantedKeys.has(o.pluginPhaseKey))
    .map((o) => o.id);

  const sortIndexes = generateNKeysBetween(
    null,
    null,
    spec.phases.length + byHand.length
  );
  const toAdd = [];
  const toUpdate = [];
  const pluginPhases = spec.phases.map((phase, index) => {
    const sortIndex = sortIndexes[index];
    const previous = existingByKey.get(phase.key);
    if (!previous) {
      const row = {
        id: nanoid(),
        listingId: listing.id,
        projectId,
        scopeId,
        parentId: null,
        label: phase.label,
        color: DEFAULT_BUSINESS_OBJECT_COLOR,
        sortIndex,
        unit: null,
        pluginPhaseKey: phase.key,
      };
      toAdd.push(row);
      return row;
    }
    if (previous.label !== phase.label || previous.sortIndex !== sortIndex)
      toUpdate.push({
        key: previous.id,
        changes: { label: phase.label, sortIndex },
      });
    return { ...previous, label: phase.label, sortIndex };
  });
  byHand.forEach((phase, index) => {
    const sortIndex = sortIndexes[spec.phases.length + index];
    if (phase.sortIndex !== sortIndex)
      toUpdate.push({ key: phase.id, changes: { sortIndex } });
  });

  if (toAdd.length || toUpdate.length || removedIds.length) {
    await withoutUndo(() =>
      db.transaction(
        "rw",
        db.businessObjects,
        db.relsPhaseAnnotation,
        async () => {
          if (removedIds.length) {
            const rels = await db.relsPhaseAnnotation
              .where("phaseId")
              .anyOf(removedIds)
              .toArray();
            if (rels.length)
              await db.relsPhaseAnnotation.bulkDelete(rels.map((r) => r.id));
            await db.businessObjects.bulkDelete(removedIds);
          }
          if (toAdd.length) await db.businessObjects.bulkAdd(toAdd);
          if (toUpdate.length) await db.businessObjects.bulkUpdate(toUpdate);
        }
      )
    );
  }

  // --- annotations ----------------------------------------------------------
  // `pluginPhases` are the first phases of the listing, in the declared
  // order: the indexes of the spec are indexes in the listing.
  const phases = [...pluginPhases, ...byHand];
  const outputs = await getPluginOutputs({ projectId, scopeId, pluginKey });
  const idByOutput = new Map(
    outputs.map((a) => [`${a.pluginOutput.group}|${a.pluginOutput.key}`, a.id])
  );
  const indexesByAnnotationId = new Map();
  let skipped = 0;
  for (const annotation of spec.annotations) {
    const id = idByOutput.get(`${annotation.group}|${annotation.key}`);
    if (id) indexesByAnnotationId.set(id, annotation.indexes);
    else skipped += 1;
  }
  const written = await setAnnotationsPhasesService({
    listing,
    phases,
    indexesByAnnotationId,
    skipUndo: true,
  });

  return {
    listingId: listing.id,
    created,
    phases: pluginPhases.length,
    phasesChanged: toAdd.length + toUpdate.length + removedIds.length,
    assigned: indexesByAnnotationId.size,
    skipped,
    changed: Boolean(
      created || written || toAdd.length || toUpdate.length || removedIds.length
    ),
  };
}
