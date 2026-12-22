import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { useDispatch, useSelector, useStore } from "react-redux";
import {
  BufferAttribute,
  BufferGeometry,
  FrontSide,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
} from "three";

import { setHighlightedMeshPaintId } from "Features/meshPaint/meshPaintSlice";
import { setSubSelection } from "Features/selection/selectionSlice";

import { selectHiddenAnnotationTemplateIdSet } from "Features/scopeVisibility/selectors/scopeVisibilitySelectors";
import { selectUserHiddenAnnotationIdSet } from "Features/hiddenAnnotations/hiddenAnnotationsSlice";
import { selectLinkedListingSourceForSelectedScope } from "Features/listings/selectors/listingsSelectors";
import { selectPovFreezeCreatedBefore } from "Features/viewers/utils/effectiveViewerKey";
import selectSoloWorkPackageId from "Features/businessObjects/utils/selectSoloWorkPackageId";

import useAnnotationTemplates from "Features/annotations/hooks/useAnnotationTemplates";
import useMeshCellRelations from "Features/annotations/hooks/useMeshCellRelations";
import { useBusinessObjectSoloAnnotations } from "Features/businessObjects/hooks/useBusinessObjectSoloAnnotationIdSet";
import { useWorkPackageSoloAnnotations } from "Features/businessObjects/hooks/useWorkPackageSoloAnnotationIdSet";
import useZoneSoloAnnotationIdSet from "Features/zonings/hooks/useZoneSoloAnnotationIdSet";
import useMeshPaints from "Features/meshPaint/hooks/useMeshPaints";

import {
  MESH3D_EDGE_SELECTED_WIDTH_PX,
  MESH3D_FACE_SELECTED_STIPPLE,
  MESH3D_PART_SELECTED_COLOR,
} from "Features/annotationMesh3d/constants/mesh3dPartColors";
import { buildMesh3dEdgeLines } from "Features/annotationMesh3d/services/pickMesh3dEdge";
import applyWorldBoxUVs from "Features/photorealRender/utils/applyWorldBoxUVs";
import ensureMaterial3dMaps from "Features/photorealRender/utils/ensureMaterial3dMaps";
import { makeMaterial } from "Features/threedEditor/js/utilsAnnotationsManager/createAnnotationObject3D";
import { buildStippleOverlayFromPositions } from "Features/threedEditor/js/utilsAnnotationsManager/faceHoverHighlight";
import getBaseMapForRender from "Features/threedEditor/js/utilsAnnotationsManager/getBaseMapForRender";
import { getActiveThreedEditor } from "Features/threedEditor/services/threedEditorRegistry";
import getGridEdgeThresholdDeg, {
  TESSELLATION_THRESHOLD_DEG,
} from "Features/threedEditor/utils/getGridEdgeThresholdDeg";
import {
  MESH_PAINT_PART_TYPES,
  MESH_PAINT_STATUS,
  PAINT_EDGE_RENDER_ORDER,
  PAINT_EDGE_WALK_WIDTH_PX,
  PAINT_EDGE_WIDTH_PX,
  PAINT_FACE_LIFT_M,
  PAINT_FACE_RENDER_ORDER,
  PAINT_GRID_LIFT_FACTOR,
} from "Features/meshPaint/constants/meshPaintConstants";
import { getHostHalfView } from "Features/meshPaint/js/buildHostPartIndexFromObject";
import { setMeshPaintObjects } from "Features/meshPaint/js/meshPaintObjectsStore";
import focusMeshPaintInThreed from "Features/meshPaint/services/focusMeshPaintInThreed";
import clipPaintGeometry, {
  getClipKey,
} from "Features/meshPaint/utils/clipPaintGeometry";
import getMeshPaintMetrics from "Features/meshPaint/utils/getMeshPaintMetrics";
import { getSelectedMeshPaintId } from "Features/meshPaint/utils/meshPaintPartId";
import getMeshPaintPartQties from "Features/meshPaint/utils/getMeshPaintPartQties";
import getMeshPaintVisibility, {
  MESH_PAINT_VISIBILITY,
} from "Features/meshPaint/utils/getMeshPaintVisibility";
import buildPaintFacetEdges from "Features/meshPaint/utils/buildPaintFacetEdges";
import { paintGeometryToLocal } from "Features/meshPaint/utils/meshPaintFrame";
import { isCurvedFace } from "Features/meshPaint/utils/meshPaintGeometry";
import resolveMeshPaints from "Features/meshPaint/utils/resolveMeshPaints";
import triangulatePaintFace from "Features/meshPaint/utils/triangulatePaintFace";
import {
  PAINT_WALK_TOOL,
  getShootState,
  subscribeShoot,
} from "Features/threedMesh/services/shootAimStore";

