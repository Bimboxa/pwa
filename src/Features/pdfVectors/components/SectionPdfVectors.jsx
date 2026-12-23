import { useMemo } from "react";

import { useDispatch, useSelector } from "react-redux";

import {
  setVectorFilters,
  setVectorPreviewImageOpacity,
  setVectorsEnabled,
} from "Features/baseMapCreator/baseMapCreatorSlice";

import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  Divider,
  FormControlLabel,
  Slider,
  Switch,
  Typography,
} from "@mui/material";

import {
  DEFAULT_MAX_HATCH_SPACING,
  NO_MAX_LINE_WIDTH,
  PDF_VECTOR_PRESETS,
  POINTS_PER_MM,
  getPdfVectorExclusions,
  isDarkColor,
} from "../utils/filterPdfVectorPaths";

// « Vecteurs » mode of the left column of the base map creator (PDF source): the filters of the
// vectors of the page, previewed live over the page image
// (LayerPdfVectorsPreview). When enabled, the next added base map takes the
// kept vectors of its crop.
//
// selection: result of usePdfVectorSelection.
// controlled: { filters, onFiltersChange(changes), imageOpacity,
// onImageOpacityChange(value) } — the filters live in the host instead of the
// creator slice (« Modifier les vecteurs » of an existing base map,
// DialogEditBaseMapPdfVectors): no « add to the base map » switch then.

const MAX_COLORS = 30;
// sliders, in millimetres on the sheet
const WIDTH_SLIDER_MAX = 1;
const SIZE_SLIDER_MAX = 20;
const HATCH_SPACING_SLIDER_MIN = 0.2;
const HATCH_SPACING_SLIDER_MAX = 5;

const formatMm = (value) =>
  `${value.toLocaleString("fr-FR", { maximumFractionDigits: 2 })} mm`;

function Row({ checked, onToggle, disabled, children, count }) {
  return (
    <Box
      onClick={disabled ? undefined : onToggle}
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 0.75,
        pr: 0.5,
        borderRadius: 1,
        cursor: disabled ? "default" : "pointer",
        opacity: disabled ? 0.45 : 1,
        "&:hover": disabled ? {} : { bgcolor: "action.hover" },
      }}
    >
      <Checkbox
        size="small"
        checked={checked}
        disabled={disabled}
        sx={{ p: 0.5 }}
      />
      {children}
      <Typography
        variant="caption"
        color="text.secondary"
        sx={{ ml: "auto", pl: 0.5, flexShrink: 0 }}
      >
        {count.toLocaleString("fr-FR")}
      </Typography>
    </Box>
  );
}

// Title of a list of rows, with a checkbox checking / unchecking them all.
function GroupTitle({ label, values, disabledValues, onSetAll }) {
  const offCount = values.filter((value) =>
    disabledValues.includes(value)
  ).length;
  const allOn = offCount === 0;
  return (
    <Box
      onClick={() => onSetAll(!allOn)}
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 0.75,
        borderRadius: 1,
        cursor: "pointer",
        "&:hover": { bgcolor: "action.hover" },
      }}
    >
      <Checkbox
        size="small"
        checked={allOn}
        indeterminate={!allOn && offCount < values.length}
        sx={{ p: 0.5 }}
      />
      <Typography variant="caption" color="text.secondary">
        {label}
      </Typography>
    </Box>
  );
}

