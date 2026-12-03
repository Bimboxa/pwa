import { Matrix4, Vector3 } from "three";

import { isObjectChainVisible } from "Features/threedEditor/js/utilsAnnotationsManager/visibilityPick";

import buildRevolutionChain from "../utils/buildRevolutionChain";
import createRevolutionChart from "../utils/createRevolutionChart";

// Host of a surface layout, read from the DISPLAYED revolution meshes
// (buildRevolutionMesh): the lathe geometry keeps its build parameters
// (profile samples, segments, swept range), so the chart is exactly the
// polyhedron on screen. Revolutions of the same base map sharing the axis
// and the lattice, whose profiles meet end to end, are chained into one
// meridian (buildRevolutionChain).
//
// A carved revolution (subtraction) or a « Solide » one no longer is a lathe
// geometry: not a host (V1).

const TWO_PI = Math.PI * 2;
const SAME_AXIS_TOL_M = 1e-3;
const SAME_ANGLE_TOL = 1e-6;

function getAnnotationRoot(object) {
  let o = object;
  while (o) {
    if (o.userData?.nodeType === "ANNOTATION") return o;
    o = o.parent;
  }
  return null;
}

// The build parameters of a displayed lathe mesh, or null.
function getLatheRun(mesh) {
  const geometry = mesh?.geometry;
  const axis = mesh?.userData?.revolutionAxis;
  const parameters = geometry?.parameters;
  if (
    geometry?.type !== "LatheGeometry" ||
    !axis?.center ||
    !(parameters?.points?.length >= 2) ||
    !(parameters.segments > 0) ||
    !(parameters.phiLength > 0)
  ) {
    return null;
  }
  const root = getAnnotationRoot(mesh);
  if (!root?.userData?.nodeId) return null;
  return {
    mesh,
    root,
    annotationId: root.userData.nodeId,
    profile: parameters.points.map((p) => ({ r: p.x, y: p.y })),
    segments: parameters.segments,
    phiStart: parameters.phiStart ?? 0,
    phiLength: parameters.phiLength,
    center: axis.center,
    axisAlongNormal: Boolean(axis.axisAlongNormal),
    isHalfView: Boolean(mesh.userData.isRevolutionHalfView),
  };
}

export function isLatheHostMesh(mesh) {
  return Boolean(getLatheRun(mesh));
}

function isSameLathe(a, b) {
  return (
    (a.root.userData.baseMapId ?? null) ===
      (b.root.userData.baseMapId ?? null) &&
    a.mesh.matrixWorld.equals(b.mesh.matrixWorld) &&
    a.axisAlongNormal === b.axisAlongNormal &&
    a.segments === b.segments &&
    a.isHalfView === b.isHalfView &&
    Math.abs(a.phiStart - b.phiStart) < SAME_ANGLE_TOL &&
    Math.abs(a.phiLength - b.phiLength) < SAME_ANGLE_TOL &&
    Math.hypot(
      a.center.x - b.center.x,
      a.center.y - b.center.y,
      (a.center.z ?? 0) - (b.center.z ?? 0)
    ) < SAME_AXIS_TOL_M
  );
}

// Lathe frame ((r·sin φ, y, r·cos φ)) → mesh frame: the rotateX(π/2) of an
// axis along the base map normal, then the translation to the axis.
function getLatheToMeshMatrix({ axisAlongNormal, center }) {
  const cx = center.x;
  const cy = center.y;
  const cz = center.z ?? 0;
  return axisAlongNormal
    ? new Matrix4().set(1, 0, 0, cx, 0, 0, -1, cy, 0, 1, 0, cz, 0, 0, 0, 1)
    : new Matrix4().makeTranslation(cx, cy, cz);
}

/**
 * @param {Object} sceneManager
 * @param {import("three").Mesh} hitMesh - the lathe mesh under the cursor
 * @returns {Object|null} host: { key, baseMapId, group, chart, annotationIds,
 *   featureS, displayRange, latheToWorld, worldToLathe, latheToLocal }
 */
export default function resolveRevolutionHost(sceneManager, hitMesh) {
  const hit = getLatheRun(hitMesh);
  if (!hit) return null;
  const { annotationsManager, imagesManager } = sceneManager;
  const source = annotationsManager?.getAnnotationSource?.(hit.annotationId);
  const baseMapId = hit.root.userData.baseMapId ?? source?.baseMapId ?? null;
  const group = baseMapId ? imagesManager?.getGroup?.(baseMapId) : null;
  if (!group) return null;

  // Every displayed lathe of the same axis and lattice.
  const runs = [];
  sceneManager.scene.traverse((object) => {
    if (!object.isMesh || object.userData?.role !== "SOLID") return;
    const run = object === hitMesh ? hit : getLatheRun(object);
    if (!run || !isSameLathe(run, hit)) return;
    if (!isObjectChainVisible(object)) return;
    runs.push(run);
  });
  const chain = buildRevolutionChain(runs, runs.indexOf(hit));
  if (!chain) return null;

  const phiStep = hit.phiLength / hit.segments;
  const isFullSurface =
    hit.isHalfView || hit.phiLength > TWO_PI - SAME_ANGLE_TOL;
  const chart = createRevolutionChart({
    profile: chain.profile,
    phiStart: hit.phiStart,
    phiStep,
    phiMin: isFullSurface ? null : hit.phiStart,
    phiMax: isFullSurface ? null : hit.phiStart + hit.phiLength,
  });
  if (!chart) return null;

  hitMesh.updateWorldMatrix(true, false);
  group.updateWorldMatrix(true, false);
  const latheToWorld = new Matrix4()
    .copy(hitMesh.matrixWorld)
    .multiply(getLatheToMeshMatrix(hit));
  const worldToLathe = new Matrix4().copy(latheToWorld).invert();
  const latheToLocal = new Matrix4()
    .copy(group.matrixWorld)
    .invert()
    .multiply(latheToWorld);

  // Profile features (ends, junctions, creases) as abscissas — matched on
  // the chart's own (deduplicated) samples.
  const featureS = [];
  for (const index of chain.featureIndices) {
    const p = chain.profile[index];
    let best = null;
    chart.points.forEach((q, j) => {
      const d = Math.hypot(q.r - p.r, q.y - p.y);
      if (!best || d < best.d) best = { d, s: chart.sAt[j] };
    });
    if (best && !featureS.some((s) => Math.abs(s - best.s) < 1e-6)) {
      featureS.push(best.s);
    }
  }

  const v = new Vector3();
  return {
    key: [
      hitMesh.geometry.uuid,
      chain.annotationIds.join(","),
      chain.profile.length,
      runs.length,
    ].join("|"),
    baseMapId,
    group,
    chart,
    annotationIds: chain.annotationIds,
    layerId: source?.layerId ?? null,
    featureS,
    // Display-only half view: the surface is the full turn, only this range
    // is on screen.
    displayRange: hit.isHalfView
      ? { min: hit.phiStart, max: hit.phiStart + hit.phiLength }
      : null,
    latheToWorld,
    worldToLathe,
    latheToLocal,
    toLathe: (worldPoint) => {
      v.set(worldPoint.x, worldPoint.y, worldPoint.z).applyMatrix4(
        worldToLathe
      );
      return { x: v.x, y: v.y, z: v.z };
    },
  };
}
