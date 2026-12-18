// The « Tracer » action of the armed « Intersection » tool, published by
// useIntersectMode (which holds the planned meshes) for the button of its
// helper card — the Espace key runs the same function.

let commit = null;

export function setIntersectCommit(fn) {
  commit = fn;
}

export function runIntersectCommit() {
  return commit?.();
}
