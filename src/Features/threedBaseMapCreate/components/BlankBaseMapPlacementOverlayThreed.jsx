import { useEffect, useRef } from "react";

import { useDispatch, useSelector, useStore } from "react-redux";
import { Plane, Raycaster, Vector2, Vector3 } from "three";

import { triggerBaseMapsUpdate } from "Features/baseMaps/baseMapsSlice";
import { setToaster } from "Features/layout/layoutSlice";
import {
  setSelectedBaseMapsListingId,
  setSelectedMainBaseMapId,
} from "Features/mapEditor/mapEditorSlice";
import {
  clearSelection,
  setSelectedItem,
} from "Features/selection/selectionSlice";
import {
  bumpSnapIndexEpoch,
  setBaseMapAnnotationsModeIn3d,
  setVisibleBaseMapIdsIn3d,
} from "Features/threedEditor/threedEditorSlice";
import {
  BLANK_BASE_MAP_CLIPPING_BACK_M,
  BLANK_BASE_MAP_CLIPPING_FRONT_M,
  cycleBlankBaseMapFormat,
  cycleBlankBaseMapNormalAxis,
  cycleBlankBaseMapScale,
  cycleBlankBaseMapSize,
  selectBlankBaseMapPlacement,
  stopBlankBaseMapPlacement,
  toggleBlankBaseMapClipping,
} from "../blankBaseMapPlacementSlice";

import db from "App/db/db";
import createSectionBaseMapPreview from "Features/baseMapLinks/js/createSectionBaseMapPreview";
import useCreateBaseMapFromImage from "Features/baseMaps/hooks/useCreateBaseMapFromImage";
import useProjectBaseMapListings from "Features/baseMaps/hooks/useProjectBaseMapListings";
import getBlankBaseMapGeometry, {
  getBlankBaseMapPrintZone,
} from "Features/baseMaps/utils/getBlankBaseMapGeometry";
import usePrepareScene3dPicking from "Features/scene3d/hooks/usePrepareScene3dPicking";
import intersectScene3d from "Features/scene3d/services/intersectScene3d";
import intersectBaseMapPlane from "Features/threedBaseMapMove/utils/intersectBaseMapPlane";
import findNearestEdgeSnap from "Features/threedDimensions/utils/findNearestEdgeSnap";
import useDrawingPreferredBaseMapId from "Features/threedDrawing/hooks/useDrawingPreferredBaseMapId";
import useVertexSnap from "Features/threedDrawing/hooks/useVertexSnap";
import { getMeshAdjacency } from "Features/threedDrawing/services/meshGraphStore";
import computeSnapTarget from "Features/threedDrawing/utils/computeSnapTarget";
import { getPlaneHitNormal } from "Features/threedDrawing/utils/getEdgeSnapFrame";
import intersectAnnotationFace, {
  buildFacePlaneHit,
} from "Features/threedDrawing/utils/intersectAnnotationFace";
import { ANNOTATIONS_DISPLAY_MODE } from "Features/threedEditor/constants/annotationsDisplayModeIn3d";
import { getActiveThreedEditor } from "Features/threedEditor/services/threedEditorRegistry";
import getUserAxesWorldDirections from "Features/threedEditor/utils/getUserAxesWorldDirections";

import computeBlankBaseMapPose from "../utils/computeBlankBaseMapPose";

const COLOR_VERTEX = "#ff2d8d";
const COLOR_EDGE = "#2e7d32";
const COLOR_PLANE = "#1565c0";
const COLOR_GRID = "#6d4c41";
const COLOR_FREE = "#000000";

const COLOR_BY_KIND = {
  VERTEX: COLOR_VERTEX,
  EDGE: COLOR_EDGE,
  PLANE: COLOR_PLANE,
  FACE: COLOR_PLANE,
  SCAN: COLOR_PLANE,
  GRID: COLOR_GRID,
  FREE: COLOR_FREE,
};

