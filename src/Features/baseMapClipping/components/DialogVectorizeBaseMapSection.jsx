import { useEffect, useMemo, useRef, useState } from "react";

import { useDispatch } from "react-redux";

import { setToaster } from "Features/layout/layoutSlice";

import {
  Box,
  Checkbox,
  CircularProgress,
  DialogActions,
  FormControlLabel,
  Typography,
} from "@mui/material";
import { useTheme } from "@mui/material/styles";

import ButtonGeneric from "Features/layout/components/ButtonGeneric";
import DialogGeneric from "Features/layout/components/DialogGeneric";

import createBaseMapSectionAnnotationsService from "../services/createBaseMapSectionAnnotationsService";
import previewBaseMapSectionService from "../services/previewBaseMapSectionService";

const EXISTING_COLOR = "#9e9e9e";
const DUPLICATE_COLOR = "#e53935";
const SOURCE_KEYS = ["MESHES", "CLOUD"];
const MAX_ZOOM = 200;

const toPath = (points, closed) =>
  points.map((p, i) => `${i ? "L" : "M"}${p.x} ${p.y}`).join(" ") +
  (closed ? " Z" : "");

// « Vectoriser » dialog of a base map used as a clipping plane: preview of
// the vectors found at the plane, before anything is written.
//   - « Objets 3D »: section of the annotations / 3D objects / meshes by the
//     plane of the base map;
//   - « Nuage de points »: lines of the point clouds in the visible layer of
//     the clipping box (`range`).
// The portions lying on lines already drawn on the base map are shown in
// red; they are left out of the creation unless the option is unchecked.
// « Créer » writes the lines as templateless POLYLINE annotations.
export default function DialogVectorizeBaseMapSection({
  open,
  onClose,
  baseMap,
  range,
  scopeId,
}) {
  const dispatch = useDispatch();
  const theme = useTheme();
  const svgRef = useRef(null);

  // strings

  const titleS = "Vectoriser le plan de coupe";
  const sourceLabels = { MESHES: "Objets 3D", CLOUD: "Nuage de points" };
  const cloudStatusLabels = {
    NO_CLOUD: "aucun nuage dans ce projet",
    NO_POINT: "aucun point dans la couche visible",
    NO_LINE: "aucune ligne détectée",
  };
  const skipDuplicatesS = "Ne pas créer les portions en doublon";
  const legendNewS = "Nouveau";
  const legendDuplicateS = "Superposé à un trait existant";
  const legendExistingS = "Traits existants";
  const emptyS = "Le plan de coupe ne traverse aucun objet.";
  const noScaleS = "Ce fond de plan n'a pas d'échelle.";
  const errorS = "L'opération a échoué.";
  const cancelS = "Annuler";
  const zoomHintS = "Molette : zoom · glisser : déplacer";

  // state

  // null (loading) | previewBaseMapSectionService result | {status: "ERROR"}
  const [preview, setPreview] = useState(null);
  const [enabledSources, setEnabledSources] = useState({
    MESHES: true,
    CLOUD: true,
  });
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [creating, setCreating] = useState(false);
  // {x, y, w, h} in metres; null = the whole page
  const [view, setView] = useState(null);

  // data

  useEffect(() => {
    if (!open || !baseMap?.id) return undefined;
    let cancelled = false;
    setPreview(null);
    setView(null);
    previewBaseMapSectionService({ baseMap, range, scopeId })
      .then((result) => {
        if (!cancelled) setPreview(result);
      })
      .catch((error) => {
        console.error("[baseMapClipping] section preview failed", error);
        if (!cancelled) setPreview({ status: "ERROR" });
      });
    return () => {
      cancelled = true;
    };
    // the preview is computed once per opening
  }, [open, baseMap?.id]);

  // helpers

  const isReady = preview?.status === "OK";
  const widthM = preview?.widthM ?? 1;
  const heightM = preview?.heightM ?? 1;
  const imageUrl = baseMap?.getUrl?.();

  const partsBySource = useMemo(() => {
    const result = {};
    SOURCE_KEYS.forEach((key) => {
      result[key] = isReady ? preview.sources[key].parts : [];
    });
    return result;
  }, [isReady, preview]);

  const shownParts = useMemo(
    () =>
      SOURCE_KEYS.flatMap((key) =>
        enabledSources[key] ? partsBySource[key] : []
      ),
    [enabledSources, partsBySource]
  );
  const newPath = useMemo(
    () =>
      shownParts
        .filter((part) => !part.duplicate)
        .map((part) => toPath(part.points, part.closed))
        .join(" "),
    [shownParts]
  );
  const duplicatePath = useMemo(
    () =>
      shownParts
        .filter((part) => part.duplicate)
        .map((part) => toPath(part.points, part.closed))
        .join(" "),
    [shownParts]
  );
  const existingPath = useMemo(
    () =>
      (preview?.existingSegments ?? [])
        .map(({ a, b }) => `M${a.x} ${a.y}L${b.x} ${b.y}`)
        .join(" "),
    [preview]
  );

  const polylinesToCreate = shownParts.filter(
    (part) => !(skipDuplicates && part.duplicate)
  );
  const duplicateCount = shownParts.filter((part) => part.duplicate).length;
  const createCount = polylinesToCreate.length;
  const createS = `Créer ${createCount} ligne${createCount > 1 ? "s" : ""}`;
  const hasAnyPart = SOURCE_KEYS.some((key) => partsBySource[key].length > 0);

  const viewBox = view ?? { x: 0, y: 0, w: widthM, h: heightM };

  function getSourceLabel(key) {
    const count = partsBySource[key].length;
    const status = key === "CLOUD" ? preview?.sources?.CLOUD?.status : "OK";
    const detail =
      cloudStatusLabels[status] ?? `${count} ligne${count > 1 ? "s" : ""}`;
    return `${sourceLabels[key]} (${detail})`;
  }

  // handlers

  function handleWheel(e) {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect?.width || !rect.height) return;
    const factor = e.deltaY > 0 ? 1.2 : 1 / 1.2;
    const w = Math.min(widthM, Math.max(widthM / MAX_ZOOM, viewBox.w * factor));
    const h = (w * heightM) / widthM;
    // the point under the cursor stays put
    const fx = (e.clientX - rect.left) / rect.width;
    const fy = (e.clientY - rect.top) / rect.height;
    setView({
      x: viewBox.x + fx * (viewBox.w - w),
      y: viewBox.y + fy * (viewBox.h - h),
      w,
      h,
    });
  }

  function handlePointerMove(e) {
    if (!(e.buttons & 1)) return;
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect?.width) return;
    setView({
      ...viewBox,
      x: viewBox.x - (e.movementX * viewBox.w) / rect.width,
      y: viewBox.y - (e.movementY * viewBox.h) / rect.height,
    });
  }

  async function handleCreate() {
    if (creating || !createCount) return;
    setCreating(true);
    try {
      const n = await createBaseMapSectionAnnotationsService({
        baseMap,
        polylines: polylinesToCreate,
        widthM,
        heightM,
        scopeId,
        dispatch,
      });
      dispatch(
        setToaster({
          message: `${n} ligne${n > 1 ? "s" : ""} tracée${n > 1 ? "s" : ""} sur le fond de plan.`,
          severity: "success",
        })
      );
      onClose();
    } catch (error) {
      console.error("[baseMapClipping] section creation failed", error);
      dispatch(setToaster({ message: errorS, isError: true }));
    } finally {
      setCreating(false);
    }
  }

  // render

  const legendItem = (color, label) => (
    <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
      <Box sx={{ width: 16, height: 3, bgcolor: color, borderRadius: 1 }} />
      <Typography variant="caption" color="text.secondary">
        {label}
      </Typography>
    </Box>
  );

  const lineProps = {
    fill: "none",
    vectorEffect: "non-scaling-stroke",
    strokeLinecap: "round",
    strokeLinejoin: "round",
  };

  return (
    <DialogGeneric title={titleS} open={open} onClose={onClose} vw={70} vh={75}>
      <Box
        sx={{
          flex: 1,
          minHeight: 0,
          mx: 2,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          bgcolor: "background.default",
          border: "1px solid",
          borderColor: "divider",
          borderRadius: 1,
          overflow: "hidden",
        }}
      >
        {preview === null && <CircularProgress size={24} />}
        {preview?.status === "NO_SCALE" && (
          <Typography variant="body2" color="text.secondary">
            {noScaleS}
          </Typography>
        )}
        {preview?.status === "ERROR" && (
          <Typography variant="body2" color="error">
            {errorS}
          </Typography>
        )}
        {isReady && !hasAnyPart && (
          <Typography variant="body2" color="text.secondary">
            {emptyS}
          </Typography>
        )}
        {isReady && hasAnyPart && (
          <Box
            component="svg"
            ref={svgRef}
            viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.w} ${viewBox.h}`}
            preserveAspectRatio="xMidYMid meet"
            onWheel={handleWheel}
            onPointerMove={handlePointerMove}
            sx={{
              maxWidth: "100%",
              maxHeight: "100%",
              aspectRatio: `${widthM} / ${heightM}`,
              height: "100%",
              bgcolor: "common.white",
              cursor: "grab",
              touchAction: "none",
            }}
          >
            {imageUrl && (
              <image
                href={imageUrl}
                x={0}
                y={0}
                width={widthM}
                height={heightM}
                preserveAspectRatio="none"
                opacity={0.35}
              />
            )}
            <path
              d={existingPath}
              stroke={EXISTING_COLOR}
              strokeWidth={1}
              {...lineProps}
            />
            <path
              d={newPath}
              stroke={theme.palette.secondary.main}
              strokeWidth={2}
              {...lineProps}
            />
            <path
              d={duplicatePath}
              stroke={DUPLICATE_COLOR}
              strokeWidth={3}
              {...lineProps}
            />
          </Box>
        )}
      </Box>

      {isReady && hasAnyPart && (
        <Box sx={{ px: 2, pt: 1, display: "flex", flexDirection: "column" }}>
          <Box sx={{ display: "flex", alignItems: "center", gap: 2 }}>
            {legendItem(theme.palette.secondary.main, legendNewS)}
            {legendItem(
              DUPLICATE_COLOR,
              `${legendDuplicateS} (${duplicateCount})`
            )}
            {legendItem(EXISTING_COLOR, legendExistingS)}
            <Box sx={{ flex: 1 }} />
            <Typography variant="caption" color="text.secondary">
              {zoomHintS}
            </Typography>
          </Box>
          <Box sx={{ display: "flex", alignItems: "center", flexWrap: "wrap" }}>
            {SOURCE_KEYS.map((key) => (
              <FormControlLabel
                key={key}
                disabled={!partsBySource[key].length}
                control={
                  <Checkbox
                    size="small"
                    checked={
                      enabledSources[key] && partsBySource[key].length > 0
                    }
                    onChange={(e) =>
                      setEnabledSources((sources) => ({
                        ...sources,
                        [key]: e.target.checked,
                      }))
                    }
                  />
                }
                label={
                  <Typography variant="body2">{getSourceLabel(key)}</Typography>
                }
              />
            ))}
            <FormControlLabel
              disabled={!duplicateCount}
              control={
                <Checkbox
                  size="small"
                  checked={skipDuplicates}
                  onChange={(e) => setSkipDuplicates(e.target.checked)}
                />
              }
              label={<Typography variant="body2">{skipDuplicatesS}</Typography>}
            />
          </Box>
        </Box>
      )}

      <DialogActions>
        <ButtonGeneric label={cancelS} size="small" onClick={onClose} />
        <ButtonGeneric
          label={createS}
          size="small"
          variant="contained"
          color="secondary"
          disabled={!isReady || !createCount || creating}
          onClick={handleCreate}
        />
      </DialogActions>
    </DialogGeneric>
  );
}
