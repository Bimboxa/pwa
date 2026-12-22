import { useState } from "react";

import { Box, InputBase, Typography } from "@mui/material";

// Height of a level plane above the base map plane, in meters. Committed on
// blur / Enter, Escape restores the stored value.
export default function FieldLevelPlaneHeight({
  value,
  onCommit,
  label = "Altimétrie",
  readOnly = false,
  width,
}) {
  // strings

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
      {label && (
        <Typography variant="caption" color="text.secondary">
          {label}
        </Typography>
      )}
      <InputBase
        value={displayed}
        readOnly={readOnly}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={handleCommit}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter") e.target.blur();
          if (e.key === "Escape") setDraft(null);
        }}
        onKeyUp={(e) => e.stopPropagation()}
        inputProps={{ inputMode: "decimal" }}
        sx={{
          flex: width ? "none" : 1,
          width,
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
