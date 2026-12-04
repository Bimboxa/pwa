import { useState, useEffect } from "react";

import {
  Box,
  Typography,
  TextField,
  Button,
  IconButton,
  Tooltip,
  ToggleButtonGroup,
  ToggleButton,
} from "@mui/material";
import {
  Straighten as ScaleIcon,
  Close as ClearIcon,
} from "@mui/icons-material";

import DialogGeneric from "Features/layout/components/DialogGeneric";
import ButtonGeneric from "Features/layout/components/ButtonGeneric";
import ImageZoomPanPicker from "Features/images/components/ImageZoomPanPicker";

// below this distance (image px), the 2 points cannot define a scale
const MIN_DISTANCE_PX = 2;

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

  let scaleHelper = scaleHintS;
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
          flexWrap: "wrap",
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
        />
      </Box>

      <Box
        sx={{
          px: 1,
          pb: 1,
          minHeight: 40,
          display: "flex",
          alignItems: "center",
          gap: 1,
        }}
      >
        {!picking && (
          <Button
            size="small"
            variant="outlined"
            startIcon={<ScaleIcon />}
            onClick={() => setPicking(true)}
          >
            {setScaleS}
          </Button>
        )}
        {picking && points.length === 2 && !isTooClose && (
          <TextField
            label={distanceLabelS}
            value={distance}
            onChange={(e) => setDistance(e.target.value)}
            size="small"
            autoFocus
            sx={{ width: 140 }}
            slotProps={{ htmlInput: { inputMode: "decimal" } }}
          />
        )}
        <Typography
          variant="body2"
          color={meterByPx ? "success.main" : "text.secondary"}
          sx={{ flex: 1 }}
        >
          {scaleHelper}
        </Typography>
        {picking && (
          <Tooltip title={clearScaleS}>
            <IconButton size="small" onClick={handleClearScale}>
              <ClearIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        )}
      </Box>

      <Box sx={{ flex: 1, minHeight: 0 }}>
        <ImageZoomPanPicker
          url={url}
          picking={picking}
          points={points}
          onPointsChange={handlePointsChange}
        />
      </Box>
    </DialogGeneric>
  );
}