// Look of a DIMMED paint (dimmed base map, solo elsewhere, orphan): the grey
// translucent override of the dimmed annotations (applyAnnotationMaterialState).
const DIM_COLOR = 0x888888;
const DIM_OPACITY = 0.3;

// A focus request whose paint is not displayed yet (rows / base map still
// loading) is honored when its object appears, within this delay — never
// minutes later out of the blue.
const FOCUS_REQUEST_TTL_MS = 5000;

const EMPTY_SET = new Set();

const getWalkTool = () => getShootState().tool;

// Stored geometry → string, cached per geometry object (rows of one
// liveQuery emission are new objects, but unchanged ones keep a cheap key).
const geometryKeyCache = new WeakMap();
function getGeometryKey(geometry) {
  if (!geometry || typeof geometry !== "object") return "";
  let key = geometryKeyCache.get(geometry);
  if (key === undefined) {
    key = JSON.stringify(geometry);
    geometryKeyCache.set(geometry, key);
  }
  return key;
}

// Strip the alpha of #RRGGBBAA / #RGBA (THREE.Color takes #RRGGBB) — same
// rule as createAnnotationObject3D's normalizeHex.
function normalizeHex(hex) {
  if (typeof hex !== "string") return hex;
  if (hex.length === 9 && hex.startsWith("#")) return hex.slice(0, 7);
  if (hex.length === 5 && hex.startsWith("#")) return hex.slice(0, 4);
  return hex;
}

// Colour + opacity of a painted EDGE: the stroke-driven branch of
// makeMaterial (color3D first), opacity3D ?? 1 (a finish covers its host).
function getEdgeStyle(template, disableOpacity) {
  const color = normalizeHex(
    template?.color3D ||
      template?.strokeColor ||
      template?.fillColor ||
      "#cccccc"
  );
  const opacity = disableOpacity ? 1 : (template?.opacity3D ?? 1);
  return { color, opacity };
}

// The template fields makeMaterial reads for a painted FACE (fill-driven).
// opacity3D ?? 1: a coating covers its host (never the 2D fill opacity).
function getFaceMaterialSource(template) {
  return {
    type: "POLYGON",
    color3D: template?.color3D ?? null,
    fillColor: template?.fillColor ?? null,
    strokeColor: template?.strokeColor ?? null,
    opacity3D: template?.opacity3D ?? 1,
    material3d: template?.material3d ?? null,
  };
}

function concatFloat32(a, b) {
  const out = new Float32Array(a.length + b.length);
  out.set(a, 0);
  out.set(b, a.length);
  return out;
}

