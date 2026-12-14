import { useEffect, useRef } from "react";

import { useSelector } from "react-redux";
import { Vector2 } from "three";

import { selectIsBlockInstancePlacementActive } from "Features/threedEditor/utils/object3DPlacementSelectors";

import useVertexSnap from "Features/threedDrawing/hooks/useVertexSnap";
import useDrawingPreferredBaseMapId from "Features/threedDrawing/hooks/useDrawingPreferredBaseMapId";

import { getActiveThreedEditor } from "Features/threedEditor/services/threedEditorRegistry";
import getUserAxesWorldDirections from "Features/threedEditor/utils/getUserAxesWorldDirections";
import { getMeshAdjacency } from "Features/threedDrawing/services/meshGraphStore";
import computeSnapTarget from "Features/threedDrawing/utils/computeSnapTarget";
import intersectAnnotationFace from "Features/threedDrawing/utils/intersectAnnotationFace";
import findNearestEdgeSnap from "Features/threedDimensions/utils/findNearestEdgeSnap";
import intersectBaseMapPlane from "Features/threedBaseMapMove/utils/intersectBaseMapPlane";

import { setBlockInstancePlacementSnap } from "../services/blockInstancePlacementSnapStore";

const COLOR_BY_KIND = {
  VERTEX: "#ff2d8d",
  EDGE: "#2e7d32",
  GRID: "#6d4c41",
};

const SNAP_CIRCLE_RADIUS_PX = 9;
const SNAP_CIRCLE_STROKE_PX = 2;

// Point snaps of the placement of a block instance in the 3D editor. The
// insertion point is resolved like the first point of a 3D drawing
// (computeSnapTarget, same callbacks as DrawingOverlayThreed): an existing
// vertex → an edge / its midpoint → a node of the ground grid; vertices and
// edges hidden behind the surface under the cursor are no targets. The snap
// is drawn as a ring and published in blockInstancePlacementSnapStore — the
// placement controller (useBlockInstancePlacementHandlers) lands the block
// on it; off every snap it keeps following the plane under the cursor.
export default function ThreedBlockInstancePlacementSnapOverlay() {
  // data

  const active = useSelector(selectIsBlockInstancePlacementActive);
  const yawDeg = useSelector((s) => s.threedEditor.axesSettings.yawDeg);
  const yawDegRef = useRef(yawDeg);
  yawDegRef.current = yawDeg;

  const preferredBaseMapId = useDrawingPreferredBaseMapId();
  const preferredBaseMapIdRef = useRef(preferredBaseMapId);
  preferredBaseMapIdRef.current = preferredBaseMapId;

  const { findNearestSnap } = useVertexSnap({ active });

  const snapCircleRef = useRef(null);

  // effects

  useEffect(() => {
    if (!active) return undefined;
    const editor = getActiveThreedEditor();
    const dom = editor?.sceneManager?.renderer?.domElement;
    const camera = editor?.sceneManager?.camera;
    if (!dom || !camera) return undefined;

    const ndc = new Vector2();

    function hide() {
      if (snapCircleRef.current) snapCircleRef.current.style.display = "none";
    }

    // Surface under the cursor, the nearest first (a base map plane or the
    // face of an annotation): what hides the vertices / edges behind it.
    function intersectSurface(mNdc, userAxes, snapAxes) {
      const planHit = intersectBaseMapPlane(editor, mNdc, camera, {
        preferredBaseMapId: preferredBaseMapIdRef.current,
        axes: snapAxes,
      });
      const planDistance = planHit
        ? camera.position.distanceTo(planHit.position)
        : Infinity;
      const faceHit = intersectAnnotationFace(editor, mNdc, camera, {
        axes: userAxes,
      });
      return faceHit && faceHit.distance <= planDistance + 2e-3
        ? faceHit
        : planHit;
    }

    function onPointerMove(e) {
      const rect = dom.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      const canvasSize = { width: rect.width, height: rect.height };

      const userAxes = getUserAxesWorldDirections(yawDegRef.current);
      const snapAxes = userAxes.map((a) => ({ key: a.key, dir: a.dir }));
      const target = computeSnapTarget({
        mouseNdc: ndc,
        camera,
        canvasSize,
        lastVertex: undefined,
        inProgressPolyline: [],
        findNearestVertex: (mNdc, cam, sz, options) =>
          findNearestSnap(mNdc, cam, sz, undefined, options),
        findNearestEdge: (mNdc, cam, sz, options) =>
          findNearestEdgeSnap(
            getMeshAdjacency(),
            mNdc,
            cam,
            sz,
            undefined,
            options
          ),
        intersectPlane: (mNdc) => intersectSurface(mNdc, userAxes, snapAxes),
        axes: snapAxes,
        findGridNode: (mNdc, cam, sz) =>
          editor.sceneManager?.groundGridManager?.findSnap?.(mNdc, cam, sz) ??
          null,
      });
      // The plane / free hits stay the placement controller's business.
      const snap =
        target?.position && COLOR_BY_KIND[target.kind]
          ? { position: target.position.clone(), kind: target.kind }
          : null;
      setBlockInstancePlacementSnap(snap);

      const circle = snapCircleRef.current;
      if (!circle) return;
      const projected = snap?.position.clone().project(camera);
      if (!projected || projected.z < -1 || projected.z > 1) {
        hide();
        return;
      }
      circle.setAttribute("cx", ((projected.x + 1) / 2) * rect.width);
      circle.setAttribute("cy", ((1 - projected.y) / 2) * rect.height);
      circle.style.stroke = COLOR_BY_KIND[snap.kind];
      circle.style.display = "block";
    }

    function onPointerLeave() {
      setBlockInstancePlacementSnap(null);
      hide();
    }

    dom.addEventListener("pointermove", onPointerMove);
    dom.addEventListener("pointerleave", onPointerLeave);
    return () => {
      dom.removeEventListener("pointermove", onPointerMove);
      dom.removeEventListener("pointerleave", onPointerLeave);
      setBlockInstancePlacementSnap(null);
    };
  }, [active, findNearestSnap]);

  // render

  if (!active) return null;

  return (
    <svg
      style={{
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        pointerEvents: "none",
        zIndex: 5,
      }}
    >
      <circle
        ref={snapCircleRef}
        r={SNAP_CIRCLE_RADIUS_PX}
        strokeWidth={SNAP_CIRCLE_STROKE_PX}
        fill="none"
        style={{ display: "none" }}
      />
    </svg>
  );
}