const SNAP_CIRCLE_RADIUS_PX = 9;
const SNAP_CIRCLE_STROKE_PX = 2;
// A press that moves further than this is a camera orbit, not a click.
const DRAG_THRESHOLD_PX = 4;
// A base map group lying flat has its X euler at -90°.
const FLAT_GROUP_MIN_X_RAD = 0.1;

const DEFAULT_NAME = "Page blanche";

// Creation hand-off: the preview sheet stays until the created base map is
// textured in the scene (never longer than this).
const HANDOFF_MAX_MS = 2000;
// The first base map of a scope triggers its initial save (a zip of the
// whole scope, on the main thread): left until the scene has settled.
const INITIAL_SAVE_DELAY_MS = 2500;

const isEditableTarget = (target) => {
  const tag = target?.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    Boolean(target?.isContentEditable) ||
    Boolean(target?.closest?.('[role="listbox"], [role="menu"]'))
  );
};

// 3D placement of « Ajouter un fond de plan (page blanche) », mounted while
// blankBaseMapPlacementSlice is active.
// - pointer move: the point under the cursor, resolved EXACTLY like the first
//   point of a 3D drawing (computeSnapTarget, same callbacks as
//   ReferencePointPlacementOverlayThreed): vertex → edge → scan → ground grid
//   node → the surface under the cursor (base map plane, annotation face).
//   Off every surface: a free point on the horizontal plane of the user frame
//   origin. The page is centred on that point and glued on the plane detected
//   there (computeBlankBaseMapPose: flat or upright, the nearest), shown as a
//   white sheet inside a blinking fluo green frame (the preview of the
//   « + fond de plan » of a section mark) plus a snap ring.
// - T / F / E / N: cycle the size, the format, the scale and the normal axis
//   (blankBaseMapPlacementSlice, mirrored by
//   SectionBlankBaseMapPlacementHelper).
// - click (no drag), Space or Enter: creates the base map there; it becomes
//   the main one, the previous main keeps its image / annotations displayed.
//   The record and its initial version are written in ONE transaction, the
//   redux updates are dispatched in one synchronous run, and the preview
//   sheet stays in place until the real plane is textured: no blank frame
//   between the preview and the base map.
// - Escape: exits the tool.
export default function BlankBaseMapPlacementOverlayThreed() {
  const dispatch = useDispatch();
  const store = useStore();

  // strings

  const failedS = "Le fond de plan n'a pas pu être créé";

  // data

  const { active, size, format, scale, normalAxis, clipping } = useSelector(
    selectBlankBaseMapPlacement
  );
  const yawDeg = useSelector((s) => s.threedEditor.axesSettings.yawDeg);
  const axesOrigin = useSelector((s) => s.threedEditor.axesSettings.origin);
  const selectedListingId = useSelector(
    (s) => s.mapEditor.selectedBaseMapsListingId
  );
  const listings = useProjectBaseMapListings();
  const preferredBaseMapId = useDrawingPreferredBaseMapId();
  const createBaseMapFromImage = useCreateBaseMapFromImage();

  const { findNearestSnap } = useVertexSnap({ active });
  // The page can land on the scan base maps, like the first point of a line.
  usePrepareScene3dPicking(active);

  // Latest values for the listeners (attached once per activation).
  const liveRef = useRef(null);
  liveRef.current = {
    size,
    format,
    scale,
    normalAxis,
    clipping,
    yawDeg,
    axesOrigin,
    preferredBaseMapId,
    selectedListingId,
    listings,
    createBaseMapFromImage,
  };
  const refreshRef = useRef(null);
  const snapCircleRef = useRef(null);

  // effects — preview, pointer, keys

  useEffect(() => {
    if (!active) return undefined;
    const editor = getActiveThreedEditor();
    const sceneManager = editor?.sceneManager;
    const dom = sceneManager?.renderer?.domElement;
    const camera = sceneManager?.camera;
    const scene = sceneManager?.scene;
    if (!dom || !camera || !scene) return undefined;

    const preview = createSectionBaseMapPreview({ scene, domElement: dom });
    preview.setVisible(false);
    preview.startBlink(() => editor.renderScene?.());

    const ndc = new Vector2();
    const raycaster = new Raycaster();
    const horizontalPlane = new Plane();
    const planePoint = new Vector3();
    const anchor = new Vector3();
    const UP = new Vector3(0, 1, 0);

    let hasPointer = false;
    let lastRect = null;
    // { snap, surface } under the cursor
    let lastTarget = null;
    // { orientation, angleDeg, position, spec }
    let lastPose = null;
    let downPos = null;
    let isDragging = false;
    let committing = false;
    // Id of the base map just created: the preview is frozen on its pose and
    // outlives this effect until that base map is textured in the scene.
    let handoffBaseMapId = null;

    // Disposes the preview once the created base map shows in the scene.
    function disposePreviewAfterHandoff(baseMapId) {
      const startedAt = performance.now();
      const isLoaded = () =>
        ["loaded", "failed"].includes(
          sceneManager.imagesManager?.imagesMap?.[baseMapId]?.userData
            ?.textureStatus
        );
      const tick = () => {
        if (!isLoaded() && performance.now() - startedAt < HANDOFF_MAX_MS) {
          requestAnimationFrame(tick);
          return;
        }
        preview.dispose();
        editor.renderScene?.();
      };
      requestAnimationFrame(tick);
    }

    // Surface under the cursor, the nearest first: a base map plane, the
    // face of an annotation, a scan base map (same as the first point of a
    // 3D drawing).
    function intersectSurface(mNdc, userAxes, snapAxes) {
      const planHit = intersectBaseMapPlane(editor, mNdc, camera, {
        preferredBaseMapId: liveRef.current.preferredBaseMapId,
        axes: snapAxes,
      });
      let best = planHit;
      let bestDistance = planHit
        ? camera.position.distanceTo(planHit.position)
        : Infinity;
      // A sheet lying on the plan is coplanar with it: the face wins within
      // the tolerance.
      const faceHit = intersectAnnotationFace(editor, mNdc, camera, {
        axes: userAxes,
      });
      if (faceHit && faceHit.distance <= bestDistance + 2e-3) {
        best = faceHit;
        bestDistance = faceHit.distance;
      }
      const scanHit = intersectScene3d(editor, mNdc, camera);
      if (scanHit?.isPending) return scanHit;
      if (scanHit && scanHit.distance < bestDistance) {
        best = {
          ...buildFacePlaneHit(
            scanHit.position,
            scanHit.normal,
            { baseMapId: scanHit.baseMapId, distance: scanHit.distance },
            Math.max(0.5, scanHit.distance * 0.04)
          ),
          isFace: false,
          isScan: true,
        };
      }
      return best;
    }

    function computeTarget(canvasSize) {
      const userAxes = getUserAxesWorldDirections(liveRef.current.yawDeg);
      const snapAxes = userAxes.map((a) => ({ key: a.key, dir: a.dir }));
      // The plane the page is glued on: resolved once per move, the cascade
      // reads it back.
      const surface = intersectSurface(ndc, userAxes, snapAxes);
      const snap = computeSnapTarget({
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
        intersectPlane: () => surface,
        alignAdjacency: getMeshAdjacency(),
        axes: snapAxes,
        findGridNode: (mNdc, cam, sz) =>
          sceneManager.groundGridManager?.findSnap?.(mNdc, cam, sz) ?? null,
      });
      if (snap?.position) return { snap, surface };
      // A scan still being prepared: no target rather than a point behind it.
      if (surface?.isPending) return null;

      const [ox, oy, oz] = liveRef.current.axesOrigin ?? [0, 0, 0];
      anchor.set(ox, oy, oz);
      raycaster.setFromCamera(ndc, camera);
      horizontalPlane.setFromNormalAndCoplanarPoint(UP, anchor);
      if (raycaster.ray.intersectPlane(horizontalPlane, planePoint)) {
        return {
          snap: { position: planePoint.clone(), kind: "FREE" },
          surface: null,
        };
      }
      return null;
    }

    function getPageSpec() {
      const { format: f, size: sz, scale: sc } = liveRef.current;
      const { pixelWidth, pixelHeight, meterByPx } = getBlankBaseMapGeometry({
        format: f,
        size: sz,
        scale: sc,
      });
      return {
        pixelWidth,
        pixelHeight,
        meterByPx,
        printZone: getBlankBaseMapPrintZone({
          format: f,
          size: sz,
          scale: sc,
          pixelWidth,
          pixelHeight,
        }),
      };
    }

    function computePose() {
      if (!hasPointer || !lastTarget?.snap?.position) return null;
      const { snap, surface } = lastTarget;
      const live = liveRef.current;
      const hasPlane = surface && !surface.isPending;
      const normal = hasPlane ? getPlaneHitNormal(surface) : null;
      // The page lying on a flat base map is turned like it.
      const hostGroup = hasPlane ? surface.group : null;
      const hostAngleDeg =
        hostGroup && Math.abs(hostGroup.rotation.x) > FLAT_GROUP_MIN_X_RAD
          ? (hostGroup.rotation.y * 180) / Math.PI
          : undefined;
      const pose = computeBlankBaseMapPose({
        position: snap.position,
        normal,
        hostAngleDeg,
        normalAxis: live.normalAxis,
        userAxes: getUserAxesWorldDirections(live.yawDeg),
        yawDeg: live.yawDeg,
        cameraPosition: camera.position,
      });
      return pose ? { ...pose, spec: getPageSpec() } : null;
    }

    // Poses the preview and the snap ring from the cursor target and the
    // current page parameters.
    function refresh() {
      if (handoffBaseMapId) return;
      lastPose = computePose();
      const circle = snapCircleRef.current;
      if (!lastPose) {
        preview.setVisible(false);
        if (circle) circle.style.display = "none";
        editor.renderScene?.();
        return;
      }
      const { spec } = lastPose;
      preview.update({
        placement: {
          widthM: spec.pixelWidth * spec.meterByPx,
          heightM: spec.pixelHeight * spec.meterByPx,
          position: lastPose.position,
          angleDeg: lastPose.angleDeg,
          orientation: lastPose.orientation,
        },
        veil: false,
      });
      preview.setVisible(true);
      if (circle) {
        const rect = lastRect ?? dom.getBoundingClientRect();
        const { snap } = lastTarget;
        const projected = snap.position.clone().project(camera);
        const onScreen = projected.z >= -1 && projected.z <= 1;
        if (!onScreen || snap.kind === "FREE") {
          circle.style.display = "none";
        } else {
          circle.setAttribute("cx", ((projected.x + 1) / 2) * rect.width);
          circle.setAttribute("cy", ((1 - projected.y) / 2) * rect.height);
          circle.style.stroke = COLOR_BY_KIND[snap.kind] ?? COLOR_FREE;
          circle.style.display = "block";
        }
      }
      editor.renderScene?.();
    }
    refreshRef.current = refresh;

    async function resolveListing(state) {
      const all = liveRef.current.listings ?? [];
      const selected = all.find(
        (l) => l.id === liveRef.current.selectedListingId
      );
      if (selected) return selected;
      const mainId = state.mapEditor.selectedBaseMapId;
      const main = mainId ? await db.baseMaps.get(mainId) : null;
      // undefined: useCreateBaseMapFromImage falls back to the first folder
      // (created when the project has none).
      return all.find((l) => l.id === main?.listingId) ?? undefined;
    }

    async function resolveName(projectId) {
      if (!projectId) return DEFAULT_NAME;
      const count = await db.baseMaps
        .where("projectId")
        .equals(projectId)
        .filter((bm) => Boolean(bm.whitePage) && !bm.deletedAt)
        .count();
      return `${DEFAULT_NAME} ${count + 1}`;
    }

    async function commit() {
      if (committing || handoffBaseMapId || !lastPose) return;
      const pose = lastPose;
      const state = store.getState();
      // Display state of the current main base map: carried over the swap,
      // so nothing shown before the creation gets hidden by it.
      const prevMainId = state.mapEditor.selectedBaseMapId;
      const prevImageOn = !state.threedEditor.hideMainBaseMapImageIn3d;
      const prevAnnotationsOn =
        !state.threedEditor.hideMainBaseMapAnnotationsIn3d;
      committing = true;
      try {
        const listing = await resolveListing(state);
        const name = await resolveName(state.projects.selectedProjectId);
        const created = await liveRef.current.createBaseMapFromImage({
          whitePage: {
            width: pose.spec.pixelWidth,
            height: pose.spec.pixelHeight,
          },
          name,
          listing,
          meterByPx: pose.spec.meterByPx,
          orientation: pose.orientation,
          position: pose.position,
          angleDeg: pose.angleDeg,
          printZone: pose.spec.printZone,
          // « Plan de coupe » option: the hook arms the cut with the feature
          ...(liveRef.current.clipping && {
            clipping3d: {
              enabled: true,
              frontM: BLANK_BASE_MAP_CLIPPING_FRONT_M,
              backM: BLANK_BASE_MAP_CLIPPING_BACK_M,
            },
          }),
          selectOnCreate: false,
          initialSaveDelayMs: INITIAL_SAVE_DELAY_MS,
        });
        if (!created?.id) {
          dispatch(setToaster({ message: failedS, severity: "error" }));
          return;
        }
        const isBaseMapsModule =
          store.getState().viewers.selectedViewerKey === "BASE_MAPS";
        // From here on the preview is frozen; the effect cleanup (the
        // placement stops below) hands it over to the real plane.
        handoffBaseMapId = created.id;
        if (snapCircleRef.current) {
          snapCircleRef.current.style.display = "none";
        }
        // One synchronous run of dispatches: React renders them as a single
        // update.
        dispatch(stopBlankBaseMapPlacement());
        dispatch(triggerBaseMapsUpdate());
        dispatch(clearSelection());
        // The new base map becomes the main one...
        dispatch(setSelectedMainBaseMapId(created.id));
        // ...and the previous main keeps what it showed (a non-main base map
        // shows its image / annotations on opt-in only).
        if (prevMainId && prevMainId !== created.id) {
          const threed = store.getState().threedEditor;
          if (
            prevImageOn &&
            !threed.visibleBaseMapIdsIn3d.includes(prevMainId)
          ) {
            dispatch(
              setVisibleBaseMapIdsIn3d([
                ...threed.visibleBaseMapIdsIn3d,
                prevMainId,
              ])
            );
          }
          if (
            prevAnnotationsOn &&
            !threed.annotationsModeByBaseMapIdIn3d?.[prevMainId]
          ) {
            dispatch(
              setBaseMapAnnotationsModeIn3d({
                baseMapId: prevMainId,
                mode: ANNOTATIONS_DISPLAY_MODE.NORMAL,
              })
            );
          }
        }
        if (created.listingId) {
          dispatch(setSelectedBaseMapsListingId(created.listingId));
        }
        if (isBaseMapsModule) {
          dispatch(
            setSelectedItem({
              id: created.id,
              type: "BASE_MAP",
              listingId: created.listingId,
            })
          );
        }
        dispatch(bumpSnapIndexEpoch());
      } catch (error) {
        console.error("[blankBaseMapPlacement] creation failed", error);
        dispatch(setToaster({ message: failedS, severity: "error" }));
      } finally {
        committing = false;
      }
    }

    function onPointerMove(e) {
      if (downPos) {
        const dx = Math.abs(e.clientX - downPos.x);
        const dy = Math.abs(e.clientY - downPos.y);
        if (dx > DRAG_THRESHOLD_PX || dy > DRAG_THRESHOLD_PX) isDragging = true;
      }
      const rect = dom.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      lastRect = rect;
      ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      hasPointer = true;
      lastTarget = computeTarget({ width: rect.width, height: rect.height });
      refresh();
    }

    function onPointerLeave() {
      hasPointer = false;
      lastTarget = null;
      refresh();
    }

    function onPointerDown(e) {
      if (e.button !== 0) return;
      downPos = { x: e.clientX, y: e.clientY };
      isDragging = false;
    }

    function onPointerUp(e) {
      if (e.button !== 0) return;
      const wasDrag = isDragging;
      const hadDown = Boolean(downPos);
      downPos = null;
      isDragging = false;
      if (!hadDown || wasDrag) return;
      commit();
    }

    function onPointerCancel() {
      downPos = null;
      isDragging = false;
    }

    const CYCLE_BY_LETTER = {
      t: cycleBlankBaseMapSize,
      f: cycleBlankBaseMapFormat,
      e: cycleBlankBaseMapScale,
      n: cycleBlankBaseMapNormalAxis,
      c: toggleBlankBaseMapClipping,
    };

    function onKeyDown(e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      // A field / an open menu keeps its keys.
      if (isEditableTarget(e.target)) return;
      const consume = () => {
        e.preventDefault();
        e.stopImmediatePropagation();
      };

      if (e.key === "Escape") {
        consume();
        dispatch(stopBlankBaseMapPlacement());
        return;
      }
      if (e.key === " " || e.key === "Enter") {
        consume();
        // The button just clicked would be activated by the keyup otherwise.
        if (document.activeElement?.tagName === "BUTTON") {
          document.activeElement.blur();
        }
        if (!e.repeat) commit();
        return;
      }
      const cycle =
        e.key.length === 1 ? CYCLE_BY_LETTER[e.key.toLowerCase()] : null;
      if (!cycle) return;
      consume();
      // The preview follows through the parameters effect below.
      if (!e.repeat) dispatch(cycle());
    }

    dom.addEventListener("pointermove", onPointerMove);
    dom.addEventListener("pointerleave", onPointerLeave);
    dom.addEventListener("pointerdown", onPointerDown);
    dom.addEventListener("pointerup", onPointerUp);
    dom.addEventListener("pointercancel", onPointerCancel);
    // Capture phase, like the other 3D tool modes: the keys must reach this
    // mode before the window-scoped shortcuts of the other features.
    window.addEventListener("keydown", onKeyDown, true);
    const previousCursor = dom.style.cursor;
    dom.style.cursor = "crosshair";
    return () => {
      dom.removeEventListener("pointermove", onPointerMove);
      dom.removeEventListener("pointerleave", onPointerLeave);
      dom.removeEventListener("pointerdown", onPointerDown);
      dom.removeEventListener("pointerup", onPointerUp);
      dom.removeEventListener("pointercancel", onPointerCancel);
      window.removeEventListener("keydown", onKeyDown, true);
      dom.style.cursor = previousCursor;
      refreshRef.current = null;
      if (handoffBaseMapId) {
        disposePreviewAfterHandoff(handoffBaseMapId);
      } else {
        preview.dispose();
        editor.renderScene?.();
      }
    };
    // strings are constants; the latest values are read through liveRef
  }, [active, findNearestSnap, dispatch, store]);

  // effects — the preview follows the page parameters and the user frame

  useEffect(() => {
    if (active) refreshRef.current?.();
  }, [active, size, format, scale, normalAxis, yawDeg]);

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
