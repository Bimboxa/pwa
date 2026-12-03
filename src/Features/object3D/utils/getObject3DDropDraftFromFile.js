import createObject3DEntityField from "./createObject3DEntityField";

// Templateless OBJECT_3D draft for a model File (.obj / .glb) dropped on the
// 2D / 3D editor: no annotation template, no listing — the annotation belongs
// to the scope + the base map it lands on (the commit adds them). The
// object3D field still carries the File: createEntity stores it in db.files.
// Returns null when the file is not a readable model.
export default async function getObject3DDropDraftFromFile(file) {
  const object3D = await createObject3DEntityField(file);
  if (!object3D) return null;
  const label = (file.name || "").replace(/\.[^.]+$/, "") || "Objet 3D";
  return {
    type: "OBJECT_3D",
    drawingShape: "OBJECT_3D",
    isTemplateless: true,
    label,
    object3D,
  };
}
