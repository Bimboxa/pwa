import {
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  LineBasicMaterial,
  LineSegments,
  ShapeUtils,
  Vector2,
  Vector3,
} from "three";

import { MESH3D_PART_HOVER_COLOR } from "Features/annotationMesh3d/constants/mesh3dPartColors";
import { buildStippleOverlayFromPositions } from "Features/threedEditor/js/utilsAnnotationsManager/faceHoverHighlight";

import buildPlateMesh, { getPlateOutline } from "../utils/buildPlateMesh";

// Preview of a surface layout in the 3D scene (world coordinates): the
// anchor plate as a fluo green stipple bent onto the host, the outline of
// every plate as thin lines. A decoration: invisible to raycasts, snap and
// export (`isHoverOverlay`), rebuilt at every anchor move.
//
// On a display-only half view only the displayed part is drawn.

const TWO_PI = Math.PI * 2;

// Not tone mapped: the realistic modes' ACES would dull the fluo green.
const ANCHOR_STIPPLE = {
  color: MESH3D_PART_HOVER_COLOR,
  baseAlpha: 0.45,
  dotAlpha: 0.95,
  gridOffsetPx: 3,
  toneMapped: false,
  renderOrder: 999,
};
// The outlines are drawn on both sides of the surface (lines take no
// polygon offset): 2 mm off, decoration only.
const OUTLINE_LIFT_M = 0.002;

// φ range of the display for a plate: the displayed range brought to the
// turn of the plate (the chart of a full turn is periodic).
function getPhiRange(host, plate) {
  const range = host.displayRange;
  if (!range) return null;
  const center = (plate.centerLow + plate.centerHigh) / 2;
  const turns = Math.round(((range.min + range.max) / 2 - center) / TWO_PI);
  return { min: range.min - turns * TWO_PI, max: range.max - turns * TWO_PI };
}

// Planar host: the pieces of the anchor plate as a stipple, the outline of
// every piece (contours and holes).
function buildPlanarPreview(host, layout) {
  const group = new Group();
  group.userData.isHoverOverlay = true;

  const anchorPlate = layout.plates.find((plate) => plate.isAnchor);
  if (anchorPlate) {
    const positions = [];
    for (const piece of anchorPlate.pieces) {
      const [contour, ...holes] = piece.map((ring) =>
        ring.map(([x, y]) => new Vector2(x, y))
      );
      const flat = [contour, ...holes].flat();
      for (const triangle of ShapeUtils.triangulateShape(contour, holes)) {
        for (const index of triangle) {
          const p = host.toWorld([flat[index].x, flat[index].y]);
          positions.push(p.x, p.y, p.z);
        }
      }
    }
    const stipple = positions.length
      ? buildStippleOverlayFromPositions(
          Float32Array.from(positions),
          ANCHOR_STIPPLE
        )
      : null;
    if (stipple) group.add(stipple);
  }

  const segments = [];
  const n = host.basis.n;
  const lifted = (point, sign) => {
    const p = host.toLocal(point);
    return new Vector3(
      p.x + n.x * OUTLINE_LIFT_M * sign,
      p.y + n.y * OUTLINE_LIFT_M * sign,
      p.z + n.z * OUTLINE_LIFT_M * sign
    ).applyMatrix4(host.localToWorld);
  };
  for (const plate of layout.plates) {
    for (const piece of plate.pieces) {
      for (const ring of piece) {
        for (const sign of [1, -1]) {
          for (let i = 0; i < ring.length; i++) {
            const a = lifted(ring[i], sign);
            const b = lifted(ring[(i + 1) % ring.length], sign);
            segments.push(a.x, a.y, a.z, b.x, b.y, b.z);
          }
        }
      }
    }
  }
  const lines = buildOutlineLines(segments);
  if (lines) group.add(lines);

  return group.children.length ? group : null;
}

function buildOutlineLines(segments) {
  if (!segments.length) return null;
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(segments, 3));
  const lines = new LineSegments(
    geometry,
    new LineBasicMaterial({
      color: MESH3D_PART_HOVER_COLOR,
      transparent: true,
      opacity: 0.9,
      toneMapped: false,
    })
  );
  lines.userData.isHoverOverlay = true;
  lines.raycast = () => {};
  lines.renderOrder = 998;
  return lines;
}

export default function buildSurfaceLayoutPreview(host, layout) {
  if (host.kind === "PLANE") return buildPlanarPreview(host, layout);
  const { chart } = host;
  const group = new Group();
  group.userData.isHoverOverlay = true;
  const v = new Vector3();

  // Anchor plate.
  const anchorPlate = layout.plates.find((plate) => plate.isAnchor);
  const anchorMesh = anchorPlate
    ? buildPlateMesh(chart, anchorPlate, {
        phiRange: getPhiRange(host, anchorPlate),
      })
    : null;
  if (anchorMesh) {
    const world = anchorMesh.vertices.map((p) => {
      v.set(p.x, p.y, p.z).applyMatrix4(host.latheToWorld);
      return [v.x, v.y, v.z];
    });
    const positions = [];
    for (const face of anchorMesh.faces) {
      for (let i = 1; i < face.loop.length - 1; i++) {
        positions.push(
          ...world[face.loop[0]],
          ...world[face.loop[i]],
          ...world[face.loop[i + 1]]
        );
      }
    }
    const stipple = buildStippleOverlayFromPositions(
      Float32Array.from(positions),
      ANCHOR_STIPPLE
    );
    if (stipple) group.add(stipple);
  }

  // Outlines of every plate, on both sides of the surface.
  const segments = [];
  const pushPoint = (point, sign) => {
    const p = chart.pointAt(point.s, point.phi);
    const n = chart.normalAt(point.s, point.phi);
    v.set(
      p.x + n.x * OUTLINE_LIFT_M * sign,
      p.y + n.y * OUTLINE_LIFT_M * sign,
      p.z + n.z * OUTLINE_LIFT_M * sign
    ).applyMatrix4(host.latheToWorld);
    segments.push(v.x, v.y, v.z);
  };
  for (const plate of layout.plates) {
    const outline = getPlateOutline(chart, plate, {
      phiRange: getPhiRange(host, plate),
    });
    if (!outline) continue;
    for (const sign of [1, -1]) {
      for (let i = 0; i < outline.length; i++) {
        pushPoint(outline[i], sign);
        pushPoint(outline[(i + 1) % outline.length], sign);
      }
    }
  }
  const lines = buildOutlineLines(segments);
  if (lines) group.add(lines);

  return group.children.length ? group : null;
}
