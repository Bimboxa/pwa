import { isBaseMapLinkClone } from "Features/baseMapLinks/utils/baseMapLinkPredicates";
import { useEffect, useMemo, useRef } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useLiveQuery } from "dexie-react-hooks";

import db from "App/db/db";

import {
  bumpSnapIndexEpoch,
  bumpAnnotationsLoadTick,
  setRevolutionAxisSectionPlanes,
} from "Features/threedEditor/threedEditorSlice";

import useAnnotationsV2 from "Features/annotations/hooks/useAnnotationsV2";
import useBaseMaps from "Features/baseMaps/hooks/useBaseMaps";
import useMainBaseMap from "Features/mapEditor/hooks/useMainBaseMap";
import useBlockDefinitions from "Features/blocks/hooks/useBlockDefinitions";
import useBlocksBaseMaps from "Features/blocks/hooks/useBlocksBaseMaps";
import useMeshCellRelations from "Features/annotations/hooks/useMeshCellRelations";
import useUserHiddenAnnotations from "Features/hiddenAnnotations/hooks/useUserHiddenAnnotations";
import filterUserHiddenAnnotations from "Features/hiddenAnnotations/utils/filterUserHiddenAnnotations";
import usePhaseHiddenAnnotationIdSet from "Features/phasing/hooks/usePhaseHiddenAnnotationIdSet";
import filterPhaseHiddenAnnotations from "Features/phasing/utils/filterPhaseHiddenAnnotations";
import usePhaseNewAnnotationIdSet from "Features/phasing/hooks/usePhaseNewAnnotationIdSet";
import dimPhaseOldAnnotations from "Features/phasing/utils/dimPhaseOldAnnotations";
import useBusinessObjectLegendIndex from "Features/businessObjects/hooks/useBusinessObjectLegendIndex";
import applyBusinessObjectLegend, {
  LEGEND_UNLINKED_STYLE,
} from "Features/businessObjects/utils/applyBusinessObjectLegend";
import useExtraBaseMapIdsIn3d from "./useExtraBaseMapIdsIn3d";
import useSceneExtraBaseMapIdsIn3d from "./useSceneExtraBaseMapIdsIn3d";
import useRevolutionAxisLinkedBaseMapIdsIn3d from "Features/revolutionAxes/hooks/useRevolutionAxisLinkedBaseMapIdsIn3d";
import getRevolutionAxisIdOfAnnotation from "Features/revolutionAxes/utils/getRevolutionAxisIdOfAnnotation";
import { isRevolutionHelperType } from "Features/annotations/constants/drawingShapeConfig";
import useScopeGridAnnotationsFilter from "Features/listingViewer/hooks/useScopeGridAnnotationsFilter";
import { selectBaseMapsGridScopeOpen } from "Features/baseMapsGrid/utils/selectBaseMapsGridPinned";
import { selectBaseMapsGridDessinOpen } from "Features/baseMapsGrid/utils/selectBaseMapsGridDessin";
import getBaseMapTransform from "Features/baseMaps/js/getBaseMapTransform";
import baseMapLocalToWorld from "Features/baseMaps/js/baseMapLocalToWorld";
import { isThreedFamilyViewerKey } from "Features/viewers/utils/threedViewerKeys";
import { selectEffectiveViewerKey } from "Features/viewers/utils/effectiveViewerKey";
import { SOLO_DIM_STYLE } from "Features/annotations/constants/soloDimStyle";
import applySystemDisplay from "Features/systems/utils/applySystemDisplay";
import applyComponentDisplay from "Features/annotationComponents/utils/applyComponentDisplay";
import { SYSTEM_DISPLAY_EDITOR_3D } from "Features/systems/constants/systemConstants";

// Annotations built WITHOUT the anti-aliasing shrink (« Pinceau »): copies
// tagged `_noAntiAliasingShrink`, memoized per source row so the copy keeps
// its identity across emissions — diffAnnotationsForBuild then rebuilds
// exactly the hosts whose exemption changed.
const shrinkExemptCopies = new WeakMap();
function getShrinkExemptCopy(annotation) {
  let copy = shrinkExemptCopies.get(annotation);
  if (!copy) {
    copy = { ...annotation, _noAntiAliasingShrink: true };
    shrinkExemptCopies.set(annotation, copy);
  }
  return copy;
}

