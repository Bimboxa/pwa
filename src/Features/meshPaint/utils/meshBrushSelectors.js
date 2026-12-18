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
  isTemplatelessBrushDraft,
  isWalkBrushDrawingMode,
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
//   - the drawing mode is MESH_BRUSH (or its walk twin WALK_BRUSH);
//   - the draft carries an annotation template, and is neither template-less
//     nor an opening — except « 1ère personne » (WALK_BRUSH), which also
//     takes the template-less draft of the « Dessin » tool: a shot then
//     creates an annotation « sans gabarit » (selectIsMeshBrushTemplateless),
//     a Surface on a face or a Ligne on an edge;
//   - the draft's shape (resolved from drawingShape, NOT from `type`: a
//     STRIP → brush switch keeps type "STRIP", the brush has no
//     annotationType) paints a part;
//   - the Dessin module is shown in its 3D editor.
// Leaving that context drops the flag; useTemplateFaceDrawBridge then
// disarms the tool (3D-only drawing mode).
export function selectMeshBrushPartType(s) {
  if (!isMeshBrushDrawingMode(s.mapEditor.enabledDrawingMode)) return null;
  const na = s.annotations.newAnnotation;
  if (!na || na.isOpening) return null;
  if (isTemplatelessBrushDraft(na)) {
    if (!isWalkBrushDrawingMode(s.mapEditor.enabledDrawingMode)) return null;
  } else if (!na.annotationTemplateId || na.isTemplateless) return null;
  const partType = getEffectiveMeshBrushPartType(
    resolveBrushDrawingShape(na),
    s.mapEditor.meshBrushPartMode
  );
  if (!partType) return null;
  if (selectDrawingToolsEditor(s) !== DRAWING_TOOLS_EDITOR_3D) return null;
  return partType;
}

// The armed brush has no template: every shot creates a template-less
// annotation (never a paint row).
export function selectIsMeshBrushTemplateless(s) {
  return (
    selectIsMeshBrushActive(s) &&
    isTemplatelessBrushDraft(s.annotations.newAnnotation)
  );
}

export function selectIsMeshBrushActive(s) {
  return Boolean(selectMeshBrushPartType(s));
}

// The armed brush asks for the 3D drawing machinery flag
// (threedEditor.drawingMode.active, useTemplateFaceDrawBridge) — never in
// the first-person walk: that flag and the walk mode switch each other off
// in the reducers, and the walk has its own guards. « 1ère personne » lives
// in the walk only, so it never asks.
export function selectIsMeshBrushDrawRequest(s) {
  return (
    selectIsMeshBrushActive(s) &&
    !isWalkBrushDrawingMode(s.mapEditor.enabledDrawingMode) &&
    !s.threedEditor.walkMode?.active
  );
}

// Painting template of the armed brush (null when not active, or armed
// without template).
export function selectMeshBrushTemplateId(s) {
  return selectIsMeshBrushActive(s)
    ? (s.annotations.newAnnotation.annotationTemplateId ?? null)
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
