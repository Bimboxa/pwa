import { useMemo } from "react";
import { useSelector } from "react-redux";

import { selectRunners } from "../aiSessionsSlice";

import { Box } from "@mui/material";
import { AutoAwesome } from "@mui/icons-material";

// Icon of the "IA" right-panel tool. While AI sessions of this device run
// (whatever the listing), the icon itself takes the accent color and twinkles
// — nothing is drawn over it — and a small counter shows from 2 sessions.
// Plain icon otherwise.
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
      <AutoAwesome
        sx={
          count > 0
            ? {
                color: "secondary.main",
                animation: "aiSessionsTwinkle 1.6s ease-in-out infinite",
                "@keyframes aiSessionsTwinkle": {
                  "0%, 100%": { opacity: 0.45, transform: "scale(0.92)" },
                  "50%": { opacity: 1, transform: "scale(1.08)" },
                },
                "@media (prefers-reduced-motion: reduce)": {
                  animation: "none",
                },
              }
            : undefined
        }
      />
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
