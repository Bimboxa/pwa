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

// glTF `extras` read on the nodes (GLTFLoader copies them to userData) — the
// "data" attached to a mesh, see docs/threed/GLB_LAYERS.md.
// Name of the annotation template (= the layer) of the node: first key set.
export const GLB_LAYER_EXTRA_KEYS = ["template", "layer", "gabarit", "calque"];
// Label of the annotation, in place of the node name.
export const GLB_LABEL_EXTRA_KEY = "label";
// Color ("#rrggbb") and opacity (0..1) of the template, in place of the
// material ones.
export const GLB_COLOR_EXTRA_KEY = "color";
export const GLB_OPACITY_EXTRA_KEY = "opacity";
// Other props of the template (an object), restricted to this list.
export const GLB_TEMPLATE_PROPS_EXTRA_KEY = "templateProps";
export const GLB_TEMPLATE_PROP_KEYS = [
  "groupLabel",
  "labelLegend",
  "fillColor",
  "fillOpacity",
  "fillType",
  "color3D",
  "opacity3D",
  "hideSlope",
];
