import BandSideSummary from "./BandSideSummary";

// ---------------------------------------------------------------------------
// BandAnnotationsSummary — band right under the header of the docked Dessin
// panel (PanelDrawing), on the annotations side only:
// « X annotations sur N fonds de plan » on the left (counts from
// usePopperBaseMapsCounts), optional actions on the right (`children`).
// The Dessin popper has no such band any more: its display mode toggle and
// properties live in the "Listes d'annotations" header (BandActiveListing).
// ---------------------------------------------------------------------------

export default function BandAnnotationsSummary({
  annotationsCount = 0,
  baseMapsCount = 0,
  children,
  sx,
}) {
  // strings

  const x = annotationsCount;
  const n = baseMapsCount;
  const titleS = `${x} annotation${x > 1 ? "s" : ""} sur ${n} fond${n > 1 ? "s" : ""} de plan`;

  // render

  return (
    <BandSideSummary title={titleS} sx={sx}>
      {children}
    </BandSideSummary>
  );
}
