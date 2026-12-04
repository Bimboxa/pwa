import { useDispatch } from "react-redux";

import { setReferencePointPlacementModeActive } from "Features/threedEditor/threedEditorSlice";

import { IconButton, Paper, Stack, Tooltip, Typography } from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";

import { REFERENCE_POINT_KIND_LABEL } from "../constants/referencePoints";

// Bottom toolbar shown while the 3D placement of reference points is armed —
// same swap pattern as AxesPlacementToolbarThreed: the hint and a close
// button.
export default function ReferencePointPlacementToolbarThreed() {
  const dispatch = useDispatch();

  // strings

  const hintS =
    "Cliquez pour poser un point de repère (sommet, arête, fond de plan, grille ou point libre) — Échap : quitter";
  const closeS = "Quitter l'outil";

  // handlers

  function handleClose() {
    dispatch(setReferencePointPlacementModeActive(false));
  }

  // render

  return (
    <Paper
      elevation={3}
      sx={{
        position: "absolute",
        bottom: 16,
        left: "50%",
        transform: "translateX(-50%)",
        px: 1,
        py: 0.5,
        borderRadius: "10px",
        zIndex: 10,
      }}
    >
      <Stack direction="row" spacing={0.5} alignItems="center">
        <Typography sx={{ fontSize: 13, fontWeight: 500, px: 0.5 }}>
          {REFERENCE_POINT_KIND_LABEL}
        </Typography>
        <Typography sx={{ fontSize: 12, color: "text.secondary", px: 0.5 }}>
          {hintS}
        </Typography>
        <Tooltip title={closeS}>
          <IconButton size="small" onClick={handleClose}>
            <CloseIcon sx={{ fontSize: 18 }} />
          </IconButton>
        </Tooltip>
      </Stack>
    </Paper>
  );
}
