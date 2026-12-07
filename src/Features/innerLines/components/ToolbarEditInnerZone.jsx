import { useEffect, useState } from "react";

import {
  Box,
  InputAdornment,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";

import setInnerZoneHeightService from "Features/innerLines/services/setInnerZoneHeightService";

const EPS = 1e-6;

// Edit row of the sub-selected inner zone of a POLYGON (part.kind
// "INNER_ZONE", a zone delimited by the inner lines): its height.
//
// The height is written on every point of the zone (its corners and the
// inner points it holds), so the zone becomes level and its neighbours slope
// towards it. When its points sit at different heights the field is empty and
// shows their range: typing a value levels the zone, nothing is averaged.
export default function ToolbarEditInnerZone({ annotation, part }) {
  // strings

  const heightLabelS = "Hauteur";
  const heightTooltipS =
    "Hauteur appliquée à tous les points de la zone : les zones voisines qui partagent ces points se mettent en pente.";
  const mixedS = "hauteurs variables";
  const lockedTooltipS =
    "Les hauteurs de cette surface sont pilotées par ses courbes de niveau, ses profils ou sa ligne de pente.";

  // data

  const zone = part?.zone;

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

  // The stored offsets are not what is displayed when lines own the surface.
  const hasLines = (lines) => Array.isArray(lines) && lines.length > 0;
  const isLocked =
    hasLines(annotation?.isoHeightLines) ||
    hasLines(annotation?.profileLines) ||
    hasLines(annotation?.guideLines);

  // state

  const [text, setText] = useState(formatHeight(height));
  useEffect(() => {
    setText(formatHeight(height));
  }, [height, zone?.key, annotation?.id]);

  // handlers

  function commit() {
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
      <Tooltip title={isLocked ? lockedTooltipS : heightTooltipS}>
        <TextField
          size="small"
          label={heightLabelS}
          value={text}
          disabled={isLocked}
          placeholder={
            isMixed ? `${formatHeight(min)} … ${formatHeight(max)}` : ""
          }
          onChange={(e) => setText(e.target.value)}
          onBlur={commit}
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
      {isMixed && (
        <Typography variant="caption" sx={{ color: "text.secondary" }} noWrap>
          {mixedS}
        </Typography>
      )}
      <Box sx={{ flex: 1 }} />
    </Box>
  );
}

// Millimeter display: a stored value carrying float noise must not flood the
// field. "" for a zone whose points sit at different heights.
function formatHeight(value) {
  return Number.isFinite(value) ? String(Number(value.toFixed(3))) : "";
}
