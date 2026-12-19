// Layered GLB import (docs/threed/GLB_LAYERS.md): a model organized by
// layers becomes one annotation template per layer and one annotation mesh
// (`isMesh3d`) per element.

// Beyond this many triangles an element is a dense / organic shape, not an
// item to quantify face by face: it is left out of the import (the plane
// grouping and the T-junction splice of buildMesh3dFromTriangles would
// freeze on it).
export const GLB_ELEMENT_MAX_TRIANGLES = 20000;

// Same idea once the triangles are merged into planar faces.
export const GLB_ELEMENT_MAX_FACES = 5000;

// glTF `extras` keys read on the nodes (GLTFLoader copies them to userData).
export const GLB_LAYER_EXTRA_KEY = "layer";
export const GLB_COLOR_EXTRA_KEY = "color";
