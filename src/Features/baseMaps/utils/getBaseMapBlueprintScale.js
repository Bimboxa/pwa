const METER_PER_INCH = 0.0254;

// Blueprint scale ("1 : xx") of a base map cut from a PDF page, derived from
// meterByPx and the render dpi (meterByPx = 0.0254 / dpi * scale) so a 2D
// recalibration shows through. Returns { scale, dpi }: dpi null when the
// base map does not come from a PDF or its dpi is unknown (no blueprint
// scale to edit), scale null when it cannot be derived.
export default function getBaseMapBlueprintScale(baseMap) {
  const createdFrom = baseMap?.createdFrom;
  if (createdFrom?.type !== "PDF_PAGE") return { scale: null, dpi: null };
  const meterByPx = Number(baseMap?.meterByPx);
  const storedScale = Number(createdFrom?.blueprintScale);
  let dpi = Number(createdFrom?.dpi);
  if (!(dpi > 0) && storedScale > 0 && meterByPx > 0) {
    // Legacy rows without dpi: recover it from the creation-time pair.
    dpi = (METER_PER_INCH * storedScale) / meterByPx;
  }
  if (!(dpi > 0)) return { scale: null, dpi: null };
  const scale =
    meterByPx > 0
      ? (meterByPx * dpi) / METER_PER_INCH
      : storedScale > 0
        ? storedScale
        : null;
  return { scale, dpi };
}

// meterByPx of a PDF page rendered at `dpi` and drawn at 1:scale.
export function getMeterByPxFromBlueprintScale(scale, dpi) {
  return (METER_PER_INCH / dpi) * scale;
}
