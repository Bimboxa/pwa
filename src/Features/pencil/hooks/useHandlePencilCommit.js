import { useStore } from "react-redux";

import { withUndoGroup } from "App/db/undoManager";

import commitInnerLineService from "Features/innerLines/services/commitInnerLineService";
import { getTemplatelessDraft } from "Features/mapEditor/utils/startTemplatelessDraw";
import { getTemplatelessDraftKey } from "Features/annotations/utils/templatelessAnnotations";
import { isOffsetZone } from "Features/offsetZones/utils/offsetZonePredicates";
import { expandArcsInPath } from "Features/geometry/utils/arcSampling";

import splitPencilPath from "../utils/splitPencilPath";

// Chords per arc half when a drawn / host arc is flattened for the split.
const ARC_SAMPLES = 8;
// A click within ~4 screen px of a vertex / an edge is ON it (same rule as
// the « Ligne intérieure » command).
const TOLERANCE_SCREEN_PX = 4;

function hasLines(lines) {
  return Array.isArray(lines) && lines.length > 0;
}

// Surfaces a pencil trace can draw inner lines on: the POLYGONs the « Ligne
// intérieure » command accepts.
function isPencilHost(annotation) {
  return (
    annotation?.type === "POLYGON" &&
    annotation.points?.length >= 3 &&
    !annotation.isMesh3d &&
    !annotation.isMeshCell &&
    !annotation.isForeignFootprint &&
    !isOffsetZone(annotation) &&
    !hasLines(annotation.isoHeightLines) &&
    !hasLines(annotation.profileLines)
  );
}

function getBox(points) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY };
}

function boxesOverlap(a, b) {
  return (
    a.minX <= b.maxX && b.minX <= a.maxX && a.minY <= b.maxY && b.minY <= a.maxY
  );
}

// Commit of a « Crayon » trace (pixel space, snap metadata included):
// - the pieces lying on a surface become inner lines of that surface (a
//   closed loop makes a zone);
// - the pieces outside become templateless lines;
// - with no surface underneath, the trace is a templateless line — a
//   templateless surface when closed.
// One undo step.
//
// annotations: resolved annotations shown in the editor (useAnnotationsV2).
// commitDrawing: useHandleCommitDrawing().handleDrawingCommit.
// getZoom: () => current zoom of the 2D viewport.
export default function useHandlePencilCommit({
  annotations,
  commitDrawing,
  getZoom,
}) {
  const store = useStore();

  return async function handlePencilCommit(points, options) {
    if (!Array.isArray(points) || points.length < 2) return;
    const state = store.getState();
    // `isPencil` is transport-only: never stored on the annotation.
    // eslint-disable-next-line no-unused-vars
    const { isPencil, ...draft } = state.annotations.newAnnotation ?? {};
    const closed = Boolean(options?.closeLine);

    // A band is committed as drawn: a templateless STRIP, whatever lies
    // underneath.
    if (draft.type === "STRIP") {
      return commitDrawing(points, { ...options, newAnnotation: draft });
    }

    const tolerance = TOLERANCE_SCREEN_PX / (getZoom?.() || 1);
    const path = expandArcsInPath(points, ARC_SAMPLES, closed);
    const box = getBox(path);
    const hosts = (annotations ?? [])
      .filter(
        (annotation) =>
          isPencilHost(annotation) &&
          boxesOverlap(box, getBox(annotation.points))
      )
      .map((annotation) => ({
        id: annotation.id,
        contour: expandArcsInPath(annotation.points, ARC_SAMPLES, true),
        cuts: (annotation.cuts ?? [])
          .filter((cut) => cut?.points?.length >= 3)
          .map((cut) => expandArcsInPath(cut.points, ARC_SAMPLES, true)),
      }));

    const { pieces, hasInside } = splitPencilPath({
      path,
      closed,
      hosts,
      epsilon: tolerance / 4,
    });

    // Nothing underneath: the trace as drawn (arcs kept) — a surface when
    // closed, with the style of the templateless surfaces.
    if (!hasInside) {
      if (!closed) {
        return commitDrawing(points, { ...options, newAnnotation: draft });
      }
      const surfaceDraft = getTemplatelessDraft(
        "POLYGON",
        state.mapEditor.draftPropsByTemplateId?.[
          getTemplatelessDraftKey("POLYGON")
        ]
      );
      return commitDrawing(points, {
        ...options,
        closeLine: false,
        newAnnotation: { ...surfaceDraft, type: "POLYGON" },
      });
    }

    // On surfaces: inner lines per surface, templateless lines outside (the
    // pieces running along a contour are dropped).
    await withUndoGroup(async () => {
      for (const piece of pieces) {
        if (piece.onBoundary || piece.points.length < 2) continue;
        if (piece.hostId) {
          await commitInnerLineService({
            annotationId: piece.hostId,
            drawnPoints: piece.points,
            tolerance,
          });
        } else {
          await commitDrawing(piece.points, { newAnnotation: draft });
        }
      }
    });
  };
}
