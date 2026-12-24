// Shapes ("Forme") of a POINT annotation, stored in `variant`.
// - CIRCLE (default), SQUARE;
// - ROUNDED_SQUARE: a square whose corners are rounded by
//   POINT_ROUNDED_RADIUS_RATIO × its side (8 px on a 32 px point).
export const POINT_VARIANT_CIRCLE = "CIRCLE";
export const POINT_VARIANT_SQUARE = "SQUARE";
export const POINT_VARIANT_ROUNDED_SQUARE = "ROUNDED_SQUARE";

export const POINT_ROUNDED_RADIUS_RATIO = 0.25;

// True for the variants drawn as a square (sharp or rounded corners).
export function isSquarePointVariant(variant) {
  return (
    variant === POINT_VARIANT_SQUARE || variant === POINT_VARIANT_ROUNDED_SQUARE
  );
}

// Corner radius of a point of side `size` (0 for the sharp square).
export function getPointCornerRadius(variant, size) {
  return variant === POINT_VARIANT_ROUNDED_SQUARE
    ? size * POINT_ROUNDED_RADIUS_RATIO
    : 0;
}
