import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";

import { useDispatch, useSelector } from "react-redux";
import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Vector3,
} from "three";

import {
  setNewAnnotation,
  triggerAnnotationsUpdate,
} from "Features/annotations/annotationsSlice";
import { setToaster } from "Features/layout/layoutSlice";
import {
  setEnabledDrawingMode,
  setMeshBrushStripOrientation,
} from "Features/mapEditor/mapEditorSlice";

import { selectLinkedListingSourceForSelectedScope } from "Features/listings/selectors/listingsSelectors";
import {
  selectIsMeshBrushStripMode,
  selectMeshBrushMinFoldDeg,
  selectMeshBrushPartType,
  selectIsMeshBrushTemplateless,
  selectMeshBrushTemplateId,
} from "Features/meshPaint/utils/meshBrushSelectors";

import { resolveDrawingShape } from "Features/annotations/constants/drawingShapeConfig";
import useAnnotationTemplates from "Features/annotations/hooks/useAnnotationTemplates";
import {
  TEMPLATELESS_LABEL,
  TEMPLATELESS_TEMPLATE_ID,
} from "Features/annotations/utils/templatelessAnnotations";
import useCreateAnnotation from "Features/annotations/hooks/useCreateAnnotation";
import useBaseMaps from "Features/baseMaps/hooks/useBaseMaps";
import useMeshPaints from "Features/meshPaint/hooks/useMeshPaints";
import useReadOnlyScope from "Features/scopes/hooks/useReadOnlyScope";

import { OwnershipError } from "App/db/ownership";
import { getStripDistancePx } from "Features/geometry/utils/getStripePolygons";
import { buildMesh3dEdgeLines } from "Features/annotationMesh3d/services/pickMesh3dEdge";
import {
  BRUSH_DRAG_PX,
  MESH_PAINT_PART_TYPES,
  PAINT_EDGE_RENDER_ORDER,
  PAINT_EDGE_WALK_REMOVE_CASING_WIDTH_PX,
  PAINT_EDGE_WALK_WIDTH_PX,
  PAINT_EDGE_WIDTH_PX,
  PAINT_FACE_LIFT_M,
} from "Features/meshPaint/constants/meshPaintConstants";
import {
  clearMeshBrushOverlay,
  setMeshBrushOverlay,
} from "Features/meshPaint/js/meshBrushOverlayStore";
import { EDGE_SCOPE_MODES } from "Features/meshPaint/constants/edgeScopeModes";
import { FACE_SCOPE_MODES } from "Features/meshPaint/constants/faceScopeModes";
import { subscribeMeshPaintObjects } from "Features/meshPaint/js/meshPaintObjectsStore";
import { setWalkBrushShot } from "Features/meshPaint/js/walkBrushBridge";
import {
  PAINT_WALK_TOOL,
  getShootState,
  subscribeShoot,
} from "Features/threedMesh/services/shootAimStore";
import commitMeshBrushAllPartsService from "Features/meshPaint/services/commitMeshBrushAllPartsService";
import commitMeshBrushTargetService from "Features/meshPaint/services/commitMeshBrushTargetService";
import { isShrinkableAnnotation } from "Features/meshPaint/services/ensureUnshrunkHostObject";
import getMeshBrushAllPartsPlan from "Features/meshPaint/services/getMeshBrushAllPartsPlan";
import { createMeshBrushPicker } from "Features/meshPaint/services/meshBrushPick";
import classifyMeshBrushLocalPart, {
  BRUSH_2D_KIND,
  BRUSH_2D_REASON,
} from "Features/meshPaint/utils/classifyMeshBrushLocalPart";
import clipPaintGeometry from "Features/meshPaint/utils/clipPaintGeometry";
import findMeshPaintMatches from "Features/meshPaint/utils/findMeshPaintMatches";
import getMeshPaintColor from "Features/meshPaint/utils/getMeshPaintColor";
import getMeshPaintMetrics from "Features/meshPaint/utils/getMeshPaintMetrics";
import {
  PAINT_REFUSAL,
  getPaintRefusalLabel,
} from "Features/meshPaint/utils/getPaintHostRefusal";
import { buildBrushStripRails } from "Features/meshPaint/utils/meshBrushStrip";
import { canTemplatePaint } from "Features/meshPaint/utils/meshBrushTools";
import { paintGeometryToLocal } from "Features/meshPaint/utils/meshPaintFrame";
import planPaintToggle from "Features/meshPaint/utils/planPaintToggle";
import triangulatePaintFace from "Features/meshPaint/utils/triangulatePaintFace";
import { buildStippleOverlayFromPositions } from "Features/threedEditor/js/utilsAnnotationsManager/faceHoverHighlight";
import { getActiveThreedEditor } from "Features/threedEditor/services/threedEditorRegistry";
import brushLineHostService from "Features/segmentBrush/services/brushLineHostService";
import createLineSegmentPicker3d from "Features/segmentBrush/services/createLineSegmentPicker3d";
import getSegmentBrushRefusalLabel from "Features/segmentBrush/utils/segmentBrushMessages";

// Preview of the part a click paints: the template colour ("Retirer": grey),
// a stipple for a face (above an existing paint: 2 × its lift), a thick line
// for an edge.
const REMOVE_COLOR = "#9e9e9e";
const FACE_PREVIEW_STYLE = {
  baseAlpha: 0.35,
  dotAlpha: 0.9,
  gridOffsetPx: 0,
  toneMapped: false,
  renderOrder: 998,
};
const PREVIEW_FACE_LIFT_M = 2 * PAINT_FACE_LIFT_M;
const PREVIEW_EDGE_WIDTH_PX = PAINT_EDGE_WIDTH_PX + 2;
// Aim mode (first-person walk): the painted edges are wider, so is the
// preview.
const WALK_PREVIEW_EDGE_WIDTH_PX = PAINT_EDGE_WALK_WIDTH_PX + 2;
// Band mode: light fill of the band a click creates, and its outline.
const STRIP_PREVIEW_OPACITY = 0.35;
const STRIP_PREVIEW_OUTLINE_PX = 2;
// Aim mode (first-person walk): shortest delay between two picks under the
// crosshair while the camera moves.
const AIM_PICK_MS = 60;

