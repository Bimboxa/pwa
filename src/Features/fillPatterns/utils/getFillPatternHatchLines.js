// Pattern definition lines of a DXF HATCH entity, from the PAT model.
//
// - `unit`: size of one pattern unit in drawing units.
// - `origin`: point of the drawing where the pattern origin sits.
//
// DXF differs from PAT on one point: the offset between two lines (codes
// 45 / 46) is a vector of the DRAWING, when PAT gives it in the frame of the
// line (delta-x along the line, delta-y across) — hence the rotation.
export default function getFillPatternHatchLines(
  fillPattern,
  { unit = 1, origin = { x: 0, y: 0 } } = {}
) {
  return (fillPattern?.lines ?? []).map((line) => {
    const angle = (line.angle * Math.PI) / 180;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    return {
      angle: line.angle,
      x: origin.x + line.x * unit,
      y: origin.y + line.y * unit,
      offsetX: (line.dx * cos - line.dy * sin) * unit,
      offsetY: (line.dx * sin + line.dy * cos) * unit,
      dashes: line.dashes.map((dash) => dash * unit),
    };
  });
}