// Mesh annotations with faces hidden by « Masquer l'annotation »: copies
// tagged `_hiddenMesh3dFaces` (the face signatures — buildMesh3dAnnotationObject
// reads them), memoized per source row AND per signature list, so the diff
// rebuilds exactly the hosts whose hidden faces changed.
const hiddenFacesCopies = new WeakMap();
function getHiddenFacesCopy(annotation, signatures) {
  let entry = hiddenFacesCopies.get(annotation);
  if (!entry || entry.signatures !== signatures) {
    entry = {
      signatures,
      copy: { ...annotation, _hiddenMesh3dFaces: signatures },
    };
    hiddenFacesCopies.set(annotation, entry);
  }
  return entry.copy;
}

// Keeps one of { section mark, its clone } when both are in the list (see
// the call): the clone when it is the selected one, the mark otherwise.
// Element references are kept, so the 3D diff rebuilds nothing else.
function dropDoubledBaseMapLinks(annotations, selectedCloneId) {
  const clones = annotations.filter(isBaseMapLinkClone);
  if (!clones.length) return annotations;
  const idSet = new Set(annotations.map((a) => a.id));
  const dropped = new Set();
  clones.forEach((clone) => {
    if (!idSet.has(clone.sourceLinkAnnotationId)) return;
    dropped.add(
      clone.id === selectedCloneId ? clone.sourceLinkAnnotationId : clone.id
    );
  });
  return dropped.size
    ? annotations.filter((a) => !dropped.has(a.id))
    : annotations;
}

// Stable fallback while the base maps query is pending. A fresh `[]` at
// every render re-ran the load effect below, whose dispatches re-render the
// editor: an endless loop whenever the renderer is ready before the query
// resolves (« Maximum update depth exceeded »).
const EMPTY_BASE_MAPS = [];

