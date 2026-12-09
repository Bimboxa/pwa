import { Box, Tooltip, Typography } from "@mui/material";
import { Visibility, VisibilityOff } from "@mui/icons-material";

// ---------------------------------------------------------------------------
// RowPanelOptionVisibility — dense secondary option row of a panel / popper
// list: a small visibility eye on the left of a muted label, the whole row
// clickable. Same layout as RowPanelOptionCheckbox, for the options that
// show / hide something drawn in the editors.
// ---------------------------------------------------------------------------

export default function RowPanelOptionVisibility({
  label,
  tooltip,
  visible,
  onChange,
}) {
  // helpers

  const Icon = visible ? Visibility : VisibilityOff;

  // handlers

  const handleClick = () => onChange?.(!visible);

  // render

  return (
    <Tooltip title={tooltip ?? ""} arrow placement="right" enterDelay={400}>
      <Box
        role="button"
        aria-pressed={Boolean(visible)}
        onClick={handleClick}
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 0.5,
          pl: 1,
          pr: 1.5,
          py: 0.25,
          cursor: "pointer",
          userSelect: "none",
          "&:hover": { bgcolor: "action.hover" },
        }}
      >
        <Box sx={{ display: "flex", p: 0.5 }}>
          <Icon
            sx={{
              fontSize: 16,
              color: visible ? "secondary.main" : "text.disabled",
            }}
          />
        </Box>
        <Typography
          variant="caption"
          sx={{ color: visible ? "text.secondary" : "text.disabled" }}
        >
          {label}
        </Typography>
      </Box>
    </Tooltip>
  );
}
