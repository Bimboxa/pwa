import { useMemo } from "react";

import { useLiveQuery } from "dexie-react-hooks";

import { listUserObjects3d } from "../services/userObjects3dDb";

// 3D models added by the user on this device, in the shape of the org library
// entries (see useObjectsLibrary) so both render and place the same way.
// `isUserObject` tells the placement to read the glb from the local store
// instead of fetching a bundled URL.
export default function useUserObjects3d() {
  const rows = useLiveQuery(() => listUserObjects3d(), []);

  return useMemo(
    () =>
      (rows ?? []).map((row) => ({
        id: row.id,
        modelIdMaster: row.id,
        label: row.label,
        thumbnailUrl: row.thumbnail,
        file3d: row.fileName,
        drawingShape: "OBJECT_3D",
        isUserObject: true,
      })),
    [rows]
  );
}
