import {
  CanvasTexture,
  Float32BufferAttribute,
  LinearFilter,
  Mesh,
  Path,
  Shape,
  ShapeGeometry,
} from "three";

import buildOffsetZoneRings from "Features/offsetZones/utils/buildOffsetZoneRings";
import { isPointInZone } from "Features/offsetZones/utils/resolveOffsetZoneId";

import { createBaseMapMaterial } from "./createImageObject";

// Offset zones ("zones décalées", Features/offsetZones) of a base map image,
// in 3D: each zone is a polygon (with holes) of the image, shown shifted
// along the normal of the base map.
//
// - the MAIN image mesh keeps its plane geometry (raycasts, borders, frames
//   and shadow catchers rely on it) and DISCARDS the fragments inside the
//   zones through a mask texture (`uZoneMask`, see createBaseMapMaterial);
// - each zone gets its own mesh: the zone polygon triangulated in the base
//   map local frame, textured with the same image (UVs computed from the
//   version placement), child of the group's meshWrap at z = zoneOffset. It
//   follows the look of the main mesh (opacity, tint, desaturation) before
//   each render and is never raycast: picking and drawing keep hitting the
//   flat plane, where the annotations are stored.
//
// Zone points are given NORMALIZED vs the reference frame (db.points).

const MASK_MAX_PX = 2048;

function getMainMesh(meshWrap) {
  return meshWrap?.children.find(
    (c) => c.userData?.isBasemap && !c.userData?.isBasemapPreview
  );
}

