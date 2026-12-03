import { MeshStandardMaterial } from "three";
import { OBJLoader } from "three/examples/jsm/loaders/OBJLoader.js";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";

const DEFAULT_COLOR = 0xb0b0b0;

// Wavefront .obj File → .glb File, so the whole OBJECT_3D pipeline (db.files
// storage, top view, 2D / 3D renderers) keeps reading a single format.
//
// The geometry is exported as is: 1 obj unit = 1 meter, Y up (the glTF
// convention). The .mtl library is not read: every mesh gets a neutral grey
// standard material (vertex colours are kept when the obj carries them).
// Throws when the file holds no mesh.
export default async function convertObjFileToGlbFile(file) {
  const text = await file.text();
  const group = new OBJLoader().parse(text);

  let meshCount = 0;
  group.traverse((obj) => {
    if (!obj.isMesh) return;
    meshCount += 1;
    const previous = Array.isArray(obj.material)
      ? obj.material
      : [obj.material];
    previous.forEach((m) => m?.dispose?.());
    obj.material = new MeshStandardMaterial({
      color: DEFAULT_COLOR,
      vertexColors: Boolean(obj.geometry?.attributes?.color),
    });
  });
  if (meshCount === 0) throw new Error("No mesh in the .obj file");

  const buffer = await new GLTFExporter().parseAsync(group, { binary: true });

  const baseName = (file.name || "object").replace(/\.obj$/i, "");
  return new File([buffer], `${baseName}.glb`, { type: "model/gltf-binary" });
}
