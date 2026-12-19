import { Vector3 } from "three";

import {
  GLB_COLOR_EXTRA_KEY,
  GLB_ELEMENT_MAX_TRIANGLES,
  GLB_LABEL_EXTRA_KEY,
  GLB_LAYER_EXTRA_KEYS,
  GLB_OPACITY_EXTRA_KEY,
  GLB_TEMPLATE_PROP_KEYS,
  GLB_TEMPLATE_PROPS_EXTRA_KEY,
} from "./glbLayersConstants.js";

// Reads the "layers" of a parsed glTF scene (docs/threed/GLB_LAYERS.md).
//
// glTF has no layer concept, so two conventions are read:
// 1. the DATA of a node — `extras.template` (or `layer`, `gabarit`,
//    `calque`: a string): the node and everything below it belong to that
//    layer — the nearest one wins;
// 2. otherwise the HIERARCHY: each top-level group of the scene is a layer
//    (its name is the layer name) and holds every mesh below it. A lone
//    wrapper root ("Scene", "world"…) holding the groups is skipped.
// A mesh node covered by neither lands in the default layer (name: null).
//
// An ELEMENT is one glTF node carrying a mesh: all its primitives together
// (one per material) — the future annotation. Its label is `extras.label`,
// else the node name.
//
// The props of a layer (the future template) follow its meshes: `color` and
// `opacity` are the most frequent material color / alpha of its elements,
// unless the data says otherwise — `extras.color` ("#rrggbb"),
// `extras.opacity` (0..1) and `extras.templateProps` (an object, keys of
// GLB_TEMPLATE_PROP_KEYS) read on the node that names the layer, else on its
// elements.
//
// Pure three.js (no DOM, no loader): `scene` is gltf.scene, or any Object3D
// tree. options.isPrimitive(object): true for a Mesh that is one primitive of
// a multi-primitive glTF mesh — GLTFLoader turns such a node into a Group of
// Meshes, which must stay ONE element (see readGlbLayersService).
//
// Returns {
//   layers: [{ name, color, opacity, templateProps, elements: [{ name,
//              color, opacity, triangleCount, isTooDense, positions }] }],
//   bbox: { min: {x, y, z}, max: {x, y, z} } | null,
//   isStructured,   // the file declares layers (extras, or 2+ groups)
// }
// positions: flat xyz triangle soup in the SCENE frame (glTF: meters, y up),
// null for an element left out (isTooDense). Layers keep the order of their
// first element in the scene; the default layer comes last.

const HEX_COLOR_REGEX = /^#?([0-9a-f]{6})$/i;

function getNodeName(object) {
  // GLTFLoader keeps the raw glTF name in userData.name (object.name is
  // sanitized: spaces and dots are lost).
  const name = object?.userData?.name ?? object?.name;
  return typeof name === "string" ? name.trim() : "";
}

