import { useState, useEffect } from "react";

import {
  Box,
  Typography,
  TextField,
  Button,
  Paper,
  IconButton,
  Tooltip,
  ToggleButtonGroup,
  ToggleButton,
} from "@mui/material";
import {
  Architecture as ScaleIcon,
  Close as ClearIcon,
} from "@mui/icons-material";

import DialogGeneric from "Features/layout/components/DialogGeneric";
import ButtonGeneric from "Features/layout/components/ButtonGeneric";
import ImageZoomPanPicker from "Features/images/components/ImageZoomPanPicker";

import theme from "Styles/theme";

// below this distance (image px), the 2 points cannot define a scale
const MIN_DISTANCE_PX = 2;
// same color as the editor's scale tool (ButtonEditScaleVariantFirst + its
// MEASURE stroke), shared by the segment drawn on the image and the scale
// panel to tie the input to the measured line
const SCALE_COLOR = theme.palette.secondary.main;

function getNameFromFile(file) {
  const fileName = file?.name ?? "";
  const lastDotIndex = fileName.lastIndexOf(".");
  return lastDotIndex > 0 ? fileName.substring(0, lastDotIndex) : fileName;
}

/**
 * Creation dialog of a base map from an image: name, 3D plane orientation
 * and optional scale (2 points picked on the image + their real distance).
 *
 * Mount it only while a file is selected: its state is initialized from the
 * file and the listing.
 *
 * onCreate({ name, orientation, meterByPx }) — meterByPx is null when no
 * scale was defined.
 */
export default function DialogCreateBaseMapFromImage({
  file,
  listing,
  onClose,
  onCreate,
}) {
  // strings

  const namePlaceholderS = "Nom du fond de plan";
  const createS = "Créer le fond de plan";
  const horizontalS = "Horizontal";
  const verticalS = "Vertical";
  const setScaleS = "Mettre à l'échelle";
  const scaleHintS = "Optionnel : cliquez 2 points et saisissez leur distance";
  const firstPointS = "Cliquez le 1er point sur l'image";
  const secondPointS = "Cliquez le 2e point sur l'image";
  const distanceLabelS = "Distance (m)";
  const enterDistanceS = "Saisissez la distance entre les 2 points";
  const tooCloseS = "Les deux points sont trop proches";
  const scaleDefinedS = "Échelle définie";
  const clearScaleS = "Effacer la cote";

  // state

  const [url, setUrl] = useState(null);
  const [name, setName] = useState(() => getNameFromFile(file));
  // 3D plane orientation (floor / wall)
  const [orientation, setOrientation] = useState(
    listing?.verticalBaseMaps ? "VERTICAL" : "HORIZONTAL"
  );
  const [picking, setPicking] = useState(false);
  // image px (natural size)
  const [points, setPoints] = useState([]);
  const [distance, setDistance] = useState("");
  const [creating, setCreating] = useState(false);

  // helpers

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

  const showDistanceField = picking && points.length === 2 && !isTooClose;

  let scaleHelper = null;
  if (picking) {
    if (points.length === 0) scaleHelper = firstPointS;
    else if (points.length === 1) scaleHelper = secondPointS;
    else if (isTooClose) scaleHelper = tooCloseS;
    else if (meterByPx) scaleHelper = scaleDefinedS;
    else scaleHelper = enterDistanceS;
  }

  // effects

  useEffect(() => {
    if (!file) return;
    const objectUrl = URL.createObjectURL(file);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [file]);

  // handlers

  function handleOrientationChange(_, value) {
    if (value) setOrientation(value);
  }

  function handlePointsChange(nextPoints) {
    setPoints(nextPoints);
    if (nextPoints.length < 2) setDistance("");
  }

  function handleClearScale() {
    setPicking(false);
    setPoints([]);
    setDistance("");
  }

  async function handleCreate() {
    if (!name || creating) return;
    setCreating(true);
    try {
      await onCreate?.({ name, orientation, meterByPx });
    } finally {
      setCreating(false);
    }
  }

  // render

  return (
    <DialogGeneric open={Boolean(file)} onClose={onClose} vw={70} vh={80}>
      <Box
        sx={{
          p: 1,
          display: "flex",
          alignItems: "center",
          gap: 1,
        }}
      >
        <TextField
          placeholder={namePlaceholderS}
          value={name}
          onChange={(e) => setName(e.target.value)}
          size="small"
          sx={{ flex: 1, minWidth: 160 }}
        />
        <ToggleButtonGroup
          value={orientation}
          exclusive
          onChange={handleOrientationChange}
          size="small"
          sx={{ flexShrink: 0 }}
        >
          <ToggleButton value="HORIZONTAL">
            <Typography variant="body2">{horizontalS}</Typography>
          </ToggleButton>
          <ToggleButton value="VERTICAL">
            <Typography variant="body2">{verticalS}</Typography>
          </ToggleButton>
        </ToggleButtonGroup>
        <ButtonGeneric
          label={createS}
          onClick={handleCreate}
          variant="contained"
          color="secondary"
          disabled={!name || creating}
          sx={{ flexShrink: 0 }}
        />
      </Box>

      <Box sx={{ flex: 1, minHeight: 0, position: "relative" }}>
        <ImageZoomPanPicker
          url={url}
          picking={picking}
          points={points}
          onPointsChange={handlePointsChange}
          markerColor={SCALE_COLOR}
        />

        {/* Scale definition, floating over the image */}
        {!picking && (
          <Tooltip title={scaleHintS}>
            <Button
              variant="contained"
              color="secondary"
              startIcon={<ScaleIcon />}
              onClick={() => setPicking(true)}
              sx={{ position: "absolute", left: 8, bottom: 8 }}
            >
              {setScaleS}
            </Button>
          </Tooltip>
        )}
        {picking && (
          <Paper
            elevation={3}
            sx={{
              position: "absolute",
              left: 8,
              bottom: 8,
              p: 1,
              display: "flex",
              flexDirection: "column",
              gap: 0.5,
              border: `2px solid ${SCALE_COLOR}`,
            }}
          >
            <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
              {showDistanceField ? (
                <TextField
                  label={distanceLabelS}
                  value={distance}
                  onChange={(e) => setDistance(e.target.value)}
                  size="small"
                  autoFocus
                  sx={{
                    width: 140,
                    "& .MuiInputLabel-root, & .MuiInputLabel-root.Mui-focused":
                      { color: SCALE_COLOR },
                    "& .MuiOutlinedInput-notchedOutline, & .MuiOutlinedInput-root:hover .MuiOutlinedInput-notchedOutline, & .MuiOutlinedInput-root.Mui-focused .MuiOutlinedInput-notchedOutline":
                      { borderColor: SCALE_COLOR },
                  }}
                  slotProps={{ htmlInput: { inputMode: "decimal" } }}
                />
              ) : (
                <Typography variant="body2" noWrap sx={{ color: SCALE_COLOR }}>
                  {scaleHelper}
                </Typography>
              )}
              <Tooltip title={clearScaleS}>
                <IconButton size="small" onClick={handleClearScale}>
                  <ClearIcon fontSize="small" />
                </IconButton>
              </Tooltip>
            </Box>
            {showDistanceField && (
              <Typography
                variant="caption"
                noWrap
                color={meterByPx ? "success.main" : "text.secondary"}
              >
                {scaleHelper}
              </Typography>
            )}
          </Paper>
        )}
      </Box>
    </DialogGeneric>
  );
}
