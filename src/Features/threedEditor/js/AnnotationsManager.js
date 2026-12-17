import { DoubleSide, Vector2 } from "three";

import createAnnotationObject3D from "./utilsAnnotationsManager/createAnnotationObject3D";
import createPhotoPlanObject3D from "./utilsAnnotationsManager/createPhotoPlanObject3D";
import diffAnnotationsForBuild, {
  getBuildEpochKey,
} from "./utilsAnnotationsManager/diffAnnotationsForBuild";
import createMeshCellLabelSprite from "./utilsAnnotationsManager/createMeshCellLabelSprite";
import subtractAnnotationGeometries from "./utilsAnnotationsManager/subtractAnnotationGeometries";
import buildAnnotationSolidObjectsAsync from "./utilsAnnotationsManager/buildAnnotationSolidObjectsAsync";
import getSolidMeshFromObject3D, {
  getSolidMeshesFromObject3D,
} from "./utilsAnnotationsManager/getSolidMeshFromObject3D";
import isHollowSubtractionHost from "Features/annotations/utils/isHollowSubtractionHost";
import getBaseMapForRender from "./utilsAnnotationsManager/getBaseMapForRender";
import createBaseMapFrameGroup from "./utilsAnnotationsManager/createBaseMapFrameGroup";
import refreshRevolutionSectionMarkers from "./utilsAnnotationsManager/refreshRevolutionSectionMarkers";
import applyWireframeSettings from "./utilsAnnotationsManager/applyWireframeSettings";
import applyHatchFill from "./utilsAnnotationsManager/applyHatchFill";
import applySurfaceCuts from "./utilsAnnotationsManager/applySurfaceCuts";

import applyWorldBoxUVs from "Features/photorealRender/utils/applyWorldBoxUVs";
import { applyLegendBoxUVs } from "./utilsAnnotationsManager/legendPatternMaterial";
import ensureMaterial3dMaps from "Features/photorealRender/utils/ensureMaterial3dMaps";
import { applySketchEdges } from "./postfx/aquarelleMaterials";
import { DEFAULT_CREASE_THRESHOLD_DEG } from "Features/threedEditor/utils/getGridEdgeThresholdDeg";
import { isBaseMapVectorAnnotation } from "Features/vectorImport/utils/vectorImportSource";

// Read-only objects are skipped by the raycaster.
const NO_RAYCAST = () => {};

export default class AnnotationsManager {
  constructor({ sceneManager }) {
    this.sceneManager = sceneManager;
    this.scene = sceneManager.scene;
    this.annotationsObjectsMap = {};
    this._annotationReadyCallbacks = new Set();
    // "Wireframe" 3D view settings (black grid-edge lines): visibility +
    // EdgesGeometry dihedral threshold (getGridEdgeThresholdDeg). The
    // threshold is handed to the builders (options.gridEdgeThresholdDeg) so
    // the lines come out right on the first build; finishRoot re-applies the
    // current settings on every (re)build, async load and post-carve (a
    // no-op when the applied threshold matches), and setWireframeSettings
    // syncs live changes.
    this.wireframeSettings = {
      visible: true,
      thresholdDeg: DEFAULT_CREASE_THRESHOLD_DEG,
    };
    // Build provenance for the incremental diff: id -> { sourceRef (the
    // resolved annotation the object was built from — reference-stable across
    // runs thanks to stabilizeAnnotationsIdentity), epochKey (build options),
    // baseMapKey (registry metrics the geometry was projected with) }.
    this._buildStateById = new Map();
    // Annotations whose async CSG carve (subtractions / glued openings) is
    // still running: id -> token of the build that started it. Their object
    // is notified "ready" twice — uncarved right away, carved later — and
    // geometry readers (painted parts re-sync, un-shrink wait) must wait
    // for the second one.
    this._carveTokens = new Map();
  }

  // True while the object of `id` still awaits its CSG carve (see
  // _carveTokens): its displayed geometry is not the final one yet.
  isCarvePending(id) {
    return this._carveTokens.has(id);
  }

