// Hand-off of the files dropped on an editor to create a base map (3D scene:
// useBaseMapFileDropHandlers / ThreedBaseMapFileDrop — scope without base
// map, plan file, or image the user chose to turn into a base map) to the
// "create a base map" section
// (SectionCreateBaseMapFullscreen), which opens the creation dialog of the
// dropped format when it mounts. Module state: File objects are not
// serializable, so they never go through redux.
let pendingFiles = null;

export function setPendingBaseMapDropFiles(files) {
  pendingFiles = files?.length ? [...files] : null;
}

// Returns the pending files (or null) and clears them.
export function takePendingBaseMapDropFiles() {
  const files = pendingFiles;
  pendingFiles = null;
  return files;
}