const getWalkTool = () => getShootState().tool;

const isLive = (row) => Boolean(row) && !row.deletedAt;

// Same guard as the other 3D tools: never steal keystrokes from a field.
const isEditableTarget = (el) => {
  if (!el) return false;
  const tag = el.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    el.isContentEditable
  );
};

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

// Pointer interactions of the « Pinceau » (MESH_BRUSH) in the 3D editor,
// active while selectMeshBrushPartType (Dessin module in 3D, Surface / Ligne
// template armed with the brush). useTemplateFaceDrawBridge keeps
// drawingMode.active on meanwhile, so MainThreedEditor's selection / lasso
// paths stand aside; its hover raycast bails on the brush too.
//
// - hover (rAF): meshBrushPick target → preview (template colour stipple /
//   line, grey for « Retirer ») + cursor helper (« Peindre », « Retirer »,
//   « Remplacer « X » » or the refusal reason, `not-allowed` cursor);
// - click (pointer up within BRUSH_DRAG_PX of the press, no Ctrl / Cmd): the
//   target is committed (commitMeshBrushTargetService), commits queued in
//   click order; a drag is an orbit and never paints;
// - « Créer une annotation » (mapEditor
//   .meshBrushCreateAnnotation): a bare part (nothing to remove / replace)
//   the plan can hold becomes a 2D annotation of the armed template instead
//   of a paint row — the helper then reads « Annotation 2D » — and a facet
//   the plan cannot hold becomes an annotation mesh (« Annotation mesh
//   3D »); a thick wall facet without a floor polygon at its foot gets a
//   toaster, nothing else, and so does a part whose annotation already
//   exists (same template at the same place: no duplicate, no paint either);
// - band mode (selectIsMeshBrushStripMode: edge brush, « Créer une
//   annotation », type « Bande »): a bare edge becomes a STRIP annotation
//   along it — the helper reads « Bande », the band is previewed (light fill)
//   on the side of mapEditor.meshBrushStripOrientation and S flips that
//   side; a sloped edge is accepted, a vertical one refused (VERTICAL_EDGE:
//   no band, no paint either);
// - host too dense for the part index (an imported heavy model,
//   target.dense): its facets ALWAYS become an annotation, whatever the
//   switch; « Peindre toutes les faces » is refused on it (TOO_DENSE);
// - GLB scene of a scan base map (target.sceneHost, no host annotation):
//   same as a dense host — its facets always become an annotation of the
//   base map, one by one (SCENE_ONE_BY_ONE), no edges (SCENE_FACES_ONLY);
// - edge scope (mapEditor.edgeScopeMode, ToggleEdgeScope — edge mode only):
//   « segment » picks straight edges only (no curve, whatever the
//   « Sélection de face » angle); « continu » paints the whole loop (outer
//   contour or hole) of the flat surface the edge lies on, like « Peindre
//   tout » limited to that loop — on a 3D mesh or an edge off such a loop,
//   the picked curve alone; « annotation » = every edge, see below;
// - face scope (mapEditor.meshBrushFaceScopeMode, ToggleFaceScope — facet
//   mode only): « isolée » grows the facet under the cursor into the smooth
//   surface around it but stops at the edges drawn on its faces (coplanar
//   splits — the facet seams of a curved surface are crossed); « continu »
//   crosses those edges too;
//   « annotation » = every face, see below;
// - face scope « annotation » / edge scope « annotation »
//   (mapEditor.meshBrushFaceScopeMode / .edgeScopeMode): the click
//   paints every bare part of that type of the host at once
//   (getMeshBrushAllPartsPlan: one side per face, parts already painted left
//   alone) — « Peindre tout », the preview covers them all — and a click on
//   a part of the armed template removes all its parts of that type on that
//   host (« Retirer tout »); committed by commitMeshBrushAllPartsService in
//   one undo step;
// - Ligne template on a LINE (edge mode — a flat POLYLINE, a STRIP: target
//   kind "LINE_SEGMENT", Features/segmentBrush): the segment under the
//   cursor — or the whole line, after the edge scope — takes the armed
//   template, the line being cut around it (helper « Changer le gabarit »);
//   with « Créer une annotation », an independent annotation is created on
//   it instead (« Annotation 2D »). A wall (POLYLINE with a height) keeps
//   the edge / facet rules above;
// - the orbit pivot follows the cursor on press (like the selection mode);
// - Escape (outside fields) leaves the brush; S flips the band (band mode);
// - aim mode (first-person walk, threedEditor.walkMode.active): the pointer
//   is locked, so the target is the part under the CROSSHAIR (screen centre),
//   picked again whenever the camera moves (at most every AIM_PICK_MS); the
//   shot is fired by the walk (Space → walkBrushBridge), the helper label is
//   shown by the walk HUD (ShootLanceOverlayThreed reads the overlay store)
//   and the keyboard belongs to the walk controller. Only while the walk
//   tool is the paint one — the brush sleeps under the other walk tools.
export default function useMeshBrushPointerHandlers() {
  const dispatch = useDispatch();

  // data

  const partType = useSelector(selectMeshBrushPartType);
  // Brush without template (« 1ère personne » only): every shot creates an
  // annotation « sans gabarit », never a paint. The sentinel id stands for
  // the template wherever one is compared (no paint row carries it).
  const isTemplateless = useSelector(selectIsMeshBrushTemplateless);
  const armedTemplateId = useSelector(selectMeshBrushTemplateId);
  const templateId =
    armedTemplateId ?? (isTemplateless ? TEMPLATELESS_TEMPLATE_ID : null);
  const projectId = useSelector((s) => s.projects.selectedProjectId);
  const scopeId = useSelector((s) => s.scopes.selectedScopeId);
  // « Sélection de face »: below this fold, neighboring facets are one
  // (curved) surface and neighboring edges one curve.
  const faceSelectionAngleDeg = useSelector(
    (s) => s.threedEditor.faceSelectionAngleDeg
  );
  // Edge scope « segment »: straight edges only.
  const isSegmentScope = useSelector(
    (s) =>
      selectMeshBrushPartType(s) === MESH_PAINT_PART_TYPES.EDGE &&
      s.mapEditor.edgeScopeMode === EDGE_SCOPE_MODES.SEGMENT
  );
  const smoothAngleDeg = isSegmentScope ? 0 : faceSelectionAngleDeg;
  // Face scope « isolated »: the surface stops at the edges drawn on its
  // faces (coplanar splits), its facet seams are still crossed.
  const stopAtSplits = useSelector(
    (s) =>
      selectMeshBrushPartType(s) === MESH_PAINT_PART_TYPES.FACE &&
      s.mapEditor.meshBrushFaceScopeMode === FACE_SCOPE_MODES.FACET
  );
  // « Ignorer les arêtes de facettes »: edges folding by this angle or less
  // are not paintable (0: every edge).
  const minFoldDeg = useSelector(selectMeshBrushMinFoldDeg);
  const linkedListingSourceByListingId = useSelector(
    selectLinkedListingSourceForSelectedScope
  );
  const { isReadOnly } = useReadOnlyScope();
  const { rows, hostById } = useMeshPaints();
  const annotationTemplates = useAnnotationTemplates();
  // 2D annotation preference (drawing helper switch) + what the 2D commit
  // needs: the armed draft (template style), the resolved base maps (host of
  // the commit) and the regular creation path (rels, auto-number, triggers).
  const createAsAnnotationSwitch = useSelector(
    (s) => s.mapEditor.meshBrushCreateAnnotation
  );
  const createAsAnnotation = createAsAnnotationSwitch || isTemplateless;
  // « Peindre toutes les faces / arêtes de l'annotation » (drawing helper
  // switch of the brush's part type).
  const isEdgeBrush = partType === MESH_PAINT_PART_TYPES.EDGE;
  const edgeScopeMode = useSelector((s) => s.mapEditor.edgeScopeMode);
  const paintAllFaces = useSelector(
    (s) => s.mapEditor.meshBrushFaceScopeMode === FACE_SCOPE_MODES.ANNOTATION
  );
  const paintAllParts = isEdgeBrush
    ? edgeScopeMode !== EDGE_SCOPE_MODES.SEGMENT
    : paintAllFaces;
  // Edges: the whole host, or the loop of the clicked edge (« continu »).
  const allPartsScope =
    isEdgeBrush && edgeScopeMode === EDGE_SCOPE_MODES.CONTINUOUS
      ? "LOOP"
      : "ANNOTATION";
  // Band mode: a bare edge becomes a STRIP on this side (S flips it).
  const stripMode = useSelector(selectIsMeshBrushStripMode);
  const stripOrientation = useSelector(
    (s) => s.mapEditor.meshBrushStripOrientation
  );
  const templateProps = useSelector((s) => s.annotations.newAnnotation);
  const baseMaps = useBaseMaps()?.value;
  const createAnnotation = useCreateAnnotation();
  // First-person walk: aim at the crosshair, asleep under another walk tool.
  const aimMode = useSelector((s) => Boolean(s.threedEditor.walkMode?.active));
  const walkTool = useSyncExternalStore(subscribeShoot, getWalkTool);
  const asleep = aimMode && walkTool !== PAINT_WALK_TOOL;

  const templateById = useMemo(() => {
    const byId = {};
    (annotationTemplates || []).forEach((template) => {
      if (template?.id) byId[template.id] = template;
    });
    return byId;
  }, [annotationTemplates]);

  // Without template: a stand-in carrying the draft's style (preview
  // colour), flagged `isTemplateless` for the commit services.
  const armedTemplate = useMemo(() => {
    if (isTemplateless) {
      return {
        ...templateProps,
        id: TEMPLATELESS_TEMPLATE_ID,
        label: TEMPLATELESS_LABEL,
        listingId: null,
        isTemplateless: true,
      };
    }
    return templateId ? (templateById[templateId] ?? null) : null;
  }, [isTemplateless, templateProps, templateId, templateById]);

  // The paints a click toggles / replaces: paintMeshPartService's matching
  // set (same scope, host and template live, not provisional).
  const matchRows = useMemo(
    () =>
      rows.filter((row) => {
        if (!isLive(row) || row.sync?.provisional) return false;
        if ((row.scopeId ?? null) !== (scopeId ?? null)) return false;
        if (!isLive(hostById[row.hostAnnotationId])) return false;
        const template = templateById[row.annotationTemplateId];
        return isLive(template) && canTemplatePaint(template);
      }),
    [rows, hostById, templateById, scopeId]
  );
  const rowsById = useMemo(
    () => new Map(rows.map((row) => [row.id, row])),
    [rows]
  );

  const armedListingId = armedTemplate?.listingId ?? null;
  const contextRefusal = isReadOnly
    ? PAINT_REFUSAL.READ_ONLY
    : armedListingId &&
        Object.prototype.hasOwnProperty.call(
          linkedListingSourceByListingId || {},
          armedListingId
        )
      ? PAINT_REFUSAL.LINKED_LISTING
      : null;

  // state

  // Values read by the (stable-per-activation) listeners.
  const dataRef = useRef({});
  const refreshRef = useRef(null);

  // effects

  useEffect(() => {
    dataRef.current = {
      projectId,
      scopeId,
      armedTemplate,
      isTemplateless,
      templateById,
      matchRows,
      rowsById,
      contextRefusal,
      smoothAngleDeg,
      stopAtSplits,
      minFoldDeg,
      createAsAnnotation,
      paintAllParts,
      allPartsScope,
      edgeScopeMode,
      stripMode,
      stripOrientation,
      templateProps,
      baseMaps,
      createAnnotation,
    };
  }, [
    projectId,
    scopeId,
    armedTemplate,
    isTemplateless,
    templateById,
    matchRows,
    rowsById,
    contextRefusal,
    smoothAngleDeg,
    stopAtSplits,
    minFoldDeg,
    createAsAnnotation,
    paintAllParts,
    allPartsScope,
    edgeScopeMode,
    stripMode,
    stripOrientation,
    templateProps,
    baseMaps,
    createAnnotation,
  ]);

  // Paints / template / context changed: the helper and the preview follow
  // (a click just painted the part: « Peindre » becomes « Retirer »).
  useEffect(() => {
    refreshRef.current?.();
  }, [
    matchRows,
    contextRefusal,
    armedTemplate,
    smoothAngleDeg,
    stopAtSplits,
    minFoldDeg,
    createAsAnnotation,
    paintAllParts,
    allPartsScope,
    stripMode,
    stripOrientation,
  ]);

  useEffect(() => {
    if (!partType || !templateId || asleep) return;
    const editor = getActiveThreedEditor();
    const sceneManager = editor?.sceneManager;
    const dom = sceneManager?.renderer?.domElement;
    if (!sceneManager?.scene || !dom) return;

    const picker = createMeshBrushPicker(sceneManager);
    // Segments of the lines of the scene (Ligne template, edge mode).
    const linePicker = createLineSegmentPicker3d(sceneManager, {
      onLoaded: () => scheduleHover(),
    });
    let rafId = null;
    let lastEvent = null;
    let downPos = null;
    let dragging = false;
    let disposed = false;
    let queue = Promise.resolve();
    const preview = { object: null, key: null };
    // Last « toutes les faces » plan (one entry: the hovered face), valid
    // for the same target, paints and settings; `generation` keys the
    // preview.
    const allPartsCache = { key: null, rows: null, plan: null, generation: 0 };

    // Aim mode: pick loop state (see aimLoop).
    let aimRafId = null;
    let aimDirty = true;
    let lastAimAt = 0;
    const lastAimMatrix = new Matrix4();

    if (!aimMode) dom.style.cursor = "crosshair";

    const requestRender = () => sceneManager.requestRender?.();

    function scheduleHover() {
      if (disposed) return;
      if (aimMode) {
        aimDirty = true;
        return;
      }
      if (rafId != null || !lastEvent) return;
      rafId = requestAnimationFrame(runHover);
    }
    refreshRef.current = scheduleHover;

    // Aim mode: the crosshair as a pointer event (screen centre).
    function getAimEvent() {
      const rect = dom.getBoundingClientRect();
      return {
        clientX: rect.left + rect.width / 2,
        clientY: rect.top + rect.height / 2,
        button: 0,
        ctrlKey: false,
        metaKey: false,
      };
    }

    // Aim mode: the target under the crosshair follows the camera.
    function aimLoop(now) {
      aimRafId = requestAnimationFrame(aimLoop);
      const camera = sceneManager.camera;
      if (!camera) return;
      camera.updateMatrixWorld();
      if (!aimDirty && camera.matrixWorld.equals(lastAimMatrix)) return;
      if (now - lastAimAt < AIM_PICK_MS) return;
      lastAimMatrix.copy(camera.matrixWorld);
      lastAimAt = now;
      aimDirty = false;
      lastEvent = getAimEvent();
      runHover();
    }

    // Aim mode: the walk's Space paints / removes the part aimed at.
    function shootAim() {
      if (disposed) return;
      const e = getAimEvent();
      let target = null;
      try {
        target = resolveTarget(e);
      } catch (error) {
        console.error("[meshBrush] pick failed", error);
      }
      if (!target || target.kind === "REFUSED") return;
      commit(target);
    }

    function disposePreview() {
      if (preview.object) {
        disposeObject(preview.object);
        preview.object = null;
        requestRender();
      }
      preview.key = null;
    }

    // « Peindre toutes les faces / arêtes de l'annotation »: what a click
    // on this target does on every part of its type of the host (null: the
    // plain click stands).
    function getAllPartsPlan(target) {
      const data = dataRef.current;
      // The loop of the edge scope « continuous » follows the hovered face.
      const n = data.allPartsScope === "LOOP" ? target.hitNormal : null;
      const faceKey = n
        ? [n.x, n.y, n.z].map((value) => value.toFixed(2)).join(",")
        : "";
      const key = `${target.previewKey}|${data.smoothAngleDeg}|${data.minFoldDeg}|${data.allPartsScope}|${faceKey}`;
      const rows = data.matchRows ?? [];
      if (allPartsCache.key !== key || allPartsCache.rows !== rows) {
        allPartsCache.key = key;
        allPartsCache.rows = rows;
        allPartsCache.generation += 1;
        allPartsCache.plan = getMeshBrushAllPartsPlan({
          sceneManager,
          partType: target.partType,
          hostId: target.row?.hostAnnotationId ?? target.hostId,
          baseMapId: target.baseMapId,
          clickedPart: target.localGeometry,
          viewDir: target.viewDir ?? null,
          rows,
          templateId,
          smoothAngleDeg: data.smoothAngleDeg,
          minFoldDeg: data.minFoldDeg,
          edgeScope: data.allPartsScope,
          hitNormal: target.hitNormal ?? null,
        });
      }
      const plan = allPartsCache.plan;
      return plan ? { ...plan, generation: allPartsCache.generation } : null;
    }

    // Picked target + what a click does on it (action of the toggle).
    function resolveTarget(e) {
      // Ligne template over a line (flat polyline, band): its segment.
      if (
        !dataRef.current.isTemplateless &&
        partType === MESH_PAINT_PART_TYPES.EDGE &&
        resolveDrawingShape(dataRef.current.armedTemplate) === "POLYLINE"
      ) {
        const line = linePicker.pick(e, {
          armedTemplateId: templateId,
          edgeScopeMode: dataRef.current.edgeScopeMode,
        });
        if (line) {
          const reason = dataRef.current.contextRefusal;
          if (reason)
            return { kind: "REFUSED", reason, previewKey: `R:${reason}` };
          return {
            ...line,
            action: "ADDED",
            creates: dataRef.current.createAsAnnotation
              ? "LINE_COPY"
              : "LINE_CONVERT",
          };
        }
      }
      const picked = picker.pick(e, {
        partType,
        armedTemplateId: templateId,
        smoothAngleDeg: dataRef.current.smoothAngleDeg,
        stopAtSplits: dataRef.current.stopAtSplits,
        minFoldDeg: dataRef.current.minFoldDeg,
      });
      if (!picked || picked.kind === "REFUSED") return picked;
      const data = dataRef.current;
      if (data.contextRefusal) {
        return {
          kind: "REFUSED",
          reason: data.contextRefusal,
          previewKey: `R:${data.contextRefusal}`,
        };
      }

      let target = picked;
      let candidate = picked.candidate;
      let metrics = picked.metrics;
      if (picked.kind === "PAINT") {
        const row = data.rowsById?.get(picked.paintId);
        if (!row) return null;
        metrics = getMeshPaintMetrics(
          sceneManager.imagesManager?.baseMapsMap?.[row.baseMapId]
        );
        if (!metrics) {
          return {
            kind: "REFUSED",
            reason: PAINT_REFUSAL.NO_SCALE,
            previewKey: `R:${PAINT_REFUSAL.NO_SCALE}`,
          };
        }
        candidate = {
          partType: row.partType,
          hostAnnotationId: row.hostAnnotationId,
          baseMapId: row.baseMapId,
          geometry: row.geometry,
        };
        target = { ...picked, row };
      }

      const matches = findMeshPaintMatches({
        candidate,
        rows: data.matchRows ?? [],
        metrics,
      });
      // A GLB scene facet has no paint to toggle: always a new annotation.
      const { action } = target.sceneHost
        ? { action: "ADDED" }
        : planPaintToggle({ matches, templateId });
      // Without template nothing is painted: a part already painted keeps
      // its paint.
      if (
        data.isTemplateless &&
        (target.kind === "PAINT" || action !== "ADDED")
      ) {
        return {
          kind: "REFUSED",
          reason: PAINT_REFUSAL.ALREADY_PAINTED,
          previewKey: `R:${PAINT_REFUSAL.ALREADY_PAINTED}`,
        };
      }
      const replacedTemplateId = matches.find(
        (match) => match.annotationTemplateId !== templateId
      )?.annotationTemplateId;
      const replacedLabel = replacedTemplateId
        ? (data.templateById?.[replacedTemplateId]?.label ?? null)
        : null;

      // A dense host has no part index: nothing lists all its parts.
      if (target.dense && data.paintAllParts && data.allPartsScope !== "LOOP") {
        const reason = target.sceneHost
          ? PAINT_REFUSAL.SCENE_ONE_BY_ONE
          : PAINT_REFUSAL.TOO_DENSE;
        return { kind: "REFUSED", reason, previewKey: `R:${reason}` };
      }

      // Every face / edge of the host at once.
      const allParts = data.paintAllParts ? getAllPartsPlan(target) : null;
      if (allParts?.tooMany) {
        return {
          kind: "REFUSED",
          reason: PAINT_REFUSAL.TOO_MANY_PARTS,
          previewKey: `R:${PAINT_REFUSAL.TOO_MANY_PARTS}`,
        };
      }
      if (allParts?.action) {
        return {
          ...target,
          action: allParts.action,
          allParts,
          creates: null,
          // Band mode: the bare edges become bands (previewed).
          strip: Boolean(data.stripMode) && target.kind === "HOST",
          replacedLabel,
        };
      }

      // A bare host part becomes an annotation (always on a dense host):
      // "2D" when the plan can hold it (optimistic — a thick wall facet looks
      // for its floor at the click, a face may still have no plan encoding),
      // else "MESH" for a facet; an edge without plan encoding is painted.
      let creates = null;
      if (
        (Boolean(data.createAsAnnotation) || Boolean(target.dense)) &&
        target.kind === "HOST" &&
        action === "ADDED"
      ) {
        const plan = classifyMeshBrushLocalPart(
          target.partType,
          target.localGeometry,
          {
            isThickWallHost: isShrinkableAnnotation(
              sceneManager.annotationsManager?.getAnnotationSource?.(
                target.hostId
              )
            ),
            asStrip: Boolean(data.stripMode),
          }
        );
        // Band mode: a vertical edge has no band, and is not painted as a
        // line instead.
        if (plan.reason === BRUSH_2D_REASON.VERTICAL_EDGE) {
          return {
            kind: "REFUSED",
            reason: PAINT_REFUSAL.VERTICAL_EDGE,
            previewKey: `R:${PAINT_REFUSAL.VERTICAL_EDGE}`,
          };
        }
        if (plan.kind === BRUSH_2D_KIND.STRIP_2D) creates = "STRIP";
        else if (plan.kind !== BRUSH_2D_KIND.PAINT) creates = "2D";
        else if (target.partType === MESH_PAINT_PART_TYPES.FACE)
          creates = "MESH";
      }
      return {
        ...target,
        action,
        creates,
        replacedLabel,
      };
    }

    // Local parts the preview shows: the picked part, or — « toutes les
    // faces / arêtes » — every part a click paints / every paint it removes.
    function getPreviewParts(target) {
      const allParts = target.allParts;
      if (!allParts) return [target.localGeometry];
      if (allParts.action !== "REMOVED") {
        return allParts.add.map((item) => item.localGeometry);
      }
      return allParts.removeRows
        .map((row) =>
          paintGeometryToLocal(row.partType, row.geometry, allParts.metrics)
        )
        .filter(Boolean);
    }

    function buildPreview(target, color) {
      const group = sceneManager.imagesManager?.getGroup?.(target.baseMapId);
      if (!group) return null;
      group.updateWorldMatrix(true, false);
      const matrix = group.matrixWorld;

      if (target.partType === MESH_PAINT_PART_TYPES.FACE) {
        // One stipple over every previewed face.
        const world = [];
        const v = new Vector3();
        for (const face of getPreviewParts(target)) {
          // Only the displayed side of a part of a half-view revolution.
          const shown = clipPaintGeometry(
            MESH_PAINT_PART_TYPES.FACE,
            face,
            target.clip
          );
          const positions = shown
            ? triangulatePaintFace(shown, { lift: PREVIEW_FACE_LIFT_M })
                .positions
            : null;
          if (!(positions?.length >= 9)) continue;
          for (let i = 0; i < positions.length; i += 3) {
            v.set(
              positions[i],
              positions[i + 1],
              positions[i + 2]
            ).applyMatrix4(matrix);
            world.push(v.x, v.y, v.z);
          }
        }
        if (world.length < 9) return null;
        return buildStippleOverlayFromPositions(Float32Array.from(world), {
          ...FACE_PREVIEW_STYLE,
          color,
        });
      }

      // One line segment per segment of every previewed edge (a curve has
      // several).
      const positions = [];
      const v = new Vector3();
      for (const edge of getPreviewParts(target)) {
        // Only the displayed side of a part of a half-view revolution.
        const displayed = clipPaintGeometry(
          MESH_PAINT_PART_TYPES.EDGE,
          edge,
          target.clip
        );
        for (const segment of displayed?.segments ?? []) {
          for (const p of segment) {
            v.set(p.x, p.y, p.z).applyMatrix4(matrix);
            positions.push(v.x, v.y, v.z);
          }
        }
      }
      if (positions.length < 6) return null;
      // Aim mode, « Retirer »: a grey casing UNDER the painted edge (drawn
      // before it, no depth write) — the edge keeps its colour while aimed.
      const asCasing = aimMode && target.action === "REMOVED";
      const line = buildMesh3dEdgeLines(positions, {
        color,
        linewidth: asCasing
          ? PAINT_EDGE_WALK_REMOVE_CASING_WIDTH_PX
          : aimMode
            ? WALK_PREVIEW_EDGE_WIDTH_PX
            : PREVIEW_EDGE_WIDTH_PX,
        domElement: dom,
      });
      if (asCasing) {
        line.renderOrder = PAINT_EDGE_RENDER_ORDER - 1;
        line.material.depthWrite = false;
      }
      const clippingManager = sceneManager.clippingManager;
      // cut like the annotations (global plane + base map slabs)
      const clippingPlanes =
        clippingManager?.getAnnotationClipPlanes?.() ?? null;
      line.material.clippingPlanes = clippingPlanes;

      const band = buildStripBands(target, color, matrix, clippingPlanes);
      if (!band) return line;
      const object = new Group();
      object.add(band, line);
      return object;
    }

    // Band mode: the bands a click creates along the previewed bare edges —
    // light fill + outline of the far edge and of both ends (the edge itself
    // is the preview line), on the side of the current strip orientation.
    // Null when the click creates no band.
    function buildStripBands(target, color, matrix, clippingPlanes) {
      const data = dataRef.current;
      let edges = null;
      if (target.allParts) {
        if (target.strip && target.allParts.action !== "REMOVED") {
          // The clicked edge keeps the paint semantics when it replaces one.
          edges = target.allParts.add
            .filter((_, i) => i > 0 || target.allParts.action === "ADDED")
            .map((item) => item.localGeometry);
        }
      } else if (target.creates === "STRIP") {
        edges = [target.localGeometry];
      }
      if (!edges?.length) return null;
      const meterByPx = getMeshPaintMetrics(
        sceneManager.imagesManager?.baseMapsMap?.[target.baseMapId]
      )?.meterByPx;
      if (!meterByPx) return null;
      const distancePx = getStripDistancePx(
        { ...data.templateProps, stripOrientation: data.stripOrientation },
        meterByPx
      );

      const positions = [];
      const indices = [];
      const outline = [];
      const v = new Vector3();
      const toWorld = (p) => {
        v.set(p.x, p.y, p.z).applyMatrix4(matrix);
        return [v.x, v.y, v.z];
      };
      for (const edge of edges) {
        const rails = buildBrushStripRails({
          points: edge?.points,
          meterByPx,
          distancePx,
        });
        if (!rails) continue;
        const a = rails.railA.map(toWorld);
        const b = rails.railB.map(toWorld);
        const base = positions.length / 3;
        for (let i = 0; i < a.length; i++) {
          positions.push(...a[i], ...b[i]);
          if (i === a.length - 1) break;
          const k = base + 2 * i;
          indices.push(k, k + 1, k + 3, k, k + 3, k + 2);
          outline.push(...b[i], ...b[i + 1]);
        }
        outline.push(...a[0], ...b[0], ...a[a.length - 1], ...b[b.length - 1]);
      }
      if (!indices.length) return null;

      const geometry = new BufferGeometry();
      geometry.setAttribute(
        "position",
        new Float32BufferAttribute(positions, 3)
      );
      geometry.setIndex(indices);
      // Seen through the host: the band may run inside it.
      const fill = new Mesh(
        geometry,
        new MeshBasicMaterial({
          color,
          transparent: true,
          opacity: STRIP_PREVIEW_OPACITY,
          side: DoubleSide,
          depthTest: false,
          depthWrite: false,
          toneMapped: false,
          clippingPlanes,
        })
      );
      fill.renderOrder = 997;
      fill.raycast = () => {};
      const outlineLine = buildMesh3dEdgeLines(outline, {
        color,
        linewidth: STRIP_PREVIEW_OUTLINE_PX,
        domElement: dom,
      });
      outlineLine.material.clippingPlanes = clippingPlanes;
      const group = new Group();
      group.add(fill, outlineLine);
      return group;
    }

    function applyPreview(target) {
      const actionable = target && target.kind !== "REFUSED";
      const color = actionable
        ? target.action === "REMOVED"
          ? REMOVE_COLOR
          : getMeshPaintColor(dataRef.current.armedTemplate, partType)
        : null;
      const key = actionable
        ? `${target.previewKey}|${target.action}|${target.creates ?? ""}|${
            target.allParts ? `ALL${target.allParts.generation}` : ""
          }|${color}|${
            target.strip || target.creates === "STRIP"
              ? `S${dataRef.current.stripOrientation}`
              : ""
          }`
        : null;
      if (key === preview.key) return;
      disposePreview();
      preview.key = key;
      if (!key) return;
      const object = buildPreview(target, color);
      if (object) {
        sceneManager.scene.add(object);
        preview.object = object;
      }
      requestRender();
    }

    function applyCursor(e, target) {
      if (!target) {
        clearMeshBrushOverlay();
        dom.style.cursor = "crosshair";
        return;
      }
      let label;
      let tone;
      if (target.kind === "REFUSED") {
        label = getPaintRefusalLabel(target.reason);
        tone = "REFUSED";
      } else if (target.action === "REMOVED") {
        label = target.allParts ? "Retirer tout" : "Retirer";
        tone = "REMOVE";
      } else if (target.action === "REPLACED") {
        label = `Remplacer « ${target.replacedLabel || "autre gabarit"} »${
          target.allParts ? " et peindre tout" : ""
        }`;
        tone = "REPLACE";
      } else if (target.kind === "LINE_SEGMENT") {
        const copy = target.creates === "LINE_COPY";
        label = copy ? "Annotation 2D" : "Changer le gabarit";
        tone = copy ? "CREATE_2D" : "REPLACE";
      } else if (target.creates) {
        label =
          target.creates === "MESH"
            ? "Annotation mesh 3D"
            : target.creates === "STRIP"
              ? "Bande"
              : "Annotation 2D";
        tone = "CREATE_2D";
      } else {
        label = target.allParts ? "Peindre tout" : "Peindre";
        tone = "PAINT";
      }
      const rect = dom.getBoundingClientRect();
      setMeshBrushOverlay({
        cursor: {
          x: e.clientX - rect.left,
          y: e.clientY - rect.top,
          label,
          tone,
        },
      });
      dom.style.cursor = tone === "REFUSED" ? "not-allowed" : "crosshair";
    }

    function runHover() {
      rafId = null;
      const e = lastEvent;
      if (!e || disposed) return;
      // Orbit in progress: the camera moves, the helper would lie.
      if (dragging) {
        clearMeshBrushOverlay();
        return;
      }
      let target = null;
      try {
        target = resolveTarget(e);
      } catch (error) {
        console.error("[meshBrush] pick failed", error);
      }
      applyPreview(target);
      applyCursor(e, target);
    }

    function commit(target) {
      const data = dataRef.current;
      const template = data.armedTemplate;
      if (!template) return;
      queue = queue.then(async () => {
        try {
          if (target.kind === "LINE_SEGMENT") {
            const result = await brushLineHostService({
              hostId: target.hostId,
              pointIdA: target.pointIdA,
              pointIdB: target.pointIdB,
              edgeScopeMode: data.edgeScopeMode,
              template,
              createAnnotation: target.creates === "LINE_COPY",
              lineType: data.stripMode ? "STRIP" : "POLYLINE",
              stripOrientation: data.stripOrientation,
              metrics: getMeshPaintMetrics(
                sceneManager.imagesManager?.baseMapsMap?.[target.baseMapId]
              ),
            });
            if (result.status !== "done") {
              dispatch(
                setToaster({
                  message: getSegmentBrushRefusalLabel(result.reason),
                  severity: "warning",
                })
              );
            } else {
              linePicker.invalidate();
              dispatch(triggerAnnotationsUpdate());
            }
            scheduleHover();
            return;
          }
          if (target.allParts) {
            const noun =
              target.partType === MESH_PAINT_PART_TYPES.EDGE ? "arête" : "face";
            const result = await commitMeshBrushAllPartsService({
              editor,
              target,
              template,
              projectId: data.projectId,
              scopeId: data.scopeId,
              smoothAngleDeg: data.smoothAngleDeg,
              minFoldDeg: data.minFoldDeg,
              edgeScope: data.allPartsScope,
              createAsAnnotation: Boolean(data.createAsAnnotation),
              templateProps: data.templateProps,
              baseMaps: data.baseMaps || [],
              createAnnotationFn: data.createAnnotation,
              asStrip: Boolean(data.stripMode),
              stripOrientation: data.stripOrientation,
            });
            if (!result?.action && result?.reason === "TOO_MANY_PARTS") {
              dispatch(
                setToaster({
                  message: `Trop de ${noun}s à peindre d'un coup : augmentez l'angle « Sélection de face » ou peignez ${noun} par ${noun}`,
                  severity: "warning",
                })
              );
            } else if (!result?.action && result?.reason) {
              console.warn("[meshBrush] paint all refused", result.reason);
            } else if (result?.skippedCount > 0) {
              const n = result.skippedCount;
              dispatch(
                setToaster({
                  message: `${n} ${noun}${n > 1 ? "s" : ""} non peinte${
                    n > 1 ? "s" : ""
                  } : ${
                    data.stripMode
                      ? "arête verticale (pas de bande)"
                      : "pas de sol au pied"
                  }, ou annotation de ce gabarit déjà en place`,
                  severity: "warning",
                })
              );
            }
            scheduleHover();
            return;
          }
          const result = await commitMeshBrushTargetService({
            editor,
            target,
            template,
            projectId: data.projectId,
            scopeId: data.scopeId,
            // Only a bare part becomes an annotation: a click that removes
            // or replaces a paint keeps the paint semantics.
            createAsAnnotation:
              Boolean(data.createAsAnnotation) && target.action === "ADDED",
            templateProps: data.templateProps,
            baseMaps: data.baseMaps || [],
            createAnnotationFn: data.createAnnotation,
            asStrip: Boolean(data.stripMode),
            stripOrientation: data.stripOrientation,
          });
          if (!result?.action && result?.reason === "NO_GROUND") {
            dispatch(
              setToaster({
                message:
                  "L'annotation doit être posée sur un sol pour être peinte",
                severity: "warning",
              })
            );
          } else if (!result?.action && result?.reason === "DUPLICATE") {
            dispatch(
              setToaster({
                message:
                  "Annotation non créée pour éviter un doublon : une annotation de ce gabarit existe déjà à cet endroit",
                isError: true,
              })
            );
          } else if (!result?.action && result?.reason) {
            console.warn("[meshBrush] paint refused", result.reason);
          }
        } catch (error) {
          console.error("[meshBrush] paint failed", error);
          dispatch(
            setToaster({
              message:
                error instanceof OwnershipError
                  ? error.message
                  : "Échec de la peinture",
              isError: true,
            })
          );
        }
        scheduleHover();
      });
    }

    function onPointerDown(e) {
      // Orbit around the point under the cursor (the selection mode's
      // handlePointerDown, which stands aside while drawing).
      const controlsManager = sceneManager.controlsManager;
      if (controlsManager?.isPivotGesture?.(e)) {
        controlsManager.updateRotationPivotFromEvent?.(e);
      }
      if (e.button !== 0) return;
      downPos = { x: e.clientX, y: e.clientY };
      dragging = false;
    }

    function onPointerMove(e) {
      lastEvent = e;
      if (downPos && !dragging) {
        const dx = Math.abs(e.clientX - downPos.x);
        const dy = Math.abs(e.clientY - downPos.y);
        if (dx > BRUSH_DRAG_PX || dy > BRUSH_DRAG_PX) dragging = true;
      }
      scheduleHover();
    }

    function onPointerUp(e) {
      if (e.button !== 0) return;
      const wasPressed = Boolean(downPos);
      const wasDrag = dragging;
      downPos = null;
      dragging = false;
      lastEvent = e;
      if (!wasPressed || wasDrag || e.ctrlKey || e.metaKey) {
        scheduleHover();
        return;
      }
      let target = null;
      try {
        target = resolveTarget(e);
      } catch (error) {
        console.error("[meshBrush] pick failed", error);
      }
      if (!target || target.kind === "REFUSED") return;
      commit(target);
    }

    function onPointerCancel() {
      downPos = null;
      dragging = false;
    }

    function onPointerLeave() {
      lastEvent = null;
      if (rafId != null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      disposePreview();
      clearMeshBrushOverlay();
    }

    function onKeyDown(e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (isEditableTarget(e.target)) return;
      // S (band mode): flips the side of the band — the preview follows.
      if ((e.key === "s" || e.key === "S") && dataRef.current.stripMode) {
        e.preventDefault();
        e.stopPropagation();
        if (e.repeat) return;
        const next = (dataRef.current.stripOrientation ?? 1) < 0 ? 1 : -1;
        // The ref only syncs one render later.
        dataRef.current.stripOrientation = next;
        dispatch(setMeshBrushStripOrientation(next));
        return;
      }
      if (e.key !== "Escape") return;
      dispatch(setEnabledDrawingMode(null));
      dispatch(setNewAnnotation({}));
    }

    // Paints rebuilt (a commit landed) or a host rebuilt (un-shrunk, carved):
    // refresh the target under the still cursor.
    const unsubscribePaints = subscribeMeshPaintObjects(() => scheduleHover());
    const unsubscribeReady =
      sceneManager.annotationsManager?.subscribeAnnotationReady?.(() => {
        // The faces of the rebuilt host are read again.
        allPartsCache.key = null;
        linePicker.invalidate();
        scheduleHover();
      }) ?? null;

    if (aimMode) {
      // Pointer locked: no pointer / key listener of our own.
      setWalkBrushShot(shootAim);
      aimRafId = requestAnimationFrame(aimLoop);
    } else {
      dom.addEventListener("pointerdown", onPointerDown);
      dom.addEventListener("pointermove", onPointerMove);
      dom.addEventListener("pointerup", onPointerUp);
      dom.addEventListener("pointercancel", onPointerCancel);
      dom.addEventListener("pointerleave", onPointerLeave);
      window.addEventListener("keydown", onKeyDown, true);
    }

    return () => {
      disposed = true;
      refreshRef.current = null;
      if (aimMode) {
        setWalkBrushShot(null);
        if (aimRafId != null) cancelAnimationFrame(aimRafId);
      } else {
        dom.removeEventListener("pointerdown", onPointerDown);
        dom.removeEventListener("pointermove", onPointerMove);
        dom.removeEventListener("pointerup", onPointerUp);
        dom.removeEventListener("pointercancel", onPointerCancel);
        dom.removeEventListener("pointerleave", onPointerLeave);
        window.removeEventListener("keydown", onKeyDown, true);
      }
      unsubscribePaints?.();
      unsubscribeReady?.();
      linePicker.dispose();
      if (rafId != null) cancelAnimationFrame(rafId);
      disposePreview();
      clearMeshBrushOverlay();
      dom.style.cursor = "";
    };
  }, [partType, templateId, dispatch, aimMode, asleep]);
}
