import { useDispatch } from "react-redux";

import { generateKeyBetween } from "fractional-indexing";

import {
  triggerAnnotationTemplatesUpdate,
  triggerAnnotationsUpdate,
} from "../annotationsSlice";
import { triggerEntitiesTableUpdate } from "Features/entities/entitiesSlice";

import db from "App/db/db";
import { withUndoGroup } from "App/db/undoManager";
import {
  getLiveMeshPaintIdsByHostIds,
  getLiveMeshPaintIdsByTemplateIds,
} from "Features/meshPaint/services/deleteMeshPaintsService";

import normalizeGroupLabel from "../utils/normalizeGroupLabel";
import writeAnnotationTemplateGroups from "../services/writeAnnotationTemplateGroups";

// ---------------------------------------------------------------------------
// useAnnotationTemplateGroupActions — create / rename / delete the template
// groups of a listing.
//
// A group is the `groupLabel` shared by its templates (compared with
// normalizeGroupLabel) plus an entry of the listing registry
// (`listing.annotationTemplateGroups`) that keeps it alive and positioned
// while it has no template.
// ---------------------------------------------------------------------------

export default function useAnnotationTemplateGroupActions() {
  const dispatch = useDispatch();

  // helpers

  async function getLiveListingTemplates(listingId) {
    const templates = await db.annotationTemplates
      .where("listingId")
      .equals(listingId)
      .toArray();
    return templates.filter((t) => !t.deletedAt);
  }

  function notifyTemplatesChanged() {
    dispatch(triggerEntitiesTableUpdate("annotationTemplates"));
    dispatch(triggerAnnotationTemplatesUpdate());
  }

  // Number of live annotations drawn with the group's templates (shown by
  // the delete dialog).
  async function getGroupAnnotationCount(templateIds) {
    if (!templateIds?.length) return 0;
    return db.annotations
      .where("annotationTemplateId")
      .anyOf(templateIds)
      .filter((a) => !a.deletedAt)
      .count();
  }

  // Adds an empty group at the end of the listing. No-op when a group with
  // the same (normalized) name already exists.
  async function createGroup(listingId, label) {
    const _label = label?.trim();
    const key = normalizeGroupLabel(_label);
    if (!listingId || !key) return;

    const listing = await db.listings.get(listingId);
    if (!listing) return;
    const groups = listing.annotationTemplateGroups ?? [];
    const templates = await getLiveListingTemplates(listingId);

    const exists =
      groups.some((g) => normalizeGroupLabel(g.label) === key) ||
      templates.some((t) => normalizeGroupLabel(t.groupLabel) === key);
    if (exists) return;

    // last position: after every template and every registered group
    let lastKey = null;
    [...templates, ...groups].forEach(({ orderIndex }) => {
      if (orderIndex && (!lastKey || orderIndex > lastKey))
        lastKey = orderIndex;
    });
    let orderIndex = null;
    try {
      orderIndex = generateKeyBetween(lastKey, null);
    } catch {
      // legacy / invalid key: the group is appended last anyway
    }

    await writeAnnotationTemplateGroups(listing, [
      ...groups,
      { label: _label, orderIndex },
    ]);
  }

  // Renames the group on its templates and in the registry. Renaming to the
  // name of another group merges the two.
  async function renameGroup(listingId, groupKey, label) {
    const _label = label?.trim();
    const newKey = normalizeGroupLabel(_label);
    if (!listingId || !groupKey || !newKey) return;

    const listing = await db.listings.get(listingId);
    const templates = (await getLiveListingTemplates(listingId)).filter(
      (t) =>
        normalizeGroupLabel(t.groupLabel) === groupKey &&
        t.groupLabel !== _label
    );

    if (templates.length > 0) {
      await db.transaction("rw", db.annotationTemplates, async () => {
        await Promise.all(
          templates.map((t) =>
            db.annotationTemplates.update(t.id, { groupLabel: _label })
          )
        );
      });
    }

    if (listing) {
      const groups = listing.annotationTemplateGroups ?? [];
      const isMerge =
        newKey !== groupKey &&
        groups.some((g) => normalizeGroupLabel(g.label) === newKey);
      const nextGroups = isMerge
        ? groups.filter((g) => normalizeGroupLabel(g.label) !== groupKey)
        : groups.map((g) =>
            normalizeGroupLabel(g.label) === groupKey
              ? { ...g, label: _label }
              : g
          );
      await writeAnnotationTemplateGroups(listing, nextGroups);
    }

    if (templates.length > 0) notifyTemplatesChanged();
  }

  // Deletes the group. Its templates are kept (ungrouped, same position)
  // unless `deleteTemplates`: they are then deleted in one batch with their
  // annotations and painted parts, like useDeleteAnnotationTemplate.
  async function deleteGroup(listingId, groupKey, { deleteTemplates } = {}) {
    if (!listingId || !groupKey) return;

    const listing = await db.listings.get(listingId);
    const templateIds = (await getLiveListingTemplates(listingId))
      .filter((t) => normalizeGroupLabel(t.groupLabel) === groupKey)
      .map((t) => t.id);

    if (templateIds.length > 0 && deleteTemplates) {
      const annotationIds = await db.annotations
        .where("annotationTemplateId")
        .anyOf(templateIds)
        .primaryKeys();
      const [paintIdsByTemplate, paintIdsByHost] = await Promise.all([
        getLiveMeshPaintIdsByTemplateIds(templateIds),
        getLiveMeshPaintIdsByHostIds(annotationIds, { writableOnly: true }),
      ]);
      const meshPaintIds = [
        ...new Set([...paintIdsByTemplate, ...paintIdsByHost]),
      ];

      await withUndoGroup(async () => {
        if (meshPaintIds.length > 0)
          await db.meshPaints.bulkDelete(meshPaintIds);
        await db.annotations.bulkDelete(annotationIds);
        await db.annotationTemplates.bulkDelete(templateIds);
      });
    } else if (templateIds.length > 0) {
      await db.transaction("rw", db.annotationTemplates, async () => {
        await Promise.all(
          templateIds.map((id) =>
            db.annotationTemplates.update(id, { groupLabel: "" })
          )
        );
      });
    }

    if (listing) {
      await writeAnnotationTemplateGroups(
        listing,
        (listing.annotationTemplateGroups ?? []).filter(
          (g) => normalizeGroupLabel(g.label) !== groupKey
        )
      );
    }

    if (templateIds.length > 0) {
      notifyTemplatesChanged();
      if (deleteTemplates) dispatch(triggerAnnotationsUpdate());
    }
  }

  return { createGroup, renameGroup, deleteGroup, getGroupAnnotationCount };
}
