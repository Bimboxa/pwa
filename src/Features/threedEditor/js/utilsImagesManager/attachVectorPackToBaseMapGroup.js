import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  ShapeUtils,
  Vector2,
} from "three";

import {
  FLAG_CLOSED,
  FLAG_POLYGON,
} from "Features/vectorImport/utils/vectorPack";

import getBaseMapForRender from "../utilsAnnotationsManager/getBaseMapForRender";

// 3D twin of LayerBaseMapVectors: the vectors imported with a base map
// (its vector pack, Features/vectorImport) as MERGED geometries in the
// basemap-local metre frame, z = 0 — per source layer, one LineSegments for
// every line and outline, one Mesh per fill opacity. A few draw calls,
// whatever the number of vectors.
//
// Child of the base map GROUP (not of its mesh wrapper): it follows the pose
// of the base map and stays visible when only the image is hidden.
// Read-only reference data: out of every pick ray and of the exports
// (`isDecor`, `isReadOnlyVector`); lines are hairlines, texts are not built
// (the image of the base map carries them).

const NO_RAYCAST = () => {};
const HATCH_OPACITY_FACTOR = 0.35;

function disposeObject(root) {
  root.traverse((child) => {
    child.geometry?.dispose?.();
    child.material?.dispose?.();
  });
  root.removeFromParent();
}

