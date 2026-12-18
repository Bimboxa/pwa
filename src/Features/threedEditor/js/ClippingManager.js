import { Box3, Object3D, Plane, PlaneHelper, Vector3 } from "three";
import { TransformControls } from "three/examples/jsm/controls/TransformControls.js";

// Single clipping plane for the 3D viewer. Uses LOCAL clipping
// (renderer.localClippingEnabled + material.clippingPlanes) applied ONLY to the
// annotation + basemap meshes — never to the gizmo or the plane helper, so the
// draggable TransformControls gizmo isn't sliced by its own plane.
//
// The plane geometry lives here (three.js side) and is the source of truth,
// mirrored to the panel via subscribe(), exactly like the basemap transform in
// PanelBaseMapPosition3D.
export default class ClippingManager {
  constructor({ sceneManager }) {
    this.sceneManager = sceneManager;

    // Plane normal = the proxy's local +X axis. Default: a vertical cutting
    // plane whose normal points along three.js Z.
    this.plane = new Plane(new Vector3(0, 0, 1), 0);
    // Shared array referenced by every clipped material. Mutating the plane in
    // place keeps the array length at 1, so no shader recompile while dragging.
    this.planes = [this.plane];

    // Planes of their own for some annotations only ({ annotationId:
    // Plane[] }), on top of the global one: the horizontal cut of a
    // revolution axis (ThreedRevolutionAxisHorizontalCuts). Applied whether
    // the global plane is enabled or not.
    this.annotationPlanes = {};

    // Transient section preview (setSectionPreview): while set, it REPLACES
    // the global plane on every material, without touching `enabled`.
    this.sectionPreview = null;

    // Slabs of the base maps used as clipping planes (setBaseMapClips):
    // { planes, getExtraRoots } or null. On top of the global plane, on the
    // annotations and the point clouds only — never on the base map images.
    this.baseMapClip = null;
    this._baseMapClipExtraRoots = [];

    this.enabled = false;
    this.editing = false;
    this.center = new Vector3();

    this.helper = null;
    this.gizmoProxy = null;
    // Two simultaneous gizmos sharing the same proxy: a single-arrow translate
    // gizmo along the plane normal (proxy local +X) and a single-ring rotate
    // gizmo around the vertical axis (world three.js Y). Both are shown at once.
    this.controlsTranslate = null;
    this.controlsRotate = null;
    this.controlsHelperTranslate = null;
    this.controlsHelperRotate = null;

    this._listeners = new Set();
    this._annotationPlanesListeners = new Set();
    this._unsubscribeReady = null;

    // Scratch objects reused per update to avoid per-frame allocation.
    this._normal = new Vector3();
    this._tmp = new Vector3();
  }

  init() {
    if (this.controlsTranslate) return;

    // Plane helper (visual quad). Lies on the plane, so it follows it for free
    // at render time. Tagged so material walks never touch it.
    this.helper = new PlaneHelper(this.plane, 10, 0xffaa00);
    this.helper.visible = false;
    this.helper.userData.isClipHelper = true;
    this.sceneManager.scene.add(this.helper);

    // Proxy the gizmos attach to. Its local +X axis is the plane normal.
    // Default orientation: normal along three.js Z (vertical cutting plane).
    this.gizmoProxy = new Object3D();
    this._setDefaultOrientation();
    this.sceneManager.scene.add(this.gizmoProxy);

    const camera = this.sceneManager.camera;
    const domElement = this.sceneManager.renderer.domElement;

    // Translate gizmo: a single arrow along the plane normal. Local space so
    // the X handle follows the proxy's rotated +X (the normal); only X shown.
    this.controlsTranslate = new TransformControls(camera, domElement);
    this.controlsTranslate.setMode("translate");
    this.controlsTranslate.setSpace("local");
    this.controlsTranslate.setSize(0.8);
    this.controlsTranslate.showX = true;
    this.controlsTranslate.showY = false;
    this.controlsTranslate.showZ = false;
    this.controlsTranslate.visible = false;
    this.controlsTranslate.enabled = false;

    // Rotate gizmo: a single ring around the vertical axis. World space so the
    // Y handle is the scene's vertical (three.js Y), independent of the proxy's
    // current orientation; only Y shown.
    this.controlsRotate = new TransformControls(camera, domElement);
    this.controlsRotate.setMode("rotate");
    this.controlsRotate.setSpace("world");
    this.controlsRotate.setSize(1);
    this.controlsRotate.showX = false;
    this.controlsRotate.showY = true;
    this.controlsRotate.showZ = false;
    this.controlsRotate.visible = false;
    this.controlsRotate.enabled = false;

    this.controlsHelperTranslate = this._addControls(this.controlsTranslate);
    this.controlsHelperRotate = this._addControls(this.controlsRotate);

    // Re-clip annotations recreated after the first enable (incl. async GLBs).
    const annotationsManager = this.sceneManager.annotationsManager;
    if (annotationsManager?.subscribeAnnotationReady) {
      this._unsubscribeReady = annotationsManager.subscribeAnnotationReady(() =>
        this.reapply()
      );
    }
  }

