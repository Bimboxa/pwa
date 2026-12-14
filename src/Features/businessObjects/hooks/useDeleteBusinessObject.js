import { useDispatch, useSelector } from "react-redux";

import {
  triggerBusinessObjectsUpdate,
  triggerRelsBusinessObjectAnnotationUpdate,
  triggerRelsBusinessObjectResourceUpdate,
  setActiveBusinessObjectId,
  setSoloBusinessObjectId,
  setLinkingBusinessObjectId,
} from "../businessObjectsSlice";
import { clearSelection } from "Features/selection/selectionSlice";
import { setToaster } from "Features/layout/layoutSlice";

import db from "App/db/db";

import useDeleteAnnotations from "Features/annotations/hooks/useDeleteAnnotations";

import { getBusinessObjectDescendants } from "../utils/buildBusinessObjectsTree";
import selectSelectedBusinessObjectId from "../utils/selectSelectedBusinessObjectId";
import getMainRelsOfBusinessObjectsService from "../services/getMainRelsOfBusinessObjectsService";
import reassignPhaseRelsOnDeleteService from "Features/phasing/services/reassignPhaseRelsOnDeleteService";
import {
  setSelectedPhaseIds,
  triggerRelsPhaseAnnotationUpdate,
} from "Features/phasing/phasingSlice";

export default function useDeleteBusinessObject() {
  const dispatch = useDispatch();

  const selectedBusinessObjectId = useSelector(selectSelectedBusinessObjectId);
  const activeBusinessObjectId = useSelector(
    (s) => s.businessObjects.activeBusinessObjectId
  );
  const soloBusinessObjectId = useSelector(
    (s) => s.businessObjects.soloBusinessObjectId
  );
  const linkingBusinessObjectId = useSelector(
    (s) => s.businessObjects.linkingBusinessObjectId
  );

  const selectedPhaseIds = useSelector((s) => s.phasing.selectedPhaseIds);

  const deleteAnnotations = useDeleteAnnotations();

  // Deletes a business object with its descendants and the rels pointing at
  // any deleted object. Plain linked annotations are NOT deleted (they belong
  // to their own listings); the objects' MAIN annotations (drawn by
  // "Localiser", owned by the object) are — best effort, outside the object
  // transaction, so an ownership error on a foreign annotation never rolls
  // back the object deletion.
  const deleteBusinessObject = async (businessObject) => {
    const listingObjects = (
      await db.businessObjects
        .where("listingId")
        .equals(businessObject.listingId)
        .toArray()
    ).filter((o) => !o.deletedAt);

    const objectsToDelete = [
      businessObject,
      ...getBusinessObjectDescendants(listingObjects, businessObject.id),
    ];
    const objectIds = objectsToDelete.map((o) => o.id);
    const objectIdsSet = new Set(objectIds);

    const mainAnnotationIds = (
      await getMainRelsOfBusinessObjectsService(objectIds)
    ).map((r) => r.annotationId);

    await db.transaction(
      "rw",
      db.businessObjects,
      db.relsBusinessObjectAnnotation,
      db.relsBusinessObjectResource,
      db.relsPhaseAnnotation,
      db.meshPaints,
      async () => {
        // Phases: the periods bounded by a deleted phase move to its
        // neighbours (before the delete: the service reads the phases order).
        await reassignPhaseRelsOnDeleteService(objectIds);
        await db.businessObjects.bulkDelete(objectIds);
        const rels = await db.relsBusinessObjectAnnotation
          .where("businessObjectId")
          .anyOf(objectIds)
          .toArray();
        const relIds = rels.filter((r) => !r.deletedAt).map((r) => r.id);
        if (relIds.length > 0)
          await db.relsBusinessObjectAnnotation.bulkDelete(relIds);
        const resourceRels = await db.relsBusinessObjectResource
          .where("businessObjectId")
          .anyOf(objectIds)
          .toArray();
        const resourceRelIds = resourceRels
          .filter((r) => !r.deletedAt)
          .map((r) => r.id);
        if (resourceRelIds.length > 0)
          await db.relsBusinessObjectResource.bulkDelete(resourceRelIds);
        // "Lien par partie" rows of the objects (template-less db.meshPaints
        // rows of their listings, see utils/businessObjectPartLinks)
        const listingIds = [
          ...new Set(objectsToDelete.map((o) => o.listingId).filter(Boolean)),
        ];
        const partRows = listingIds.length
          ? await db.meshPaints.where("listingId").anyOf(listingIds).toArray()
          : [];
        const partLinkIds = partRows
          .filter((r) => !r.deletedAt && objectIdsSet.has(r.businessObjectId))
          .map((r) => r.id);
        if (partLinkIds.length > 0) await db.meshPaints.bulkDelete(partLinkIds);
      }
    );

    if (mainAnnotationIds.length > 0) {
      try {
        await deleteAnnotations(mainAnnotationIds);
      } catch (e) {
        console.error("[useDeleteBusinessObject] main annotations", e);
        dispatch(
          setToaster({
            message:
              "Ouvrage supprimé, mais certaines annotations de localisation n'ont pas pu l'être.",
            isError: true,
          })
        );
      }
    }

    // a deleted object can't stay selected / active / soloed / armed: the
    // module's default selection effect falls back to the listing.
    if (objectIdsSet.has(selectedBusinessObjectId)) dispatch(clearSelection());
    if (objectIdsSet.has(activeBusinessObjectId))
      dispatch(setActiveBusinessObjectId(null));
    if (objectIdsSet.has(soloBusinessObjectId))
      dispatch(setSoloBusinessObjectId(null));
    if (objectIdsSet.has(linkingBusinessObjectId))
      dispatch(setLinkingBusinessObjectId(null));
    if (selectedPhaseIds.some((id) => objectIdsSet.has(id)))
      dispatch(
        setSelectedPhaseIds(
          selectedPhaseIds.filter((id) => !objectIdsSet.has(id))
        )
      );
    dispatch(triggerRelsPhaseAnnotationUpdate());
    dispatch(triggerBusinessObjectsUpdate());
    dispatch(triggerRelsBusinessObjectAnnotationUpdate());
    dispatch(triggerRelsBusinessObjectResourceUpdate());
  };

  return deleteBusinessObject;
}