function buildLayerLines(pack, objects, toLocal, colorOf) {
  const { coords, ringStart, objectRing, objectFlags } = pack;
  let pointCount = 0,
    segmentCount = 0;
  const drawn = objects.filter((o) => {
    const style = pack.styles[pack.objectStyle[o]];
    // a filled surface is outlined only when the source describes a stroke
    return (
      !(objectFlags[o] & FLAG_POLYGON) ||
      (Boolean(style.strokeColor) && (style.strokeOpacity ?? 1) > 0)
    );
  });
  for (const o of drawn) {
    const closed = Boolean(objectFlags[o] & FLAG_CLOSED);
    for (let r = objectRing[o]; r < objectRing[o + 1]; r++) {
      const n = ringStart[r + 1] - ringStart[r];
      pointCount += n;
      segmentCount += closed && n >= 3 ? n : n - 1;
    }
  }
  if (!segmentCount) return null;

  const positions = new Float32Array(pointCount * 3);
  const colors = new Uint8Array(pointCount * 3);
  const indices = new Uint32Array(segmentCount * 2);
  let vertex = 0,
    cursor = 0;
  for (const o of drawn) {
    const style = pack.styles[pack.objectStyle[o]];
    const color = colorOf(style.strokeColor ?? style.fillColor);
    const closed = Boolean(objectFlags[o] & FLAG_CLOSED);
    for (let r = objectRing[o]; r < objectRing[o + 1]; r++) {
      const start = ringStart[r],
        n = ringStart[r + 1] - start;
      const first = vertex;
      for (let k = 0; k < n; k++) {
        const i = start + k;
        toLocal(coords[2 * i], coords[2 * i + 1], positions, vertex * 3);
        colors.set(color, vertex * 3);
        if (k + 1 < n) {
          indices[cursor++] = vertex;
          indices[cursor++] = vertex + 1;
        } else if (closed && n >= 3) {
          indices[cursor++] = vertex;
          indices[cursor++] = first;
        }
        vertex++;
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setAttribute("color", new BufferAttribute(colors, 3, true));
  geometry.setIndex(new BufferAttribute(indices, 1));
  const lines = new LineSegments(
    geometry,
    new LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
    })
  );
  // above the fills of the pack
  lines.renderOrder = 2;
  return lines;
}

function buildLayerFills(pack, objects, toLocal, colorOf) {
  const { coords, ringStart, objectRing, objectFlags } = pack;
  const buckets = new Map(); // opacity → { positions, colors, indices }
  for (const o of objects) {
    if (!(objectFlags[o] & FLAG_POLYGON)) continue;
    const style = pack.styles[pack.objectStyle[o]];
    const hatched = style.fillType?.startsWith("HATCHING");
    const opacity =
      Math.round(
        (style.fillOpacity ?? 1) * (hatched ? HATCH_OPACITY_FACTOR : 1) * 100
      ) / 100;
    if (!(opacity > 0)) continue;
    const rings = [];
    for (let r = objectRing[o]; r < objectRing[o + 1]; r++) {
      const ring = [];
      for (let i = ringStart[r]; i < ringStart[r + 1]; i++)
        ring.push(new Vector2(coords[2 * i], coords[2 * i + 1]));
      rings.push(ring);
    }
    let faces;
    try {
      faces = ShapeUtils.triangulateShape(rings[0], rings.slice(1));
    } catch {
      continue;
    }
    if (!faces.length) continue;
    let bucket = buckets.get(opacity);
    if (!bucket) {
      bucket = { positions: [], colors: [], indices: [] };
      buckets.set(opacity, bucket);
    }
    const base = bucket.positions.length / 3;
    const color = colorOf(style.fillColor);
    const local = [0, 0, 0];
    for (const point of rings.flat()) {
      toLocal(point.x, point.y, local, 0);
      bucket.positions.push(local[0], local[1], local[2]);
      bucket.colors.push(color[0], color[1], color[2]);
    }
    for (const face of faces)
      bucket.indices.push(base + face[0], base + face[1], base + face[2]);
  }
  return [...buckets.entries()].map(([opacity, bucket]) => {
    const geometry = new BufferGeometry();
    geometry.setAttribute(
      "position",
      new BufferAttribute(new Float32Array(bucket.positions), 3)
    );
    geometry.setAttribute(
      "color",
      new BufferAttribute(new Uint8Array(bucket.colors), 3, true)
    );
    geometry.setIndex(bucket.indices);
    const mesh = new Mesh(
      geometry,
      new MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity,
        side: DoubleSide,
        depthWrite: false,
        // coplanar with the image of the base map: win the depth test
        // without moving the surface off the stored points
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    mesh.renderOrder = 1;
    return mesh;
  });
}

function buildVectorsObject(pack, baseMapForRender) {
  const { imageWidth, imageHeight, meterByPx } = baseMapForRender;
  // pack pixels → reference pixels (1 unless the reference size changed)
  const scaleX = imageWidth / pack.size.width;
  const scaleY = imageHeight / pack.size.height;
  const toLocal = (x, y, target, offset) => {
    target[offset] = (x * scaleX - imageWidth / 2) * meterByPx;
    target[offset + 1] = -(y * scaleY - imageHeight / 2) * meterByPx;
    target[offset + 2] = 0;
  };
  const colorCache = new Map();
  const colorOf = (css) => {
    let rgb = colorCache.get(css);
    if (!rgb) {
      // vertex colors are linear: convert from the sRGB of the source
      const color = new Color(css ?? "#202020");
      rgb = [
        Math.round(color.r * 255),
        Math.round(color.g * 255),
        Math.round(color.b * 255),
      ];
      colorCache.set(css, rgb);
    }
    return rgb;
  };

  const objectsByLayer = pack.layers.map(() => []);
  for (let o = 0; o < pack.objectCount; o++)
    objectsByLayer[pack.objectLayer[o]].push(o);

  const root = new Group();
  root.userData.isBaseMapVectors = true;
  root.userData.isReadOnlyVector = true;
  root.userData.isDecor = true;
  root.userData.layerGroups = objectsByLayer.map((objects, layerIndex) => {
    if (!objects.length) return null;
    const layerGroup = new Group();
    layerGroup.userData.vectorLayerIndex = layerIndex;
    buildLayerFills(pack, objects, toLocal, colorOf).forEach((mesh) =>
      layerGroup.add(mesh)
    );
    const lines = buildLayerLines(pack, objects, toLocal, colorOf);
    if (lines) layerGroup.add(lines);
    root.add(layerGroup);
    return layerGroup;
  });
  root.traverse((child) => {
    child.raycast = NO_RAYCAST;
    child.userData.isDecor = true;
    child.userData.isReadOnlyVector = true;
  });
  return root;
}

/**
 * Attaches / updates / removes the vectors of a base map in its 3D group.
 *
 * @param {object} group - the base map group (imagesManager.getGroup)
 * @param {object} args
 * @param {object} args.baseMap - registry entry of the base map
 * @param {object|null} args.pack - decoded vector pack; null (while
 *   visible) removes what was built
 * @param {boolean} [args.visible] - vectors button of the base maps list;
 *   false only hides what is built (`pack` is not needed then)
 * @param {Set<number>} [args.hiddenLayers] - hidden layer indexes of the pack
 * @param {number} [args.opacity] - opacity factor over the imported
 *   opacities (bottom bar « Vecteurs » mode: 0.5 translucent, 1 as imported)
 * @returns {boolean} whether the scene changed
 */
export default function attachVectorPackToBaseMapGroup(
  group,
  { baseMap, pack, visible = true, hiddenLayers = null, opacity = 1 }
) {
  if (!group) return false;
  const existing = group.userData.vectorsObject ?? null;
  // Built on first display only: a hidden pack costs nothing.
  if (!visible) {
    if (!existing?.visible) return false;
    existing.visible = false;
    return true;
  }
  if (!pack) {
    if (!existing) return false;
    disposeObject(existing);
    group.userData.vectorsObject = null;
    return true;
  }

  const baseMapForRender = getBaseMapForRender(baseMap);
  if (!baseMapForRender) return false;
  const signature = [
    pack.fileName,
    baseMapForRender.imageWidth,
    baseMapForRender.imageHeight,
    baseMapForRender.meterByPx,
  ].join("|");

  let changed = false;
  let object = existing;
  if (!object || object.userData.signature !== signature) {
    if (object) disposeObject(object);
    object = buildVectorsObject(pack, baseMapForRender);
    object.userData.signature = signature;
    group.add(object);
    group.userData.vectorsObject = object;
    changed = true;
  }
  if (!object.visible) {
    object.visible = true;
    changed = true;
  }
  if (object.userData.opacityFactor !== opacity) {
    object.userData.opacityFactor = opacity;
    object.traverse((child) => {
      const material = child.material;
      if (!material) return;
      // opacity of the import, kept aside on first pass
      material.userData.baseOpacity ??= material.opacity;
      material.opacity = material.userData.baseOpacity * opacity;
    });
    changed = true;
  }
  object.userData.layerGroups.forEach((layerGroup, layerIndex) => {
    if (!layerGroup) return;
    const layerVisible = !hiddenLayers?.has(layerIndex);
    if (layerGroup.visible !== layerVisible) {
      layerGroup.visible = layerVisible;
      changed = true;
    }
  });
  return changed;
}
