import { nanoid } from "@reduxjs/toolkit";

import createObject3DEntityField from "Features/object3D/utils/createObject3DEntityField";
import testIsGlb from "Features/object3D/utils/testIsGlb";

import { putUserObject3d } from "./userObjects3dDb";

// Add a .glb file to the user's 3D library. The glb is parsed once to check
// it loads and to render its top view, used as the card thumbnail. Returns
// the created row, or null when the file is not a readable glb.
export default async function addUserObject3dService({ file, label }) {
  if (!testIsGlb(file)) return null;
  const field = await createObject3DEntityField(file);
  if (!field) return null;

  const now = Date.now();
  const object = {
    id: nanoid(),
    label: label?.trim() || file.name.replace(/\.glb$/i, ""),
    fileName: file.name,
    fileSize: file.size,
    thumbnail: field.topViewDataUrl ?? null,
    createdAt: now,
    updatedAt: now,
  };
  await putUserObject3d({ object, file });
  return object;
}
