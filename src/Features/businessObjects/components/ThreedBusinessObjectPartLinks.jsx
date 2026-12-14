import { useEffect } from "react";

import { useSelector } from "react-redux";

import { buildMesh3dEdgeLines } from "Features/annotationMesh3d/services/pickMesh3dEdge";
import {
  MESH_PAINT_PART_TYPES,
  PAINT_EDGE_RENDER_ORDER,
  PAINT_EDGE_WIDTH_PX,
  PAINT_FACE_LIFT_M,
} from "Features/meshPaint/constants/meshPaintConstants";
import clipPaintGeometry from "Features/meshPaint/utils/clipPaintGeometry";
import { paintGeometryToLocal } from "Features/meshPaint/utils/meshPaintFrame";
import triangulatePaintFace from "Features/meshPaint/utils/triangulatePaintFace";
import { buildStippleOverlayFromPositions } from "Features/threedEditor/js/utilsAnnotationsManager/faceHoverHighlight";
import { buildLegendPatternOverlay } from "Features/threedEditor/js/utilsAnnotationsManager/legendPatternMaterial";
import getBaseMapForRender from "Features/threedEditor/js/utilsAnnotationsManager/getBaseMapForRender";
import { getActiveThreedEditor } from "Features/threedEditor/services/threedEditorRegistry";

import useDisplayedBusinessObjectPartLinks from "../hooks/useDisplayedBusinessObjectPartLinks";

// Dense colour wash of a linked face (above a painted part: 3 × its lift).
const FACE_STYLE = {
  baseAlpha: 0.7,
  dotAlpha: 0.95,
  gridOffsetPx: 0,
  toneMapped: false,
  renderOrder: 997,
};
const FACE_LIFT_M = 3 * PAINT_FACE_LIFT_M;
const EDGE_WIDTH_PX = PAINT_EDGE_WIDTH_PX + 1;

function disposeObject(object) {
  if (!object) return;
  object.parent?.remove(object);
  object.traverse?.((child) => {
    child.geometry?.dispose?.();
    const materials = Array.isArray(child.material)
      ? child.material
      : [child.material];
    materials.forEach((material) => material?.dispose?.());
  });
}

// 3D layer of the "Lien par partie" (see utils/businessObjectPartLinks): the
// faces / edges of annotations linked to the business objects of the legend
// (or of the object armed in the picking mode), drawn over their host in the
// object's colour and texture (the legend style of a whole annotation) —
// plain grey for an excluded or lost part
// (useDisplayedBusinessObjectPartLinks).
//
// One object per part, child of its base map group (imagesManager.getGroup):
// the base map pose applies for free. Overlays only: invisible to raycasts,
// snaps and exports. Rebuilt as a whole when the parts change (a handful of
// objects). The parts picked in 2D (row.hostPart) are drawn by the 2D editor
// only.
export default function ThreedBusinessObjectPartLinks() {
  // data

  const parts = useDisplayedBusinessObjectPartLinks();
  // groups re-attach (loadMaps drops the base map groups)
  const annotationsLoadTick = useSelector(
    (s) => s.threedEditor.annotationsLoadTick
  );
  const baseMapsLoadTick = useSelector((s) => s.threedEditor.baseMapsLoadTick);

  // effects

  useEffect(() => {
    const sceneManager = getActiveThreedEditor()?.sceneManager;
    const imagesManager = sceneManager?.imagesManager;
    if (!imagesManager || parts.length === 0) return undefined;
    const domElement = sceneManager.renderer?.domElement;
    const built = [];

    for (const part of parts) {
      const row = part.row;
      if (!row || row.hostPart) continue;
      const group = imagesManager.getGroup?.(row.baseMapId);
      const baseMap = imagesManager.baseMapsMap?.[row.baseMapId];
      if (!group || !baseMap) continue;
      // the frame the hosts are drawn in (AnnotationsManager)
      const metrics = getBaseMapForRender(baseMap);
      if (!metrics) continue;
      let object = null;
      try {
        const local = paintGeometryToLocal(row.partType, row.geometry, metrics);
        const displayed = local
          ? clipPaintGeometry(row.partType, local, null)
          : null;
        if (!displayed) continue;
        if (row.partType === MESH_PAINT_PART_TYPES.FACE) {
          const { positions } = triangulatePaintFace(displayed, {
            lift: FACE_LIFT_M,
          });
          if (positions?.length >= 9) {
            // the object's texture (hatches, grids), like a whole annotation
            // of the legend; a plain colour keeps the dense colour wash
            object =
              buildLegendPatternOverlay(positions, part.legend, {
                renderOrder: FACE_STYLE.renderOrder,
              }) ??
              buildStippleOverlayFromPositions(Float32Array.from(positions), {
                ...FACE_STYLE,
                color: part.color,
              });
          }
        } else {
          const positions = (displayed.segments ?? []).flatMap(([a, b]) => [
            a.x,
            a.y,
            a.z,
            b.x,
            b.y,
            b.z,
          ]);
          if (positions.length >= 6 && positions.every(Number.isFinite)) {
            object = buildMesh3dEdgeLines(positions, {
              color: part.color,
              linewidth: EDGE_WIDTH_PX,
              domElement,
            });
            object.renderOrder = PAINT_EDGE_RENDER_ORDER + 1;
          }
        }
      } catch (error) {
        console.warn("[businessObjectPartLinks] part not drawn", error);
      }
      if (!object) continue;
      group.add(object);
      built.push(object);
    }
    sceneManager.requestRender?.();

    return () => {
      built.forEach(disposeObject);
      sceneManager.requestRender?.();
    };
  }, [parts, annotationsLoadTick, baseMapsLoadTick]);

  // render

  return null;
}