  // Live sync of the "Wireframe" 3D view settings (see PanelThreedProperties):
  // applies to every built annotation object; newly built / carved objects get
  // the stored settings through finishRoot.
  setWireframeSettings(settings) {
    this.wireframeSettings = { ...this.wireframeSettings, ...settings };
    Object.values(this.annotationsObjectsMap).forEach((root) =>
      applyWireframeSettings(root, this.wireframeSettings)
    );
    this.sceneManager.requestRender();
  }

  // Key of the basemap metrics an annotation was built against. The resolved
  // annotation identity does not cover the registry entry (orientation, a
  // late-set meterByPx), so it is tracked separately. Mirrors the
  // baseMapForRender fields computed in _createAnnotationsObjectsCore.
  _getAnnotationBaseMapKey(annotation) {
    // Photo-plan reconstructions have no baseMap group: the build frame is
    // the photoPlan's world pose (a recalibration also changes _photoPlan3D,
    // hence the annotation identity — this key is belt and braces).
    if (annotation._photoPlan3D?.pose) {
      const { origin, uDir } = annotation._photoPlan3D.pose;
      return ["photoPlan", origin.x, origin.y, origin.z, uDir.x, uDir.z].join(
        ":"
      );
    }
    const baseMap =
      this.sceneManager.imagesManager.baseMapsMap[annotation.baseMapId];
    if (!baseMap) return null;
    const { imageWidth, imageHeight, meterByPx, orientation } =
      getBaseMapForRender(baseMap);
    return [imageWidth, imageHeight, meterByPx, orientation || ""].join(":");
  }

  // Split an incoming emission into { toCreate, toRemove } against the built
  // scene — unchanged annotations keep their existing Object3D untouched.
  diffAnnotations(annotations, options) {
    return diffAnnotationsForBuild({
      annotations,
      buildStateById: this._buildStateById,
      epochKey: getBuildEpochKey(options),
      getBaseMapKey: (a) => this._getAnnotationBaseMapKey(a),
    });
  }

  // The resolved annotation the current object of `id` was built from (null
  // when none is built). Its reference changes exactly when the annotation's
  // resolved content does (see diffAnnotations), so a tool holding a ghost
  // over a pending write can tell the rebuild carrying that write from the
  // unrelated ones (render mode switch, async carve).
  getAnnotationSource(id) {
    const state = this._buildStateById.get(id);
    // A failed build left no object behind (see createAnnotationsObjects).
    if (!state || state.failed) return null;
    return state.sourceRef ?? null;
  }

  // The loader options of the last createAnnotationsObjects pass (shrink
  // toggle, shading…): what the displayed objects were built with. For the
  // tools that must reproduce a displayed value outside the build pipeline
  // (getAnnotationVerticalLift of a face handle / an editable mesh).
  getBuildOptions() {
    return this._buildOptions ?? null;
  }

  // Subscribe to "annotation ready" notifications. The callback receives the
  // ready ids as an ARRAY: the whole batch for a bulk createAnnotationsObjects
  // pass, a single id for async completions (GLB load, CSG carve) — so
  // full-scene subscribers (clipping reapply, full renders) pay once per load
  // instead of once per annotation. Returns an unsubscribe function.
  subscribeAnnotationReady(callback) {
    this._annotationReadyCallbacks.add(callback);
    return () => this._annotationReadyCallbacks.delete(callback);
  }

  _notifyAnnotationReady(id) {
    // Inside a bulk create, buffer: createAnnotationsObjects flushes once
    // with every created id after the loop.
    if (this._bulkReadyIds) {
      this._bulkReadyIds.add(id);
      return;
    }
    this._notifyAnnotationsReady([id]);
  }

  _notifyAnnotationsReady(ids) {
    this._annotationReadyCallbacks.forEach((cb) => {
      try {
        cb(ids);
      } catch (e) {
        console.error(
          "[AnnotationsManager] annotation-ready listener threw",
          e
        );
      }
    });
  }