// Renders the painted parts (« Pinceau », db.meshPaints) in the 3D viewer:
// one object per displayed paint, in a `userData.isPaintLayer` Group per base
// map attached under imagesManager.getGroup(baseMapId) — the base map pose,
// eye and moves apply for free, the export / the scene box cover it as base
// map content. ClippingManager cuts it like its host annotation (global
// plane, base map slabs, and the host's own planes — the paints of such a
// host get materials of their own, `userData.ownClipHostId`).
// NEVER a child of the host's object: a paint
// stays visible when its host's template or listing is hidden, and the host's
// hover / dim must not tint it.
//
// - FACE: two FrontSide skins triangulated in its plane, material of the
//   painting template (makeMaterial, current render mode) + polygon offset:
//   the front skin (painted side) lifted PAINT_FACE_LIFT_M along the normal,
//   and a back skin wound toward the other side, lifted half as much the
//   other way. A paint thus shows from both sides of a thin host (open mesh,
//   thin wall) instead of vanishing when the camera turns; on a thick host
//   the back skin sits inside the volume, hidden by the depth test. When both
//   sides of a thin host are painted, each side's own front skin is nearer
//   than the other paint's back skin, so each side keeps its own colour.
// - EDGE: thick screen-space line (buildMesh3dEdgeLines) in the template's
//   colour, exported as a polyline (userData.exportLine).
// - Visibility: getMeshPaintVisibility (own template / listing, host layer,
//   base map, POV, solos); ORPHAN and solo-excluded paints are dimmed,
//   CONFLICT losers are not drawn.
// - Highlight (meshPaint.highlightedPaintId): selected-part stipple / line,
//   shown even when the paint is otherwise HIDDEN; framed once per
//   meshPaint.focusNonce (focusMeshPaintInThreed).
// - Picking: the objects disable their own raycast (the generic scene
//   pickers never see a paint); pickDisplayedMeshPaint finds them for the
//   « Pinceau » and for the plain hover / click of the editor, through the
//   userData below (part, host, template, qties, hoverPositions).
//
// Displayed objects are published to meshPaintObjectsStore (brush picking,
// framing). Every GPU resource created here is disposed on rebuild / unmount.
export default function ThreedMeshPaints() {
  const dispatch = useDispatch();

  // data

  const { rows, hostById, listingById, loaded } = useMeshPaints();
  const annotationTemplates = useAnnotationTemplates();
  const { parentIdSet: meshCellParentIds } = useMeshCellRelations();

  const highlightedPaintId = useSelector((s) => s.meshPaint.highlightedPaintId);
  // Paint selected on its own (sub-selection of its host, meshPaintPartId).
  const selectedPaintId = useSelector((s) =>
    getSelectedMeshPaintId(s.selection.selectedItems[0])
  );
  const lastSelectedPaintIdRef = useRef(null);
  const store = useStore();
  const focusNonce = useSelector((s) => s.meshPaint.focusNonce);

  // groups re-attach (loadMaps drops the base map groups without disposing
  // their non-basemap children)
  const annotationsLoadTick = useSelector(
    (s) => s.threedEditor.annotationsLoadTick
  );
  const baseMapsLoadTick = useSelector((s) => s.threedEditor.baseMapsLoadTick);

  // render options (same switches as the annotation objects)
  const renderMode = useSelector((s) => s.threedEditor.renderMode);
  const disableOpacity = useSelector((s) => s.threedEditor.disableOpacity);
  // "Wireframe" settings: the host's grid (every facet seam at the 1°
  // tessellation threshold) is hidden under an opaque paint, so a curved
  // paint draws its own facet boundaries when « Afficher le maillage 3D » is
  // on (same rule as MainThreedEditor → getGridEdgeThresholdDeg). At the
  // crease threshold nothing is drawn: the paint stays uniform.
  const showWireframe = useSelector((s) => s.threedEditor.showWireframe);
  const showTessellation = useSelector((s) => s.threedEditor.showTessellation);
  const wireframeAngleDeg = useSelector(
    (s) => s.threedEditor.wireframeAngleDeg
  );
  // First-person walk with the paint tool: wider painted edges.
  const walkActive = useSelector((s) =>
    Boolean(s.threedEditor.walkMode?.active)
  );
  const walkTool = useSyncExternalStore(subscribeShoot, getWalkTool);
  const edgeWidthPx =
    walkActive && walkTool === PAINT_WALK_TOOL
      ? PAINT_EDGE_WALK_WIDTH_PX
      : PAINT_EDGE_WIDTH_PX;
  const showPaintGrid =
    showWireframe &&
    getGridEdgeThresholdDeg({ showTessellation, wireframeAngleDeg }) <=
      TESSELLATION_THRESHOLD_DEG;

  // visibility inputs (mirror of useAutoLoadAnnotationsInThreedEditor +
  // ThreedAnnotationsVisibility + ThreedSelectionDimmer)
  const mainBaseMapId = useSelector((s) => s.mapEditor.selectedBaseMapId);
  const baseMapModeById = useSelector(
    (s) => s.threedEditor.annotationsModeByBaseMapIdIn3d
  );
  const hideAnnotationsIn3d = useSelector(
    (s) => s.threedEditor.hideAnnotationsIn3d
  );
  const hideMainBaseMapAnnotationsIn3d = useSelector(
    (s) => s.threedEditor.hideMainBaseMapAnnotationsIn3d
  );
  const hiddenTemplateIds = useSelector(selectHiddenAnnotationTemplateIdSet);
  // hosts hidden for the session with « Masquer l'annotation » (null: none)
  const userHiddenAnnotationIds = useSelector(selectUserHiddenAnnotationIdSet);
  const hiddenListingsIds = useSelector((s) => s.listings.hiddenListingsIds);
  const isBaseMapsModule = useSelector(
    (s) => s.viewers.selectedViewerKey === "BASE_MAPS"
  );
  const showAnnotationsInBaseMaps = useSelector(
    (s) => s.baseMapEditor.showAnnotations
  );
  const scopeId = useSelector((s) => s.scopes.selectedScopeId);
  const linkedListingSourceByListingId = useSelector(
    selectLinkedListingSourceForSelectedScope
  );
  const hiddenLayerIds = useSelector((s) => s.layers?.hiddenLayerIds);
  const showAnnotationsWithoutLayer = useSelector(
    (s) => s.layers?.showAnnotationsWithoutLayer ?? true
  );
  const povFreezeCreatedBefore = useSelector(selectPovFreezeCreatedBefore);
  const showMeshCells = useSelector((s) => s.annotations.showMeshCells);

  // solos (keepSoloDimmed semantics of the 3D viewer)
  const soloAnnotationTemplateId = useSelector(
    (s) => s.annotations?.soloAnnotationTemplateId ?? null
  );
  const soloAnnotationId = useSelector(
    (s) => s.annotations?.soloAnnotationId ?? null
  );
  const soloRevolutionAxisId = useSelector(
    (s) => s.annotations?.soloRevolutionAxisId ?? null
  );
  const soloZone = useSelector((s) => s.zonings?.soloZone ?? null);
  const zoneSoloAnnotationIds = useZoneSoloAnnotationIdSet(soloZone?.zoneId);
  // Planning "Play" mode replaces the work-package solo (useAnnotationsV2).
  const playActive = useSelector((s) => Boolean(s.planning?.playActive));
  const soloWorkPackageIdRaw = useSelector(selectSoloWorkPackageId);
  // the solos read from the db filter on the id their set is RESOLVED for
  // (no blank frame while it loads — useBusinessObjectSoloAnnotations)
  const {
    idSet: workPackageSoloAnnotationIds,
    resolvedWorkPackageId: soloWorkPackageId,
  } = useWorkPackageSoloAnnotations(playActive ? null : soloWorkPackageIdRaw);
  const requestedSoloBusinessObjectId = useSelector(
    (s) => s.businessObjects?.soloBusinessObjectId ?? null
  );
  const {
    idSet: businessObjectSoloAnnotationIds,
    templateIdSet: businessObjectSoloTemplateIds,
    resolvedBusinessObjectId: soloBusinessObjectId,
  } = useBusinessObjectSoloAnnotations(requestedSoloBusinessObjectId);

  // state

  const layersRef = useRef(new Map()); // baseMapId → Group (isPaintLayer)
  const entriesRef = useRef(new Map()); // paintId → {object, buildKey, materialKey}
  // Bumped when a painted host is rebuilt: its displayed side (half-view
  // revolution) may have changed.
  const [hostReadyTick, setHostReadyTick] = useState(0);
  // Bumped when the per-annotation clipping planes change (horizontal cut of
  // a revolution axis): the paints of these hosts get their own materials.
  const [ownClipTick, setOwnClipTick] = useState(0);
  const paintedHostIdsRef = useRef(new Set());
  const faceMaterialsRef = useRef(new Map()); // style key → shared material
  const dimFaceMaterialRef = useRef(null);
  const resolvedRef = useRef(null); // resolveMeshPaints cache
  const pendingFocusRef = useRef(null); // {id} awaiting its object
  const lastFocusNonceRef = useRef(focusNonce);

  // helpers

  const templateById = useMemo(() => {
    const byId = {};
    (annotationTemplates || []).forEach((template) => {
      if (template?.id) byId[template.id] = template;
    });
    return byId;
  }, [annotationTemplates]);

  const visibilityCtx = useMemo(
    () => ({
      mainBaseMapId,
      baseMapModeById,
      hideAnnotationsIn3d,
      hideMainBaseMapAnnotationsIn3d,
      hiddenTemplateIds,
      userHiddenAnnotationIds,
      hiddenListingIds: new Set(hiddenListingsIds || []),
      listingById,
      isBaseMapsModule,
      showAnnotationsInBaseMaps,
      excludeProfileTemplates: true,
      scopeId,
      linkedListingIds: new Set(
        Object.keys(linkedListingSourceByListingId || {})
      ),
      hiddenLayerIds: new Set(hiddenLayerIds || []),
      showAnnotationsWithoutLayer,
      povFreezeCreatedBefore,
      showMeshCells,
      meshCellParentIds: meshCellParentIds ?? EMPTY_SET,
      soloAnnotationTemplateId,
      soloAnnotationId,
      soloRevolutionAxisId,
      soloZone,
      zoneSoloAnnotationIds,
      soloWorkPackageId,
      workPackageSoloAnnotationIds,
      soloBusinessObjectId,
      businessObjectSoloAnnotationIds,
      businessObjectSoloTemplateIds,
    }),
    [
      mainBaseMapId,
      baseMapModeById,
      hideAnnotationsIn3d,
      hideMainBaseMapAnnotationsIn3d,
      hiddenTemplateIds,
      userHiddenAnnotationIds,
      hiddenListingsIds,
      listingById,
      isBaseMapsModule,
      showAnnotationsInBaseMaps,
      scopeId,
      linkedListingSourceByListingId,
      hiddenLayerIds,
      showAnnotationsWithoutLayer,
      povFreezeCreatedBefore,
      showMeshCells,
      meshCellParentIds,
      soloAnnotationTemplateId,
      soloAnnotationId,
      soloRevolutionAxisId,
      soloZone,
      zoneSoloAnnotationIds,
      soloWorkPackageId,
      workPackageSoloAnnotationIds,
      soloBusinessObjectId,
      businessObjectSoloAnnotationIds,
      businessObjectSoloTemplateIds,
    ]
  );

  // Shared materials are owned by the caches below: never disposed with the
  // objects that use them.
  function isSharedMaterial(material) {
    if (!material) return false;
    if (material === dimFaceMaterialRef.current) return true;
    for (const shared of faceMaterialsRef.current.values()) {
      if (shared === material) return true;
    }
    return false;
  }

  function disposeObject(object) {
    if (!object) return;
    object.parent?.remove(object);
    object.traverse((child) => {
      child.geometry?.dispose?.();
      const materials = Array.isArray(child.material)
        ? child.material
        : [child.material];
      materials.forEach((material) => {
        if (material && !isSharedMaterial(material)) material.dispose?.();
      });
    });
  }

  function makeDimFaceMaterial() {
    return new MeshBasicMaterial({
      color: DIM_COLOR,
      transparent: true,
      opacity: DIM_OPACITY,
      depthWrite: false,
      side: FrontSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
  }

  // `ownClipHostId`: host with clipping planes of its own — its paints do
  // not share their materials with the paints of other hosts.
  function getDimFaceMaterial(ownClipHostId) {
    // per-object material: disposed with the object
    if (ownClipHostId) return makeDimFaceMaterial();
    if (!dimFaceMaterialRef.current) {
      dimFaceMaterialRef.current = makeDimFaceMaterial();
    }
    return dimFaceMaterialRef.current;
  }

  function getFaceMaterial(template, sceneManager, ownClipHostId) {
    const source = getFaceMaterialSource(template);
    const key = JSON.stringify([
      source,
      renderMode,
      Boolean(disableOpacity),
      ownClipHostId ?? "",
    ]);
    let material = faceMaterialsRef.current.get(key);
    if (!material) {
      material = makeMaterial(source, {
        disableOpacity,
        realisticShading:
          renderMode === "REALISTIC" || renderMode === "PHOTOREAL",
        photorealShading: renderMode === "PHOTOREAL",
        aquarelleShading: renderMode === "AQUARELLE",
        onAsyncLoaded: () => sceneManager.requestRender?.(),
      });
      // FrontSide on both skins (see buildFaceObject): the back-face
      // darkening of the Lambert branch stays inert.
      material.side = FrontSide;
      material.polygonOffset = true;
      material.polygonOffsetFactor = -1;
      material.polygonOffsetUnits = -1;
      material.needsUpdate = true;
      faceMaterialsRef.current.set(key, material);
    }
    return { material, key };
  }

  function buildFaceObject({
    row,
    template,
    metrics,
    clip,
    dimmed,
    highlighted,
    sceneManager,
    ownClipHostId,
  }) {
    const localFace = paintGeometryToLocal(
      MESH_PAINT_PART_TYPES.FACE,
      row.geometry,
      metrics
    );
    if (!localFace?.polygons?.length) return null;
    // Only the displayed side (host shown as a half revolution).
    const displayed = clipPaintGeometry(
      MESH_PAINT_PART_TYPES.FACE,
      localFace,
      clip
    );
    if (!displayed) return null;
    const front = triangulatePaintFace(displayed, { lift: PAINT_FACE_LIFT_M });
    if (!front.positions?.length) return null;
    // Back skin: visible from the other side of a thin host, nearer than the
    // host but farther than that side's own paint (half lift).
    const back = triangulatePaintFace(displayed, {
      lift: PAINT_FACE_LIFT_M / 2,
      flip: true,
    });
    const positions = concatFloat32(front.positions, back.positions);
    const normals = concatFloat32(front.normals, back.normals);

    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(positions, 3));
    geometry.setAttribute("normal", new BufferAttribute(normals, 3));

    let materialKey = null;
    let material;
    if (dimmed) {
      material = getDimFaceMaterial(ownClipHostId);
    } else {
      const result = getFaceMaterial(template, sceneManager, ownClipHostId);
      material = result.material;
      materialKey = result.key;
    }

    const mesh = new Mesh(geometry, material);
    mesh.renderOrder = PAINT_FACE_RENDER_ORDER;
    mesh.raycast = () => {};
    // Front skin alone: the plain hover stipple of the painted part
    // (buildMeshPaintHoverHelper).
    mesh.userData.hoverPositions = front.positions;
    if (!dimmed && renderMode === "PHOTOREAL") {
      mesh.receiveShadow = true;
      if (material.userData?.material3dNeedsBoxUvs) {
        applyWorldBoxUVs(mesh);
        ensureMaterial3dMaps(material, () => sceneManager.requestRender?.());
      }
    }

    if (highlighted) {
      // Front skin only (copy: the overlay must not share the paint's
      // position array).
      const overlay = buildStippleOverlayFromPositions(
        Float32Array.from(front.positions),
        MESH3D_FACE_SELECTED_STIPPLE
      );
      if (overlay) mesh.add(overlay);
    }

    // « Afficher le maillage 3D »: the facet grid over the paint (front side
    // only, above the skin). Per-object material: disposed with the object.
    if (showPaintGrid && !dimmed && isCurvedFace(displayed)) {
      const gridPositions = buildPaintFacetEdges(displayed, {
        lift: PAINT_FACE_LIFT_M * PAINT_GRID_LIFT_FACTOR,
      });
      if (gridPositions.length) {
        const gridGeometry = new BufferGeometry();
        gridGeometry.setAttribute(
          "position",
          new BufferAttribute(gridPositions, 3)
        );
        const grid = new LineSegments(
          gridGeometry,
          new LineBasicMaterial({
            color: 0x000000,
            transparent: true,
            opacity: 0.5,
          })
        );
        grid.renderOrder = PAINT_FACE_RENDER_ORDER;
        grid.raycast = () => {};
        mesh.add(grid);
      }
    }

    return {
      object: mesh,
      materialKey,
      localGeometry: localFace,
      localNormal: localFace.normal,
    };
  }

  function buildEdgeObject({
    row,
    template,
    metrics,
    clip,
    dimmed,
    highlighted,
    domElement,
  }) {
    const localEdge = paintGeometryToLocal(
      MESH_PAINT_PART_TYPES.EDGE,
      row.geometry,
      metrics
    );
    // One line segment per displayed segment of the edge (a curve has
    // several; host shown as a half revolution: its displayed side only).
    const points = localEdge?.points ?? [];
    const displayed = clipPaintGeometry(
      MESH_PAINT_PART_TYPES.EDGE,
      localEdge,
      clip
    );
    if (!displayed) return null;
    const positions = displayed.segments.flatMap(([a, b]) => [
      a.x,
      a.y,
      a.z,
      b.x,
      b.y,
      b.z,
    ]);
    if (!positions.every(Number.isFinite)) return null;

    const style = dimmed
      ? { color: DIM_COLOR, opacity: DIM_OPACITY }
      : getEdgeStyle(template, disableOpacity);
    const line = buildMesh3dEdgeLines(positions, {
      color: style.color,
      linewidth: edgeWidthPx,
      domElement,
    });
    // A paint, not a transient hover helper: exported, never raycast
    // (buildMesh3dEdgeLines already disables raycast). LineMaterial.resolution
    // follows the canvas on its own (LineSegments2.onBeforeRender).
    delete line.userData.isHoverOverlay;
    line.renderOrder = PAINT_EDGE_RENDER_ORDER;
    // Exported as ONE polyline (consecutive points, not segment pairs).
    line.userData.exportLine = {
      positions: points.flatMap((p) => [p.x, p.y, p.z]),
    };
    if (style.opacity < 1) {
      line.material.transparent = true;
      line.material.opacity = style.opacity;
    }

    if (highlighted) {
      line.add(
        buildMesh3dEdgeLines(positions, {
          color: MESH3D_PART_SELECTED_COLOR,
          linewidth: Math.max(MESH3D_EDGE_SELECTED_WIDTH_PX, edgeWidthPx + 1),
          domElement,
        })
      );
    }

    return {
      object: line,
      materialKey: null,
      localGeometry: localEdge,
      localNormal: null,
    };
  }

  function getResolvedItems(imagesManager) {
    const metricsByBaseMapId = {};
    Object.entries(imagesManager.baseMapsMap || {}).forEach(([id, baseMap]) => {
      const metrics = getMeshPaintMetrics(baseMap);
      if (metrics) metricsByBaseMapId[id] = metrics;
    });
    const metricsKey = JSON.stringify(metricsByBaseMapId);
    const cache = resolvedRef.current;
    if (
      cache &&
      cache.rows === rows &&
      cache.hostById === hostById &&
      cache.listingById === listingById &&
      cache.templateById === templateById &&
      cache.metricsKey === metricsKey
    ) {
      return cache.items;
    }
    const { items } =
      resolveMeshPaints({
        rows,
        hostById,
        templateById,
        listingById,
        metricsByBaseMapId,
      }) ?? {};
    resolvedRef.current = {
      rows,
      hostById,
      listingById,
      templateById,
      metricsKey,
      items: items ?? [],
    };
    return resolvedRef.current.items;
  }

  function tryPendingFocus() {
    const pending = pendingFocusRef.current;
    if (!pending) return;
    if (
      pending.id !== highlightedPaintId ||
      Date.now() - pending.requestedAt > FOCUS_REQUEST_TTL_MS
    ) {
      pendingFocusRef.current = null;
      return;
    }
    if (!entriesRef.current.has(pending.id)) return; // wait for its object
    pendingFocusRef.current = null;
    focusMeshPaintInThreed(pending.id).catch((e) =>
      console.error("[ThreedMeshPaints] focus failed", e)
    );
  }

  // effects

  useEffect(() => {
    paintedHostIdsRef.current = new Set(
      rows.map((row) => row.hostAnnotationId)
    );
  }, [rows]);

  // Rebuilt painted hosts: the clip of their paints is read again.
  useEffect(() => {
    const annotationsManager =
      getActiveThreedEditor()?.sceneManager?.annotationsManager;
    return annotationsManager?.subscribeAnnotationReady?.((ids) => {
      if ((ids || []).some((id) => paintedHostIdsRef.current.has(id))) {
        setHostReadyTick((tick) => tick + 1);
      }
    });
  }, []);

  useEffect(() => {
    const clippingManager =
      getActiveThreedEditor()?.sceneManager?.clippingManager;
    return clippingManager?.subscribeAnnotationPlanes?.(() =>
      setOwnClipTick((tick) => tick + 1)
    );
  }, []);

  // Unmount: dispose everything (objects, layers, shared materials).
  useEffect(() => {
    return () => {
      // Objects first: disposeObject skips the shared materials, which are
      // still registered at this point.
      entriesRef.current.forEach((entry) => disposeObject(entry.object));
      entriesRef.current = new Map();
      layersRef.current.forEach((layer) => layer.parent?.remove(layer));
      layersRef.current = new Map();
      faceMaterialsRef.current.forEach((material) => material.dispose?.());
      faceMaterialsRef.current = new Map();
      dimFaceMaterialRef.current?.dispose?.();
      dimFaceMaterialRef.current = null;
      resolvedRef.current = null;
      setMeshPaintObjects(new Map());
      getActiveThreedEditor()?.sceneManager?.requestRender?.();
    };
  }, []);

  // (Re)build pass: diff the displayed paints against the built objects.
  useEffect(() => {
    const editor = getActiveThreedEditor();
    const sceneManager = editor?.sceneManager;
    const imagesManager = sceneManager?.imagesManager;
    if (!imagesManager) return;

    const items = getResolvedItems(imagesManager);
    const clippingManager = sceneManager.clippingManager;
    const domElement = sceneManager.renderer?.domElement;

    const prevEntries = entriesRef.current;
    const nextEntries = new Map();
    const usedMaterialKeys = new Set();
    const published = new Map();

    for (const item of items) {
      const row = item?.row;
      if (!row?.id) continue;
      const highlighted = row.id === highlightedPaintId;
      const visibility = getMeshPaintVisibility(item, visibilityCtx);
      if (visibility === MESH_PAINT_VISIBILITY.HIDDEN && !highlighted) continue;

      const group = imagesManager.getGroup?.(row.baseMapId);
      const baseMap = imagesManager.baseMapsMap?.[row.baseMapId];
      // Not in the scene (yet): the next load tick retries.
      if (!group || !baseMap) continue;
      // The frame the hosts are drawn in (AnnotationsManager).
      const metrics = getBaseMapForRender(baseMap);
      if (!metrics) continue;

      // A highlighted paint forced on screen keeps the dim look of a
      // non-counted part (orphan, conflict loser).
      const dimmed =
        visibility === MESH_PAINT_VISIBILITY.DIMMED ||
        (visibility === MESH_PAINT_VISIBILITY.HIDDEN &&
          item.status !== MESH_PAINT_STATUS.OK);
      // Host shown as a display-only half revolution: the paint covers the
      // full turn, only its displayed side is drawn.
      const clip = getHostHalfView(
        sceneManager.annotationsManager?.annotationsObjectsMap?.[
          row.hostAnnotationId
        ],
        group
      );
      const ownClipHostId = clippingManager?.hasAnnotationPlanes?.(
        row.hostAnnotationId
      )
        ? row.hostAnnotationId
        : null;
      const template = item.template;
      const styleKey =
        row.partType === MESH_PAINT_PART_TYPES.EDGE
          ? JSON.stringify(getEdgeStyle(template, disableOpacity))
          : JSON.stringify([
              getFaceMaterialSource(template),
              renderMode,
              Boolean(disableOpacity),
            ]);
      const buildKey = [
        row.partType,
        row.baseMapId,
        row.sync?.syncedAt ?? "",
        getGeometryKey(row.geometry),
        `${metrics.imageWidth}x${metrics.imageHeight}@${metrics.meterByPx}`,
        styleKey,
        getClipKey(clip),
        ownClipHostId ? "ownClip" : "",
        dimmed ? "dim" : "",
        highlighted ? "hl" : "",
        showPaintGrid ? "grid" : "",
        row.partType === MESH_PAINT_PART_TYPES.EDGE ? `w${edgeWidthPx}` : "",
      ].join("|");

      let entry = prevEntries.get(row.id);
      if (!entry || entry.buildKey !== buildKey) {
        const args = {
          row,
          template,
          metrics,
          clip,
          dimmed,
          highlighted,
          sceneManager,
          domElement,
          ownClipHostId,
        };
        const built =
          row.partType === MESH_PAINT_PART_TYPES.EDGE
            ? buildEdgeObject(args)
            : row.partType === MESH_PAINT_PART_TYPES.FACE
              ? buildFaceObject(args)
              : null;
        if (!built) continue;
        entry = {
          object: built.object,
          buildKey,
          materialKey: built.materialKey,
        };
        Object.assign(built.object.userData, {
          localGeometry: built.localGeometry,
          localNormal: built.localNormal,
          clip,
        });
      }

      Object.assign(entry.object.userData, {
        isPaintOverlay: true,
        meshPaintId: row.id,
        partType: row.partType,
        annotationTemplateId: row.annotationTemplateId,
        hostAnnotationId: row.hostAnnotationId,
        baseMapId: row.baseMapId,
        // materials of its own: carries the host's own clipping planes
        ownClipHostId,
        visibility,
        status: item.status,
        // Hover tooltip of the plain editor (same figures as the panels).
        qties: getMeshPaintPartQties(row, getMeshPaintMetrics(baseMap)),
      });
      entry.object.name = `MeshPaint-${row.id}`;
      // Cut like the host (once tagged: the planes depend on the host).
      clippingManager?.applyPaintPlanes?.(entry.object);

      let layer = layersRef.current.get(row.baseMapId);
      if (!layer) {
        layer = new Group();
        layer.name = `MeshPaints-${row.baseMapId}`;
        layer.userData = { isPaintLayer: true, baseMapId: row.baseMapId };
        layersRef.current.set(row.baseMapId, layer);
      }
      if (entry.object.parent !== layer) layer.add(entry.object);

      nextEntries.set(row.id, entry);
      published.set(row.id, entry.object);
      if (entry.materialKey) usedMaterialKeys.add(entry.materialKey);
    }

    // Objects no longer displayed.
    prevEntries.forEach((entry, id) => {
      if (nextEntries.get(id) !== entry) disposeObject(entry.object);
    });
    entriesRef.current = nextEntries;

    // Layers: (re)attached to the CURRENT base map group, detached when
    // empty (an empty child would keep ImagesManager.removeUntexturedGroup
    // from dropping a placeholder group).
    layersRef.current.forEach((layer, baseMapId) => {
      const group = imagesManager.getGroup?.(baseMapId);
      if (!group || layer.children.length === 0) {
        layer.parent?.remove(layer);
        return;
      }
      if (layer.parent !== group) group.add(layer);
    });

    // Shared face materials no longer used by any object.
    faceMaterialsRef.current.forEach((material, key) => {
      if (usedMaterialKeys.has(key)) return;
      faceMaterialsRef.current.delete(key);
      material.dispose?.();
    });

    setMeshPaintObjects(published);
    sceneManager.requestRender?.();
    tryPendingFocus();
  }, [
    rows,
    hostById,
    listingById,
    templateById,
    visibilityCtx,
    renderMode,
    disableOpacity,
    showPaintGrid,
    edgeWidthPx,
    highlightedPaintId,
    annotationsLoadTick,
    baseMapsLoadTick,
    hostReadyTick,
    ownClipTick,
  ]);

  // Focus request from the panel (one per nonce bump).
  useEffect(() => {
    if (lastFocusNonceRef.current === focusNonce) return;
    lastFocusNonceRef.current = focusNonce;
    if (!highlightedPaintId) return;
    pendingFocusRef.current = {
      id: highlightedPaintId,
      requestedAt: Date.now(),
    };
    tryPendingFocus();
  }, [focusNonce]);

  // The highlighted paint is gone (deleted, other project): clear it.
  useEffect(() => {
    if (!loaded || !highlightedPaintId) return;
    if (rows.some((row) => row.id === highlightedPaintId)) return;
    dispatch(setHighlightedMeshPaintId(null));
  }, [loaded, rows, highlightedPaintId]);

  // Same for the SELECTED paint (sub-selection of its host): back to the
  // host annotation.
  useEffect(() => {
    if (!loaded || !selectedPaintId) return;
    if (rows.some((row) => row.id === selectedPaintId)) return;
    dispatch(setSubSelection({ partId: null, partType: null }));
  }, [loaded, rows, selectedPaintId]);

  // The paint selection was left (panel back arrow, Escape, another
  // selection…): its highlight goes with it.
  useEffect(() => {
    const previousId = lastSelectedPaintIdRef.current;
    lastSelectedPaintIdRef.current = selectedPaintId;
    if (!previousId || selectedPaintId) return;
    if (store.getState().meshPaint.highlightedPaintId === previousId) {
      dispatch(setHighlightedMeshPaintId(null));
    }
  }, [selectedPaintId]);

  // render

  return null;
}
