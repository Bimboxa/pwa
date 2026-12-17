// Vector of the base map under the armed 2D brush — { vector, clicked } as
// returned by the picker (createBaseMapVectorPicker) —, published by
// LayerBaseMapVectorBrushHover and read by the click of the brush
// (useBaseMapVectorBrushClick). Module state: one pointer, no re-render.
let hovered = null;
let currentOwner = null;

export function setHoveredBaseMapVector(value, owner) {
  hovered = value;
  currentOwner = owner;
}

// Only the layer that published the value clears it.
export function clearHoveredBaseMapVector(owner) {
  if (currentOwner !== owner) return;
  hovered = null;
  currentOwner = null;
}

export function getHoveredBaseMapVector() {
  return hovered;
}