export default function SectionPdfVectors({ selection, controlled = null }) {
  const dispatch = useDispatch();

  // strings

  const loadingS = "Analyse des traits de la page…";
  const errorS = "Les traits de cette page n'ont pas pu être lus.";
  const emptyS =
    "Aucun trait vectoriel sur cette page : c'est sans doute un plan scanné.";
  const enableS = "Ajouter les vecteurs au fond de plan";
  const enableHelpS =
    "Les traits retenus (en rose sur la page) sont joints au prochain fond de plan ajouté, dans la limite du cadre. Ils servent au pinceau et à la détection au survol (S).";
  const presetsS = "Réglages";
  const kindsS = "Tracés";
  const strokesS = "Traits";
  const fillsS = "Remplissages";
  const darkOnlyS = "Noir et gris foncé uniquement";
  const widthS = "Épaisseur de trait";
  const minSizeS = "Taille minimale";
  const cleaningS = "Nettoyage";
  const excludeHatchesS = "Retirer les hachures";
  const excludeDiagonalsS = "Retirer les traits à ±45°";
  const hatchSpacingS = "Espacement maximal des hachures";
  const colorsS = "Couleurs";
  const layersS = "Calques du PDF";
  const imageOpacityS = "Opacité de l'image";
  const nothingKeptS = "Aucun tracé retenu avec ces réglages :";
  const recheckLayersS = "Recocher tous les calques";
  const exclusionS = {
    layer: "sur des calques décochés",
    size: "plus petits que la taille minimale",
    hatch: "traits de hachure (case « Retirer les hachures » cochée)",
    diagonal: "traits à ±45° (case « Retirer les traits à ±45° » cochée)",
    strokesOff: "traits (case « Traits » décochée)",
    fillsOff: "remplissages (case « Remplissages » décochée)",
    lineWidth: "hors de la plage d'épaisseur de trait",
    color: "d'une couleur décochée ou non foncée",
  };

  // data

  const enabled = useSelector((s) => s.baseMapCreator.vectorsEnabled);
  const creatorFilters = useSelector((s) => s.baseMapCreator.vectorFilters);
  const creatorImageOpacity = useSelector(
    (s) => s.baseMapCreator.vectorPreviewImageOpacity
  );
  const rawFilters = controlled?.filters ?? creatorFilters;
  const imageOpacity = controlled?.imageOpacity ?? creatorImageOpacity;
  const { status, vectors, kept, filters } = selection;

  // helpers

  const total = vectors?.paths.length ?? 0;
  const keptCount = kept?.length ?? 0;
  const isPreset = (preset) =>
    Object.entries(preset).every(([key, value]) => rawFilters[key] === value);
  const minWidthMm = (filters?.minLineWidth ?? 0) / POINTS_PER_MM;
  // filters is null until the vectors of the page are read
  const hasMaxWidth =
    (filters?.maxLineWidth ?? NO_MAX_LINE_WIDTH) < NO_MAX_LINE_WIDTH;
  const maxWidthMm = hasMaxWidth
    ? Math.min(WIDTH_SLIDER_MAX, filters.maxLineWidth / POINTS_PER_MM)
    : WIDTH_SLIDER_MAX;
  const minSizeMm = (filters?.minSize ?? 0) / POINTS_PER_MM;
  const maxHatchSpacing = filters?.maxHatchSpacing ?? DEFAULT_MAX_HATCH_SPACING;
  const maxHatchSpacingMm = maxHatchSpacing / POINTS_PER_MM;
  // strokes of the page the two cleaning filters are about
  const cleaningCounts = useMemo(() => {
    const counts = { excludeHatches: 0, excludeDiagonals: 0 };
    for (const path of vectors?.paths ?? []) {
      if (path.hatchSpacing > 0 && path.hatchSpacing <= maxHatchSpacing)
        counts.excludeHatches++;
      if (path.isDiagonal) counts.excludeDiagonals++;
    }
    return counts;
  }, [vectors, maxHatchSpacing]);
  const colors = (vectors?.colors ?? []).slice(0, MAX_COLORS);
  const layers = vectors?.hasLayers ? vectors.layers : [];
  const allColors = (vectors?.colors ?? []).map(({ color }) => color);
  const allLayers = layers.map(({ name }) => name);
  // what stops the paths, only when nothing is kept: checked colours may
  // exist as fills only, or sit on unchecked layers
  const exclusions = useMemo(() => {
    if (!vectors || !filters || kept?.length) return [];
    return Object.entries(getPdfVectorExclusions(vectors.paths, filters))
      .filter(([, count]) => count > 0)
      .sort((a, b) => b[1] - a[1]);
  }, [vectors, filters, kept]);

  // handlers

  const update = (changes) =>
    controlled
      ? controlled.onFiltersChange(changes)
      : dispatch(setVectorFilters(changes));

  function handleWidthChange(_event, [min, max]) {
    update({
      minLineWidth: min * POINTS_PER_MM,
      maxLineWidth:
        max >= WIDTH_SLIDER_MAX ? NO_MAX_LINE_WIDTH : max * POINTS_PER_MM,
    });
  }

  function toggle(key, value) {
    const list = filters[key];
    update({
      [key]: list.includes(value)
        ? list.filter((item) => item !== value)
        : [...list, value],
    });
  }

  // every value of the page, the ones not listed included
  function setAll(key, values, on) {
    update({ [key]: on ? [] : values });
  }

  // render

  if (status !== "ready" || !total) {
    return (
      <Box
        sx={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 1.5,
          p: 3,
          textAlign: "center",
          color: "text.secondary",
        }}
      >
        {status === "loading" || status === "idle" ? (
          <>
            <CircularProgress size={24} />
            <Typography variant="body2">{loadingS}</Typography>
          </>
        ) : (
          <Typography variant="body2">
            {status === "error" ? errorS : emptyS}
          </Typography>
        )}
      </Box>
    );
  }

  return (
    <Box
      sx={{
        flex: 1,
        minHeight: 0,
        overflow: "auto",
        bgcolor: "background.paper",
      }}
    >
      <Box sx={{ px: 2, pt: 1.5, pb: 1 }}>
        {!controlled && (
          <>
            <FormControlLabel
              control={
                <Switch
                  size="small"
                  checked={enabled}
                  onChange={(event) =>
                    dispatch(setVectorsEnabled(event.target.checked))
                  }
                />
              }
              label={<Typography variant="body2">{enableS}</Typography>}
            />
            <Typography
              variant="caption"
              color="text.secondary"
              sx={{ display: "block", mt: 0.5, mb: 1.5 }}
            >
              {enableHelpS}
            </Typography>
          </>
        )}
        <Typography variant="body2" sx={{ fontWeight: "bold" }}>
          {`${keptCount.toLocaleString("fr-FR")} tracés retenus sur ${total.toLocaleString("fr-FR")}`}
        </Typography>
        {exclusions.length > 0 && (
          <Alert severity="warning" sx={{ mt: 1, py: 0, px: 1 }}>
            <Typography variant="caption" sx={{ display: "block" }}>
              {nothingKeptS}
            </Typography>
            {exclusions.map(([key, count]) => (
              <Typography key={key} variant="caption" sx={{ display: "block" }}>
                {`• ${count.toLocaleString("fr-FR")} ${exclusionS[key]}`}
              </Typography>
            ))}
            {/* the layers list sits at the bottom of the panel, and a page
                without layers shows none */}
            {exclusions.some(([key]) => key === "layer") && (
              <Button
                size="small"
                color="inherit"
                onClick={() => update({ disabledLayers: [] })}
                sx={{ mt: 0.5, textTransform: "none" }}
              >
                {recheckLayersS}
              </Button>
            )}
          </Alert>
        )}
      </Box>
      <Divider />

      <Box
        sx={{
          px: 2,
          py: 1.5,
          display: "flex",
          flexDirection: "column",
          gap: 1.5,
        }}
      >
        <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
          <Typography variant="caption" color="text.secondary">
            {presetsS}
          </Typography>
          {[
            ["DARK_LINES", "Traits foncés"],
            ["ALL", "Tout"],
          ].map(([key, label]) => (
            <Chip
              key={key}
              label={label}
              size="small"
              color={
                isPreset(PDF_VECTOR_PRESETS[key]) ? "secondary" : "default"
              }
              onClick={() => update(PDF_VECTOR_PRESETS[key])}
            />
          ))}
        </Box>

        <Box>
          <Typography variant="caption" color="text.secondary">
            {kindsS}
          </Typography>
          <Box sx={{ display: "flex", flexWrap: "wrap", columnGap: 1 }}>
            {[
              ["includeStrokes", strokesS],
              ["includeFills", fillsS],
              ["darkOnly", darkOnlyS],
            ].map(([key, label]) => (
              <FormControlLabel
                key={key}
                control={
                  <Checkbox
                    size="small"
                    checked={Boolean(filters[key])}
                    onChange={(event) =>
                      update({ [key]: event.target.checked })
                    }
                    sx={{ py: 0.25 }}
                  />
                }
                label={<Typography variant="body2">{label}</Typography>}
              />
            ))}
          </Box>
        </Box>

        <Box>
          <Typography variant="caption" color="text.secondary">
            {`${widthS} : ${formatMm(minWidthMm)} → ${hasMaxWidth ? formatMm(maxWidthMm) : "∞"}`}
          </Typography>
          <Box sx={{ px: 1 }}>
            <Slider
              size="small"
              min={0}
              max={WIDTH_SLIDER_MAX}
              step={0.01}
              value={[Math.min(minWidthMm, WIDTH_SLIDER_MAX), maxWidthMm]}
              onChange={handleWidthChange}
              disabled={!filters.includeStrokes}
            />
          </Box>
          <Typography variant="caption" color="text.secondary">
            {`${minSizeS} : ${formatMm(minSizeMm)}`}
          </Typography>
          <Box sx={{ px: 1 }}>
            <Slider
              size="small"
              min={0}
              max={SIZE_SLIDER_MAX}
              step={0.5}
              value={Math.min(minSizeMm, SIZE_SLIDER_MAX)}
              onChange={(_event, value) =>
                update({ minSize: value * POINTS_PER_MM })
              }
            />
          </Box>
        </Box>

        <Box>
          <Typography variant="caption" color="text.secondary">
            {cleaningS}
          </Typography>
          {[
            ["excludeHatches", excludeHatchesS],
            ["excludeDiagonals", excludeDiagonalsS],
          ].map(([key, label]) => (
            <Row
              key={key}
              count={cleaningCounts[key]}
              checked={Boolean(filters[key])}
              disabled={!filters.includeStrokes}
              onToggle={() => update({ [key]: !filters[key] })}
            >
              <Typography variant="body2">{label}</Typography>
            </Row>
          ))}
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ display: "block", mt: 0.5 }}
          >
            {`${hatchSpacingS} : ${formatMm(maxHatchSpacingMm)}`}
          </Typography>
          <Box sx={{ px: 1 }}>
            <Slider
              size="small"
              min={HATCH_SPACING_SLIDER_MIN}
              max={HATCH_SPACING_SLIDER_MAX}
              step={0.1}
              value={Math.min(maxHatchSpacingMm, HATCH_SPACING_SLIDER_MAX)}
              onChange={(_event, value) =>
                update({ maxHatchSpacing: value * POINTS_PER_MM })
              }
              disabled={!filters.includeStrokes || !filters.excludeHatches}
            />
          </Box>
        </Box>

        <Box>
          <GroupTitle
            label={colorsS}
            values={allColors}
            disabledValues={filters.disabledColors}
            onSetAll={(on) => setAll("disabledColors", allColors, on)}
          />
          {colors.map(({ color, count }) => (
            <Row
              key={color}
              count={count}
              checked={!filters.disabledColors.includes(color)}
              disabled={filters.darkOnly && !isDarkColor(color)}
              onToggle={() => toggle("disabledColors", color)}
            >
              <Box
                sx={{
                  width: 14,
                  height: 14,
                  borderRadius: "3px",
                  bgcolor: color,
                  border: (theme) => `1px solid ${theme.palette.divider}`,
                }}
              />
              <Typography variant="body2" sx={{ fontFamily: "monospace" }}>
                {color}
              </Typography>
            </Row>
          ))}
        </Box>

        {layers.length > 0 && (
          <Box>
            <GroupTitle
              label={layersS}
              values={allLayers}
              disabledValues={filters.disabledLayers}
              onSetAll={(on) => setAll("disabledLayers", allLayers, on)}
            />
            {layers.map(({ name, count }) => (
              <Row
                key={name}
                count={count}
                checked={!filters.disabledLayers.includes(name)}
                onToggle={() => toggle("disabledLayers", name)}
              >
                <Typography
                  variant="body2"
                  noWrap
                  title={name}
                  sx={{ minWidth: 0 }}
                >
                  {name}
                </Typography>
              </Row>
            ))}
          </Box>
        )}

        <Box>
          <Typography variant="caption" color="text.secondary">
            {`${imageOpacityS} : ${imageOpacity} %`}
          </Typography>
          <Box sx={{ px: 1 }}>
            <Slider
              size="small"
              min={0}
              max={100}
              step={5}
              value={imageOpacity}
              onChange={(_event, value) =>
                controlled
                  ? controlled.onImageOpacityChange(value)
                  : dispatch(setVectorPreviewImageOpacity(value))
              }
            />
          </Box>
        </Box>
      </Box>
    </Box>
  );
}
