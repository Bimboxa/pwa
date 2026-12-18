import { useDispatch } from "react-redux";

import { triggerAnnotationsUpdate } from "Features/annotations/annotationsSlice";

import db from "App/db/db";

import FieldOpacityInline from "./FieldOpacityInline";

import getObject3DOpacity from "../utils/getObject3DOpacity";

// "Opacité" of an imported 3D object (OBJECT_3D) in the 3D scene: fades the
// whole model so what is painted on / inside it stays readable (the painted
// parts are separate meshes and keep their own opacity).
// The row field `object3DOpacity` overrides the template's `opacity3D`; the
// reset button drops it so the annotation follows its template again.
export default function FieldAnnotationObject3DOpacity({ annotation }) {
  const dispatch = useDispatch();

  // strings

  const resetS = "Revenir à l'opacité du modèle";

  // data

  const opacity = getObject3DOpacity(annotation);
  const hasOverride = Number.isFinite(annotation?.object3DOpacity);

  // handlers

  async function commit(object3DOpacity) {
    if (!annotation?.id) return;
    await db.annotations.update(annotation.id, { object3DOpacity });
    dispatch(triggerAnnotationsUpdate());
  }

  // render

  return (
    <FieldOpacityInline
      value={opacity}
      onChange={commit}
      onReset={hasOverride ? () => commit(null) : undefined}
      resetTitle={resetS}
    />
  );
}