function getExtraString(object, key) {
  const value = object?.userData?.[key];
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function getExtraLayer(object) {
  for (const key of GLB_LAYER_EXTRA_KEYS) {
    const value = getExtraString(object, key);
    if (value) return value;
  }
  return null;
}

function getExtraOpacity(object) {
  const value = object?.userData?.[GLB_OPACITY_EXTRA_KEY];
  return Number.isFinite(value) && value >= 0 && value <= 1 ? value : null;
}

function getExtraTemplateProps(object) {
  const value = object?.userData?.[GLB_TEMPLATE_PROPS_EXTRA_KEY];
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const props = {};
  for (const key of GLB_TEMPLATE_PROP_KEYS) {
    const prop = value[key];
    if (["string", "number", "boolean"].includes(typeof prop)) {
      props[key] = prop;
    }
  }
  return Object.keys(props).length > 0 ? props : null;
}

// Alpha of a material: 1 unless it is a transparent one.
function getMaterialOpacity(mesh) {
  const material = Array.isArray(mesh.material)
    ? mesh.material[0]
    : mesh.material;
  if (!material?.transparent || !Number.isFinite(material.opacity)) return 1;
  return Math.round(material.opacity * 100) / 100;
}

function getExtraColor(object) {
  const value = object?.userData?.[GLB_COLOR_EXTRA_KEY];
  const match =
    typeof value === "string" ? value.trim().match(HEX_COLOR_REGEX) : null;
  return match ? `#${match[1].toLowerCase()}` : null;
}

function getMaterialColor(mesh) {
  const material = Array.isArray(mesh.material)
    ? mesh.material[0]
    : mesh.material;
  return material?.color?.isColor ? `#${material.color.getHexString()}` : null;
}

function getTriangleCount(mesh) {
  const position = mesh.geometry?.getAttribute?.("position");
  if (!position) return 0;
  const index = mesh.geometry.getIndex();
  return Math.floor((index ? index.count : position.count) / 3);
}

// The most frequent value of a list (first one on a tie), null when empty.
function getMostFrequent(values) {
  const count = new Map();
  let best = null;
  for (const value of values) {
    if (value === null || value === undefined) continue;
    const next = (count.get(value) || 0) + 1;
    count.set(value, next);
    if (best === null || next > count.get(best)) best = value;
  }
  return best;
}

export default function getGlbLayers(scene, { isPrimitive } = {}) {
  if (!scene) return { layers: [], bbox: null, isStructured: false };
  scene.updateMatrixWorld(true);

  const isPrimitiveMesh = (object) =>
    Boolean(object?.isMesh && isPrimitive?.(object));

  // Meshes of the element an object IS (empty: not an element).
  const getElementMeshes = (object) => {
    if (object.isMesh) return isPrimitiveMesh(object) ? [] : [object];
    return object.children.filter(isPrimitiveMesh);
  };

  const holdsElement = (object) => {
    let found = false;
    object.traverse((child) => {
      if (!found && getElementMeshes(child).length > 0) found = true;
    });
    return found;
  };
  const isGroupOfElements = (object) =>
    getElementMeshes(object).length === 0 && holdsElement(object);

  // Skip the lone wrapper roots, but never a lone layer: a single group is
  // only a wrapper when it holds groups itself.
  let root = scene;
  while (
    root.children.length === 1 &&
    isGroupOfElements(root.children[0]) &&
    root.children[0].children.some(isGroupOfElements) &&
    !getExtraLayer(root.children[0])
  ) {
    root = root.children[0];
  }

  const layersByKey = new Map();
  // The data of the node that names the layer wins over the data of the
  // elements; the first value met stands.
  const readExtras = (layer, node, slot) => {
    if (!node) return;
    const extras = layer[slot];
    extras.color ??= getExtraColor(node);
    extras.opacity ??= getExtraOpacity(node);
    extras.templateProps ??= getExtraTemplateProps(node);
  };
  const getLayer = (key, name, node) => {
    let layer = layersByKey.get(key);
    if (!layer) {
      layer = { name, own: {}, fromElements: {}, elements: [] };
      layersByKey.set(key, layer);
    }
    readExtras(layer, node, "own");
    return layer;
  };

  let hasExtraLayer = false;
  const min = { x: Infinity, y: Infinity, z: Infinity };
  const max = { x: -Infinity, y: -Infinity, z: -Infinity };
  const v = new Vector3();

  const addElement = (object, meshes, context) => {
    const triangleCount = meshes.reduce(
      (sum, mesh) => sum + getTriangleCount(mesh),
      0
    );
    if (triangleCount === 0) return;
    const isTooDense = triangleCount > GLB_ELEMENT_MAX_TRIANGLES;

    const positions = isTooDense ? null : new Array(triangleCount * 9);
    let cursor = 0;
    for (const mesh of meshes) {
      const position = mesh.geometry.getAttribute("position");
      const index = mesh.geometry.getIndex();
      const count = 3 * getTriangleCount(mesh);
      for (let i = 0; i < count; i++) {
        v.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(
          mesh.matrixWorld
        );
        if (v.x < min.x) min.x = v.x;
        if (v.y < min.y) min.y = v.y;
        if (v.z < min.z) min.z = v.z;
        if (v.x > max.x) max.x = v.x;
        if (v.y > max.y) max.y = v.y;
        if (v.z > max.z) max.z = v.z;
        if (positions) {
          positions[cursor++] = v.x;
          positions[cursor++] = v.y;
          positions[cursor++] = v.z;
        }
      }
    }

    let layer;
    if (context.extraLayer) {
      hasExtraLayer = true;
      layer = getLayer(
        `extra:${context.extraLayer}`,
        context.extraLayer,
        context.extraNode
      );
    } else if (context.group) {
      layer = getLayer(
        `group:${context.group.uuid}`,
        getNodeName(context.group) || null,
        context.group
      );
    } else {
      layer = getLayer("default", null, null);
      layer.isDefault = true;
    }
    if (object !== context.extraNode) readExtras(layer, object, "fromElements");
    layer.elements.push({
      name: getExtraString(object, GLB_LABEL_EXTRA_KEY) ?? getNodeName(object),
      color: getMostFrequent(meshes.map(getMaterialColor)),
      opacity: getMostFrequent(meshes.map(getMaterialOpacity)) ?? 1,
      triangleCount,
      isTooDense,
      positions,
    });
  };

  // context: { group (top-level group of the path), extraLayer, extraNode }
  const walk = (object, context) => {
    const extraLayer = getExtraLayer(object);
    const next = extraLayer
      ? { ...context, extraLayer, extraNode: object }
      : context;
    const meshes = getElementMeshes(object);
    if (meshes.length > 0) addElement(object, meshes, next);
    for (const child of object.children) {
      if (isPrimitiveMesh(child)) continue;
      walk(child, next);
    }
  };
  for (const child of root.children) {
    const isElement = getElementMeshes(child).length > 0;
    walk(child, { group: isElement ? null : child });
  }

  const all = [...layersByKey.values()];
  const layers = [
    ...all.filter((layer) => !layer.isDefault),
    ...all.filter((layer) => layer.isDefault),
  ].map((layer) => ({
    name: layer.name,
    color:
      layer.own.color ??
      layer.fromElements.color ??
      getMostFrequent(layer.elements.map((element) => element.color)),
    opacity:
      layer.own.opacity ??
      layer.fromElements.opacity ??
      getMostFrequent(layer.elements.map((element) => element.opacity)) ??
      1,
    templateProps:
      layer.own.templateProps ?? layer.fromElements.templateProps ?? null,
    elements: layer.elements,
  }));

  const namedCount = layers.filter((layer) => layer.name).length;
  return {
    layers,
    bbox: Number.isFinite(min.x) ? { min, max } : null,
    isStructured: hasExtraLayer || namedCount >= 2,
  };
}
