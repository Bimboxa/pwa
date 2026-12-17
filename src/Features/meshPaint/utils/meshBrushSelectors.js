import { selectEffectiveViewerKey } from "Features/viewers/utils/effectiveViewerKey";
import {
  DRAWING_TOOLS_EDITOR_3D,
  getDrawingToolsEditor,
} from "Features/mapEditor/utils/filterDrawingToolsForEditor";

import getGridEdgeThresholdDeg, {
  CREASE_TIE_EPS_DEG,
} from "Features/threedEditor/utils/getGridEdgeThresholdDeg";

import { MESH_PAINT_PART_TYPES } from "../constants/meshPaintConstants";
import {
  getEffectiveMeshBrushPartType,
  isMeshBrushDrawingMode,
  resolveBrushDrawingShape,
} from "./meshBrushTools";

// Redux selectors of the « Pinceau » (MESH_BRUSH). Not node-tested (aliases):
// the pure rules live in meshBrushTools / filterDrawingToolsForEditor.

// Editor whose drawing tools the tool lists offer (getDrawingToolsByShape
// `editor` option): "3D" in the Dessin module shown in its 3D editor — the
// only place 3D-only tools ("Coupe face") are offered and armed, and where
// the « Pinceau » paints parts (in 2D it converts / duplicates annotations) —
// else "2D".
export function selectDrawingToolsEditor(s) {
  return getDrawingToolsEditor({
    moduleKey: s.viewers.selectedViewerKey,
    effectiveViewerKey: selectEffectiveViewerKey(s),
  });
}

// Part type the ARMED brush paints — the explicit part mode of the drawing
// helper (mapEditor.meshBrushPartMode "FACE" / "EDGE"), else "FACE" for a
// Surface template and "EDGE" for a Ligne template — or null when the brush
// is not active. Active when:
//   - the drawing mode is MESH_BRUSH;
//   - the draft carries an annotation template, and is neither template-less
//     nor an opening;
//   - the draft's shape (resolved from drawingShape, NOT from `type`: a
//     STRIP → brush switch keeps type "STRIP", the brush has no
//     annotationType) paints a part;
//   - the Dessin module is shown in its 3D editor.
// Leaving that context drops the flag; useTemplateFaceDrawBridge then
// disarms the tool (3D-only drawing mode).
export function selectMeshBrushPartType(s) {
  if (!isMeshBrushDrawingMode(s.mapEditor.enabledDrawingMode)) return null;
  const na = s.annotations.newAnnotation;
  if (!na?.annotationTemplateId || na.isTemplateless || na.isOpening)
    return null;
  const partType = getEffectiveMeshBrushPartType(
    resolveBrushDrawingShape(na),
    s.mapEditor.meshBrushPartMode
  );
  if (!partType) return null;
  if (selectDrawingToolsEditor(s) !== DRAWING_TOOLS_EDITOR_3D) return null;
  return partType;
}

export function selectIsMeshBrushActive(s) {
  return Boolean(selectMeshBrushPartType(s));
}

// Painting template of the armed brush (null when not active).
export function selectMeshBrushTemplateId(s) {
  return selectIsMeshBrushActive(s)
    ? s.annotations.newAnnotation.annotationTemplateId
    : null;
}

// Band mode of the edge brush: « Créer une annotation » on, annotation type
// "Bande" (mapEditor.meshBrushEdgeAnnotationType) — a bare edge becomes a
// STRIP annotation of the armed template instead of a line, previewed on
// hover on the side of mapEditor.meshBrushStripOrientation (hotkey S).
export function selectIsMeshBrushStripMode(s) {
  return (
    selectMeshBrushPartType(s) === MESH_PAINT_PART_TYPES.EDGE &&
    Boolean(s.mapEditor.meshBrushCreateAnnotation) &&
    s.mapEditor.meshBrushEdgeAnnotationType === "STRIP"
  );
}

// « Ignorer les arêtes de facettes » (mapEditor.meshBrushIgnoreSoftEdges):
// the fold (degrees) at or below which a host edge is not paintable — the
// threshold of the black grid-edge lines of the 3D view (wireframe crease
// angle, 1° while « Afficher le maillage 3D » is on), so the paintable edges
// are the displayed ones. 0: every edge is paintable.
export function selectMeshBrushMinFoldDeg(s) {
  if (!s.mapEditor.meshBrushIgnoreSoftEdges) return 0;
  return (
    getGridEdgeThresholdDeg({
      showTessellation: s.threedEditor.showTessellation,
      wireframeAngleDeg: s.threedEditor.wireframeAngleDeg,
    }) + CREASE_TIE_EPS_DEG
  );
}
