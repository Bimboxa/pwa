import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

import getGlbLayers from "../utils/getGlbLayers";

// Reads the layers of a .glb File (docs/threed/GLB_LAYERS.md): the result of
// getGlbLayers, or null when the file cannot be parsed or holds no mesh.
// The geometry is read in memory only: nothing is stored.
export default async function readGlbLayersService(file) {
  if (!file) return null;
  try {
    const arrayBuffer = await file.arrayBuffer();
    const gltf = await new Promise((resolve, reject) => {
      new GLTFLoader().parse(arrayBuffer, "", resolve, reject);
    });
    // GLTFLoader turns a node whose mesh has several primitives (one per
    // material) into a Group of Meshes: those are tied to a primitive, not
    // to a node.
    const associations = gltf.parser?.associations;
    const isPrimitive = (object) => {
      const association = associations?.get(object);
      return (
        association?.primitives !== undefined &&
        association?.nodes === undefined
      );
    };
    const result = getGlbLayers(gltf.scene, { isPrimitive });
    return result.layers.length > 0 && result.bbox ? result : null;
  } catch (error) {
    console.error("[readGlbLayersService] unreadable glb", error);
    return null;
  }
}
