import Dexie from "dexie";

// ---------------------------------------------------------------------------
// 3D models added by the user to the « Bibliothèque 3D » — LOCAL to the
// device, deliberately out of the project database (appDB): a library model
// is not project data, it never ships in a Krto zip, a project export or a
// sync. Placing one copies its glb into the project (db.files), like the
// models of the org library.
//   objects: {id, label, fileName, fileSize, thumbnail, createdAt, updatedAt}
//     — light rows, listed by the panel
//   files: {id (= object id), file} — the glb, read only at placement time.
// ---------------------------------------------------------------------------

const userObjects3dDb = new Dexie("krto-user-objects-3d");
userObjects3dDb.version(1).stores({
  objects: "id,updatedAt",
  files: "id",
});

export function listUserObjects3d() {
  return userObjects3dDb.objects.orderBy("updatedAt").reverse().toArray();
}

export async function getUserObject3dFile(objectId) {
  return (await userObjects3dDb.files.get(objectId))?.file ?? null;
}

// Meta row + file written together: a model is never listed without its glb.
export function putUserObject3d({ object, file }) {
  return userObjects3dDb.transaction(
    "rw",
    userObjects3dDb.objects,
    userObjects3dDb.files,
    async () => {
      await userObjects3dDb.objects.put(object);
      await userObjects3dDb.files.put({ id: object.id, file });
    }
  );
}

export function deleteUserObject3d(objectId) {
  return userObjects3dDb.transaction(
    "rw",
    userObjects3dDb.objects,
    userObjects3dDb.files,
    async () => {
      await userObjects3dDb.objects.delete(objectId);
      await userObjects3dDb.files.delete(objectId);
    }
  );
}

export default userObjects3dDb;