export default function useAutoLoadAnnotationsInThreedEditor({
  threedEditor,
  rendererIsReady,
}) {
  const dispatch = useDispatch();
  const selectedViewerKey = useSelector(selectEffectiveViewerKey);
  const isActiveViewer = isThreedFamilyViewerKey(selectedViewerKey);
  // BaseMap module in 3D: same gate as the 2D MainMapEditorV3 instances.
  const isBaseMapsModule = useSelector(
    (s) => s.viewers.selectedViewerKey === "BASE_MAPS"
  );
  // "Afficher les annotations" switch of the Fond de plan panel: ON loads
  // the scope annotations (OFF = bare base maps).
  const showAnnotationsInBaseMaps = useSelector(
    (s) => s.baseMapEditor.showAnnotations
  );
  const disableOpacity = useSelector((s) => s.threedEditor.disableOpacity);
  // Chords per circle (3D view settings): part of the build epoch — the
  // builders read the values in effect (geometry/utils/circleSegmentation).
  const circleSegmentationKey = useSelector(
    (s) =>
      `${s.threedEditor.circleSegmentation?.arc}:${s.threedEditor.circleSegmentation?.revolution}`
  );
  const antiAliasingShrink = useSelector(
    (s) => s.threedEditor.antiAliasingShrink
  );
  // Réaliste / Photoréaliste build annotation objects with native PBR
  // materials + shadow flags. A mode toggle rebuilds every 3D object (same
  // lifecycle as disableOpacity) — post-hoc material swapping is forbidden,
  // it would fight the hover/dim originalMaterial cache.
  const renderMode = useSelector((s) => s.threedEditor.renderMode);
  const realisticShading =
    renderMode === "REALISTIC" || renderMode === "PHOTOREAL";
  // PHOTOREAL additionally activates the material3d textured presets +
  // receiveShadow — a REALISTIC↔PHOTOREAL toggle must rebuild objects too.
  const photorealShading = renderMode === "PHOTOREAL";
  // AQUARELLE builds toon "lavis" materials + ink edge lines at rebuild time.
  const aquarelleShading = renderMode === "AQUARELLE";
  const showMeshCells = useSelector((s) => s.annotations.showMeshCells);
  const { parentIdSet } = useMeshCellRelations();
  const hiddenListingsIds = useSelector((s) => s.listings.hiddenListingsIds);
  // REVOLUTION half-view: revolutions built from a profile on a VERTICAL base
  // map render only the 180° half on the side opposite the camera (the image
  // reads as a section plane). Display only — quantities stay full-rotation
  // because this travels as a build option, never written on the annotation,
  // and the headless carve path (computeSubtractedSurfaceM2Async) builds
  // without loader options.
  const revolutionSectionSideByBaseMapId = useSelector(
    (s) => s.threedEditor.revolutionSectionSideByBaseMapId
  );
  // "Pochage des coupes" switch: fill closed-profile sections of partial
  // revolutions with a flat dark face (ink boundary lines are always on).
  const revolutionSectionFill = useSelector(
    (s) => s.threedEditor.revolutionSectionFillIn3d
  );

  // Other base maps whose annotations are requested (mode !== NONE), excluding
  // the main one (always loaded by `filterByMainBaseMap`).
  const { value: baseMaps = EMPTY_BASE_MAPS } = useBaseMaps();
  // Blocks (Features/blocks): what the block instances of the scene draw.
  const blockDefinitions = useBlockDefinitions();
  const blocksBaseMaps = useBlocksBaseMaps();
  const mainBaseMap = useMainBaseMap();

  // Photo baseMaps follow the standard chips mechanism: their annotations
  // join the 3D emission when the chip's annotation mode is set (an entry in
  // annotationsModeByBaseMapIdIn3d) — calibrated ones are then reconstructed
  // on their photoPlan's world pose, the rest silently bail in
  // AnnotationsManager (no baseMap group in the scene).
  const chipExtraBaseMapIds = useExtraBaseMapIdsIn3d();

  // Pinned base maps grid (SCOPE module): every sheet of the table
  // (baseMapsGrid.scopeSheets, driven by the scope content selection) shows
  // its annotations, whatever its chip mode; narrowed to the listing selected
  // in the scope panel (useScopeGridAnnotationsFilter).
  const gridPinned = useSelector(selectBaseMapsGridScopeOpen);
  const scopeFilter = useScopeGridAnnotationsFilter();
  // Dessin module's base maps grid (direct display): every base map of the
  // scope is a sheet and shows EVERY annotation drawn on it — the Dessin
  // listing eyes, the template eyes and the solos do not apply; the badge
  // of a sheet greys its annotations (ThreedSelectionDimmer) instead of
  // leaving them out. The sheets that do not take part in the scene only
  // get their group (the table textures them with a preview), never the
  // full image.
  const gridDessin = useSelector(selectBaseMapsGridDessinOpen);
  // Look of the annotations left out of a solo (bottom bar
  // ButtonSoloDimStyle): HIDDEN drops them from the scene, the other styles
  // keep them (`_soloDimmed`) for ThreedSelectionDimmer.
  const soloDimStyle = useSelector((s) => s.viewers.soloDimStyle);
  // Chips + sheets of the displayed grid (shared with the multi-selection
  // popper / panel, which must resolve whatever the scene lets one pick).
  const sceneExtraBaseMapIds = useSceneExtraBaseMapIdsIn3d();
  // Main base map = plan view of revolution axes: the base maps (coupes)
  // their profiles are drawn on join the query, so what is revolved around
  // the axes shows on the plan (unless the axis's linked-annotations chip is
  // off). A base map loaded for this only (`axisOnlyBaseMapIdSet`) brings
  // nothing else: its other annotations are dropped below (its image
  // follows its own eye — useApplyBaseMapVisibilityIn3d).
  const { baseMapIds: axisLinkedBaseMapIds, axisIdSet: planAxisIdSet } =
    useRevolutionAxisLinkedBaseMapIdsIn3d();
  const extraBaseMapIds = useMemo(() => {
    if (!axisLinkedBaseMapIds.length) return sceneExtraBaseMapIds;
    return [...new Set([...sceneExtraBaseMapIds, ...axisLinkedBaseMapIds])];
  }, [sceneExtraBaseMapIds, axisLinkedBaseMapIds]);
  const axisOnlyBaseMapIdSet = useMemo(() => {
    if (!axisLinkedBaseMapIds.length) return null;
    const sceneIdSet = new Set(sceneExtraBaseMapIds);
    const ids = axisLinkedBaseMapIds.filter((id) => !sceneIdSet.has(id));
    return ids.length ? new Set(ids) : null;
  }, [sceneExtraBaseMapIds, axisLinkedBaseMapIds]);
  const scopeAnnotationIdSet = gridPinned ? scopeFilter.annotationIdSet : null;
  // badge of the "Fonds de plan" rows: annotations of a sheet switched off
  const hiddenSheetIds = useSelector(
    (s) => s.baseMapsGrid.hiddenAnnotationsBaseMapIds
  );
  const hiddenSheetIdSet = useMemo(
    () =>
      gridPinned && hiddenSheetIds.length ? new Set(hiddenSheetIds) : null,
    [gridPinned, hiddenSheetIds]
  );
  // « Masquer l'annotation » (commands toolbar): annotations and mesh faces
  // hidden for the session (null = nothing to filter).
  const { hiddenIdSet: userHiddenIdSet, hiddenFacesByAnnotationId } =
    useUserHiddenAnnotations();
  // Phases strip (Features/phasing): annotations present in none of the
  // displayed phases — not built either.
  const phaseHiddenIdSet = usePhaseHiddenAnnotationIdSet();
  const phaseNewIdSet = usePhaseNewAnnotationIdSet();
  // Legend of the editors (bottom bar SelectorLegendMode): the annotations
  // take the styles of the business objects they feed, the others the look
  // of the annotations left out of a solo.
  const legendIndex = useBusinessObjectLegendIndex();

  const annotations = useAnnotationsV2({
    caller: "MainThreedEditor",
    enabled: isActiveViewer,
    // Section marks (BASE_MAP_LINK): Fonds de plan and Dessin modules (the
    // hook drops them elsewhere). In the Fonds de plan module with its
    // "Afficher les annotations" switch off, they are the only rows loaded
    // (bare base maps + section marks, like the 2D editor).
    includeBaseMapLinks: true,
    onlyBaseMapLinks: isBaseMapsModule && !showAnnotationsInBaseMaps,
    excludeListingsIds: gridDessin ? undefined : hiddenListingsIds,
    keepHiddenTemplates: gridDessin,
    ignoreSolo: gridDessin,
    hideBaseMapAnnotations: true,
    // vectors imported with the base map (DXF / SVG), see the base maps list
    includeBaseMapVectors: true,
    filterByMainBaseMap: true,
    extraBaseMapIds,
    filterByListingId: gridPinned ? scopeFilter.filterByListingId : undefined,
    filterBySelectedScope: true,
    // linked-annotations chip of the revolution axis rows, off: what is
    // revolved around the axis is not built
    hideRevolutionAxisLinkedAnnotations: true,
    sortByOrderIndex: true,
    excludeProfileTemplates: true,
    // COTE / RULER only when template.showIn3d or row.isDrawnIn3d.
    excludeDimensionsHiddenIn3d: true,
    // « Ne pas montrer en 3D » (annotation.hiddenIn3d).
    excludeHiddenIn3d: true,
    // Solo mode dims (instead of hides) non-soloed annotations in 3D —
    // ThreedSelectionDimmer renders them translucent or as light grey
    // edges — unless the solo style is "hidden".
    keepSoloDimmed: !gridDessin && soloDimStyle !== SOLO_DIM_STYLE.HIDDEN,
  });

  // Leaving the 3D viewer must NOT unload the scene (meshes stay alive while
  // the panel is CSS-hidden, so re-entering is instant) — but the disabled
  // useAnnotationsV2 run freezes one `[]` reference that dexie-react-hooks
  // re-emits on re-enable BEFORE the fresh liveQuery resolves. Capture that
  // raw hook output at the false→true flip so the effect can skip it: the
  // fresh run always produces a NEW reference, even when legitimately empty,
  // so "delete everything in 2D then toggle" still clears the scene. Guard on
  // `annotations` (raw output), not `annotationsForThreed` — the filter memo
  // re-allocates on showMeshCells/parentIdSet changes and would defeat the
  // reference comparison.
  const prevActiveRef = useRef(isActiveViewer);
  const staleResultRef = useRef(null);
  if (isActiveViewer && !prevActiveRef.current) {
    staleResultRef.current = annotations;
  }
  prevActiveRef.current = isActiveViewer;

  // Anti-aliasing shrink exemption: hosts of live painted parts (persistent
  // in effect: derived from db.meshPaints) ∪ the session exemptions (a host
  // about to be painted or converted to a mesh — ensureUnshrunkHostObject).
  // The liveQuery returns a string key: an unchanged set never re-renders.
  const projectId = useSelector((s) => s.projects.selectedProjectId);
  const paintedHostIdsKey = useLiveQuery(
    async () => {
      if (!projectId || !db.meshPaints) return "";
      const rows = await db.meshPaints
        .where("projectId")
        .equals(projectId)
        .toArray();
      return [
        ...new Set(
          rows.filter((r) => !r.deletedAt).map((r) => r.hostAnnotationId)
        ),
      ]
        .filter(Boolean)
        .sort()
        .join(",");
    },
    [projectId],
    ""
  );
  const sessionShrinkExemptIds = useSelector(
    (s) => s.meshPaint.shrinkExemptAnnotationIds
  );
  const shrinkExemptIds = useMemo(() => {
    const ids = new Set(sessionShrinkExemptIds || []);
    (paintedHostIdsKey || "")
      .split(",")
      .filter(Boolean)
      .forEach((id) => ids.add(id));
    return ids;
  }, [paintedHostIdsKey, sessionShrinkExemptIds]);

  // "Afficher les mailles": ON → replace parents that have mesh cells by their
  // cells (hide the parent, keep the cells); OFF → hide mesh cells, show parents.
  // Pinned grid narrowed to a business-objects listing: only the annotations
  // linked to its objects (the listing owns none — a post-filter, after the
  // stale-result guard above; element references are kept, so the 3D diff
  // rebuilds nothing for the kept ones).
  // Section mark located on a vertical base map: its clone lands exactly on
  // the mark once that base map is posed, so with both base maps in the
  // scene only ONE of the two is built — the mark on its plan, unless the
  // clone is the selected annotation (selected in 2D, then shown in 3D).
  // Only the id of a selected CLONE is tracked: any other selection change
  // leaves the list untouched.
  const selectedNodeId = useSelector((s) => {
    const items = s.selection.selectedItems;
    return items?.length === 1 ? (items[0].nodeId ?? items[0].id) : null;
  });
  const selectedLinkCloneId = useMemo(() => {
    if (!selectedNodeId || !annotations) return null;
    const selected = annotations.find((a) => a.id === selectedNodeId);
    return isBaseMapLinkClone(selected) ? selected.id : null;
  }, [annotations, selectedNodeId]);

  // Same for a selected COMPONENT: only the id of a selected component
  // source is tracked, any other selection change leaves the list untouched.
  const selectedComponentSourceId = useMemo(() => {
    if (!selectedNodeId || !annotations) return null;
    return annotations.some(
      (a) => a.componentSourceAnnotationId === selectedNodeId
    )
      ? selectedNodeId
      : null;
  }, [annotations, selectedNodeId]);

  const annotationsForThreed = useMemo(() => {
    if (!annotations) return annotations;
    // Hidden for the session with « Masquer l'annotation »: not built at all
    // (no pick, no snap, no orbit pivot; labels / cotes / cut lines follow).
    let result = filterUserHiddenAnnotations(annotations, userHiddenIdSet);
    result = filterPhaseHiddenAnnotations(result, phaseHiddenIdSet);
    // strip toggle: lighter tint for what is not new in the displayed phases
    result = dimPhaseOldAnnotations(result, phaseNewIdSet);
    result = applyBusinessObjectLegend(result, legendIndex, {
      unlinkedStyle:
        soloDimStyle === SOLO_DIM_STYLE.HIDDEN
          ? LEGEND_UNLINKED_STYLE.HIDDEN
          : LEGEND_UNLINKED_STYLE.SOLO_DIMMED,
    });
    result = dropDoubledBaseMapLinks(result, selectedLinkCloneId);
    // Coupe base map loaded only for the axes of the plan view: only what is
    // revolved around one of those axes is built.
    if (axisOnlyBaseMapIdSet) {
      result = result.filter((a) => {
        if (!axisOnlyBaseMapIdSet.has(a.baseMapId)) return true;
        if (isRevolutionHelperType(a.type)) return false;
        return planAxisIdSet.has(getRevolutionAxisIdOfAnnotation(a));
      });
    }
    // System instances (Features/systems): each one builds either its source
    // annotation or its generated detail (per instance, 3D mode).
    result = applySystemDisplay(result, SYSTEM_DISPLAY_EDITOR_3D, {
      dropHiddenSources: true,
    });
    // Components (Features/annotationComponents): the children are built
    // and stand for the component — unless it is the selected annotation,
    // then its own line is built in their place.
    result = applyComponentDisplay(result, {
      selectedIds: selectedComponentSourceId ? [selectedComponentSourceId] : [],
      hiddenSourceIdSet: userHiddenIdSet,
      dropHiddenSources: true,
    });
    if (scopeAnnotationIdSet) {
      result = result.filter((a) => scopeAnnotationIdSet.has(a.id));
    }
    if (hiddenSheetIdSet) {
      result = result.filter((a) => !hiddenSheetIdSet.has(a.baseMapId));
    }
    if (showMeshCells) {
      return result.filter((a) => !parentIdSet.has(a.id));
    }
    return result.filter((a) => !a.isMeshCell);
  }, [
    annotations,
    showMeshCells,
    parentIdSet,
    scopeAnnotationIdSet,
    hiddenSheetIdSet,
    userHiddenIdSet,
    phaseHiddenIdSet,
    phaseNewIdSet,
    legendIndex,
    soloDimStyle,
    selectedLinkCloneId,
    selectedComponentSourceId,
    axisOnlyBaseMapIdSet,
    planAxisIdSet,
  ]);

  // What the scene is built from: the shrink-exempt hosts and the mesh
  // annotations with hidden faces swapped for their tagged copies (the hook
  // still returns the plain resolved annotations).
  const annotationsForBuild = useMemo(() => {
    if (
      !annotationsForThreed ||
      (shrinkExemptIds.size === 0 && !hiddenFacesByAnnotationId)
    ) {
      return annotationsForThreed;
    }
    return annotationsForThreed.map((a) => {
      const source = shrinkExemptIds.has(a.id) ? getShrinkExemptCopy(a) : a;
      const signatures = a.isMesh3d ? hiddenFacesByAnnotationId?.[a.id] : null;
      return signatures ? getHiddenFacesCopy(source, signatures) : source;
    });
  }, [annotationsForThreed, shrinkExemptIds, hiddenFacesByAnnotationId]);

  // A painted block INSTANCE is built from the members of its block: they
  // take the instance's shrink exemption (the paint is measured on the real
  // geometry, like on any painted host — and like its headless build,
  // meshPaint/services/createHeadlessBlockPrototypes).
  const blockDefinitionsForBuild = useMemo(() => {
    if (!blockDefinitions?.length || shrinkExemptIds.size === 0) {
      return blockDefinitions;
    }
    const exemptBlockIds = new Set();
    (annotationsForThreed ?? []).forEach((a) => {
      if (a.instanceOfBlockId && shrinkExemptIds.has(a.id)) {
        exemptBlockIds.add(a.instanceOfBlockId);
      }
    });
    if (exemptBlockIds.size === 0) return blockDefinitions;
    return blockDefinitions.map((definition) =>
      exemptBlockIds.has(definition.block?.id)
        ? {
            ...definition,
            allMembers: (definition.allMembers ?? []).map(getShrinkExemptCopy),
          }
        : definition
    );
  }, [blockDefinitions, annotationsForThreed, shrinkExemptIds]);

  // { baseMapId: 1 | -1 }, restricted to the vertical base maps that host a
  // REVOLUTION element in half-view (its AXIS's "Demi-vue 3D" toggle,
  // resolved per arc into `revolutionHalfView`) without an explicit partial
  // sector — a POLYLINE arc (lathe surface) or a POINT (circle line). The
  // sector lives on the plan AXIS too and is resolved
  // per-arc by useAnnotationsV2 into `revolutionPhi`; when it is set, those
  // explicit angles win over the auto half-view (same precedence as
  // getRevolutionPartialPhi in createAnnotationObject3D). Restricting the map
  // keeps the build epoch stable — a camera side flip on an unrelated base map
  // must not rebuild the scene.
  const revolutionSection = useMemo(() => {
    const revBaseMapIds = new Set(
      (annotationsForThreed || [])
        .filter(
          (a) =>
            (a.type === "POLYLINE" || a.type === "POINT") &&
            a.shape3D?.key === "REVOLUTION" &&
            a.revolutionHalfView &&
            !a.revolutionPhi
        )
        .map((a) => a.baseMapId)
    );
    if (revBaseMapIds.size === 0) return null;
    const out = {};
    baseMaps.forEach((bm) => {
      if (!revBaseMapIds.has(bm.id)) return;
      if (getBaseMapTransform(bm).orientation !== "VERTICAL") return;
      out[bm.id] = revolutionSectionSideByBaseMapId?.[bm.id] ?? 1;
    });
    return Object.keys(out).length > 0 ? out : null;
  }, [annotationsForThreed, baseMaps, revolutionSectionSideByBaseMapId]);
  // Plan REVOLUTION_AXES whose "Demi-vue 3D" is on (and no explicit sector):
  // their base circle in 3D shows the kept half as a thick arc and the
  // cut-away half as a thin dashed one (like the 2D glyph).
  const halfViewAxes = useMemo(
    () =>
      (annotationsForThreed || []).filter(
        (a) =>
          a.type === "REVOLUTION_AXIS" &&
          a.halfViewIn3d !== false &&
          !a.partialRevolution &&
          a.point
      ),
    [annotationsForThreed]
  );

  // Cut plane of each of those axes, in WORLD coordinates, for the camera
  // side tracker (useRevolutionSectionIn3d). The plane is the one a vertical
  // base map posed from the axis would occupy: through the axis centre,
  // along the diameter direction; its +normal side is the −90° side of the
  // diameter in the plan local frame (the +90° CCW side is the "orange"
  // half behind the plane — getRevolutionAxisPlanFrame). Probed through
  // baseMapLocalToWorld so the plan's own angleDeg / y-flip stay in one
  // place (same technique as computeVerticalBaseMapPlacementFromAxis).
  const baseMapById = useMemo(
    () => Object.fromEntries((baseMaps || []).map((bm) => [bm.id, bm])),
    [baseMaps]
  );
  const axisPlanesKey = halfViewAxes
    .map((a) => {
      const bm = baseMapById[a.baseMapId];
      const t = bm ? getBaseMapTransform(bm) : null;
      return [
        a.id,
        a.point?.x,
        a.point?.y,
        a.directionDeg,
        a.invertHalf ? 1 : 0,
        a.baseMapId,
        t
          ? `${t.angleDeg}:${t.position.x},${t.position.y},${t.position.z}`
          : "",
      ].join(":");
    })
    .join("|");
  useEffect(() => {
    const planes = {};
    halfViewAxes.forEach((a) => {
      const bm = baseMapById[a.baseMapId];
      if (!bm) return;
      const size = bm.getImageSize?.() || bm.image?.imageSize;
      const m = bm.getMeterByPx?.() ?? bm.meterByPx;
      if (!size?.width || !size?.height || !(m > 0)) return;
      const t = getBaseMapTransform(bm);
      if (t.orientation === "VERTICAL") return;
      const local = {
        x: (a.point.x - size.width / 2) * m,
        y: -(a.point.y - size.height / 2) * m,
      };
      const theta =
        ((Number(a.directionDeg) || 0) * Math.PI) / 180 +
        (a.invertHalf ? Math.PI : 0);
      const c = baseMapLocalToWorld(local, t);
      const n = baseMapLocalToWorld(
        { x: local.x + Math.sin(theta), y: local.y - Math.cos(theta) },
        t
      ).sub(c);
      if (!c || !(n.length() > 1e-9)) return;
      n.normalize();
      planes[a.id] = { center: [c.x, c.y, c.z], normal: [n.x, n.y, n.z] };
    });
    dispatch(setRevolutionAxisSectionPlanes(planes));
  }, [axisPlanesKey]);

  const revolutionSectionSideByAxisId = useSelector(
    (s) => s.threedEditor.revolutionSectionSideByAxisId
  );

  // { axisId: 1 | -1 }: camera side per half-viewed axis (lathes of arcs
  // hosted by the axis's own plan read it too). An arc of the axis
  // half-viewed on a vertical base map gives the side the lathes actually
  // use (the planes coincide: the base map was posed from the axis's
  // diameter); otherwise the axis's own cut plane tracker does.
  const revolutionSectionByAxisId = useMemo(() => {
    if (halfViewAxes.length === 0) return null;
    const fromArcs = {};
    if (revolutionSection) {
      (annotationsForThreed || []).forEach((a) => {
        if (a.shape3D?.key !== "REVOLUTION" || !a.revolutionHalfView) return;
        if (a.revolutionPhi) return;
        const axisId = a.shape3D?.axisAnnotationId;
        const side = revolutionSection[a.baseMapId];
        if (!axisId || !side || fromArcs[axisId]) return;
        fromArcs[axisId] = side;
      });
    }
    const out = {};
    halfViewAxes.forEach((a) => {
      out[a.id] = fromArcs[a.id] ?? revolutionSectionSideByAxisId?.[a.id] ?? 1;
    });
    return out;
  }, [
    halfViewAxes,
    annotationsForThreed,
    revolutionSection,
    revolutionSectionSideByAxisId,
  ]);
  // Serialized form for the build epoch (see getBuildEpochKey). The per-axis
  // part is there so re-pointing an arc at another axis (same base map, same
  // side) still rebuilds the axes' circles.
  const revolutionSectionKey = [
    revolutionSection
      ? Object.entries(revolutionSection)
          .map(([id, side]) => `${id}:${side}`)
          .join("|")
      : "",
    revolutionSectionByAxisId
      ? Object.entries(revolutionSectionByAxisId)
          .map(([id, side]) => `${id}:${side}`)
          .join("|")
      : "",
  ].join("#");

  useEffect(() => {
    // While hidden, keep the scene as-is: no unload on 3D→2D, no reload on
    // background emissions (the pipeline is disabled anyway). Project /
    // main-map switches dispose the annotation objects via loadMaps.
    if (!isActiveViewer) return;
    if (!threedEditor?.loadAnnotations || !rendererIsReady) return;
    // Stale `[]` re-emitted by the enabled flip — the fresh emission follows.
    if (annotations === staleResultRef.current) return;
    staleResultRef.current = null;
    // Ensure the base maps' groups exist AND their registry entries are fresh
    // before (re)creating annotation objects — `createAnnotationsObjects`
    // silently skips annotations whose base map is not in `baseMapsMap`, and
    // positions them with the registered meterByPx (stale if the entry was
    // stored before the scale was set). Includes the MAIN base map for that
    // reason. Idempotent (no-op if already loaded).
    if (threedEditor.ensureBaseMapLoaded) {
      if (mainBaseMap?.id) {
        threedEditor.ensureBaseMapLoaded(mainBaseMap);
      }
      const chipExtraIdSet = new Set(chipExtraBaseMapIds);
      const imagesManager = threedEditor.sceneManager?.imagesManager;
      extraBaseMapIds.forEach((id) => {
        const bm = baseMaps.find((b) => b.id === id);
        if (!bm) return;
        // Dessin grid: a sheet that does not take part in the scene gets
        // its group / registry entry only (the annotations are built in
        // it) — the table shows a preview, the full image is never loaded.
        if (gridDessin && !chipExtraIdSet.has(id) && imagesManager) {
          imagesManager.ensureBaseMapGroup(bm);
          imagesManager.baseMapsMap[bm.id] = bm;
          return;
        }
        // Pinned grid: every sheet gets its group / registry entry (the
        // annotations are built in it), image or not.
        // (a coupe loaded for the axes of the plan view alike)
        if (
          bm.image?.imageUrlClient ||
          gridPinned ||
          axisOnlyBaseMapIdSet?.has(id)
        ) {
          threedEditor.ensureBaseMapLoaded(bm);
        }
      });
    }
    const buildOptions = {
      disableOpacity,
      antiAliasingShrink,
      realisticShading,
      photorealShading,
      aquarelleShading,
      revolutionSection,
      revolutionSectionByAxisId,
      revolutionSectionKey,
      revolutionSectionFill,
      circleSegmentationKey,
    };
    threedEditor.loadAnnotations(annotationsForBuild || [], buildOptions);
    // Blocks (Features/blocks): prototypes built off-scene with the SAME
    // options, then cloned into the block instances loaded just above.
    threedEditor.loadBlockDefinitions?.(
      { definitions: blockDefinitionsForBuild, baseMaps: blocksBaseMaps ?? [] },
      buildOptions
    );
    // The scene's annotation objects just changed: resync the drawing snap /
    // face-detection index. Deterministic counterpart of the 350 ms
    // post-commit bump in useDrawingPointerHandlers, which loses the race
    // when the liveQuery → resolve → load pipeline takes longer (a freshly
    // committed face's edges then silently never became snappable). The
    // rebuild itself only runs while the 3D drawing mode is active.
    dispatch(bumpSnapIndexEpoch());
    // Basemap groups are guaranteed to exist here (ensureBaseMapLoaded above):
    // re-run the child effects that attach objects to them (labels, cotes) —
    // on a fresh load landing directly on 3D their first run came too early.
    dispatch(bumpAnnotationsLoadTick());
  }, [
    rendererIsReady,
    isActiveViewer,
    annotations,
    annotationsForThreed,
    annotationsForBuild,
    threedEditor,
    disableOpacity,
    antiAliasingShrink,
    realisticShading,
    photorealShading,
    aquarelleShading,
    revolutionSectionKey,
    revolutionSectionFill,
    circleSegmentationKey,
    extraBaseMapIds,
    axisOnlyBaseMapIdSet,
    chipExtraBaseMapIds,
    baseMaps,
    mainBaseMap,
    gridPinned,
    gridDessin,
    blockDefinitionsForBuild,
    blocksBaseMaps,
  ]);

  return annotationsForThreed;
}