  createAnnotationsObjects(annotations, options) {
    if (!annotations) return;
    // Buffer the per-annotation ready notifications for the whole pass —
    // subscribers doing full-scene work must run once per load, not once per
    // annotation (O(N²) wall clock at hundreds of shapes). Async completions
    // (GLB, carve) land after this returns and flow through the single-id
    // path. finally: a throw mid-loop must not leave the buffer armed.
    const isOuterBulk = !this._bulkReadyIds;
    if (isOuterBulk) this._bulkReadyIds = new Set();
    try {
      this._createAnnotationsObjectsCore(annotations, options);
    } finally {
      if (isOuterBulk) {
        const ids = [...this._bulkReadyIds];
        this._bulkReadyIds = null;
        if (ids.length) this._notifyAnnotationsReady(ids);
      }
    }
  }

  _createAnnotationsObjectsCore(annotations, options) {
    this._buildOptions = options ?? null;
    const epochKey = getBuildEpochKey(options);

    // Canvas pixel size, needed by screen-space fat lines (LineMaterial) such as
    // the POINT vertical "trait". Captured at build time, mirroring
    // DrawingOverlayThreed.getCanvasResolution.
    const dom = this.sceneManager.renderer?.domElement;
    const resolution = dom
      ? new Vector2(dom.clientWidth, dom.clientHeight)
      : new Vector2(1, 1);

    // Per-root finishing pass for the realistic render modes. Grid / gizmos /
    // lines / hover overlays never get the flags. Re-run on async loads (GLB /
    // profile sweeps) and after a CSG carve so late children / swapped
    // geometry are covered too.
    // - castShadow: REALISTIC + PHOTOREAL (only PHOTOREAL enables the shadow
    //   map, so it stays inert in REALISTIC) — never for an annotation left
    //   out of a solo (`_soloDimmed`: translucent or wireframe, its shadow
    //   would read as a solid).
    // - receiveShadow: PHOTOREAL only — annotation-on-annotation shadows are
    //   a large part of the archviz look (the basemap keeps its ShadowMaterial
    //   catcher, see RenderModeManager).
    // - world-box UVs: meshes whose material3d preset is textured (the flag is
    //   set synchronously at material creation); the carve strips the uv
    //   attribute, so the post-carve call re-projects it.
    const applyShadowFlags = (root, annotation) => {
      if (!options?.realisticShading || !root) return;
      const castShadow = !annotation?._soloDimmed;
      root.traverse?.((child) => {
        if (
          !child.isMesh ||
          child.userData?.isHoverOverlay ||
          child.userData?.isDecor
        )
          return;
        child.castShadow = castShadow;
        if (options?.photorealShading) child.receiveShadow = true;
        if (child.material?.userData?.material3dNeedsBoxUvs) {
          applyWorldBoxUVs(child);
          // Covers material clones created before the async textures landed
          // (e.g. the ramp-surface clone) — no-op once maps are attached.
          ensureMaterial3dMaps(child.material, () =>
            this.sceneManager.renderScene()
          );
        }
      });
    };

    // AQUARELLE ink edges follow the same per-root finishing lifecycle as the
    // shadow flags: rebuilt from the CURRENT geometry on async loads and
    // after a CSG carve, so the lines always match the displayed mesh.
    // Hatched fills (band + lines) are derived from the CURRENT solid
    // geometry too, and come first: the passes below must see their meshes.
    const finishRoot = (root, annotation) => {
      applyHatchFill(root, { resolution });
      applyShadowFlags(root, annotation);
      // legend textures (annotation._legend): world-scale UVs, every mode
      applyLegendBoxUVs(root);
      if (options?.aquarelleShading) applySketchEdges(root, { resolution });
      applyWireframeSettings(root, this.wireframeSettings);
      // Imported vectors of a base map (Features/vectorImport) are read-only:
      // out of every pick ray (selection, hover, move, hide, brushes…) and
      // of the lasso (`isReadOnlyVector`, MainThreedEditor). Here so late
      // children are covered too.
      if (isBaseMapVectorAnnotation(annotation) && root) {
        root.userData.isReadOnlyVector = true;
        root.traverse?.((child) => {
          child.raycast = NO_RAYCAST;
        });
      }
    };

    const buildOne = (annotation) => {
      // Photo-baseMap annotations attached to a calibrated photoPlan: built
      // in the plane's own world frame (posed wrapper Group) and added to
      // the scene root — photo baseMaps have no group in the scene, so the
      // generic path below would (rightly) bail on them.
      if (annotation._photoPlan3D) {
        const object = createPhotoPlanObject3D(annotation, {
          ...options,
          resolution,
        });
        if (!object) return;
        finishRoot(object, annotation);
        this.annotationsObjectsMap[annotation.id] = object;
        this._buildStateById.set(annotation.id, {
          sourceRef: annotation,
          epochKey,
          baseMapKey: this._getAnnotationBaseMapKey(annotation),
        });
        object.userData.baseMapId = annotation.baseMapId;
        object.userData.soloDimmed = Boolean(annotation._soloDimmed);
        this.scene.add(object);
        this._notifyAnnotationReady(annotation.id);
        return;
      }

      const baseMap =
        this.sceneManager.imagesManager.baseMapsMap[annotation.baseMapId];
      if (!baseMap) return;

      // Position/rotation are carried by the parent basemap Group; this only
      // holds the metrics needed to project pixel coords into the
      // basemap-local meter frame (see getBaseMapForRender).
      const baseMapForRender = getBaseMapForRender(baseMap);

      // Surface hosts cut by « Découpe horizontale / verticale »
      // (annotation.surfaceCuts): the displayed solid is partitioned into
      // pieces BEFORE the finishing passes, on every (re)build — initial,
      // async load, post-carve (see applySurfaceCuts).
      const finishHostRoot = (root) => {
        if (!root) return;
        applySurfaceCuts(root, annotation, baseMapForRender);
        finishRoot(root, annotation);
      };

      const object = createAnnotationObject3D(annotation, baseMapForRender, {
        ...options,
        resolution,
        gridEdgeThresholdDeg: this.wireframeSettings.thresholdDeg,
        onAsyncLoaded: () => {
          // Late-arriving children (GLB scene, async profile sweep) — the map
          // holds the current root (it may have been swapped by a carve).
          // Coalesced render: many GLBs resolving in one frame = one draw.
          finishHostRoot(this.annotationsObjectsMap[annotation.id]);
          this.sceneManager.requestRender();
          this._notifyAnnotationReady(annotation.id);
        },
      });
      if (!object) return;
      finishHostRoot(object);

      // Mesh cells carry an in-scene card (name + surface). Only cells reach
      // this builder when "Afficher les mailles" is on, so keying off
      // `isMeshCell` is enough — no extra toggle. Attached as a child of the
      // cell object so it inherits the basemap group transform and is freed by
      // the cleanup traverse in deleteAllAnnotationsObjects (texture disposed
      // via the sprite's userData.dispose hook).
      if (annotation.isMeshCell) {
        const label = createMeshCellLabelSprite(annotation, baseMapForRender);
        if (label) object.add(label);
      }

      // 3D subtraction: carve the source mesh with each target's derived solid.
      // Targets come from `subtractionTargets` (resolved annotations attached by
      // useAnnotationsV2 BEFORE the hidden-filter), so a subtraction is kept even
      // when the target's template is hidden. Each target is built with ITS OWN
      // basemap metrics and attached to ITS OWN basemap group, so a target
      // living on another base map lands at its true world place and scale —
      // subtractAnnotationGeometries reads every operand through matrixWorld, so
      // the operands share a frame whatever their parents. They are removed
      // after the carve (they keep rendering as their own annotations only when
      // visible).
      // Glued openings (relAnnotationOpenings, resolved by useAnnotationsV2 as
      // `annotation.openings` BEFORE the hidden filter) pierce the host mesh
      // too: each opening becomes a band solid — width along the wall ×
      // strokeWidth thickness × opening height — subtracted like a regular
      // target, even when the opening's template is hidden in 2D.
      const openingSolids = (annotation.openings || [])
        .filter((o) => o?.points?.length === 2 && Number(o.height) > 0)
        .map((o) => ({
          id: `opening-solid-${o.id}`,
          type: "POLYLINE",
          points: o.points,
          // Slightly thicker than the stored band so the boolean fully
          // pierces the wall instead of leaving coplanar CSG faces.
          strokeWidth: (Number(o.strokeWidth) || 20) * 1.2,
          strokeWidthUnit: o.strokeWidthUnit ?? "CM",
          height: o.height,
          // Opening base at its own allège height when set (same absolute
          // Z frame as the rendered opening band), else at the host's base.
          offsetZ: o.offsetZ ?? annotation.offsetZ ?? 0,
          baseMapId: annotation.baseMapId,
        }));

      const subtractionTargets = [
        ...(annotation.subtractionTargets || []),
        ...openingSolids,
      ];
      // A carve started by a previous build of this id no longer stands
      // for the object built here.
      this._carveTokens.delete(annotation.id);
      // No solid to carve when the solo "Affichage 3D" hides the surface
      // (edges only): the edge lines are not interrupted by the openings.
      const hasSolidToCarve = annotation._view3d?.surface !== false;
      if (subtractionTargets.length > 0 && hasSolidToCarve) {
        const carveToken = {};
        this._carveTokens.set(annotation.id, carveToken);
        // Ends the pending state of THIS build's carve (false when a newer
        // build or a removal took the id over meanwhile).
        const endCarve = () => {
          if (this._carveTokens.get(annotation.id) !== carveToken) return false;
          this._carveTokens.delete(annotation.id);
          return true;
        };
        let carveNotified = false;
        (async () => {
          try {
            // Each target keeps its own basemap metrics: reusing the source's
            // would build a cross-basemap target at the wrong scale and offset.
            // `_baseMapForRender` / `_baseMapTransform` are attached upstream by
            // useAnnotationsV2 — imagesManager only knows the base maps LOADED
            // in the scene, and a cross-base-map target usually lives on a map
            // that is not displayed in 3D.
            const targetsWithBaseMap = subtractionTargets.map(
              (targetAnnotation) => {
                const targetBaseMap =
                  this.sceneManager.imagesManager.baseMapsMap[
                    targetAnnotation.baseMapId
                  ];
                return {
                  annotation: targetAnnotation,
                  baseMapId: targetAnnotation.baseMapId,
                  transform: targetAnnotation._baseMapTransform ?? null,
                  forRender:
                    targetAnnotation._baseMapForRender ??
                    getBaseMapForRender(targetBaseMap) ??
                    baseMapForRender,
                };
              }
            );

            // The operands take the host's shrink state: an un-shrunk host
            // (painted / converted, `_noAntiAliasingShrink`) carved by
            // shrunk operands would no longer be pierced by the openings of
            // a thin wall (operand half-width 0.6·W − 10 mm < 0.5·W).
            const operandOptions = annotation._noAntiAliasingShrink
              ? { ...options, antiAliasingShrink: false }
              : options;
            const targetObjects = (
              await Promise.all(
                targetsWithBaseMap.map(async (t) => {
                  const objects = await buildAnnotationSolidObjectsAsync(
                    t.annotation,
                    t.forRender,
                    operandOptions
                  );
                  // Carry the owning basemap so each solid can be attached to
                  // its own group below.
                  return (objects ?? []).filter(Boolean).map((o) => ({
                    object: o,
                    baseMapId: t.baseMapId,
                    transform: t.transform,
                  }));
                })
              )
            ).flat();
            if (targetObjects.length === 0) return;
            // Skip if the source object was meanwhile replaced/removed.
            if (this.annotationsObjectsMap[annotation.id] !== object) return;

            // A source without a solid mesh (decoration only) has nothing to
            // carve.
            const carveTarget = object;
            if (!getSolidMeshFromObject3D(object)) return;

            // Attach each target solid to ITS OWN basemap frame, so a target
            // from another base map carries that map's pose. The CSG reads
            // matrixWorld on both sides, so the operands share a frame; the
            // scene-wide updateMatrixWorld makes every branch current.
            //
            // The real basemap group is used when that map is displayed in 3D;
            // otherwise a throwaway posed Group stands in for it, so the carve
            // never depends on what the user happens to be displaying.
            const sourceParent = carveTarget.parent ?? this.scene;
            const tempFrames = [];
            const targetObjects3D = targetObjects.map(
              ({ object: o, baseMapId, transform }) => {
                const isForeign =
                  baseMapId && baseMapId !== annotation.baseMapId;
                if (!isForeign) {
                  sourceParent.add(o);
                  return o;
                }
                const group =
                  this.sceneManager.imagesManager.getGroup(baseMapId);
                if (group) {
                  group.add(o);
                  return o;
                }
                if (transform) {
                  const frame = createBaseMapFrameGroup(transform);
                  frame.add(o);
                  this.scene.add(frame);
                  tempFrames.push(frame);
                  return o;
                }
                // No pose available at all: better to skip than to carve at the
                // wrong place.
                return null;
              }
            );
            const builtOperands = targetObjects3D.filter(Boolean);
            this.scene.updateMatrixWorld(true);

            // Open-surface sources (inline-extrusion sheets, PX polyline
            // walls, lathe REVOLUTION shells, an OPEN
            // mesh3d sheet) must use a hollow subtraction so
            // the boolean only clips the surface and doesn't add the target's
            // cap faces (stray triangles in the source material). A SOLID
            // revolution or a closed mesh3d (a face pulled into a box) is a
            // closed volume: regular subtraction, cut faces included. A mesh
            // host has no shape3D any more (cleared at its conversion), so
            // its closure is read from the stored faces.
            // A flat POLYGON (no height) is a one-face sheet too: a cutter
            // resting on it cuts its footprint out. One shared rule
            // (isHollowSubtractionHost) with the contact detection.
            const hollow = isHollowSubtractionHost(annotation);
            // An operand resting ON a face of a solid host (a volume, or
            // the wafer of a flat polygon, which never carves a volume)
            // opens that face: subtractAnnotationGeometries tags the carved
            // mesh `hasOpenedFace`.
            subtractAnnotationGeometries(carveTarget, builtOperands, {
              hollow,
              rebuildEdges: true,
              gridEdgeThresholdDeg: this.wireframeSettings.thresholdDeg,
            });
            if (
              !hollow &&
              getSolidMeshesFromObject3D(carveTarget).some(
                (mesh) => mesh.userData?.hasOpenedFace
              )
            ) {
              // The solid is now open: its inner faces show through the hole.
              getSolidMeshesFromObject3D(carveTarget).forEach((mesh) => {
                const materials = Array.isArray(mesh.material)
                  ? mesh.material
                  : [mesh.material];
                materials.forEach((material) => {
                  if (!material || material.side === DoubleSide) return;
                  material.side = DoubleSide;
                  material.needsUpdate = true;
                });
              });
            }

            builtOperands.forEach((o) => {
              o.parent?.remove(o);
              o.traverse?.((child) => {
                if (child.geometry) child.geometry.dispose();
                if (child.material) child.material.dispose();
              });
            });
            // Stand-in frames for base maps absent from the scene.
            tempFrames.forEach((f) => this.scene.remove(f));

            // Partial-revolution boundary lines were built from the analytic
            // profile; re-derive them from the carved geometry so openings
            // intercepted by the section plane interrupt the ink trace.
            refreshRevolutionSectionMarkers(
              this.annotationsObjectsMap[annotation.id]
            );

            // The carve may have swapped in a freshly-built source object.
            finishHostRoot(this.annotationsObjectsMap[annotation.id]);
            this.sceneManager.requestRender();
            // Not pending any more BEFORE the listeners run: they read the
            // final geometry.
            endCarve();
            carveNotified = true;
            this._notifyAnnotationReady(annotation.id);
          } catch (e) {
            console.error("[AnnotationsManager] subtraction carve failed", e);
          } finally {
            // Early exit (no operand built) or failure: the object stays
            // as displayed — tell the waiting readers it is final.
            if (
              endCarve() &&
              !carveNotified &&
              this.annotationsObjectsMap[annotation.id]
            ) {
              this._notifyAnnotationReady(annotation.id);
            }
          }
        })();
      }

      this.annotationsObjectsMap[annotation.id] = object;
      // Build provenance consumed by diffAnnotations — the async carve may
      // later swap the object in the map, but it derives from the same
      // resolved annotation, so the provenance stays valid.
      this._buildStateById.set(annotation.id, {
        sourceRef: annotation,
        epochKey,
        baseMapKey: this._getAnnotationBaseMapKey(annotation),
      });
      // Remember the owning basemap so the display controller can tell main vs
      // other-basemap annotations apart (per-basemap NORMAL/DIMMED rendering).
      if (object) {
        if (!object.userData) object.userData = {};
        object.userData.baseMapId = annotation.baseMapId;
        // Solo mode (3D): non-soloed annotations are tagged by useAnnotationsV2
        // so ThreedSelectionDimmer renders them translucent.
        object.userData.soloDimmed = Boolean(annotation._soloDimmed);
      }
      // Attach to the basemap's group so transforms applied to the basemap
      // (translate/rotate from the BASEMAP_POSITION editor mode) propagate to
      // the annotations for free.
      // An annotation of an offset zone (Features/offsetZones) — and the zone
      // itself — goes in the zone group, a child of the basemap group
      // shifted along its normal: moving the zone never rebuilds it.
      const group =
        this.sceneManager.imagesManager.getAnnotationParentGroup(annotation);
      (group ?? this.scene).add(object);
      this._notifyAnnotationReady(annotation.id);
    };

    // One annotation whose build throws (corrupt geometry…) must not take the
    // rest of the pass down with it: it is skipped and reported by name. Its
    // provenance is recorded as `failed` so the diff does not retry (and
    // report) it on every emission — only once its resolved content changes.
    annotations.forEach((annotation) => {
      try {
        buildOne(annotation);
      } catch (e) {
        console.error(
          "[AnnotationsManager] annotation build failed",
          {
            id: annotation?.id,
            type: annotation?.type,
            label: annotation?.label,
          },
          e
        );
        if (!annotation?.id) return;
        // Nothing half-built stays behind (the changed ids were disposed
        // before the pass, so an object registered here is this build's).
        this._disposeAnnotationObject(
          this.annotationsObjectsMap[annotation.id]
        );
        delete this.annotationsObjectsMap[annotation.id];
        this._carveTokens.delete(annotation.id);
        this._buildStateById.set(annotation.id, {
          sourceRef: annotation,
          epochKey,
          baseMapKey: this._getAnnotationBaseMapKey(annotation),
          failed: true,
        });
      }
    });
  }

