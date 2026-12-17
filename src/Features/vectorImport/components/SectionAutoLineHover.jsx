import { useDispatch, useSelector } from "react-redux";

import {
  setAutoLineHoverEnabled,
  setAutoLineHoverJoin,
} from "Features/mapEditor/mapEditorSlice";

import { Box, Checkbox, Paper, Switch, Typography } from "@mui/material";

import BadgeSpaceCommit from "Features/smartDetect/components/BadgeSpaceCommit";
import ShortcutBadge from "Features/smartDetect/components/ShortcutBadge";

import useAutoLineHoverOffered from "../hooks/useAutoLineHoverOffered";
import { AUTO_LINE_HOVER_HOTKEY } from "../utils/autoLineHover";

// Section of the drawing helper while a polyline / band is drawn on a base
// map carrying vectors: the « Détection au survol » switch (S). On, the wall drawn by
// the vectors under the cursor flashes in green and Space creates it
// (hooks/useAutoLineHover) — joined with the existing annotations unless the
// option is unchecked. Null otherwise.
export default function SectionAutoLineHover() {
  const dispatch = useDispatch();

  // strings

  const labelS = "Détection au survol";
  const joinS = "Joindre aux annotations existantes";
  const validateS = "Créer la ligne détectée";

  // data

  const offered = useAutoLineHoverOffered();
  const enabled = useSelector((s) => s.mapEditor.autoLineHoverEnabled);
  const join = useSelector((s) => s.mapEditor.autoLineHoverJoin);
  const smartDetectionPresent = useSelector(
    (s) => s.mapEditor.smartDetectionPresent
  );
  // A band whose first point is placed: S flips its side (InteractionLayer),
  // it no longer toggles the switch — the row is shown as disabled (grey
  // label and badge, switch disabled).
  const hotkeyTaken = useSelector(
    (s) =>
      s.annotations.newAnnotation?.type === "STRIP" &&
      Boolean(s.mapEditor.drawingHasFirstPoint)
  );

  // render

  if (!offered) return null;

  return (
    <Paper
      variant="outlined"
      sx={{ p: 1, borderRadius: 1, bgcolor: "background.paper" }}
    >
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          px: 0.5,
          py: 0.25,
        }}
      >
        <Typography
          variant="body2"
          color={hotkeyTaken ? "text.disabled" : "text.primary"}
          sx={{ flex: 1 }}
        >
          {labelS}
        </Typography>
        <Box sx={{ display: "flex", opacity: hotkeyTaken ? 0.35 : 1 }}>
          <ShortcutBadge>{AUTO_LINE_HOVER_HOTKEY}</ShortcutBadge>
        </Box>
        <Switch
          size="small"
          checked={Boolean(enabled)}
          disabled={hotkeyTaken}
          onChange={(e) => dispatch(setAutoLineHoverEnabled(e.target.checked))}
        />
      </Box>
      {enabled && (
        <>
          <Box sx={{ display: "flex", alignItems: "center", gap: 1, pl: 3 }}>
            <Checkbox
              size="small"
              checked={Boolean(join)}
              onChange={(e) => dispatch(setAutoLineHoverJoin(e.target.checked))}
            />
            <Typography variant="body2" sx={{ flex: 1 }}>
              {joinS}
            </Typography>
          </Box>
          <Box
            sx={{
              mt: 0.5,
              display: "flex",
              alignItems: "center",
              gap: 1,
              px: 0.5,
            }}
          >
            <Typography variant="body2" sx={{ flex: 1 }}>
              {validateS}
            </Typography>
            <BadgeSpaceCommit active={smartDetectionPresent} />
          </Box>
        </>
      )}
    </Paper>
  );
}
