// Display shade of a plate of a surface layout: an index in
// SURFACE_LAYOUT_SHADES such that two neighbours never share one, so every
// plate reads apart from the next although they all carry the same template
// colour.
//
// Rows alternate between two PAIRS of shades (even rows 0 / 1, odd rows
// 2 / 3): a plate differs from every plate of the rows above and below,
// whatever their offset. In a row the two shades of the pair alternate; on a
// closed turn with an odd count, the last plate would meet the first with the
// same shade — it takes a shade of its own (4).
//
// row: row index; index: rank of the plate in its row (0-based); count:
// plates in the row; closed: the row closes on itself (full turn).
// Pure, node-testable.
export const SURFACE_LAYOUT_SHADES = [0.07, -0.05, 0.13, -0.11, 0];

export default function getSurfaceLayoutShade({ row, index, count, closed }) {
  const pair = (((row % 2) + 2) % 2) * 2;
  if (closed && count > 1 && count % 2 === 1 && index === count - 1) return 4;
  return pair + (index % 2);
}
