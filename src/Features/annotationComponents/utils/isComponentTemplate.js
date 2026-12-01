import {
  COMPONENT_POLYGON_SHAPE,
  COMPONENT_SHAPE,
} from "../constants/componentConstants";

// A « Composant » drawing shape — drawn as a line or as a surface.
export function isComponentShape(drawingShape) {
  return (
    drawingShape === COMPONENT_SHAPE || drawingShape === COMPONENT_POLYGON_SHAPE
  );
}

// A « Composant » template drawn as a surface.
export function isPolygonComponentTemplate(template) {
  return template?.drawingShape === COMPONENT_POLYGON_SHAPE;
}

// A « Composant » template (see constants/componentConstants.js).
export default function isComponentTemplate(template) {
  return isComponentShape(template?.drawingShape);
}
