import { useState, useEffect, useRef } from "react";

import useIsMobile from "Features/layout/hooks/useIsMobile";
import useIsLandscape from "Features/layout/hooks/useIsLandscape";
import useVisualViewportRect from "Features/layout/hooks/useVisualViewportRect";

import {
  Box,
  Typography,
  TextField,
  Button,
  Dialog,
  IconButton,
  CircularProgress,
  ToggleButtonGroup,
  ToggleButton,
} from "@mui/material";
import {
  AddLocationAlt as PlacePointIcon,
  Architecture as ScaleIcon,
  CheckCircle as DoneIcon,
  Close as CloseIcon,
  Transform as RectifyIcon,
} from "@mui/icons-material";

import ImageZoomPanPicker from "Features/images/components/ImageZoomPanPicker";

import computeImageRectification from "Features/imageRectification/utils/computeImageRectification";
import bakeRectifiedImage from "Features/imageRectification/utils/bakeRectifiedImage";

import theme from "Styles/theme";

// below this distance (image px), the 2 points cannot define a scale
const MIN_DISTANCE_PX = 2;
// same color as the editor's scale tool (ButtonEditScaleVariantFirst + its
// MEASURE stroke), shared by the shapes drawn on the image
const TOOL_COLOR = theme.palette.secondary.main;
// same fluorescent green as the pending point of the picker / the map editor
const PENDING_POINT_COLOR = "#00ff00";
// initial rectification quad: this share of the image is left on each side
const QUAD_INSET = 0.25;

function getNameFromFile(file) {
  const fileName = file?.name ?? "";
  const lastDotIndex = fileName.lastIndexOf(".");
  return lastDotIndex > 0 ? fileName.substring(0, lastDotIndex) : fileName;
}

function getDefaultQuad({ width, height }) {
  const x0 = width * QUAD_INSET;
  const x1 = width * (1 - QUAD_INSET);
  const y0 = height * QUAD_INSET;
  const y1 = height * (1 - QUAD_INSET);
  return [
    { x: x0, y: y0 },
    { x: x1, y: y0 },
    { x: x1, y: y1 },
    { x: x0, y: y1 },
  ];
}

// Tool entry of the bottom panel: icon + label, a green check once done.
function ButtonTool({ icon, label, done, onClick }) {
  return (
    <Button
      onClick={onClick}
      variant="outlined"
      color="secondary"
      startIcon={done ? <DoneIcon color="success" /> : icon}
      sx={{
        flex: 1,
        minWidth: 0,
        minHeight: 44,
        borderRadius: 99,
        bgcolor: "background.paper",
        whiteSpace: "nowrap",
      }}
    >
      {label}
    </Button>
  );
}

/**
 * Creation dialog of a base map from an image / a photo: name, 3D plane
 * orientation, and two optional tools working on the image:
 * - « Redresser »: the 4 corners of a quad are placed on a real rectangle of
 *   the photographed surface (its edges are the vanishing lines); the photo
 *   is warped so that this surface is seen from the front
 *   (Features/imageRectification). The base map is then created from the
 *   rectified image;
 * - « Échelle »: 2 points picked on the image + their real distance.
 *
 * One tool at a time, driven from the bottom panel (thumb reach on a phone,
 * where the dialog is full screen and follows the on-screen keyboard; the
 * panel sits on the right of the image when the phone is in landscape).
 *
 * Mount it only while a file is selected: its state is initialized from the
 * file and the listing.
 *
 * `isPhoto` (« Photo » source): the two tools are chained right after the
 * photo is picked — the dialog opens on « Redresser », which leads to
 * « Échelle » (applied or skipped). Both stay optional.
 *
 * onCreate({ name, orientation, meterByPx, file, quad }) — meterByPx is null
 * when no scale was defined, file is the rectified image (undefined when the
 * photo was not rectified: the selected file is used as is), quad the
 * rectification quad, normalized [0..1] on the photo as shot (null when not
 * rectified).
 */
