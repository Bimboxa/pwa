import { Chip, CircularProgress } from "@mui/material";

import { AI_SESSION_STATUS } from "../utils/resolveAiSessionStatus";

export default function ChipAiSessionStatus({ status }) {
  const meta = AI_SESSION_STATUS[status] ?? AI_SESSION_STATUS.DONE;
  const active = status === "RUNNING" || status === "RESUMING";
  return (
    <Chip
      size="small"
      color={meta.color}
      variant={status === "RUNNING" ? "filled" : "outlined"}
      label={meta.label}
      icon={active ? <CircularProgress size={10} color="inherit" /> : undefined}
      sx={{ height: 20, fontSize: 11 }}
    />
  );
}
