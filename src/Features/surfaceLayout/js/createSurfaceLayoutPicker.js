import { Raycaster, Vector2, Vector3 } from "three";

import {
  filterIntersectionsByClipping,
  getActiveClippingPlane,
} from "Features/threedEditor/js/utilsAnnotationsManager/clippingPick";
import { filterIntersectionsByVisibility } from "Features/threedEditor/js/utilsAnnotationsManager/visibilityPick";
import { buildIndex } from "Features/threedDrawing/hooks/useVertexSnap";

import {
  SURFACE_LAYOUT_ON_SURFACE_TOL_M,
  SURFACE_LAYOUT_SNAP_LINE_PX,
  SURFACE_LAYOUT_SNAP_VERTEX_PX,
} from "../constants/surfaceLayoutConstants";

import resolvePlanarHost from "./resolvePlanarHost";
import resolveRevolutionHost, {
  isLatheHostMesh,
} from "./resolveRevolutionHost";

// Picking of « Calepinage surface » in the 3D editor.
//
// pick(event) →
//   { kind: "HOST", host, s, phi, snapped, screen }   the anchor on a host
//     of revolution (chart coordinates), or
//   { kind: "HOST", host, anchor: [x, y], snapped, screen } on a PLANAR host
//     (host.kind "PLANE", plane coordinates — resolvePlanarHost)
//   { kind: "REFUSED", reason }                       SURFACE_LAYOUT_REFUSAL
//   null                                              nothing under the cursor
//
// - Raycast recipe of the 3D tools: explicit mesh targets (fat lines,
//   overlays, base map images, decorations left out), clipping- then
//   visibility-filtered. Plates of a previous layout (annotations carrying
//   `surfaceLayout`) are transparent to the pick: they lie on their host.
// - The host is read from the displayed lathe (resolveRevolutionHost),
//   cached while the same mesh stays under the cursor. Any other annotation
//   hosts on the planar facet under the cursor (resolvePlanarHost): its
//   anchor snaps on the vertices of the facet and of the annotations lying
//   on its plane (the plates already laid there included), then on its
//   edges.
// - Snap of the anchor, in screen pixels: first the vertices lying on the
//   host — the corners of the plates already laid on it, the vertices of the
//   other annotations —, then its lines: the parallels of the profile
//   features (ends, junctions, creases) and of the laid rows, the meridians
//   bounding a partial revolution / a half view.

const TWO_PI = Math.PI * 2;
// Scene vertices tested as snap targets, at most.
const MAX_SCENE_VERTICES = 20000;

export const SURFACE_LAYOUT_REFUSAL = {
  NOT_REVOLUTION: "NOT_REVOLUTION",
  NO_SCALE: "NO_SCALE",
};

function getAnnotationRoot(object) {
  let o = object;
  while (o) {
    if (o.userData?.nodeType === "ANNOTATION") return o;
    o = o.parent;
  }
  return null;
}