export default function DialogCreateBaseMapFromImage({
  file,
  listing,
  isPhoto,
  onClose,
  onCreate,
}) {
  // strings

  const namePlaceholderS = "Nom du fond de plan";
  const createS = "Créer le fond de plan";
  const horizontalS = "Horizontal";
  const verticalS = "Vertical";
  const closeS = "Fermer";
  const cancelS = "Annuler";
  const skipS = "Passer";
  const okS = "OK";
  const rectifyS = "Redresser";
  const rectifiedS = "Redressée";
  const applyRectifyS = "Redresser la photo";
  const rectifyHintS =
    "Placez les 4 coins sur un rectangle réel de la surface : carrelage, porte, pan de mur…";
  const rectifyErrorS =
    "Redressement impossible : les 4 coins doivent former un quadrilatère.";
  const resetRectifyS = "Photo d'origine";
  const scaleS = "Échelle";
  const firstPointS = "Touchez le 1er point d'une longueur connue";
  const secondPointS = "Touchez le 2e point";
  const placePointS = "Placer le point";
  const pendingPointS =
    "Ajustez le point (glissez pour viser), puis placez-le.";
  const distanceLabelS = "Distance (m)";
  const enterDistanceS = "Saisissez la distance entre les 2 points";
  const tooCloseS = "Les deux points sont trop proches";
  const scaleDefinedS = "Échelle définie";
  const clearScaleS = "Effacer";
  const scaleClearedS = "Échelle effacée : à redéfinir sur la photo redressée.";
  const scaleClearedOriginalS =
    "Échelle effacée : à redéfinir sur la photo d'origine.";

  // data

  const isMobile = useIsMobile();
  // phone held in landscape: the height is scarce, the panel moves to the
  // right of the image
  const sidePanel = useIsLandscape() && isMobile;
  const viewportRect = useVisualViewportRect(isMobile);

  // state

  const [sourceUrl, setSourceUrl] = useState(null);
  const [sourceSize, setSourceSize] = useState(null);
  const [name, setName] = useState(() => getNameFromFile(file));
  // 3D plane orientation (floor / wall)
  const [orientation, setOrientation] = useState(
    listing?.verticalBaseMaps ? "VERTICAL" : "HORIZONTAL"
  );
  // null | "RECTIFY" | "SCALE"
  const [tool, setTool] = useState(null);
  // rectification quad, px of the source image
  const [quad, setQuad] = useState(null);
  // { file, url, quad } of the rectified image (quad: the one applied)
  const [rectified, setRectified] = useState(null);
  const [rectifying, setRectifying] = useState(false);
  const [rectifyError, setRectifyError] = useState(false);
  // scale points, px of the displayed image (rectified when it is)
  const [points, setPoints] = useState([]);
  // touch: point aimed on the image, not yet placed (same px as the points)
  const [pendingPoint, setPendingPoint] = useState(null);
  const [distance, setDistance] = useState("");
  const [creating, setCreating] = useState(false);
  // the scale was dropped by a rectification (or its reset): the cote is
  // always taken on the final image, i.e. after the homography
  const [scaleCleared, setScaleCleared] = useState(false);
  // photo flow: « Redresser » opens by itself, then leads to « Échelle »
  const [guided, setGuided] = useState(Boolean(isPhoto));
  const guidedOpenedRef = useRef(false);

  // helpers

  const isRectifyTool = tool === "RECTIFY";
  const isScaleTool = tool === "SCALE";
  // the quad is drawn on the photo as shot
  const displayedUrl = isRectifyTool
    ? sourceUrl
    : (rectified?.url ?? sourceUrl);

  const distancePx =
    points.length === 2
      ? Math.hypot(points[1].x - points[0].x, points[1].y - points[0].y)
      : null;
  const isTooClose = distancePx !== null && distancePx < MIN_DISTANCE_PX;
  const distanceM = parseFloat(distance.replace(",", "."));
  const meterByPx =
    distancePx !== null && !isTooClose && distanceM > 0
      ? distanceM / distancePx
      : null;
  const showDistanceField = points.length === 2 && !isTooClose;

  let scaleHelper = enterDistanceS;
  if (pendingPoint) scaleHelper = pendingPointS;
  else if (points.length === 0) scaleHelper = firstPointS;
  else if (points.length === 1) scaleHelper = secondPointS;
  else if (isTooClose) scaleHelper = tooCloseS;
  else if (meterByPx) scaleHelper = scaleDefinedS;

  // effects

  useEffect(() => {
    if (!file) return;
    const objectUrl = URL.createObjectURL(file);
    setSourceUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [file]);

  useEffect(() => {
    const url = rectified?.url;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [rectified]);

  // photo flow: straight to « Redresser » once the photo size is known
  useEffect(() => {
    if (!guided || !sourceSize || guidedOpenedRef.current) return;
    guidedOpenedRef.current = true;
    setQuad(getDefaultQuad(sourceSize));
    setTool("RECTIFY");
  }, [guided, sourceSize]);

  // handlers

  // end of « Redresser »: back to the tools, or on to « Échelle » in the
  // photo flow
  function closeRectifyTool() {
    setTool(guided ? "SCALE" : null);
    setGuided(false);
  }

  function handleOrientationChange(_, value) {
    if (value) setOrientation(value);
  }

  function handleImageSizeChange(size) {
    // the source image is the one displayed while rectifying, or before any
    // rectification
    if (isRectifyTool || !rectified) setSourceSize(size);
  }

  function clearScale() {
    setPoints([]);
    setPendingPoint(null);
    setDistance("");
  }

  function handlePointsChange(nextPoints) {
    setPoints(nextPoints);
    if (nextPoints.length < 2) setDistance("");
  }

  function handlePlacePendingPoint() {
    if (!pendingPoint) return;
    handlePointsChange(
      points.length >= 2 ? [pendingPoint] : [...points, pendingPoint]
    );
    setPendingPoint(null);
  }

  function handleOpenRectify() {
    if (!sourceSize) return;
    if (!quad) setQuad(getDefaultQuad(sourceSize));
    setRectifyError(false);
    setTool("RECTIFY");
  }

  async function handleApplyRectify() {
    if (rectifying) return;
    const rectification = computeImageRectification({
      quad,
      imageSize: sourceSize,
    });
    if (!rectification) {
      setRectifyError(true);
      return;
    }
    setRectifying(true);
    try {
      // let the spinner paint before the (synchronous) pixel loop
      await new Promise((resolve) => setTimeout(resolve, 30));
      const baked = await bakeRectifiedImage({
        imageUrl: sourceUrl,
        rectification,
        fileName: `${getNameFromFile(file) || "image"}.jpg`,
      });
      if (!baked) {
        setRectifyError(true);
        return;
      }
      setRectified({
        file: baked.file,
        url: URL.createObjectURL(baked.file),
        quad: quad.map((point) => ({
          x: point.x / sourceSize.width,
          y: point.y / sourceSize.height,
        })),
      });
      // the scale points were picked on another image
      setScaleCleared(Boolean(meterByPx) && !guided);
      clearScale();
      closeRectifyTool();
    } catch (error) {
      console.error("[DialogCreateBaseMapFromImage] rectification", error);
      setRectifyError(true);
    } finally {
      setRectifying(false);
    }
  }

  function handleResetRectify() {
    setRectified(null);
    setQuad(null);
    setScaleCleared(Boolean(meterByPx));
    clearScale();
    setTool(null);
  }

  async function handleCreate() {
    if (!name || creating) return;
    setCreating(true);
    try {
      await onCreate?.({
        name,
        orientation,
        meterByPx,
        file: rectified?.file,
        quad: rectified?.quad ?? null,
      });
    } finally {
      setCreating(false);
    }
  }

  // render

  const hintSx = { color: "text.secondary", lineHeight: 1.35 };
  const fieldSx = {
    "& .MuiOutlinedInput-root": { borderRadius: 2 },
    // 16px inputs on a phone: iOS zooms the page on the focus of a smaller one
    ...(isMobile && { "& .MuiInputBase-input": { fontSize: 16 } }),
  };
  const actionSx = { minHeight: 44, borderRadius: 99, px: 2.5 };

  return (
    <Dialog
      open={Boolean(file)}
      onClose={onClose}
      fullScreen={isMobile}
      maxWidth={false}
      slotProps={{
        paper: {
          sx: {
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
            ...(isMobile
              ? viewportRect && {
                  position: "fixed",
                  top: viewportRect.top,
                  left: 0,
                  height: viewportRect.height,
                  maxHeight: "none",
                }
              : { width: "70vw", height: "80vh", borderRadius: 4 }),
          },
        },
      }}
    >
      {/* header: close + name */}
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          pl: 0.5,
          pr: 1.5,
          py: 1,
          pt: isMobile ? "calc(8px + env(safe-area-inset-top))" : 1,
          flexShrink: 0,
          borderBottom: "1px solid",
          borderColor: "divider",
        }}
      >
        <IconButton
          onClick={onClose}
          aria-label={closeS}
          sx={{ width: 44, height: 44 }}
        >
          <CloseIcon />
        </IconButton>
        <TextField
          placeholder={namePlaceholderS}
          value={name}
          onChange={(e) => setName(e.target.value)}
          size="small"
          sx={{ flex: 1, minWidth: 0, ...fieldSx }}
        />
      </Box>

      <Box
        sx={{
          flex: 1,
          minHeight: 0,
          display: "flex",
          flexDirection: sidePanel ? "row" : "column",
        }}
      >
        {/* image */}
        <Box sx={{ flex: 1, minWidth: 0, minHeight: 0, position: "relative" }}>
          <ImageZoomPanPicker
            url={displayedUrl}
            picking={isScaleTool}
            points={isScaleTool || meterByPx ? points : []}
            onPointsChange={handlePointsChange}
            pendingPoint={isScaleTool ? pendingPoint : null}
            onPendingPointChange={setPendingPoint}
            quad={isRectifyTool ? quad : null}
            onQuadChange={setQuad}
            markerColor={TOOL_COLOR}
            onImageSizeChange={handleImageSizeChange}
          />
          {rectifying && (
            <Box
              sx={{
                position: "absolute",
                inset: 0,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                bgcolor: "rgba(255, 255, 255, 0.6)",
              }}
            >
              <CircularProgress color="secondary" />
            </Box>
          )}
        </Box>

        {/* bottom panel: the tools, or the controls of the active tool */}
        <Box
          sx={{
            flexShrink: 0,
            display: "flex",
            flexDirection: "column",
            gap: 1.5,
            px: 2,
            pt: 1.5,
            pb: isMobile ? "calc(12px + env(safe-area-inset-bottom))" : 2,
            borderColor: "divider",
            bgcolor: "background.paper",
            ...(sidePanel
              ? {
                  width: 300,
                  justifyContent: "center",
                  overflowY: "auto",
                  borderLeft: "1px solid",
                  borderLeftColor: "divider",
                  pr: "calc(16px + env(safe-area-inset-right))",
                }
              : { borderTop: "1px solid", borderTopColor: "divider" }),
          }}
        >
          {isRectifyTool && (
            <>
              <Typography
                variant="body2"
                sx={rectifyError ? { color: "error.main" } : hintSx}
              >
                {rectifyError ? rectifyErrorS : rectifyHintS}
              </Typography>
              <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
                {rectified && (
                  <Button
                    onClick={handleResetRectify}
                    color="inherit"
                    disabled={rectifying}
                    sx={actionSx}
                  >
                    {resetRectifyS}
                  </Button>
                )}
                <Box sx={{ flex: 1 }} />
                <Button
                  onClick={closeRectifyTool}
                  color="inherit"
                  disabled={rectifying}
                  sx={actionSx}
                >
                  {guided ? skipS : cancelS}
                </Button>
                <Button
                  onClick={handleApplyRectify}
                  variant="contained"
                  color="secondary"
                  disableElevation
                  disabled={rectifying}
                  sx={actionSx}
                >
                  {applyRectifyS}
                </Button>
              </Box>
            </>
          )}

          {isScaleTool && (
            <>
              <Typography
                variant="body2"
                sx={
                  meterByPx && !pendingPoint
                    ? { color: "success.main" }
                    : hintSx
                }
              >
                {scaleHelper}
              </Typography>
              <Box
                sx={{
                  display: "flex",
                  alignItems: "center",
                  gap: 1,
                  flexWrap: "wrap",
                }}
              >
                {showDistanceField && !pendingPoint && (
                  <TextField
                    label={distanceLabelS}
                    value={distance}
                    onChange={(e) => setDistance(e.target.value)}
                    size="small"
                    autoFocus
                    sx={{ width: 150, ...fieldSx }}
                    slotProps={{ htmlInput: { inputMode: "decimal" } }}
                  />
                )}
                <Box sx={{ flex: 1 }} />
                <Button
                  onClick={() => {
                    clearScale();
                    setTool(null);
                  }}
                  color="inherit"
                  sx={actionSx}
                >
                  {points.length > 0 ? clearScaleS : cancelS}
                </Button>
                {pendingPoint && (
                  <Button
                    onClick={handlePlacePendingPoint}
                    startIcon={<PlacePointIcon />}
                    sx={{
                      ...actionSx,
                      fontWeight: 700,
                      whiteSpace: "nowrap",
                      bgcolor: PENDING_POINT_COLOR,
                      color: "grey.900",
                      "&:hover": { bgcolor: PENDING_POINT_COLOR },
                    }}
                  >
                    {placePointS}
                  </Button>
                )}
                <Button
                  onClick={() => {
                    if (!meterByPx) clearScale();
                    setPendingPoint(null);
                    setTool(null);
                  }}
                  variant="contained"
                  color="secondary"
                  disableElevation
                  disabled={points.length > 0 && !meterByPx}
                  sx={actionSx}
                >
                  {okS}
                </Button>
              </Box>
            </>
          )}

          {!tool && (
            <>
              <Box sx={{ display: "flex", gap: 1 }}>
                <ButtonTool
                  icon={<RectifyIcon />}
                  label={rectified ? rectifiedS : rectifyS}
                  done={Boolean(rectified)}
                  onClick={handleOpenRectify}
                />
                <ButtonTool
                  icon={<ScaleIcon />}
                  label={scaleS}
                  done={Boolean(meterByPx)}
                  onClick={() => {
                    setScaleCleared(false);
                    setTool("SCALE");
                  }}
                />
              </Box>
              {scaleCleared && (
                <Typography variant="caption" sx={{ color: "warning.dark" }}>
                  {rectified ? scaleClearedS : scaleClearedOriginalS}
                </Typography>
              )}
              <Box
                sx={{
                  display: "flex",
                  gap: 1,
                  flexDirection: isMobile ? "column" : "row",
                  alignItems: isMobile ? "stretch" : "center",
                }}
              >
                <ToggleButtonGroup
                  value={orientation}
                  exclusive
                  onChange={handleOrientationChange}
                  size="small"
                  fullWidth={isMobile}
                  sx={{ flexShrink: 0 }}
                >
                  <ToggleButton
                    value="HORIZONTAL"
                    sx={{ minHeight: 40, px: 2 }}
                  >
                    <Typography variant="body2">{horizontalS}</Typography>
                  </ToggleButton>
                  <ToggleButton value="VERTICAL" sx={{ minHeight: 40, px: 2 }}>
                    <Typography variant="body2">{verticalS}</Typography>
                  </ToggleButton>
                </ToggleButtonGroup>
                <Box sx={{ flex: 1 }} />
                <Button
                  onClick={handleCreate}
                  variant="contained"
                  color="secondary"
                  disableElevation
                  disabled={!name || creating}
                  sx={{
                    ...actionSx,
                    minHeight: 48,
                    minWidth: sidePanel ? 0 : 220,
                  }}
                >
                  {creating ? (
                    <CircularProgress size={18} color="inherit" />
                  ) : (
                    createS
                  )}
                </Button>
              </Box>
            </>
          )}
        </Box>
      </Box>
    </Dialog>
  );
}
