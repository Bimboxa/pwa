import { useMemo } from "react";
import { useSelector } from "react-redux";

import { selectRunners } from "../aiSessionsSlice";

import { Box, CircularProgress } from "@mui/material";
import { AutoAwesome } from "@mui/icons-material";

// Icon of the "IA" right-panel tool. While AI sessions of this device run
// (whatever the listing), a progress ring spins around the icon — same visual
// language as BandAiSessionRunning — and a small counter shows from 2
// sessions. Plain icon otherwise.
export default function IconAiSessionsTool() {
  // data

  const runners = useSelector(selectRunners);
  const count = useMemo(
    () => Object.values(runners).filter((r) => r.running).length,
    [runners]
  );

  // render

  return (
    <Box sx={{ position: "relative", display: "inline-flex" }}>
      <AutoAwesome />
      {count > 0 && (
        <CircularProgress
          size={32}
          thickness={2.5}
          color="secondary"
          sx={{ position: "absolute", top: -4, left: -4 }}
        />
      )}
      {count > 1 && (
        <Box
          sx={{
            position: "absolute",
            top: -7,
            right: -9,
            height: 13,
            minWidth: 13,
            px: 0.25,
            boxSizing: "border-box",
            borderRadius: "7px",
            bgcolor: "secondary.main",
            color: "secondary.contrastText",
            fontSize: "0.5rem",
            fontWeight: "bold",
            lineHeight: "13px",
            textAlign: "center",
          }}
        >
          {count}
        </Box>
      )}
    </Box>
  );
}