  _disposeAnnotationObject(object) {
    if (!object) return;
    // Custom cleanup hook (`userData.dispose`). Run BEFORE GPU-resource
    // disposal so the callback can still touch the object if needed.
    object.traverse?.((child) => {
      try {
        child.userData?.dispose?.();
      } catch (e) {
        console.error("[AnnotationsManager] dispose hook threw", e);
      }
    });
    // The parent is the basemap group when it exists, the scene otherwise.
    object.parent?.remove(object);
    object.traverse?.((child) => {
      // Clones of a block prototype (BlocksManager) share their geometry and
      // material with it and with every other instance: never disposed here.
      if (child.userData?.sharedBlockResources) return;
      if (child.geometry) child.geometry.dispose();
      if (child.material) child.material.dispose();
    });
  }

  deleteAnnotationsObjects(ids) {
    ids.forEach((id) => {
      this._disposeAnnotationObject(this.annotationsObjectsMap[id]);
      delete this.annotationsObjectsMap[id];
      this._buildStateById.delete(id);
      this._carveTokens.delete(id);
    });
  }

  deleteAllAnnotationsObjects() {
    this.deleteAnnotationsObjects(Object.keys(this.annotationsObjectsMap));
    this._buildStateById.clear();
    this._carveTokens.clear();
  }
}