export default function createSurfaceLayoutPicker(sceneManager) {
  const raycaster = new Raycaster();
  const mouse = new Vector2();
  const v = new Vector3();
  let cache = null; // { meshUuid, geometryUuid, host, snaps }
  let planarCache = null; // { key, host, vertices }

  const getSource = (id) =>
    sceneManager.annotationsManager?.getAnnotationSource?.(id) ?? null;

  function getSceneHit() {
    const targets = [];
    sceneManager.scene.traverse((object) => {
      if (!object.isMesh || object.isLine2 || object.isLineSegments2) return;
      const userData = object.userData;
      if (
        userData?.isHoverOverlay ||
        userData?.isPaintOverlay ||
        userData?.isBasemap ||
        userData?.isGridPlaceholder ||
        userData?.isDecor ||
        userData?.isScene3dGlb
      ) {
        return;
      }
      targets.push(object);
    });
    const intersects = filterIntersectionsByVisibility(
      filterIntersectionsByClipping(
        raycaster.intersectObjects(targets, false),
        getActiveClippingPlane(sceneManager)
      )
    );
    for (const intersect of intersects) {
      const root = getAnnotationRoot(intersect.object);
      // A maille or any other non-annotation surface hides what is behind.
      if (!root) return { intersect, root: null, isHost: false };
      if (getSource(root.userData.nodeId)?.surfaceLayout) continue;
      return { intersect, root, isHost: isLatheHostMesh(intersect.object) };
    }
    return null;
  }

  // Snap targets of a host, in chart coordinates.
  function buildSnaps(host) {
    const { chart } = host;
    const vertices = [];
    const sLines = [...host.featureS];
    const phiLines = [];
    if (host.displayRange) {
      phiLines.push(host.displayRange.min, host.displayRange.max);
    }
    if (!chart.isFullTurn) phiLines.push(chart.phiMin, chart.phiMax);

    const hostIds = new Set(host.annotationIds);
    const plateIds = new Set();
    const addLine = (s) => {
      if (!sLines.some((known) => Math.abs(known - s) < 1e-5)) sLines.push(s);
    };
    sceneManager.scene.traverse((object) => {
      if (object.userData?.nodeType !== "ANNOTATION") return;
      const layout = getSource(object.userData.nodeId)?.surfaceLayout;
      if (!layout) return;
      plateIds.add(object.userData.nodeId);
      if (!layout.hostAnnotationIds?.some((id) => hostIds.has(id))) return;
      if (!(layout.phi?.length === 4)) return;
      vertices.push(
        { s: layout.s0, phi: layout.phi[0] },
        { s: layout.s0, phi: layout.phi[1] },
        { s: layout.s1, phi: layout.phi[2] },
        { s: layout.s1, phi: layout.phi[3] }
      );
      addLine(layout.s0);
      addLine(layout.s1);
    });

    // Vertices of the other annotations lying on the host.
    const { verts } = buildIndex(sceneManager.scene, { annotationsOnly: true });
    let tested = 0;
    for (const vert of verts) {
      if (!vert.nodeId || hostIds.has(vert.nodeId)) continue;
      if (plateIds.has(vert.nodeId)) continue;
      if (++tested > MAX_SCENE_VERTICES) break;
      const coords = chart.toChart(host.toLathe(vert.position));
      if (coords.offset > SURFACE_LAYOUT_ON_SURFACE_TOL_M) continue;
      vertices.push({ s: coords.s, phi: coords.phi });
    }
    return { vertices, sLines, phiLines };
  }

  function getHost(mesh) {
    if (
      cache &&
      cache.meshUuid === mesh.uuid &&
      cache.geometryUuid === mesh.geometry?.uuid
    ) {
      return cache;
    }
    const host = resolveRevolutionHost(sceneManager, mesh);
    if (!host) return null;
    cache = {
      meshUuid: mesh.uuid,
      geometryUuid: mesh.geometry?.uuid,
      host,
      snaps: buildSnaps(host),
    };
    return cache;
  }

  // Anchor on the planar facet under the cursor.
  function pickPlanar(hit, cursor, rect, camera) {
    const host = resolvePlanarHost(sceneManager, hit.intersect);
    if (!host) {
      return { kind: "REFUSED", reason: SURFACE_LAYOUT_REFUSAL.NOT_REVOLUTION };
    }
    if (!planarCache || planarCache.key !== host.key) {
      // Scene vertices lying on the plane (other annotations, laid plates).
      const vertices = host.rings.flat();
      const { verts } = buildIndex(sceneManager.scene, {
        annotationsOnly: true,
      });
      let tested = 0;
      for (const vert of verts) {
        if (++tested > MAX_SCENE_VERTICES) break;
        const { point, offset } = host.toPlane(vert.position);
        if (offset > SURFACE_LAYOUT_ON_SURFACE_TOL_M) continue;
        vertices.push(point);
      }
      planarCache = { key: host.key, host, vertices };
    }
    const cached = planarCache;

    const toScreen = (point) => {
      const p = cached.host.toWorld(point).project(camera);
      return {
        x: ((p.x + 1) / 2) * rect.width,
        y: ((1 - p.y) / 2) * rect.height,
      };
    };
    const distanceTo = (point) => {
      const p = toScreen(point);
      return Math.hypot(p.x - cursor.x, p.y - cursor.y);
    };

    let anchor = cached.host.toPlane(hit.intersect.point).point;
    let snapped = false;
    let best = null;
    for (const vertex of cached.vertices) {
      // Cheap reject in meters before projecting to the screen.
      const distance = distanceTo(vertex);
      if (
        distance <= SURFACE_LAYOUT_SNAP_VERTEX_PX &&
        (!best || distance < best.distance)
      ) {
        best = { point: vertex, distance };
      }
    }
    if (!best) {
      // Nearest point of the facet's edges.
      for (const ring of cached.host.rings) {
        for (let i = 0; i < ring.length; i++) {
          const [ax, ay] = ring[i];
          const [bx, by] = ring[(i + 1) % ring.length];
          const ex = bx - ax;
          const ey = by - ay;
          const lengthSq = ex * ex + ey * ey;
          if (lengthSq < 1e-12) continue;
          const t = Math.min(
            1,
            Math.max(
              0,
              ((anchor[0] - ax) * ex + (anchor[1] - ay) * ey) / lengthSq
            )
          );
          const point = [ax + ex * t, ay + ey * t];
          const distance = distanceTo(point);
          if (
            distance <= SURFACE_LAYOUT_SNAP_LINE_PX &&
            (!best || distance < best.distance)
          ) {
            best = { point, distance };
          }
        }
      }
    }
    if (best) {
      anchor = best.point;
      snapped = true;
    }

    return {
      kind: "HOST",
      host: cached.host,
      anchor,
      snapped,
      screen: toScreen(anchor),
      cursor,
    };
  }

  function pick(event) {
    const camera = sceneManager?.camera;
    const dom = sceneManager?.renderer?.domElement;
    if (!camera || !dom || !sceneManager.scene || !event) return null;
    const rect = dom.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const cursor = {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    };
    mouse.set(
      (cursor.x / rect.width) * 2 - 1,
      -(cursor.y / rect.height) * 2 + 1
    );
    raycaster.setFromCamera(mouse, camera);

    const hit = getSceneHit();
    if (!hit) return null;
    if (!hit.root) {
      return { kind: "REFUSED", reason: SURFACE_LAYOUT_REFUSAL.NOT_REVOLUTION };
    }
    if (!hit.isHost) return pickPlanar(hit, cursor, rect, camera);
    const entry = getHost(hit.intersect.object);
    if (!entry) {
      return { kind: "REFUSED", reason: SURFACE_LAYOUT_REFUSAL.NOT_REVOLUTION };
    }
    const { host, snaps } = entry;
    const { chart } = host;

    const reference = host.displayRange
      ? (host.displayRange.min + host.displayRange.max) / 2
      : 0;
    const raw = chart.toChart(host.toLathe(hit.intersect.point), reference);

    const toScreen = (s, phi) => {
      const p = chart.pointAt(s, phi);
      v.set(p.x, p.y, p.z).applyMatrix4(host.latheToWorld).project(camera);
      return {
        x: ((v.x + 1) / 2) * rect.width,
        y: ((1 - v.y) / 2) * rect.height,
      };
    };
    const distanceTo = (s, phi) => {
      const p = toScreen(s, phi);
      return Math.hypot(p.x - cursor.x, p.y - cursor.y);
    };
    // The turn of `phi` nearest to the cursor (full turn: φ is periodic).
    const nearCursor = (phi) =>
      chart.isFullTurn
        ? phi + TWO_PI * Math.round((raw.phi - phi) / TWO_PI)
        : phi;

    let anchor = { s: raw.s, phi: raw.phi };
    let snapped = false;

    let bestVertex = null;
    for (const vertex of snaps.vertices) {
      const phi = nearCursor(vertex.phi);
      const distance = distanceTo(vertex.s, phi);
      if (
        distance <= SURFACE_LAYOUT_SNAP_VERTEX_PX &&
        (!bestVertex || distance < bestVertex.distance)
      ) {
        bestVertex = { s: vertex.s, phi, distance };
      }
    }
    if (bestVertex) {
      anchor = { s: bestVertex.s, phi: bestVertex.phi };
      snapped = true;
    } else {
      let bestS = null;
      for (const s of snaps.sLines) {
        const distance = distanceTo(s, anchor.phi);
        if (
          distance <= SURFACE_LAYOUT_SNAP_LINE_PX &&
          (!bestS || distance < bestS.distance)
        ) {
          bestS = { s, distance };
        }
      }
      if (bestS) {
        anchor.s = bestS.s;
        snapped = true;
      }
      let bestPhi = null;
      for (const line of snaps.phiLines) {
        const phi = nearCursor(line);
        const distance = distanceTo(anchor.s, phi);
        if (
          distance <= SURFACE_LAYOUT_SNAP_LINE_PX &&
          (!bestPhi || distance < bestPhi.distance)
        ) {
          bestPhi = { phi, distance };
        }
      }
      if (bestPhi) {
        anchor.phi = bestPhi.phi;
        snapped = true;
      }
    }

    return {
      kind: "HOST",
      host,
      s: anchor.s,
      phi: anchor.phi,
      snapped,
      screen: toScreen(anchor.s, anchor.phi),
      cursor,
    };
  }

  return {
    pick,
    // The scene changed (a host rebuilt, plates created): hosts and snap
    // targets are read again.
    invalidate: () => {
      cache = null;
      planarCache = null;
    },
  };
}