  // Add one TransformControls' helper to the scene and wire the shared event
  // handlers (orbit lock on drag, plane sync + redraw on change). Returns the
  // helper object added to the scene.
  _addControls(controls) {
    const helper =
      typeof controls.getHelper === "function"
        ? controls.getHelper()
        : controls;
    // Tag so scene exporters / material walks prune the gizmo subtree.
    helper.userData.isGizmo = true;
    this.sceneManager.scene.add(helper);

    // Don't orbit the camera while dragging the gizmo.
    controls.addEventListener("dragging-changed", (event) => {
      const orbit = this.sceneManager.controlsManager?.orbitControls;
      if (orbit) orbit.enabled = !event.value;
    });

    controls.addEventListener("objectChange", () => {
      this._updatePlaneFromProxy();
      this._notify();
      this.sceneManager.renderScene();
    });

    controls.addEventListener("change", () => {
      this.sceneManager.renderScene();
    });

    return helper;
  }

  // Orient the proxy so its local +X (the plane normal) points along three.js
  // Z — the default vertical cutting plane.
  _setDefaultOrientation() {
    this.gizmoProxy.quaternion.setFromUnitVectors(
      new Vector3(1, 0, 0),
      new Vector3(0, 0, 1)
    );
  }

  // Center the plane on the scene contents and size the helper. Called the
  // first time clipping is enabled.
  ensureCreated() {
    const box = this._computeSceneBox();
    if (box) {
      box.getCenter(this.center);
      const size = new Vector3();
      box.getSize(size);
      const helperSize = Math.max(size.x, size.y, size.z, 1) * 1.5;
      if (this.helper) this.helper.size = helperSize;
    } else {
      this.center.set(0, 0, 0);
      if (this.helper) this.helper.size = 10;
    }
    // Place the proxy at the center with default (vertical, +Z normal)
    // orientation, then sync the plane. Called on every enable, so deleting
    // then re-creating the plane fully resets position and orientation.
    this.gizmoProxy.position.copy(this.center);
    this._setDefaultOrientation();
    this._updatePlaneFromProxy();
  }

  setEnabled(enabled) {
    this.enabled = enabled;
    this._applyMaterials(enabled);
    // The PlaneHelper quad is only shown while EDITING the plane (gizmo mode).
    // When merely active we want just the cut "imprint" on the meshes (the
    // section contour) + the visible meshes, not the translucent plane overlay.
    if (this.helper) this.helper.visible = enabled && this.editing;
    // Draw/clear the cut contour + feed the dimension snap.
    this.sceneManager.sectionContourManager?.setEnabled(enabled);
    this.sceneManager.renderScene();
  }

  setEditing(editing) {
    if (!this.controlsTranslate) return;
    this.editing = editing;
    const both = [this.controlsTranslate, this.controlsRotate];
    if (editing) {
      both.forEach((c) => {
        c.attach(this.gizmoProxy);
        c.enabled = true;
        c.visible = true;
      });
    } else {
      both.forEach((c) => {
        c.detach();
        c.enabled = false;
        c.visible = false;
      });
    }
    // Show the PlaneHelper quad only while editing (alongside the gizmos).
    if (this.helper) this.helper.visible = this.enabled && editing;
    this.sceneManager.renderScene();
  }

