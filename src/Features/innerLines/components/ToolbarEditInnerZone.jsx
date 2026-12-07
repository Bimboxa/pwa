import { useEffect, useState } from "react";
import { useDispatch } from "react-redux";

import { setSubSelection } from "Features/selection/selectionSlice";

import {
  Box,
  Button,
  IconButton,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from "@mui/material";
import RestartAlt from "@mui/icons-material/RestartAlt";

import useMainBaseMap from "Features/mapEditor/hooks/useMainBaseMap";
import FieldAnnotationHeight from "Features/annotations/components/FieldAnnotationHeight";

import convertInnerZoneToCutService, {
  canConvertInnerZoneToCut,
} from "Features/innerLines/services/convertInnerZoneToCutService";
import setInnerZoneHeightService from "Features/innerLines/services/setInnerZoneHeightService";
import updateInnerZoneFaceService from "Features/innerLines/services/updateInnerZoneFaceService";
import {
  INNER_ZONE_SIDE_BOTTOM,
  INNER_ZONE_SIDE_TOP,
} from "Features/innerLines/utils/computeInnerLineZones";
import {
  INNER_ZONE_PART_TYPE,
  getInnerZonePartId,
} from "Features/innerLines/utils/innerZonePartIds";

const EPS = 1e-6;
const MODE_CONTINUOUS = "CONTINUOUS";
const MODE_STEPPED = "STEPPED";

// Edit row of the sub-selected inner zone of a POLYGON (part.kind
// "INNER_ZONE", a zone delimited by the inner lines): its height, in one of
// two ways (« Décaissé » by default). The fields are the ones of the polygon
// row (FieldAnnotationHeight, committed on blur / Enter).
//
// - « Continu »: the height is written on every point of the zone (its
//   corners and the inner points it holds), so the zone becomes level and its
//   neighbours slope towards it. When its points sit at different heights the
//   field is empty and their range is shown beside it: typing a value levels
//   the zone, nothing is averaged.
// - « Décaissé »: the zone moves as a block by a delta, its neighbours stay
//   where they are and risers close the step (side: top / bottom of a prism).
//
// « Trou » turns the zone into an opening of the polygon (a cut): only for a
// closed loop of inner lines standing clear of the contour and the openings.
export default function ToolbarEditInnerZone({
  annotation,
  part,
  accentColor,
}) {
  const dispatch = useDispatch();

  // strings

  const continuousS = "Continu";
  const steppedS = "Décaissé";
  const continuousTooltipS =
    "La hauteur est appliquée aux points de la zone : les zones voisines se mettent en pente.";
  const steppedTooltipS =
    "La zone monte ou descend en bloc, avec des faces verticales sur son pourtour.";
  const heightLabelS = "ht.";
  const deltaLabelS = "Delta";
  const topS = "Haut";
  const bottomS = "Bas";
  const lockedTooltipS =
    "Les hauteurs de cette surface sont pilotées par ses courbes de niveau, ses profils ou sa ligne de pente.";
  const resetS = "Remettre la zone à son niveau";
  const holeS = "Trou";
  const holeTooltipS =
    "Transformer la zone en trou : ses lignes intérieures deviennent le contour d'une ouverture.";
  const holeDisabledTooltipS =
    "Seule une zone fermée par des lignes intérieures, sans contact avec le contour ni avec une ouverture, peut devenir un trou.";

  // data

  const baseMap = useMainBaseMap();
  const zone = part?.zone;
  const hasEntry = Boolean(zone?.faceEntryId);

  // state

  const [mode, setMode] = useState(MODE_STEPPED);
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
  const canBeHole = canConvertInnerZoneToCut({ annotation, zone });

  // Records edited by the two fields (FieldAnnotationHeight edits a key of a
  // record): the id changes with the zone, so a value still being typed is
  // committed on the zone it was typed for.
  const fieldTargetId = `${annotation?.id}::${zone?.key}`;
  const heightTarget = { id: fieldTargetId, zoneHeight: height };
  const deltaTarget = {
    id: fieldTargetId,
    zoneDelta: Number(zone?.delta) || 0,
  };
  const side =
    zone?.side === INNER_ZONE_SIDE_BOTTOM
      ? INNER_ZONE_SIDE_BOTTOM
      : INNER_ZONE_SIDE_TOP;

  // handlers

  function handleHeightChange(next) {
    const value = next?.zoneHeight;
    if (!Number.isFinite(value)) return;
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

  function handleDeltaChange(next) {
    const delta = next?.zoneDelta;
    if (Number.isFinite(delta)) handleFaceChange({ delta });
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

  async function handleConvertToHole() {
    const cutId = await convertInnerZoneToCutService({
      annotationId: annotation.id,
      zone,
    });
    // The zone is gone with its lines.
    if (cutId) dispatch(setSubSelection({ partId: null, partType: null }));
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
          <Box>
            <FieldAnnotationHeight
              annotation={heightTarget}
              onChange={handleHeightChange}
              field="zoneHeight"
              label={heightLabelS}
              disabled={isLocked}
              commitOnBlur
            />
          </Box>
        </Tooltip>
      )}
      {mode === MODE_CONTINUOUS && isMixed && (
        <Typography variant="caption" sx={{ color: "text.secondary" }} noWrap>
          {`${formatHeight(min)} … ${formatHeight(max)} m`}
        </Typography>
      )}

      {mode === MODE_STEPPED && (
        <Tooltip title={isLocked ? lockedTooltipS : ""}>
          <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
            <FieldAnnotationHeight
              annotation={deltaTarget}
              onChange={handleDeltaChange}
              field="zoneDelta"
              label={deltaLabelS}
              disabled={isLocked}
              commitOnBlur
            />
            {hasPrismHeight && (
              <ToggleButtonGroup
                size="small"
                exclusive
                disabled={isLocked}
                value={side}
                onChange={(_, value) =>
                  value && handleFaceChange({ side: value })
                }
              >
                <ToggleButton value={INNER_ZONE_SIDE_TOP} sx={{ py: 0.25 }}>
                  {topS}
                </ToggleButton>
                <ToggleButton value={INNER_ZONE_SIDE_BOTTOM} sx={{ py: 0.25 }}>
                  {bottomS}
                </ToggleButton>
              </ToggleButtonGroup>
            )}
          </Box>
        </Tooltip>
      )}

      <Box sx={{ flex: 1 }} />
      <Tooltip title={canBeHole ? holeTooltipS : holeDisabledTooltipS}>
        <Box>
          <Button
            size="small"
            variant="outlined"
            color="inherit"
            disabled={!canBeHole}
            onClick={handleConvertToHole}
            sx={{ py: 0.25, minWidth: 0, textTransform: "none" }}
          >
            {holeS}
          </Button>
        </Box>
      </Tooltip>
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
