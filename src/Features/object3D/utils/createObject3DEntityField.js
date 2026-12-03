import Object3DObject from "../js/Object3DObject";
import convertObjFileToGlbFile from "./convertObjFileToGlbFile";
import testIsGlb from "./testIsGlb";
import testIsObj from "./testIsObj";

// Turn a .glb File into the object3D entity field
// ({ file, fileName, fileSize, bbox, topViewDataUrl, isObject3D }), including the
// top-view projection image rendered from the glb. Shared by the "Nouveau
// gabarit" form field (FieldObject3D), the object library placement
// (usePlaceObjectFromLibrary) and the .obj drop on the editors. A .obj File is
// converted to a .glb first (convertObjFileToGlbFile): the stored file is
// always a glb. Returns null when the file is missing / neither a glb nor an
// obj.
export default async function createObject3DEntityField(file) {
  if (!file) return null;
  let glbFile = file;
  if (testIsObj(file)) glbFile = await convertObjFileToGlbFile(file);
  else if (!testIsGlb(file)) return null;
  const object3D = await Object3DObject.create({ file: glbFile });
  return object3D.toEntityField();
}
