import { useDispatch, useSelector } from "react-redux";
import { nanoid } from "@reduxjs/toolkit";

import useCreateEntity from "Features/entities/hooks/useCreateEntity";

import {
  triggerAnnotationTemplatesUpdate,
  setNewAnnotation,
} from "Features/annotations/annotationsSlice";
import { setEnabledDrawingMode } from "Features/mapEditor/mapEditorSlice";
import { setSelectedListingId } from "Features/listings/listingsSlice";
import { setToaster } from "Features/layout/layoutSlice";

import getAnnotationTemplateCode from "Features/annotations/utils/getAnnotationTemplateCode";
import getNewAnnotationPropsFromAnnotationTemplate from "Features/annotations/utils/getNewAnnotationPropsFromAnnotationTemplate";
import createObject3DEntityField from "Features/object3D/utils/createObject3DEntityField";

import { getUserObject3dFile } from "../services/userObjects3dDb";

// Read the glb (bundled URL of the org library, or local store for a model
// added by the user) and build the object3D entity field (reusing the
// same util as the "Nouveau gabarit" form), keeping the raw File so createEntity
// stores it into db.files and rewrites object3D.fileName to the db.files key.
async function buildObject3DField(object) {
  let blob;
  if (object?.isUserObject) {
    // Model added by the user: its glb lives in the local library store.
    blob = await getUserObject3dFile(object.id);
    if (!blob) return null;
  } else {
    if (!object?.file3dUrl) return null;
    const res = await fetch(object.file3dUrl);
    blob = await res.blob();
  }
  const file = new File([blob], object.file3d ?? "object.glb", {
    type: "model/gltf-binary",
  });
  return createObject3DEntityField(file);
}

// Click on a library object: create (or reuse) its OBJECT_3D annotationTemplate
// in the target listing — the glb is stored in db.files through the template
// entity — then arm the OBJECT_3D placement (ONE_CLICK).
// The template is pre-created with our own id so the drawing commit reuses it
// instead of minting a duplicate.
export default function usePlaceObjectFromLibrary() {
  const dispatch = useDispatch();
  const createEntity = useCreateEntity();
  const selectedProjectId = useSelector((s) => s.projects.selectedProjectId);

  return async ({ object, listingId, existingTemplate }) => {
    if (!object || !listingId) return;

    const projectId = selectedProjectId;

    // Arms the ONE_CLICK + OBJECT_3D state. It works in whichever editor is
    // displayed: in 2D the click is turned into a footprint rectangle
    // (getObject3DAnnotationRectanglePointsFromOnePoint) and committed as an
    // OBJECT_3D annotation; in 3D the object3DPlacementController handles it.
    let template;
    if (existingTemplate) {
      // Already carries object3D with a valid db.files fileName.
      template = existingTemplate;
    } else {
      const object3DField = await buildObject3DField(object);
      if (!object3DField) {
        dispatch(
          setToaster({
            message: "Impossible de charger le fichier 3D.",
            severity: "error",
          })
        );
        return;
      }
      const draft = {
        id: nanoid(),
        modelIdMaster: object.modelIdMaster ?? null,
        drawingShape: "OBJECT_3D",
        object3D: object3DField,
        // The object's main name, not its variant.
        label: object.label || "",
      };
      // createEntity stores the glb into db.files AND rewrites
      // object3D.fileName to the db.files key; the returned entity carries the
      // rewritten field.
      const created = await createEntity(
        {
          ...draft,
          projectId,
          listingId,
          code: getAnnotationTemplateCode({
            annotation: draft,
            listingKey: listingId,
          }),
        },
        {
          listing: { id: listingId, projectId, table: "annotationTemplates" },
        }
      );
      dispatch(triggerAnnotationTemplatesUpdate());
      template = created ?? draft;
    }

    const baseProps = getNewAnnotationPropsFromAnnotationTemplate(template);
    dispatch(setSelectedListingId(listingId));
    dispatch(setNewAnnotation({ ...baseProps, type: "OBJECT_3D" }));
    dispatch(setEnabledDrawingMode("ONE_CLICK"));
  };
}
