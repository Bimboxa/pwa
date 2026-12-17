import { Box, Typography } from "@mui/material";

import ShortcutBadge from "Features/smartDetect/components/ShortcutBadge";

// ---------------------------------------------------------------------------
// ConstraintShortcutsLine — the shortcuts of a card of the drawing helper on
// ONE line (wraps when the helper is too narrow): each item is its action
// followed by its key badge(s). Compact sibling of ConstraintShortcutRow
// (one shortcut per line).
//
// items: [{ label, keys: [string] }]
// ---------------------------------------------------------------------------

export default function ConstraintShortcutsLine({ items }) {
  return (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        flexWrap: "wrap",
        columnGap: 1.5,
        rowGap: 0.5,
        px: 0.5,
      }}
    >
      {items.map((item) => (
        <Box
          key={item.label}
          sx={{ display: "flex", alignItems: "center", gap: 0.5 }}
        >
          <Typography
            variant="body2"
            sx={{
              color: "text.primary",
              fontSize: "0.8rem",
              whiteSpace: "nowrap",
            }}
          >
            {item.label}
          </Typography>
          {item.keys.map((k, i) => (
            <ShortcutBadge key={i}>{k}</ShortcutBadge>
          ))}
        </Box>
      ))}
    </Box>
  );
}
