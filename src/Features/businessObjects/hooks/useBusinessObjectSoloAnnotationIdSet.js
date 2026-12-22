import { useMemo } from "react";
import { useSelector } from "react-redux";
import { useLiveQuery } from "dexie-react-hooks";

import db from "App/db/db";

import { getBusinessObjectDescendants } from "../utils/buildBusinessObjectsTree";
import { getLinkedTemplateIds } from "../utils/linkedTemplateIds";
import { isAnnotationExcluded } from "../utils/excludedAnnotationIds";
import { getQtyFormulaKey } from "../utils/qtyFormula";
import {
  PART_LINK_MODE,
  getPartLinkMode,
} from "../utils/businessObjectPartLinks";
import { getTemplateViews3dByTemplateId } from "../utils/templateView3d";
import { getAnnotationGroupKey } from "Features/annotationGroups/utils/annotationGroupKeys";

const EMPTY_SET = new Set();
const EMPTY_MAP = new Map();
const EMPTY_RESULT = {
  idSet: EMPTY_SET,
  view3dByAnnotationId: EMPTY_MAP,
  templateIdSet: EMPTY_SET,
  objectIdSet: EMPTY_SET,
};

// Annotations feeding the given business object OR any of its descendants:
// the rel-linked ones (relsBusinessObjectAnnotation) and the annotations of
// the templates linked by template (linkedTemplateIds), minus each object's
// exclusions (excludedAnnotationIds — same rule as
// resolveBusinessObjectAnnotationLinks: an annotation of a linked template
// feeds the solo when at least one object links it without excluding it),
// plus the annotations hosting a face / an edge linked to one of the objects
// ("Lien par partie").
// Used by the business-object SOLO filter in useAnnotationsV2 (clicking an
// object shows only its linked annotations, subtree included) — the filter
// intersects the set with the scope-filtered annotations, so the
// template-linked ids are collected project-wide without scope filtering.
//
//   idSet                — Set<annotationId>
//   templateIdSet        — Set<annotationTemplateId>: the templates linked
//                          as a whole to one of the objects. The parts
//                          PAINTED with them ("Pinceau") feed the objects
//                          too (businessObjectTemplatePaintedParts), so they
//                          stay in the solo whatever their host
//                          (getMeshPaintVisibility).
//   objectIdSet          — Set<businessObjectId>: the object and its
//                          descendants (the part links drawn while it is
//                          solo, useDisplayedBusinessObjectPartLinks).
//   view3dByAnnotationId — Map<annotationId, view> for the annotations whose
//                          (object, template) pair has a NON-default
//                          "Affichage 3D" (utils/templateView3d); the 3D
//                          viewer renders them as edges / outline while the
//                          object is solo. Only the views of the object
//                          holding the link apply (rel: rel.businessObjectId,
//                          template link: an object linked to the template
//                          and not excluding the annotation); an annotation
//                          reached through several objects of the subtree
//                          keeps the first view met.
//
// Solo narrowed to an annotation group (businessObjects.
// soloAnnotationGroupKey, rows of « Décomposer par groupe »): only the
// annotations of that group are kept ("" = the ones without group).
//
// Queries only when an id is set; returns stable empty values otherwise.
export function useBusinessObjectSoloAnnotations(businessObjectId) {
  const groupKey = useSelector(
    (s) => s.businessObjects?.soloAnnotationGroupKey ?? null
  );
  const relsUpdatedAt = useSelector((s) => s.businessObjects?.relsUpdatedAt);
  const businessObjectsUpdatedAt = useSelector(
    (s) => s.businessObjects?.businessObjectsUpdatedAt
  );
  const annotationsUpdatedAt = useSelector(
    (s) => s.annotations?.annotationsUpdatedAt
  );

  const result = useLiveQuery(async () => {
    if (!businessObjectId) return null;
    const object = await db.businessObjects.get(businessObjectId);
    if (!object || object.deletedAt) return null;
    const listingObjects = (
      await db.businessObjects
        .where("listingId")
        .equals(object.listingId)
        .toArray()
    ).filter((o) => !o.deletedAt);
    const objects = [
      object,
      ...getBusinessObjectDescendants(listingObjects, businessObjectId),
    ];
    const ids = objects.map((o) => o.id);
    const objectById = Object.fromEntries(objects.map((o) => [o.id, o]));
    const viewsByObjectId = {};
    objects.forEach((o) => {
      const views = getTemplateViews3dByTemplateId(o);
      if (views) viewsByObjectId[o.id] = views;
    });
    const anyView = Object.keys(viewsByObjectId).length > 0;
    const entries = [];
    const seen = new Set();
    const pushView = (annotationId, view) => {
      if (!view || seen.has(annotationId)) return;
      seen.add(annotationId);
      entries.push([annotationId, view]);
    };

    const rels = (
      await db.relsBusinessObjectAnnotation
        .where("businessObjectId")
        .anyOf(ids)
        .toArray()
    ).filter((r) => !r.deletedAt);
    const result = rels.map((r) => r.annotationId);
    if (anyView && rels.length > 0) {
      const relAnnotations = await db.annotations.bulkGet(
        rels.map((r) => r.annotationId)
      );
      rels.forEach((r, i) => {
        const a = relAnnotations[i];
        if (!a || a.deletedAt) return;
        const views = viewsByObjectId[r.businessObjectId];
        pushView(a.id, views?.[getQtyFormulaKey(a.annotationTemplateId)]);
      });
    }

    // whole-template links: every live annotation of the linked templates
    const objectIdsByTemplateId = {};
    objects.forEach((o) => {
      getLinkedTemplateIds(o).forEach((templateId) => {
        (objectIdsByTemplateId[templateId] ??= []).push(o.id);
      });
    });
    const templateIds = Object.keys(objectIdsByTemplateId);
    if (templateIds.length > 0) {
      const annotations = await db.annotations
        .where("annotationTemplateId")
        .anyOf(templateIds)
        .toArray();
      annotations.forEach((a) => {
        if (a.deletedAt || a.isMeshCell) return;
        if (object.projectId && a.projectId && a.projectId !== object.projectId)
          return;
        const key = getQtyFormulaKey(a.annotationTemplateId);
        let feeds = false;
        objectIdsByTemplateId[a.annotationTemplateId].forEach((objectId) => {
          if (isAnnotationExcluded(objectById[objectId], a.id)) return;
          feeds = true;
          if (anyView) pushView(a.id, viewsByObjectId[objectId]?.[key]);
        });
        if (feeds) result.push(a.id);
      });
    }
    // "Lien par partie": the hosts of the faces / edges linked to the
    // objects (the whole host is shown, its linked parts drawn over it)
    if (db.meshPaints) {
      const idSet = new Set(ids);
      const partRows = await db.meshPaints
        .where("listingId")
        .equals(object.listingId)
        .toArray();
      partRows.forEach((row) => {
        if (
          !row.deletedAt &&
          row.hostAnnotationId &&
          idSet.has(row.businessObjectId) &&
          getPartLinkMode(row) === PART_LINK_MODE.INCLUDE
        )
          result.push(row.hostAnnotationId);
      });
    }
    if (groupKey == null)
      return { ids: result, entries, templateIds, objectIds: ids };

    // narrowed to one annotation group — the groups of the object's scope,
    // like the quantities: a deleted group reads as no group
    const groupIdSet = object.scopeId
      ? new Set(
          (
            await db.annotationGroups
              .where("scopeId")
              .equals(object.scopeId)
              .toArray()
          )
            .filter((group) => !group.deletedAt)
            .map((group) => group.id)
        )
      : null;
    const uniqueIds = [...new Set(result)];
    const soloAnnotations = await db.annotations.bulkGet(uniqueIds);
    const groupIds = uniqueIds.filter((id, i) => {
      const annotation = soloAnnotations[i];
      return (
        annotation && getAnnotationGroupKey(annotation, groupIdSet) === groupKey
      );
    });
    const inGroup = new Set(groupIds);
    return {
      ids: groupIds,
      entries: entries.filter(([annotationId]) => inGroup.has(annotationId)),
      templateIds,
      objectIds: ids,
    };
  }, [
    businessObjectId,
    groupKey,
    relsUpdatedAt,
    businessObjectsUpdatedAt,
    annotationsUpdatedAt,
  ]);

  return useMemo(() => {
    if (!result) return EMPTY_RESULT;
    return {
      objectIdSet: new Set(result.objectIds),
      idSet: result.ids.length ? new Set(result.ids) : EMPTY_SET,
      templateIdSet: result.templateIds.length
        ? new Set(result.templateIds)
        : EMPTY_SET,
      view3dByAnnotationId: result.entries.length
        ? new Map(result.entries)
        : EMPTY_MAP,
    };
  }, [result]);
}

// Set of annotationIds only (see above).
export default function useBusinessObjectSoloAnnotationIdSet(businessObjectId) {
  return useBusinessObjectSoloAnnotations(businessObjectId).idSet;
}
