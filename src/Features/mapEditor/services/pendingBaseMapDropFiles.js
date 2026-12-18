// Hand-off of the files dropped on an editor to create a base map (3D scene:
// useBaseMapFileDropHandlers / ThreedBaseMapFileDrop — scope without base
// map, plan file, or image the user chose to turn into a base map) to the
// "create a base map" section
// (SectionCreateBaseMapFullscreen), which opens the creation dialog of the
// dropped format when it mounts. Module state: File objects are not
// serializable, so they never go through redux.
//
// `options.position` ({x, y, z} world): where the base map created from the
// files must land (a reference point picked in the model drop dialog).
let pendingFiles = null;
let pendingOptions = null;

export function setPendingBaseMapDropFiles(files, options) {
  pendingFiles = files?.length ? [...files] : null;
  pendingOptions = pendingFiles ? (options ?? null) : null;
}

// Returns the pending files (or null) and clears them.
export function takePendingBaseMapDropFiles() {
  const files = pendingFiles;
  pendingFiles = null;
  return files;
}

// Returns the options of the pending drop (or null) and clears them. Take
// them together with the files.
export function takePendingBaseMapDropOptions() {
  const options = pendingOptions;
  pendingOptions = null;
  return options;
}