// Reference-frame pixels → pixels of the active version image (inverse of
// the placement baked by buildBaseMapPlaneGeometry: translate, scale, then a
// clockwise rotation around the image's top-left corner).
function makeRefToVersion(planePx) {
  const t = planePx?.versionTransform || {};
  const s = t.scale || 1;
  const rad = ((t.rotation || 0) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const tx = t.x || 0;
  const ty = t.y || 0;
  return (p) => {
    const dx = (p.x - tx) / s;
    const dy = (p.y - ty) / s;
    return { x: dx * cos + dy * sin, y: -dx * sin + dy * cos };
  };
}

// Zones as rings in reference-frame pixels, arcs expanded.
function buildZonesPx(zones, refSizePx) {
  const w = refSizePx?.width ?? 0;
  const h = refSizePx?.height ?? 0;
  if (!(w > 0) || !(h > 0)) return [];
  const toPx = (points) =>
    (points ?? [])
      .filter((p) => Number.isFinite(p?.x) && Number.isFinite(p?.y))
      .map((p) =>
        p.type
          ? { x: p.x * w, y: p.y * h, type: p.type }
          : { x: p.x * w, y: p.y * h }
      );
  return (zones ?? [])
    .map((zone) => {
      const rings = buildOffsetZoneRings({
        id: zone.id,
        points: toPx(zone.points),
        cuts: (zone.cuts ?? []).map((cut) => ({ points: toPx(cut?.points) })),
      });
      return rings ? { ...rings, zoneOffset: zone.zoneOffset || 0 } : null;
    })
    .filter(Boolean);
}

// Mask of the main image, in the UV space of the version image: white = keep,
// black = inside a zone (discarded).
function buildMaskTexture(zonesPx, planePx) {
  const vs = planePx?.versionSizePx || planePx?.refSizePx;
  if (!(vs?.width > 0) || !(vs?.height > 0)) return null;
  if (typeof document === "undefined") return null;
  const k = Math.min(1, MASK_MAX_PX / Math.max(vs.width, vs.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(2, Math.round(vs.width * k));
  canvas.height = Math.max(2, Math.round(vs.height * k));
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#000";
  const refToVersion = makeRefToVersion(planePx);
  const trace = (ring) => {
    ring.forEach((p, i) => {
      const v = refToVersion(p);
      if (i === 0) ctx.moveTo(v.x * k, v.y * k);
      else ctx.lineTo(v.x * k, v.y * k);
    });
    ctx.closePath();
  };
  zonesPx.forEach((zone) => {
    ctx.beginPath();
    trace(zone.outer);
    zone.holes.forEach(trace);
    ctx.fill("evenodd");
  });
  const texture = new CanvasTexture(canvas);
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

function buildZoneGeometry(zone, nestedZones, planePx, meterByPx) {
  const refW = planePx.refSizePx.width;
  const refH = planePx.refSizePx.height;
  const m = meterByPx;
  // local meters (y up), same math as pixelToWorld
  const toLocal = (p) => ({
    x: (p.x - refW / 2) * m,
    y: -(p.y - refH / 2) * m,
  });
  const toPath = (ring, PathClass) => {
    const path = new PathClass();
    ring.forEach((p, i) => {
      const l = toLocal(p);
      if (i === 0) path.moveTo(l.x, l.y);
      else path.lineTo(l.x, l.y);
    });
    path.closePath();
    return path;
  };
  const shape = toPath(zone.outer, Shape);
  // The holes of the zone, and the zones nested in it (they carry that part
  // of the image themselves).
  [...zone.holes, ...nestedZones.map((z) => z.outer)].forEach((ring) =>
    shape.holes.push(toPath(ring, Path))
  );
  const geometry = new ShapeGeometry(shape);

  // UVs: local meters → reference px → version image px.
  const vs = planePx.versionSizePx || planePx.refSizePx;
  const refToVersion = makeRefToVersion(planePx);
  const position = geometry.getAttribute("position");
  const uvs = new Float32Array(position.count * 2);
  for (let i = 0; i < position.count; i += 1) {
    const ref = {
      x: position.getX(i) / m + refW / 2,
      y: -position.getY(i) / m + refH / 2,
    };
    const v = refToVersion(ref);
    uvs[i * 2] = v.x / vs.width;
    uvs[i * 2 + 1] = 1 - v.y / vs.height;
  }
  geometry.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  return geometry;
}

function setMainMask(mainMesh, texture) {
  const mask = mainMesh?.material?.userData?.uZoneMask;
  const maskOn = mainMesh?.material?.userData?.uZoneMaskOn;
  if (!mask || !maskOn) return;
  if (mask.value && mask.value !== texture) mask.value.dispose?.();
  mask.value = texture ?? null;
  maskOn.value = texture ? 1 : 0;
}

function disposeZoneMeshes(meshWrap) {
  if (!meshWrap) return;
  meshWrap.children
    .filter((c) => c.userData?.isOffsetZoneImage)
    .forEach((mesh) => {
      meshWrap.remove(mesh);
      mesh.geometry?.dispose?.();
      // the texture belongs to the main mesh
      mesh.material?.dispose?.();
    });
}

/** Drops the zone meshes and the mask of a base map group. */
export function clearOffsetZoneImages(group) {
  const meshWrap = group?.userData?.meshWrap;
  disposeZoneMeshes(meshWrap);
  setMainMask(getMainMesh(meshWrap), null);
}

/** Moves the image of one zone without rebuilding anything. */
export function setOffsetZoneImageOffset(group, zoneId, zoneOffset) {
  const meshWrap = group?.userData?.meshWrap;
  meshWrap?.children.forEach((mesh) => {
    if (mesh.userData?.isOffsetZoneImage && mesh.userData.zoneId === zoneId) {
      mesh.position.z = zoneOffset || 0;
    }
  });
}

/**
 * (Re)builds the mask of the main image and the zone meshes of a base map
 * group. Called when the zones change and after every (re)attach or resize of
 * the main mesh.
 *
 * @param {Group} group base map group (ImagesManager)
 * @param {Array<{id, zoneOffset, points, cuts}>} zones normalized zones
 */
export default function syncOffsetZoneImages(group, zones) {
  const meshWrap = group?.userData?.meshWrap;
  if (!meshWrap) return;
  disposeZoneMeshes(meshWrap);

  const mainMesh = getMainMesh(meshWrap);
  const planePx = group.userData.planePx;
  const meterByPx = group.userData.meterByPx;
  const zonesPx =
    mainMesh &&
    planePx?.refSizePx &&
    Number.isFinite(meterByPx) &&
    meterByPx > 0
      ? buildZonesPx(zones, planePx.refSizePx)
      : [];

  if (zonesPx.length === 0) {
    setMainMask(mainMesh, null);
    return;
  }

  setMainMask(mainMesh, buildMaskTexture(zonesPx, planePx));

  zonesPx.forEach((zone) => {
    const nested = zonesPx.filter(
      (other) =>
        other.id !== zone.id && other.outer.every((p) => isPointInZone(p, zone))
    );
    let geometry;
    try {
      geometry = buildZoneGeometry(zone, nested, planePx, meterByPx);
    } catch (error) {
      console.warn("[offsetZones] zone triangulation failed", zone.id, error);
      return;
    }
    const mesh = new Mesh(
      geometry,
      createBaseMapMaterial(mainMesh.material.map)
    );
    mesh.renderOrder = mainMesh.renderOrder;
    mesh.position.z = zone.zoneOffset;
    mesh.userData.isOffsetZoneImage = true;
    mesh.userData.zoneId = zone.id;
    // Never picked: rays go through to the flat plane.
    mesh.raycast = () => {};
    // Same look as the main image, whatever changed it (opacity slider,
    // faded sheet, white page tint, version switch).
    mesh.onBeforeRender = () => {
      const main = getMainMesh(meshWrap);
      const source = main?.material;
      const target = mesh.material;
      if (!source || !target) return;
      if (target.map !== source.map) target.map = source.map;
      target.opacity = source.opacity;
      target.depthWrite = source.depthWrite;
      target.color.copy(source.color);
      const desaturate = target.userData?.uDesaturate;
      if (desaturate) {
        desaturate.value = source.userData?.uDesaturate?.value ?? 0;
      }
    };
    meshWrap.add(mesh);
  });
}
