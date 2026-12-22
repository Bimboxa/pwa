import { useEffect, useMemo, useRef, useState } from "react";

import { useDispatch } from "react-redux";

import { setToaster } from "Features/layout/layoutSlice";

import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogTitle,
} from "@mui/material";

import SectionPdfVectors from "./SectionPdfVectors";
import LayerPdfVectorsPreview from "./LayerPdfVectorsPreview";

import db from "App/db/db";

import usePdfPageVectors from "../hooks/usePdfPageVectors";
import updateBaseMapPdfVectorsService, {
  getBaseMapPdfVectorsSource,
  openBaseMapPdfDocument,
} from "../services/updateBaseMapPdfVectorsService";
import filterPdfVectorPaths, {
  DEFAULT_PDF_VECTOR_FILTERS,
  resolvePdfVectorFilters,
} from "../utils/filterPdfVectorPaths";

// « Modifier les vecteurs » of a base map made of a PDF page (layers menu of
// its vectors button): the filters of the creator (SectionPdfVectors), opened
// on the ones stored with the base map, previewed in pink over its image.
// « Valider » rebuilds the vector pack of the base map with the new filters
// (updateBaseMapPdfVectorsService); the image and the crop do not change.

const PANEL_WIDTH = 300;

export default function DialogEditBaseMapPdfVectors({
  open,
  baseMapId,
  onClose,
}) {
  const dispatch = useDispatch();

  // strings

  const titleS = "Modifier les vecteurs du fond de plan";
  const cancelS = "Annuler";
  const validateS = "Valider";
  const savingS = "Mise à jour…";
  const doneS = (count) =>
    `${count.toLocaleString("fr-FR")} vecteurs dans le fond de plan`;

  // state

  // { record, pageNumber, rotation, bboxInRatio, imageSize, pdfDocument,
  //   imageUrl } once the source PDF is opened
  const [source, setSource] = useState(null);
  const [filters, setFilters] = useState(DEFAULT_PDF_VECTOR_FILTERS);
  const [imageOpacity, setImageOpacity] = useState(35);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [viewSize, setViewSize] = useState(null);
  const viewRef = useRef(null);

  // data

  const { status, vectors } = usePdfPageVectors(
    source?.pdfDocument ?? null,
    source?.pageNumber,
    source?.rotation ?? null
  );

  // helpers

  const selection = useMemo(() => {
    if (!vectors) return { status, vectors: null, kept: null, filters: null };
    const resolved = resolvePdfVectorFilters(filters, vectors.hiddenLayerNames);
    return {
      status,
      vectors,
      kept: filterPdfVectorPaths(vectors.paths, resolved),
      filters: resolved,
    };
  }, [status, vectors, filters]);

  // image of the base map fitted in the view
  const fit = useMemo(() => {
    const size = source?.imageSize;
    if (!size || !viewSize?.width || !viewSize?.height) return null;
    const k = Math.min(
      viewSize.width / size.width,
      viewSize.height / size.height
    );
    return { width: size.width * k, height: size.height * k };
  }, [source, viewSize]);

  // effects

  useEffect(() => {
    if (!open || !baseMapId) return undefined;
    let cancelled = false;
    let opened = null; // { pdfDocument, imageUrl }
    const release = () => {
      opened?.pdfDocument?.destroy();
      if (opened?.imageUrl) URL.revokeObjectURL(opened.imageUrl);
    };
    (async () => {
      try {
        const data = await getBaseMapPdfVectorsSource(baseMapId);
        const pdfDocument = await openBaseMapPdfDocument(data.record);
        const imageFile = data.imageFileName
          ? await db.files.get(data.imageFileName)
          : null;
        const imageUrl = imageFile?.fileArrayBuffer
          ? URL.createObjectURL(
              new Blob([imageFile.fileArrayBuffer], {
                type: imageFile.fileMime || "image/png",
              })
            )
          : null;
        opened = { pdfDocument, imageUrl };
        if (cancelled) return release();
        setFilters(data.record.pdf?.filters ?? DEFAULT_PDF_VECTOR_FILTERS);
        setSource({ ...data, pdfDocument, imageUrl });
      } catch (e) {
        if (!cancelled) setError(e?.message ?? String(e));
      }
    })();
    return () => {
      cancelled = true;
      release();
      setSource(null);
      setError(null);
    };
  }, [open, baseMapId]);

  useEffect(() => {
    const element = viewRef.current;
    if (!element) return undefined;
    const observer = new ResizeObserver(([entry]) =>
      setViewSize({
        width: entry.contentRect.width,
        height: entry.contentRect.height,
      })
    );
    observer.observe(element);
    return () => observer.disconnect();
    // the view mounts with the source
  }, [source]);

  // handlers

  async function handleValidate() {
    if (!source || !selection.filters || saving) return;
    setSaving(true);
    setError(null);
    try {
      const { objectCount } = await updateBaseMapPdfVectorsService({
        baseMapId,
        filters: selection.filters,
        pdfDocument: source.pdfDocument,
        dispatch,
      });
      dispatch(setToaster({ message: doneS(objectCount) }));
      onClose();
    } catch (e) {
      setError(e?.message ?? String(e));
    } finally {
      setSaving(false);
    }
  }

  // render

  if (!open) return null;

  return (
    <Dialog
      open
      onClose={saving ? undefined : onClose}
      maxWidth={false}
      // opened from a menu inside clickable rows / buttons
      onClick={(e) => e.stopPropagation()}
      slotProps={{
        paper: { sx: { width: "min(1200px, 92vw)", height: "85vh" } },
      }}
    >
      <DialogTitle>{titleS}</DialogTitle>
      {error && (
        <Alert severity="error" sx={{ mx: 3, mb: 1 }}>
          {error}
        </Alert>
      )}
      <Box
        sx={{
          flex: 1,
          minHeight: 0,
          display: "flex",
          borderTop: "1px solid",
          borderBottom: "1px solid",
          borderColor: "divider",
        }}
      >
        {!source ? (
          <Box
            sx={{
              flex: 1,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            {!error && <CircularProgress size={24} />}
          </Box>
        ) : (
          <>
            <Box
              sx={{
                width: PANEL_WIDTH,
                flexShrink: 0,
                display: "flex",
                flexDirection: "column",
                minHeight: 0,
                borderRight: "1px solid",
                borderColor: "divider",
              }}
            >
              <SectionPdfVectors
                selection={selection}
                controlled={{
                  filters,
                  onFiltersChange: (changes) =>
                    setFilters((current) => ({ ...current, ...changes })),
                  imageOpacity,
                  onImageOpacityChange: setImageOpacity,
                }}
              />
            </Box>
            <Box
              ref={viewRef}
              sx={{
                flex: 1,
                minWidth: 0,
                m: 2,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                overflow: "hidden",
              }}
            >
              {fit && (
                <Box
                  sx={{
                    position: "relative",
                    width: fit.width,
                    height: fit.height,
                    flexShrink: 0,
                    bgcolor: "common.white",
                    border: "1px solid",
                    borderColor: "divider",
                  }}
                >
                  {source.imageUrl && (
                    <Box
                      component="img"
                      src={source.imageUrl}
                      alt=""
                      sx={{
                        position: "absolute",
                        inset: 0,
                        width: 1,
                        height: 1,
                        opacity: imageOpacity / 100,
                      }}
                    />
                  )}
                  {selection.kept && (
                    <LayerPdfVectorsPreview
                      kept={selection.kept}
                      pageSize={selection.vectors.pageSize}
                      width={fit.width}
                      height={fit.height}
                      bboxInRatio={source.bboxInRatio}
                    />
                  )}
                </Box>
              )}
            </Box>
          </>
        )}
      </Box>
      <DialogActions>
        <Button onClick={onClose} disabled={saving} color="inherit">
          {cancelS}
        </Button>
        <Button
          onClick={handleValidate}
          disabled={!selection.filters || saving}
          variant="contained"
          color="secondary"
        >
          {saving ? savingS : validateS}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
