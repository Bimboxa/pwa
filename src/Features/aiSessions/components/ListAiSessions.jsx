import { Box, List, ListItemButton, Typography } from "@mui/material";

import { formatCost, formatTokens } from "../utils/formatAiSessionNumbers";

import ChipAiSessionStatus from "./ChipAiSessionStatus";
import getReasoningLevelLabel from "../utils/getReasoningLevelLabel";

// One row per AI session of the scope: name + status, then listing, model,
// tokens in / out, cost, launcher trigram and date.
export default function ListAiSessions({ sessions, onSelect }) {
  // helpers

  const formatDate = (iso) =>
    iso
      ? new Date(iso).toLocaleString("fr-FR", {
          day: "2-digit",
          month: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
        })
      : "";

  // render

  return (
    <List disablePadding sx={{ overflowY: "auto", flex: 1, minHeight: 0 }}>
      {sessions.map((session) => (
        <ListItemButton
          key={session.id}
          divider
          onClick={() => onSelect(session.id)}
          sx={{ display: "block", px: 2, py: 1 }}
        >
          <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
            <Typography
              variant="body2"
              noWrap
              sx={{ flex: 1, minWidth: 0, fontWeight: "bold" }}
            >
              {session.name}
            </Typography>
            <ChipAiSessionStatus status={session.displayStatus} />
          </Box>
          <Typography
            variant="caption"
            color="text.secondary"
            noWrap
            sx={{ display: "block" }}
          >
            {[
              session.listingName,
              getReasoningLevelLabel(session.level) || session.level?.model,
            ]
              .filter(Boolean)
              .join(" · ")}
          </Typography>
          <Typography
            variant="caption"
            color="text.secondary"
            noWrap
            sx={{ display: "block" }}
          >
            {[
              `${formatTokens(session.usage?.inputTokens)} in`,
              `${formatTokens(session.usage?.outputTokens)} out`,
              formatCost(session.cost),
              session.createdBy?.trigram,
              formatDate(session.startedAt),
            ]
              .filter(Boolean)
              .join(" · ")}
          </Typography>
        </ListItemButton>
      ))}
    </List>
  );
}
