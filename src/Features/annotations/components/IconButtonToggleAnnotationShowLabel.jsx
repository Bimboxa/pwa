import { useDispatch } from "react-redux";

import { triggerAnnotationsUpdate } from "Features/annotations/annotationsSlice";

import { Box, IconButton, Tooltip } from "@mui/material";
import {
  LabelOutlined as LabelIcon,
  LabelOffOutlined as LabelOffIcon,
} from "@mui/icons-material";

import db from "App/db/db";

// Show / hide toggle of the annotation label ("étiquette"). `locked`: the
// template forces showLabel (overrideFields) — the toggle is frozen on the
// forced value, since a write would be ignored at the next read.
export default function IconButtonToggleAnnotationShowLabel({
  annotation,
  locked = false,
}) {
  const dispatch = useDispatch();

  // helpers

  const showLabel = Boolean(annotation?.showLabel);

  let title = showLabel ? "Masquer l'étiquette" : "Afficher l'étiquette";
  if (locked) {
    title = showLabel
      ? "Étiquette affichée (verrouillé par le gabarit)"
      : "Étiquette masquée (verrouillé par le gabarit)";
  }

  // handlers

  async function handleToggleShowLabel() {
    if (!annotation?.id || locked) return;
    await db.annotations.update(annotation.id, { showLabel: !showLabel });
    dispatch(triggerAnnotationsUpdate());
  }

  // render

  return (
    <Tooltip title={title}>
      {/* span: keeps the tooltip on a disabled button */}
      <Box component="span" sx={{ display: "inline-flex", flexShrink: 0 }}>
        <IconButton
          size="small"
          disabled={locked}
          onClick={handleToggleShowLabel}
          onMouseDown={(e) => e.stopPropagation()}
          sx={{
            color: showLabel ? "primary.main" : "text.disabled",
            "&:hover": { bgcolor: "action.hover" },
          }}
        >
          {showLabel ? (
            <LabelIcon sx={{ fontSize: 18 }} />
          ) : (
            <LabelOffIcon sx={{ fontSize: 18 }} />
          )}
        </IconButton>
      </Box>
    </Tooltip>
  );
}
