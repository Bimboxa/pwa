import { useEffect, useState } from "react";
import { useDispatch } from "react-redux";

import { setSubSelection } from "Features/selection/selectionSlice";

import {
  Box,
  IconButton,
  InputAdornment,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from "@mui/material";
import RestartAlt from "@mui/icons-material/RestartAlt";

import useMainBaseMap from "Features/mapEditor/hooks/useMainBaseMap";
import FieldsHeightCutDelta from "Features/heightCuts/components/FieldsHeightCutDelta";

import setInnerZoneHeightService from "Features/innerLines/services/setInnerZoneHeightService";
import updateInnerZoneFaceService from "Features/innerLines/services/updateInnerZoneFaceService";
import {
  INNER_ZONE_PART_TYPE,
  getInnerZonePartId,
} from "Features/innerLines/utils/innerZonePartIds";

const EPS = 1e-6;
const MODE_CONTINUOUS = "CONTINUOUS";
const MODE_STEPPED = "STEPPED";

// Edit row of the sub-selected inner zone of a POLYGON (part.kind
// "INNER_ZONE", a zone delimited by the inner lines): its height, in one of
// two ways.
//
// - « Continu »: the height is written on every point of the zone (its
//   corners and the inner points it holds), so the zone becomes level and its
//   neighbours slope towards it. When its points sit at different heights the
//   field is empty and shows their range: typing a value levels the zone,
//   nothing is averaged.
// - « Décaissé »: the zone moves as a block by a delta, its neighbours stay
//   where they are and risers close the step (side: top / bottom of a prism).
export default function ToolbarEditInnerZone({ annotation, part, accentColor }) {
  const dispatch = useDispatch();

  // strings

  const continuousS = "Continu";
  const steppedS = "Décaissé";
  const continuousTooltipS =
    "La hauteur est appliquée aux points de la zone : les zones voisines se mettent en pente.";
  const steppedTooltipS =
    "La zone monte ou descend en bloc, avec des faces verticales sur son pourtour.";
  const heightLabelS = "Hauteur";
  const mixedS = "hauteurs variables";
  const lockedTooltipS =
    "Les hauteurs de cette surface sont pilotées par ses courbes de niveau, ses profils ou sa ligne de pente.";
  const resetS = "Remettre la zone à son niveau";

  // data

  const baseMap = useMainBaseMap();
  const zone = part?.zone;
  const hasEntry = Boolean(zone?.faceEntryId);

  // state

  const [mode, setMode] = useState(hasEntry ? MODE_STEPPED : MODE_CONTINUOUS);
  // A zone already moved as a block opens on its delta.
  useEffect(() => {
    if (hasEntry) setMode(MODE_STEPPED);
  }, [hasEntry, zone?.key]);

  // helpers

  const pointIds = zone
    ? [...zone.cornerIds, ...zone.arcPointIds, ...zone.interiorIds]
    : [];
  const idSet = new Set(pointIds);
  const heights = [
    ...(annotation?.points || []),
    ...(annotation?.innerPoints || []),
  ]
    .filter((ref) => idSet.has(ref?.id))
    .map((ref) => Number(ref.offsetTop) || 0);
  const min = heights.length ? Math.min(...heights) : 0;
  const max = heights.length ? Math.max(...heights) : 0;
  const isMixed = max - min > EPS;
  const height = isMixed ? null : min;

  // The stored offsets are not what is displayed when lines own the surface
  // (and the stepped build does not apply either).
  const hasLines = (lines) => Array.isArray(lines) && lines.length > 0;
  const isLocked =
    hasLines(annotation?.isoHeightLines) ||
    hasLines(annotation?.profileLines) ||
    hasLines(annotation?.guideLines);
  const hasPrismHeight = Number(annotation?.height) > 0;

  // state (height field)

  const [text, setText] = useState(formatHeight(height));
  useEffect(() => {
    setText(formatHeight(height));
  }, [height, zone?.key, annotation?.id]);

  // handlers

  function commitHeight() {
    const trimmed = String(text).trim();
    const value = Number(trimmed.replace(",", "."));
    if (trimmed === "" || !Number.isFinite(value)) {
      setText(formatHeight(height));
      return;
    }
    if (!isMixed && Math.abs(value - height) <= EPS) return;
    setInnerZoneHeightService({
      annotationId: annotation.id,
      pointIds,
      height: value,
    });
  }

  function reselect(nextKey) {
    if (!nextKey || nextKey === zone.key) return;
    dispatch(
      setSubSelection({
        partId: getInnerZonePartId(annotation.id, nextKey),
        partType: INNER_ZONE_PART_TYPE,
      })
    );
  }

  async function handleFaceChange(patch) {
    const nextKey = await updateInnerZoneFaceService({
      annotationId: annotation.id,
      zone,
      patch,
      imageSize: baseMap?.getImageSize?.(),
    });
    reselect(nextKey);
  }

  async function handleReset() {
    reselect(
      await updateInnerZoneFaceService({
        annotationId: annotation.id,
        zone,
        patch: { delta: 0 },
      })
    );
  }

  // render

  if (!annotation || annotation.type !== "POLYGON" || !zone) return null;

  return (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        px: 1.25,
        py: 0.5,
        gap: 1,
        borderBottom: "1px solid",
        borderColor: "divider",
      }}
    >
      <Typography variant="caption" sx={{ color: "text.secondary" }}>
        {part.captionFr}
      </Typography>
      <ToggleButtonGroup
        size="small"
        exclusive
        value={mode}
        onChange={(_, value) => value && setMode(value)}
      >
        <Tooltip title={continuousTooltipS}>
          <ToggleButton value={MODE_CONTINUOUS} sx={{ py: 0.25 }}>
            {continuousS}
          </ToggleButton>
        </Tooltip>
        <Tooltip title={steppedTooltipS}>
          <ToggleButton value={MODE_STEPPED} sx={{ py: 0.25 }}>
            {steppedS}
          </ToggleButton>
        </Tooltip>
      </ToggleButtonGroup>

      {mode === MODE_CONTINUOUS && (
        <Tooltip title={isLocked ? lockedTooltipS : ""}>
          <TextField
            size="small"
            label={heightLabelS}
            value={text}
            disabled={isLocked}
            placeholder={
              isMixed ? `${formatHeight(min)} … ${formatHeight(max)}` : ""
            }
            onChange={(e) => setText(e.target.value)}
            onBlur={commitHeight}
            onMouseDown={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Enter") e.target.blur();
              if (e.key === "Escape") {
                setText(formatHeight(height));
                e.target.blur();
              }
            }}
            slotProps={{
              inputLabel: { shrink: true },
              input: {
                endAdornment: <InputAdornment position="end">m</InputAdornment>,
              },
              htmlInput: { inputMode: "decimal" },
            }}
            sx={{ width: 150 }}
          />
        </Tooltip>
      )}
      {mode === MODE_CONTINUOUS && isMixed && (
        <Typography variant="caption" sx={{ color: "text.secondary" }} noWrap>
          {mixedS}
        </Typography>
      )}

      {mode === MODE_STEPPED && (
        <Tooltip title={isLocked ? lockedTooltipS : ""}>
          <Box>
            <FieldsHeightCutDelta
              delta={zone.delta}
              side={zone.side}
              showSide={hasPrismHeight}
              disabled={isLocked}
              onDeltaChange={(delta) => handleFaceChange({ delta })}
              onSideChange={(side) => handleFaceChange({ side })}
            />
          </Box>
        </Tooltip>
      )}

      <Box sx={{ flex: 1 }} />
      {mode === MODE_STEPPED && hasEntry && (
        <Tooltip title={resetS}>
          <IconButton
            size="small"
            onClick={handleReset}
            sx={{
              color: "text.disabled",
              "&:hover": {
                color: accentColor || "text.primary",
                bgcolor: (accentColor || "#000") + "18",
              },
            }}
          >
            <RestartAlt fontSize="small" />
          </IconButton>
        </Tooltip>
      )}
    </Box>
  );
}

// Millimeter display: a stored value carrying float noise must not flood the
// field. "" for a zone whose points sit at different heights.
function formatHeight(value) {
  return Number.isFinite(value) ? String(Number(value.toFixed(3))) : "";
}