  // "X" | "Y" | "Z" in USER convention (Z = vertical, CAD-style). The codebase
  // swaps three.js Y and Z (see userCoords.js), so user Z → three.js Y and
  // user Y → three.js Z. Orient the proxy so its +X axis (the normal) points
  // along the chosen world axis, keeping it on the same coplanar point.
  setAxis(axis) {
    const target =
      axis === "Z"
        ? new Vector3(0, 1, 0) // user Z (vertical) → three.js Y
        : axis === "Y"
          ? new Vector3(0, 0, 1) // user Y → three.js Z
          : new Vector3(1, 0, 0); // user X → three.js X
    this.gizmoProxy.quaternion.setFromUnitVectors(new Vector3(1, 0, 0), target);
    this._updatePlaneFromProxy();
    this._notify();
    this.sceneManager.renderScene();
  }

  // Orient + position the plane from an arbitrary world-space normal and a
  // coplanar point (three.js coords). Used to drive the cut plane from a 2D
  // segment drawn on the baseMap (top view). Same proxy convention as setAxis:
  // the proxy's local +X axis is the plane normal.
  setFromWorldNormalAndPoint(normal, point) {
    if (!this.gizmoProxy) return;
    const n = normal.clone().normalize();
    this.gizmoProxy.quaternion.setFromUnitVectors(new Vector3(1, 0, 0), n);
    this.gizmoProxy.position.copy(point);
    this._updatePlaneFromProxy();
    this._notify();
    this.sceneManager.renderScene();
  }

  // Flip the normal: 180° turn of the proxy about its local +Y, so +X → -X.
  flip() {
    this.gizmoProxy.rotateY(Math.PI);
    this._updatePlaneFromProxy();
    this._notify();
    this.sceneManager.renderScene();
  }

  // Signed distance of the plane from the scene center along the current normal.
  setDistance(d) {
    this._currentNormal(this._normal);
    this.gizmoProxy.position.copy(this.center).addScaledVector(this._normal, d);
    this._updatePlaneFromProxy();
    this._notify();
    this.sceneManager.renderScene();
  }

  getDistance() {
    this._currentNormal(this._normal);
    this._tmp.copy(this.gizmoProxy.position).sub(this.center);
    return this._tmp.dot(this._normal);
  }

  // Half the helper extent — enough to sweep the plane across the whole model.
  getMaxDistance() {
    return (this.helper?.size || 20) / 2;
  }

  reset() {
    this.gizmoProxy.position.copy(this.center);
    this._setDefaultOrientation();
    this._updatePlaneFromProxy();
    this._notify();
    this.sceneManager.renderScene();
  }

  // Per-annotation planes ({ annotationId: Plane[] }, see the constructor).
  // The planes may then be mutated in place (drag) without another call.
  setAnnotationPlanes(planesByAnnotationId) {
    this.annotationPlanes = planesByAnnotationId || {};
    this._applyMaterials(this.enabled);
    this._annotationPlanesListeners.forEach((cb) => {
      try {
        cb();
      } catch (e) {
        console.error("[ClippingManager] listener threw", e);
      }
    });
    this.sceneManager.renderScene();
  }

  // Called when the per-annotation planes change (setAnnotationPlanes).
  subscribeAnnotationPlanes(callback) {
    this._annotationPlanesListeners.add(callback);
    return () => this._annotationPlanesListeners.delete(callback);
  }

  hasAnnotationPlanes(annotationId) {
    return Boolean(this.annotationPlanes[annotationId]?.length);
  }

  // Clip one painted part (ThreedMeshPaints object, `userData.isPaintOverlay`)
  // like its host annotation. For an object built or re-tagged after the last
  // material pass.
  applyPaintPlanes(object) {
    if (!object) return;
    this._setPaintPlanes(object, this._getCommonAnnotationPlanes());
  }

