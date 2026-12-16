import { useMemo, useState } from "react";
import PropTypes from "prop-types";

import { Alert, Box, Button, TextField, Typography } from "@mui/material";

import DialogVectorImport from "Features/vectorImport/components/DialogVectorImport";
import useCreateBaseMapFromSvg from "../hooks/useCreateBaseMapFromSvg";

import getSvgFrame from "../utils/svgFrame.js";

const STRINGS = {
  title: "Importer un fond de plan SVG",
  formatLabel: "SVG",
  timeout:
    "La lecture du SVG a dépassé 30 secondes. Exportez une sélection plus petite.",
  readError: "Impossible de lire le SVG. Vérifiez le fichier et réessayez.",
  openError: "Impossible d’ouvrir le fichier SVG.",
  createError: "L’import du SVG a échoué.",
  previewAria: "Aperçu du SVG selon les calques visibles",
  footnote:
    "Les tracés, formes et symboles deviennent des polylignes et des polygones ; les courbes sont approchées par des segments. Les textes deviennent des textes éditables en Arial. Les motifs de remplissage deviennent des hachures diagonales. L’image de référence est le rendu d’origine du fichier.",
};

const createParseWorker = () =>
  new Worker(new URL("../workers/parseSvg.worker.js", import.meta.url), {
    type: "module",
  });

const parseMeters = (value) => {
  const number = Number(String(value).replace(",", ".").trim());
  return Number.isFinite(number) && number > 0 ? number : null;
};
const formatMeters = (value) => String(Number(value.toFixed(3)));

// An SVG has no real-world unit: the scale comes from the real width of the
// drawing, typed directly or derived from a reference dimension (two points
// picked on the preview + their real distance).
export default function DialogCreateBaseMapFromSvg({
  file,
  listing,
  onClose,
  onCreated,
}) {
  // strings

  const widthS = "Largeur réelle du dessin (m)";
  const widthHelperS = "Saisissez-la ou fixez une cote.";
  const dimensionS = "Fixer une cote";
  const cancelDimensionS = "Annuler la cote";
  const pickFirstS = "Cliquez le premier point de la cote sur l’aperçu.";
  const pickSecondS = "Cliquez le second point de la cote.";
  const lengthS = "Longueur réelle (m)";
  const applyS = "Appliquer";
  const dimensionAppliedS = "Cote de référence";

  // state

  const [drawing, setDrawing] = useState(null);
  const [width, setWidth] = useState("");
  const [picking, setPicking] = useState(false);
  const [points, setPoints] = useState([]);
  const [length, setLength] = useState("");
  // { points, meters } once a reference dimension drives the scale
  const [dimension, setDimension] = useState(null);

  // data

  const createBaseMap = useCreateBaseMapFromSvg();
  const drawingWidth = drawing
    ? drawing.bounds.maxX - drawing.bounds.minX
    : null;
  const widthMeters = parseMeters(width);
  const metersPerUnit =
    widthMeters && drawingWidth > 0 ? widthMeters / drawingWidth : null;
  const pickedDistance =
    points.length === 2
      ? Math.hypot(points[1].x - points[0].x, points[1].y - points[0].y)
      : 0;
  const lengthMeters = parseMeters(length);
  const markers = picking ? points : (dimension?.points ?? null);
  const previewProps = useMemo(
    () => ({
      markers,
      onPickPoint:
        picking && points.length < 2
          ? (point) => setPoints((previous) => [...previous, point])
          : null,
    }),
    [markers, picking, points.length]
  );

  // handlers

  function handleWidthChange(event) {
    setWidth(event.target.value);
    // A typed width replaces the reference dimension.
    setDimension(null);
  }

  function handleToggleDimension() {
    setPicking((previous) => !previous);
    setPoints([]);
    setLength("");
  }

  function handleApplyDimension() {
    if (!(pickedDistance > 0) || !lengthMeters || !(drawingWidth > 0)) return;
    setWidth(formatMeters((lengthMeters / pickedDistance) * drawingWidth));
    setDimension({ points, meters: lengthMeters });
    setPicking(false);
    setPoints([]);
    setLength("");
  }

  function handleCreate(args) {
    return createBaseMap({ ...args, file, metersPerUnit, listing });
  }

  // render

  return (
    <DialogVectorImport
      file={file}
      defaultName={file.name.replace(/\.svg$/i, "")}
      strings={STRINGS}
      createParseWorker={createParseWorker}
      getFrame={getSvgFrame}
      onDrawingParsed={setDrawing}
      scaleIsValid={Boolean(metersPerUnit)}
      scaleFields={
        <>
          <TextField
            label={widthS}
            value={width}
            onChange={handleWidthChange}
            size="small"
            sx={{ minWidth: 200 }}
            error={!metersPerUnit}
            helperText={!metersPerUnit ? widthHelperS : undefined}
            slotProps={{ htmlInput: { inputMode: "decimal" } }}
          />
          <Button
            variant={picking ? "contained" : "outlined"}
            color="inherit"
            size="small"
            onClick={handleToggleDimension}
            sx={{ alignSelf: "flex-start", height: 40 }}
          >
            {picking ? cancelDimensionS : dimensionS}
          </Button>
        </>
      }
      extraSection={
        picking ? (
          <Alert severity="info" icon={false} sx={{ mb: 2 }}>
            <Box
              sx={{
                display: "flex",
                alignItems: "center",
                gap: 2,
                flexWrap: "wrap",
              }}
            >
              <Typography variant="body2">
                {points.length === 0
                  ? pickFirstS
                  : points.length === 1
                    ? pickSecondS
                    : null}
              </Typography>
              {points.length === 2 && (
                <>
                  <TextField
                    autoFocus
                    label={lengthS}
                    value={length}
                    onChange={(event) => setLength(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") handleApplyDimension();
                    }}
                    size="small"
                    sx={{ width: 180, bgcolor: "background.paper" }}
                    slotProps={{ htmlInput: { inputMode: "decimal" } }}
                  />
                  <Button
                    variant="contained"
                    size="small"
                    disabled={!lengthMeters || !(pickedDistance > 0)}
                    onClick={handleApplyDimension}
                  >
                    {applyS}
                  </Button>
                </>
              )}
            </Box>
          </Alert>
        ) : dimension ? (
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ display: "block", mb: 1 }}
          >
            {dimensionAppliedS} : {formatMeters(dimension.meters)} m
          </Typography>
        ) : null
      }
      previewProps={previewProps}
      onCreate={handleCreate}
      onClose={onClose}
      onCreated={onCreated}
    />
  );
}

DialogCreateBaseMapFromSvg.propTypes = {
  file: PropTypes.object.isRequired,
  listing: PropTypes.object,
  onClose: PropTypes.func.isRequired,
  onCreated: PropTypes.func.isRequired,
};
