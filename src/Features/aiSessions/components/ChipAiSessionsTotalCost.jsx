import { useMemo } from "react";

import { Typography } from "@mui/material";

import useAiSessions from "../hooks/useAiSessions";

import {
  formatCostMicrosShort,
  sumAiSessions,
} from "../utils/formatAiSessionNumbers";

// Small chip under the "IA" right-panel tool: total cost, in euros, of every
// AI session of the selected scope. Hidden while nothing was spent.
export default function ChipAiSessionsTotalCost() {
  // data

  const sessions = useAiSessions();
  const cost = useMemo(() => sumAiSessions(sessions).cost, [sessions]);

  // helpers

  // The relay could not price every call: a floor, not the full cost.
  const label = `${cost.complete === false ? "≥ " : ""}${formatCostMicrosShort(cost.micros)}`;

  // render

  if (!(cost.micros > 0)) return null;

  return (
    <Typography
      variant="caption"
      sx={{
        mt: "2px",
        fontSize: "0.6rem",
        lineHeight: 1,
        px: 0.5,
        py: 0.25,
        whiteSpace: "nowrap",
        color: "secondary.main",
        border: "1px solid",
        borderColor: "secondary.main",
        borderRadius: 2,
      }}
    >
      {label}
    </Typography>
  );
}