  // Transient section preview of a tool (« + fond de plan » of a section
  // mark): { plane, cloudPlanes, extraRoots } or null.
  //   - `plane`: the cut applied to meshes and lines, INSTEAD of the global
  //     plane (which is suspended, not modified, and comes back on null);
  //   - `cloudPlanes`: the planes of the point clouds (THREE.Points) — two
  //     opposite planes keep a slab only;
  //   - `extraRoots`: roots outside the base map groups and the annotations
  //     (the Scan 3D tool's own cloud), clipped like the others.
  // The caller owns the planes and mutates them in place while the tool
  // runs. Nothing is notified: the 2D clipping segment, the plane helper and
  // the section contour ignore the preview.
  setSectionPreview(preview) {
    const previousRoots = this.sectionPreview?.extraRoots ?? [];
    this.sectionPreview = preview?.plane
      ? {
          planes: [preview.plane],
          cloudPlanes: preview.cloudPlanes ?? [preview.plane],
          extraRoots: preview.extraRoots ?? [],
        }
      : null;
    const kept = new Set(this.sectionPreview?.extraRoots ?? []);
    previousRoots
      .filter((root) => !kept.has(root))
      .forEach((root) => this._setRootPlanes(root, null, null));
    this._applyMaterials(this.enabled);
    this.sceneManager.renderScene();
  }

  // Base maps used as clipping planes (« Plan de coupe » of a base map):
  // { planes, getExtraRoots } or null.
  //   - `planes`: every active slab plane (two per base map: in front /
  //     behind), applied to the annotations, to the point clouds and to
  //     the 3D model of a scene base map (GLB scene, scan mesh —
  //     `userData.isScene3dScan`) IN ADDITION to the global plane. Base map
  //     images stay whole;
  //   - `getExtraRoots`: () => roots outside the base map groups and the
  //     annotations (the Scan 3D tool's own cloud), read at each apply.
  // The caller owns the planes. A section preview suspends them.
  setBaseMapClips(clip) {
    this.baseMapClip = clip?.planes?.length
      ? { planes: clip.planes, getExtraRoots: clip.getExtraRoots ?? null }
      : null;
    this._applyMaterials(this.enabled);
    this.sceneManager.renderScene();
  }

  // Active base map slab planes ([] while a section preview replaces them).
  getBaseMapClipPlanes() {
    if (this.sectionPreview) return [];
    return this.baseMapClip?.planes ?? [];
  }

  // Planes clipping the annotations: global plane (when enabled) + base map
  // slabs. null when nothing clips. For the highlight materials swapped in
  // place of the annotation materials (hover / dim / face hover).
  getAnnotationClipPlanes() {
    const clips = this.getBaseMapClipPlanes();
    if (!clips.length) return this.enabled ? this.planes : null;
    return [...(this.enabled ? this.planes : []), ...clips];
  }

  // Re-assign the clipping planes to current geometry (after a reload).
  reapply() {
    if (this.sectionPreview) {
      this._applyMaterials(this.enabled);
      if (this.enabled) this.sceneManager.sectionContourManager?.update();
      return;
    }
    if (this.enabled) {
      this._applyMaterials(true);
      // Annotations may have been recreated —
      // recompute the contour against the new meshes.
      this.sceneManager.sectionContourManager?.update();
    } else if (
      Object.keys(this.annotationPlanes).length > 0 ||
      this.baseMapClip
    ) {
      this._applyMaterials(false);
    }
  }

  subscribe(callback) {
    this._listeners.add(callback);
    return () => this._listeners.delete(callback);
  }

  dispose() {
    if (this._unsubscribeReady) {
      this._unsubscribeReady();
      this._unsubscribeReady = null;
    }
    [this.controlsTranslate, this.controlsRotate].forEach((c) => {
      if (c) {
        c.detach();
        c.dispose?.();
      }
    });
    [this.controlsHelperTranslate, this.controlsHelperRotate].forEach((h) => {
      if (h) this.sceneManager.scene.remove(h);
    });
    if (this.helper) {
      this.sceneManager.scene.remove(this.helper);
      this.helper.dispose?.();
    }
    if (this.gizmoProxy) {
      this.sceneManager.scene.remove(this.gizmoProxy);
    }
    this._listeners.clear();
    this._annotationPlanesListeners.clear();
  }

