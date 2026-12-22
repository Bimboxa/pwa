import { useSelector } from "react-redux";

import useMainBaseMap from "Features/mapEditor/hooks/useMainBaseMap";

import { selectAutoLineHoverOffered } from "../utils/autoLineHover";
import { getBaseMapVectorImport } from "../utils/vectorImportSource";
import isBaseMapVectorsHidden from "../utils/isBaseMapVectorsHidden";

// True while the hover « Ligne auto » is offered: a line / band tool is armed
// (selectAutoLineHoverOffered) on a main base map whose vectors are
// displayed. The S hotkey then belongs to its switch — for a band, until the
// first point is placed.
export default function useAutoLineHoverOffered() {
  // data

  const baseMap = useMainBaseMap();
  const offered = useSelector(selectAutoLineHoverOffered);
  const vectorsHidden = useSelector((s) =>
    isBaseMapVectorsHidden(s, baseMap?.id)
  );

  // helpers

  const hasVectors = Boolean(
    getBaseMapVectorImport(baseMap)?.vectors?.fileName
  );

  return offered && hasVectors && !vectorsHidden;
}
