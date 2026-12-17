import { useEffect, useState } from "react";

import { getPdfPageVectors } from "../services/pdfPageVectorsService";

// Vector paths of one page of a PDF (services/pdfPageVectorsService),
// extracted once per document / page / rotation.
//
// Returns { status: "idle" | "loading" | "ready" | "error", vectors }.
// Nothing is read while `pdfDocument` or `rotation` is null.

const IDLE = { status: "idle", vectors: null };
const LOADING = { status: "loading", vectors: null };

export default function usePdfPageVectors(pdfDocument, pageNumber, rotation) {
  // state

  const [state, setState] = useState(IDLE);
  const key =
    pdfDocument && pageNumber && rotation != null
      ? `${pageNumber}:${rotation}`
      : null;

  // effects

  useEffect(() => {
    if (!key) return undefined;
    let cancelled = false;
    getPdfPageVectors(pdfDocument, pageNumber, rotation).then(
      (vectors) => {
        if (!cancelled)
          setState({ status: "ready", vectors, key, pdfDocument });
      },
      (error) => {
        console.warn("[pdfVectors] extraction failed", error);
        if (!cancelled)
          setState({ status: "error", vectors: null, key, pdfDocument });
      }
    );
    return () => {
      cancelled = true;
    };
    // pageNumber / rotation: carried by `key`
  }, [pdfDocument, key]);

  if (!key) return IDLE;
  // the state of another page / document is not this page's
  return state.key === key && state.pdfDocument === pdfDocument
    ? state
    : LOADING;
}