  ///////////   INTERNAL   ///////////

  _currentNormal(out) {
    // Proxy local +X in world space.
    return out
      .set(1, 0, 0)
      .applyQuaternion(this.gizmoProxy.quaternion)
      .normalize();
  }

  _updatePlaneFromProxy() {
    this.gizmoProxy.updateMatrixWorld();
    this._currentNormal(this._normal);
    this.plane.setFromNormalAndCoplanarPoint(
      this._normal,
      this.gizmoProxy.position
    );
  }

  // Bounding box of the scene content (base map groups + annotations), or
  // null when the scene is empty.
  getSceneBox() {
    return this._computeSceneBox();
  }

  // Union of basemap groups + annotation objects. null when the scene is empty.
  _computeSceneBox() {
    const box = new Box3();
    box.makeEmpty();
    let hasAny = false;

    const addRoot = (root) => {
      if (!root) return;
      const b = new Box3().setFromObject(root);
      if (!b.isEmpty() && isFinite(b.min.x)) {
        box.union(b);
        hasAny = true;
      }
    };

    const images = this.sceneManager.imagesManager?.imagesMap || {};
    Object.values(images).forEach(addRoot);
    const annotations =
      this.sceneManager.annotationsManager?.annotationsObjectsMap || {};
    Object.values(annotations).forEach(addRoot);

    return hasAny ? box : null;
  }

  // Planes shared by every annotation: the section preview alone, else the
  // global plane (when enabled) + the base map slabs. null when nothing clips.
  _getCommonAnnotationPlanes() {
    if (this.sectionPreview) return this.sectionPreview.planes;
    const planes = this.enabled ? this.planes : null;
    const clips = this.getBaseMapClipPlanes();
    return clips.length ? [...(planes || []), ...clips] : planes;
  }

  // A painted part lives in a layer of its base map group, not under its
  // host: it is cut like an annotation (base map slabs included), plus the
  // host's own planes when its materials are its own
  // (`userData.ownClipHostId`, see ThreedMeshPaints) — a material shared
  // with the paints of other hosts cannot carry them.
  _setPaintPlanes(object, commonPlanes) {
    const hostId = object.userData?.hostAnnotationId;
    const own =
      hostId && object.userData?.ownClipHostId === hostId
        ? this.annotationPlanes[hostId]
        : null;
    const planes = own?.length
      ? [...(commonPlanes || []), ...own]
      : commonPlanes;
    object.traverse((child) => this._setObjectPlanes(child, planes, planes));
  }

  // Set (or clear) material.clippingPlanes on annotation + basemap meshes only.
  _applyMaterials(enabled) {
    // A section preview replaces the global plane (see setSectionPreview).
    const preview = this.sectionPreview;
    const planes = preview ? preview.planes : enabled ? this.planes : null;
    // Base map slabs: annotations, clouds and scene models, never the base
    // map images (see setBaseMapClips).
    const clips = this.getBaseMapClipPlanes();
    const withClips = (base) =>
      clips.length ? [...(base || []), ...clips] : base;
    const cloudPlanes = preview ? preview.cloudPlanes : withClips(planes);
    const annotationPlanes = withClips(planes);

    const images = this.sceneManager.imagesManager?.imagesMap || {};
    const annotations =
      this.sceneManager.annotationsManager?.annotationsObjectsMap || {};
    // The annotations are children of the base map groups and carry planes
    // of their own: the group pass leaves them to the annotation pass.
    const annotationRoots = new Set(Object.values(annotations).filter(Boolean));

    // Tool cloud that left the base map slabs (slabs off, preview, tool
    // closed): back to unclipped.
    const clipExtraRoots = clips.length
      ? (this.baseMapClip?.getExtraRoots?.() ?? []).filter(Boolean)
      : [];
    const keptExtraRoots = new Set([
      ...clipExtraRoots,
      ...(preview?.extraRoots ?? []),
    ]);
    this._baseMapClipExtraRoots
      .filter((root) => !keptExtraRoots.has(root))
      .forEach((root) => this._setRootPlanes(root, null, null));
    this._baseMapClipExtraRoots = clipExtraRoots;

    Object.values(images).forEach(
      (group) =>
        group &&
        this._setRootPlanes(
          group,
          planes,
          cloudPlanes,
          annotationRoots,
          annotationPlanes
        )
    );
    Object.entries(annotations).forEach(([id, object]) => {
      if (!object) return;
      const own = this.annotationPlanes[id];
      this._setRootPlanes(
        object,
        own?.length ? [...(annotationPlanes || []), ...own] : annotationPlanes,
        cloudPlanes
      );
    });
    clipExtraRoots.forEach((root) => this._setRootPlanes(root, null, clips));
    (preview?.extraRoots ?? []).forEach(
      (root) => root && this._setRootPlanes(root, planes, cloudPlanes)
    );
  }

