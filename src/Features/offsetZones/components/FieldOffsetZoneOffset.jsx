import { useState } from "react";

import { Box, InputBase, Typography } from "@mui/material";

// Signed shift of an offset zone along the normal of its base map, in
// meters. Committed on blur / Enter.
export default function FieldOffsetZoneOffset({ value, onCommit }) {
  // strings

  const labelS = "Décalage";
  const unitS = "m";

  // state

  const [draft, setDraft] = useState(null);

  // helpers

  const displayed = draft ?? String(value ?? 0);

  // handlers

  async function handleCommit() {
    if (draft == null) return;
    await onCommit?.(draft);
    setDraft(null);
  }

  // render

  return (
    <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
      <Typography variant="caption" color="text.secondary">
        {labelS}
      </Typography>
      <InputBase
        value={displayed}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={handleCommit}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter") handleCommit();
          if (e.key === "Escape") setDraft(null);
        }}
        inputProps={{ inputMode: "decimal" }}
        sx={{
          flex: 1,
          fontSize: "0.875rem",
          px: 1,
          py: 0.25,
          border: "1px solid",
          borderColor: "divider",
          borderRadius: 1,
        }}
      />
      <Typography variant="caption" color="text.secondary">
        {unitS}
      </Typography>
    </Box>
  );
}
