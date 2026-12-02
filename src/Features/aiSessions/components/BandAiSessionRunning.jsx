import { useMemo } from "react";
import { useDispatch, useSelector } from "react-redux";

import { setSelectedMenuItemKey } from "Features/rightPanel/rightPanelSlice";
import { selectRunners, setSelectedAiSessionId } from "../aiSessionsSlice";

import { Box, CircularProgress, IconButton, Typography } from "@mui/material";
import { lighten } from "@mui/material/styles";
import { MoreHoriz } from "@mui/icons-material";

// Bottom band of a listing card while AI sessions run on it (several
// detections may run on the same listing, one per base map): "x sessions IA
// en cours" + "..." opening the "IA" right-panel tool — on the session when
// there is only one, on the list otherwise.
// Renders nothing when no session of this device runs on the listing.
export default function BandAiSessionRunning({ listingId, sx }) {
  // strings

  const openS = "Voir les sessions IA";

  // data

  const dispatch = useDispatch();
  const runners = useSelector(selectRunners);
  const running = useMemo(
    () =>
      Object.values(runners).filter(
        (r) => r.running && r.listingId === listingId
      ),
    [runners, listingId]
  );

  // helpers

  const count = running.length;
  const runningS =
    count > 1 ? `${count} sessions IA en cours` : "1 session IA en cours";

  // handlers

  function handleOpen() {
    dispatch(
      setSelectedAiSessionId(count === 1 ? running[0].aiSessionId : null)
    );
    dispatch(setSelectedMenuItemKey("IA"));
  }

  // render

  if (!listingId || count === 0) return null;

  return (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 1,
        pl: 1.25,
        pr: 0.5,
        py: 0.25,
        borderRadius: 1,
        bgcolor: (theme) => lighten(theme.palette.secondary.main, 0.85),
        ...sx,
      }}
    >
      <CircularProgress size={14} color="secondary" />
      <Typography
        variant="body2"
        noWrap
        sx={{ flex: 1, minWidth: 0, fontWeight: "bold" }}
      >
        {runningS}
      </Typography>
      <IconButton size="small" onClick={handleOpen} aria-label={openS}>
        <MoreHoriz sx={{ fontSize: 18 }} />
      </IconButton>
    </Box>
  );
}