  // material.clippingPlanes of every clipped object under `root`: `planes`
  // for meshes and lines, `cloudPlanes` for point clouds. The subtrees of
  // `skipRoots` are left untouched. The painted parts and the scene models
  // (GLB scene, scan mesh) met on the way get `paintPlanes` (the planes
  // common to the annotations: base map slabs included).
  _setRootPlanes(
    root,
    planes,
    cloudPlanes,
    skipRoots = null,
    paintPlanes = planes
  ) {
    const visit = (child) => {
      if (skipRoots?.has(child)) return;
      if (child.userData?.isPaintOverlay) {
        this._setPaintPlanes(child, paintPlanes);
        return;
      }
      this._setObjectPlanes(
        child,
        child.userData?.isScene3dScan ? paintPlanes : planes,
        cloudPlanes
      );
      child.children.forEach(visit);
    };
    visit(root);
  }

  _setObjectPlanes(child, planes, cloudPlanes) {
    // Clip solids (Mesh) AND the black edge outlines / wireframes
    // (Line / LineSegments) — otherwise the cut-away part keeps showing
    // its wireframe. Line materials honor clippingPlanes too. Points are
    // the cloud of a scan base map (PointsMaterial clips per fragment).
    if ((!child.isMesh && !child.isLine && !child.isPoints) || !child.material)
      return;
    // Base maps grid decorations (sheet outline, hit plane) are UI, not
    // content: never sliced by the section plane.
    // Same for the outline of the selected base map.
    if (
      child.userData?.isGridPlaceholder ||
      child.userData?.isBasemapSelectionOutline ||
      // faces / edges of the clip box of a base map (ThreedBaseMapClipBoxes)
      child.userData?.isClipBoxHelper
    )
      return;
    // The Zmap of a scan base map is the relief of its cloud: cut like it.
    const isCloud =
      child.isPoints || child.userData?.kind === "baseMapLocalScanZMap";
    const childPlanes = isCloud ? cloudPlanes : planes;
    const count = childPlanes?.length ?? 0;
    // A child displayed under a state override (dim / solo / hover swap of
    // applyAnnotationMaterialState) keeps its real material in
    // `userData.originalMaterial`: it is cut too, else the object comes back
    // whole as soon as the override is lifted (hover of a dimmed annotation).
    const original = child.userData?.originalMaterial;
    const mats = new Set(
      [child.material, original].flatMap((m) => (Array.isArray(m) ? m : [m]))
    );
    mats.forEach((m) => {
      if (!m?.isMaterial) return;
      const prevCount = m.clippingPlanes?.length ?? 0;
      m.clippingPlanes = childPlanes;
      // A change of the clipping-plane COUNT is a shader #define — force
      // a recompile. Never happens during a drag (that only mutates the
      // planes in place), nor on a re-apply with the same planes.
      if (prevCount !== count) m.needsUpdate = true;
    });
  }

  _notify() {
    this._listeners.forEach((cb) => {
      try {
        cb();
      } catch (e) {
        console.error("[ClippingManager] listener threw", e);
      }
    });
  }
}
