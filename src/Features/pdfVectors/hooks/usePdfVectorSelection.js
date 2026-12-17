import { useMemo } from "react";

import { useSelector } from "react-redux";

import usePdfPageVectors from "./usePdfPageVectors";
import filterPdfVectorPaths, {
  resolvePdfVectorFilters,
} from "../utils/filterPdfVectorPaths";

// Vectors of the page shown in the base map creator and what the current
// filters keep of them:
//   { status, vectors, kept, filters }
// `filters` are the resolved ones (layers hidden in the PDF written down),
// as stored with a base map. Pass a null document to read nothing.
export default function usePdfVectorSelection(pdfDocument) {
  // data

  const pageNumber = useSelector((s) => s.baseMapCreator.pageNumber);
  const rotate = useSelector((s) => s.baseMapCreator.rotate);
  const rawFilters = useSelector((s) => s.baseMapCreator.vectorFilters);
  const { status, vectors } = usePdfPageVectors(
    pdfDocument,
    pageNumber,
    rotate
  );

  // helpers

  return useMemo(() => {
    if (!vectors) return { status, vectors: null, kept: null, filters: null };
    const filters = resolvePdfVectorFilters(
      rawFilters,
      vectors.hiddenLayerNames
    );
    return {
      status,
      vectors,
      kept: filterPdfVectorPaths(vectors.paths, filters),
      filters,
    };
  }, [status, vectors, rawFilters]);
}
